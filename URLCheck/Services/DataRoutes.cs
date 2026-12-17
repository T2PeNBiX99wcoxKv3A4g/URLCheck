using System.Globalization;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using PhotinoNetUtils.Hosting;
using PhotinoNetUtils.Messaging;
using URLCheck.Filters;
using URLCheck.Messaging;
using URLCheck.Scripting;

namespace URLCheck.Services;

/// <summary>
///     The data plane for the two lists that grow with use: the intercepted URLs and the effective
///     filter rules. Commands and small settings stay on the message bridge.
/// </summary>
/// <remarks>
///     The routes are served by the shared <see cref="StaticServer" />: a release build reaches it
///     through <see cref="SchemeServer.ForwardData" /> on the app's own scheme, and a Debug build
///     through the Vite proxy on the fixed development port.
/// </remarks>
internal static class DataRoutes
{
    public const ushort HistoryKind = 1;
    public const ushort FilterRulesKind = 2;
    public const ushort ScriptsKind = 3;
    public const ushort ScriptLogsKind = 4;

    /// <summary>Header carrying the number of rows the block was built from.</summary>
    public const string TotalHeader = DataBlock.TotalHeader;

    /// <summary>Guards the cached rule block, which a popup asks for every time it opens.</summary>
    private static readonly Lock RulesLock = new();

    /// <summary>The rule generation the cached block was built from, or -1 when there is none.</summary>
    private static int _rulesVersion = -1;

    private static DataAnswer? _rulesBlock;

    /// <summary>Answers one route by name, or null when the path is not one of ours.</summary>
    public static Task<DataAnswer?> ReadAsync(string path, CancellationToken token) => path switch
    {
        "history" or "history/" => HistoryAsync(token),
        "filter-rules" or "filter-rules/" => FilterRulesAsync(token),
        "scripts" or "scripts/" => ScriptsAsync(),
        "script-logs" or "script-logs/" => Task.FromResult<DataAnswer?>(ScriptLogs()),
        _ => Task.FromResult<DataAnswer?>(null)
    };

    /// <summary>Maps every data route on the shared static server under this run's token.</summary>
    public static void Map(WebApplication app, string token) =>
        app.MapGet($"/data/{token}/{{**route}}", RespondAsync);

    private static async Task RespondAsync(HttpContext context, string? route)
    {
        var answer = await ReadAsync((route ?? "").Trim('/'), context.RequestAborted);

        if (answer is not { } data)
        {
            context.Response.StatusCode = StatusCodes.Status404NotFound;
            return;
        }

        context.Response.ContentType = data.ContentType;
        context.Response.Headers.CacheControl = "no-store";
        context.Response.Headers[TotalHeader] = data.Total.ToString(CultureInfo.InvariantCulture);
        await context.Response.Body.WriteAsync(data.Body, context.RequestAborted);
    }

    private static async Task<DataAnswer?> HistoryAsync(CancellationToken token)
    {
        var entries = await HistoryService.Instance.DataEntriesAsync(500, token);

        var block = new DataBlock(HistoryKind)
            .Text("url")
            .Number("id")
            .Number("timestamp");

        foreach (var entry in entries)
            block.Row([entry.Url], entry.Id, entry.Timestamp);

        return Answer(block);
    }

    private static async Task<DataAnswer?> FilterRulesAsync(CancellationToken token)
    {
        var version = FilterService.Instance.RulesVersion;

        lock (RulesLock)
            if (_rulesVersion == version && _rulesBlock is { } cached)
                return cached;

        var rules = await FilterService.Instance.DataRulesAsync(token);

        var block = new DataBlock(FilterRulesKind)
            .Text("pattern")
            .Text("urlPattern")
            .Text("include")
            .Text("exclude")
            .Text("urlExceptions")
            .Number("regex");

        foreach (var rule in rules)
            block.Row(
                [
                    rule.Pattern,
                    rule.UrlPattern ?? "",
                    Join(rule.Include),
                    Join(rule.Exclude),
                    Join(rule.UrlExceptions)
                ],
                rule.Regex ? 1 : 0);

        var answer = Answer(block);

        lock (RulesLock)
        {
            _rulesVersion = version;
            _rulesBlock = answer;
        }

        return answer;
    }

    private static async Task<DataAnswer?> ScriptsAsync()
    {
        await ScriptEngine.Instance.ReloadIfChangedAsync();

        var block = new DataBlock(ScriptsKind)
            .Meta("directory", ScriptEngine.ScriptsDirectory)
            .Text("name")
            .Text("modified")
            .Text("error")
            .Text("version")
            .Text("updateUrl")
            .Number("size");

        foreach (var script in ScriptEngine.Instance.List())
            block.Row(
                [
                    script.Name,
                    script.Modified.ToString("O"),
                    script.Error ?? "",
                    script.Version ?? "",
                    script.UpdateUrl ?? ""
                ],
                script.Size);

        return Answer(block);
    }

    private static DataAnswer? ScriptLogs()
    {
        var block = new DataBlock(ScriptLogsKind)
            .Text("time")
            .Text("level")
            .Text("script")
            .Text("message");

        foreach (var entry in ScriptEngine.Instance.Logs)
            block.Row(
                [
                    entry.Time.ToString("HH:mm:ss"),
                    entry.Level,
                    entry.Script,
                    entry.Message
                ]);

        return Answer(block);
    }

    private static DataAnswer Answer(DataBlock block) =>
        new(block.Build(), DataBlock.ContentType, block.Count);

    private static string Join(IReadOnlyList<string>? values) =>
        values is { Count: > 0 } ? string.Join('\u001f', values) : "";
}

/// <summary>One built block: its bytes, its content type and how many rows it holds.</summary>
internal readonly record struct DataAnswer(byte[] Body, string ContentType, int Total);

/// <summary>Answers <c>data.base</c>: where a page that is not on the app's scheme finds the routes.</summary>
internal static class DataPlaneService
{
    public static string DataUrl { get; set; } = "";

    static DataPlaneService() => NativeBridge.MessageReceived += HandleMessageAsync;

    private static Task<NativeResponse?> HandleMessageAsync(NativeContext context) =>
        Task.FromResult(context.Request.Type == "data.base"
            ? context.Reply("data.base.result", new DataBasePayload(DataUrl))
            : null);
}

/// <summary>Body for <c>data.base</c>.</summary>
internal sealed record DataBasePayload(string Base);
