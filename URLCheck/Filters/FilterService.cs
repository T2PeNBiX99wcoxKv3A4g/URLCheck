using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using JetBrains.Annotations;
using PhotinoNetUtils.Messaging;
using URLCheck.Messaging;
using URLCheck.Models;
using URLCheck.Services;

namespace URLCheck.Filters;

/// <summary>
///     Manages the URL-cleaning filter lists: the embedded built-in rules plus the lists the user
///     installs from the settings. Rule files are downloaded once and cached on disk, and the parsed
///     rules are handed to the popup so it can clean a URL without another round-trip.
/// </summary>
[PublicAPI]
[Singleton]
internal partial class FilterService
{
    private static readonly JsonSerializerOptions ManifestOptions = new(JsonSerializerDefaults.Web)
    {
        WriteIndented = true,
        TypeInfoResolver = AppJsonContext.Default
    };

    /// <summary>Ready-made rule files shown in the settings' "choose from list" dialog.</summary>
    private static readonly List<FilterCatalogEntry> Catalog =
    [
        new(
            "AdGuard URL Tracking Protection",
            "https://raw.githubusercontent.com/AdguardTeam/FiltersRegistry/master/filters/filter_17_TrackParam/filter.txt",
            "filters.catalog.adguard_url_tracking"),
        new(
            "uBlock Origin – AdGuard URL Tracking Protection",
            "https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/privacy-removeparam.txt",
            "filters.catalog.ubo_url_tracking"),
        new(
            "ClearURLs",
            "https://rules1.clearurls.xyz/data.minify.json",
            "filters.catalog.clear_urls"),
        new(
            "Firefox – Query Parameter Stripping",
            "https://firefox.settings.services.mozilla.com/v1/buckets/main/collections/query-stripping/records",
            "filters.catalog.firefox"),
    ];

    private static readonly HttpClient Client = new()
    {
        Timeout = TimeSpan.FromSeconds(30)
    };

    private readonly List<RemoveParamRule> _builtinRules;
    private readonly string _directory;
    private readonly SemaphoreSlim _gate = new(1, 1);
    private readonly string _manifestPath;

    /// <summary>The running background refresh, or null when the settings have it off.</summary>
    private CancellationTokenSource? _autoUpdate;

    /// <summary>The settings the running refresh was started from, so unrelated saves leave it alone.</summary>
    private string? _autoUpdateKey;

    private CompiledRules? _compiledRules;

    /// <summary>Bumped whenever the effective rules change, so a block cached elsewhere can be dropped.</summary>
    private int _rulesVersion;

    private List<RemoveParamRule>? _effectiveRules;
    private List<FilterListEntry>? _lists;

    private FilterService()
    {
        _directory = Path.Combine(Constants.SettingsDirectory, "filters");
        Directory.CreateDirectory(_directory);
        _manifestPath = Path.Combine(_directory, "filters.json");
        _builtinRules = FilterParser.Parse(ReadBuiltin());
        NativeBridge.MessageReceived += HandleMessageAsync;

        // Saving the settings can turn the timer on, off or move its interval.
        SettingsService.Instance.Changed += ApplyAutoUpdate;
    }

    private Task<NativeResponse?> HandleMessageAsync(NativeContext context) => context.Request.Type switch
    {
        "filters.get" => GetAsync(context),
        "filters.add" => AddAsync(context),
        "filters.remove" => RemoveAsync(context),
        "filters.setEnabled" => SetEnabledAsync(context),
        "filters.update" => UpdateAsync(context),
        "filters.rules" => RulesAsync(context),
        _ => Task.FromResult<NativeResponse?>(null)
    };

    /// <summary>The installed lists, the built-in count and the catalogue offered in the dialog.</summary>
    private FilterListPayload Payload(List<FilterListEntry> lists) =>
        new(lists, _builtinRules.Count, Catalog);

    private async Task<NativeResponse?> GetAsync(NativeContext context)
    {
        await _gate.WaitAsync();
        try
        {
            return context.Reply("filters.get.result", Payload(await LoadListsAsync()));
        }
        finally
        {
            _gate.Release();
        }
    }

    private async Task<NativeResponse?> AddAsync(NativeContext context)
    {
        var request = context.Payload<FilterAddRequest>();
        var url = request?.Url?.Trim() ?? "";
        if (string.IsNullOrWhiteSpace(request?.Name) ||
            !Uri.TryCreate(url, UriKind.Absolute, out var uri) ||
            uri.Scheme is not ("http" or "https"))
            return context.Fail("filters.add.result", "error.invalidFilter");

        await _gate.WaitAsync();
        try
        {
            var lists = await LoadListsAsync();
            var entry = new FilterListEntry
            {
                Id = Guid.CreateVersion7().ToString("N"),
                Name = request.Name.Trim(),
                Url = url
            };

            // A broken URL still lands in the list with its error, so it can be retried or removed
            // instead of silently disappearing.
            entry.Error = await DownloadAsync(entry);
            lists.Add(entry);
            await SaveListsAsync(lists);
            InvalidateRules();

            return context.Reply("filters.add.result", Payload(lists));
        }
        finally
        {
            _gate.Release();
        }
    }

    private async Task<NativeResponse?> RemoveAsync(NativeContext context)
    {
        var id = context.Payload<FilterIdRequest>()?.Id;
        if (string.IsNullOrEmpty(id))
            return context.Fail("filters.remove.result", "error.invalidFilter");

        await _gate.WaitAsync();
        try
        {
            var lists = await LoadListsAsync();
            lists.RemoveAll(entry => entry.Id == id);
            await SaveListsAsync(lists);
            InvalidateRules();

            TryDelete(RuleFilePath(id));
            return context.Reply("filters.remove.result", Payload(lists));
        }
        finally
        {
            _gate.Release();
        }
    }

    private async Task<NativeResponse?> SetEnabledAsync(NativeContext context)
    {
        var request = context.Payload<FilterToggleRequest>();
        if (request is null || string.IsNullOrEmpty(request.Id))
            return context.Fail("filters.setEnabled.result", "error.invalidFilter");

        await _gate.WaitAsync();
        try
        {
            var lists = await LoadListsAsync();
            if (lists.FirstOrDefault(entry => entry.Id == request.Id) is { } entry)
                entry.Enabled = request.Enabled;

            await SaveListsAsync(lists);
            InvalidateRules();

            return context.Reply("filters.setEnabled.result", Payload(lists));
        }
        finally
        {
            _gate.Release();
        }
    }

    /// <summary>Re-downloads one list, or every list when the request carries no id.</summary>
    private async Task<NativeResponse?> UpdateAsync(NativeContext context)
    {
        var id = context.Payload<FilterIdRequest>()?.Id;

        await _gate.WaitAsync();
        try
        {
            var lists = await LoadListsAsync();
            foreach (var entry in lists.Where(entry => string.IsNullOrEmpty(id) || entry.Id == id))
                entry.Error = await DownloadAsync(entry);

            await SaveListsAsync(lists);
            InvalidateRules();

            return context.Reply("filters.update.result", Payload(lists));
        }
        finally
        {
            _gate.Release();
        }
    }

    /// <summary>
    ///     Starts, restarts or stops the background refresh the settings ask for: one check at startup
    ///     whenever auto-update is on, then one every <see cref="AppSettings.FilterAutoUpdateMinutes" />
    ///     minutes while that is positive. <c>-1</c> keeps the startup check and drops the timer.
    /// </summary>
    public void ApplyAutoUpdate(AppSettings? settings)
    {
        // Saving any other setting must not restart the timer and fire a refresh.
        var key = settings is { FilterAutoUpdate: true } ? settings.FilterAutoUpdateMinutes.ToString() : null;
        if (key == _autoUpdateKey)
            return;

        _autoUpdateKey = key;

        _autoUpdate?.Cancel();
        _autoUpdate?.Dispose();
        _autoUpdate = null;

        if (key is null)
            return;

        var source = new CancellationTokenSource();
        _autoUpdate = source;
        _ = RunAutoUpdateAsync(settings!.FilterAutoUpdateMinutes, source.Token);
    }

    private async Task RunAutoUpdateAsync(int minutes, CancellationToken token)
    {
        await UpdateAllAsync(token);

        if (minutes < 1)
            return;

        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(minutes));

        try
        {
            while (await timer.WaitForNextTickAsync(token))
                await UpdateAllAsync(token);
        }
        catch (OperationCanceledException)
        {
            // The settings changed, or the app is closing.
        }
    }

    /// <summary>
    ///     Re-downloads every list, keeping the cached copy when the server reports nothing new. Failures
    ///     stay on the entry, so the settings page shows them the next time it is opened.
    /// </summary>
    private async Task UpdateAllAsync(CancellationToken token)
    {
        try
        {
            await _gate.WaitAsync(token);
        }
        catch (OperationCanceledException)
        {
            return;
        }

        try
        {
            var lists = await LoadListsAsync();
            if (lists.Count == 0)
                return;

            foreach (var entry in lists)
            {
                if (token.IsCancellationRequested)
                    return;

                entry.Error = await DownloadAsync(entry);
            }

            await SaveListsAsync(lists);
            InvalidateRules();
            Log.Information("Refreshed {Count} filter list(s)", lists.Count);
        }
        catch (Exception ex)
        {
            Log.Warning(ex, "Failed to refresh the filter lists");
        }
        finally
        {
            _gate.Release();
        }
    }

    private async Task<NativeResponse?> RulesAsync(NativeContext context)
    {
        await _gate.WaitAsync();
        try
        {
            return context.Reply("filters.rules.result", new FilterRulesPayload(await EffectiveRulesAsync()));
        }
        finally
        {
            _gate.Release();
        }
    }

    /// <summary>The effective rules, for the binary data route.</summary>
    public async Task<IReadOnlyList<RemoveParamRule>> DataRulesAsync(
        CancellationToken cancellationToken = default)
    {
        await _gate.WaitAsync(cancellationToken);
        try
        {
            return await EffectiveRulesAsync();
        }
        finally
        {
            _gate.Release();
        }
    }

    /// <summary>
    ///     Changes every time the effective rules do. A caller that builds something expensive from
    ///     them can keep it until this moves.
    /// </summary>
    public int RulesVersion => Volatile.Read(ref _rulesVersion);

    /// <summary>The built-in rules plus every enabled list. Callers hold the gate.</summary>
    private async Task<List<RemoveParamRule>> EffectiveRulesAsync()
    {
        if (_effectiveRules is not null)
            return _effectiveRules;

        var rules = new List<RemoveParamRule>(_builtinRules);
        foreach (var entry in (await LoadListsAsync()).Where(entry => entry.Enabled))
        {
            var path = RuleFilePath(entry.Id);
            if (File.Exists(path))
                rules.AddRange(FilterParser.Parse(await File.ReadAllTextAsync(path)));
        }

        return _effectiveRules = rules;
    }

    private void InvalidateRules()
    {
        _effectiveRules = null;
        _compiledRules = null;
        Interlocked.Increment(ref _rulesVersion);
    }

    /// <summary>
    ///     Fetches a rule file, parses it and stores it. Two layers keep a repeated check cheap: a
    ///     conditional request (ETag / Last-Modified) lets the server answer 304 without a body, and
    ///     the SHA-256 of the content catches servers that ignore it. Returns an error key, or null.
    /// </summary>
    private async Task<string?> DownloadAsync(FilterListEntry entry)
    {
        var result = await Try.Run(async () =>
        {
            using var request = new HttpRequestMessage(HttpMethod.Get, entry.Url);
            if (!string.IsNullOrEmpty(entry.ETag))
                request.Headers.TryAddWithoutValidation("If-None-Match", entry.ETag);
            else if (!string.IsNullOrEmpty(entry.LastModified))
                request.Headers.TryAddWithoutValidation("If-Modified-Since", entry.LastModified);

            using var response = await Client.SendAsync(request);

            // Nothing changed since the last check, so there is no body to read or store.
            if (response.StatusCode == HttpStatusCode.NotModified)
            {
                entry.Error = null;
                return null;
            }

            if (!response.IsSuccessStatusCode)
            {
                entry.Error = $"HTTP {(int)response.StatusCode}";
                return entry.Error;
            }

            var text = await response.Content.ReadAsStringAsync();
            var hash = Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(text)));

            // The server did not honour the conditional request, but the file is byte-identical.
            if (hash == entry.Hash)
            {
                entry.Error = null;
                return null;
            }

            var rules = FilterParser.Parse(text);
            if (rules.Count == 0)
            {
                entry.Error = "error.noFilterRules";
                return entry.Error;
            }

            await File.WriteAllTextAsync(RuleFilePath(entry.Id), text);
            entry.Hash = hash;
            entry.ETag = response.Headers.ETag?.ToString();
            entry.LastModified = response.Content.Headers.LastModified?.ToString("R");
            entry.RuleCount = rules.Count;
            entry.LastUpdated = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            entry.Error = null;
            return null;
        });

        return result.GetOrElse(ex =>
        {
            Log.Warning(ex, "Failed to download the filter list {Url}", entry.Url);
            entry.Error = ex.Message;
            return entry.Error;
        });
    }

    /// <summary>Reads the manifest. Callers hold the gate.</summary>
    private async Task<List<FilterListEntry>> LoadListsAsync()
    {
        if (_lists is not null)
            return _lists;

        if (!File.Exists(_manifestPath))
            return _lists = [];

        var lists = (await Try.Run(async () =>
        {
            var json = await File.ReadAllTextAsync(_manifestPath);
            return JsonSerializer.Deserialize(json, ManifestOptions.GetTypeInfo<List<FilterListEntry>>())
                as List<FilterListEntry> ?? [];
        })).GetOrElse(ex =>
        {
            Log.Warning(ex, "Failed to read the filter list manifest");
            return [];
        });

        return _lists = lists;
    }

    /// <summary>Writes the manifest. Callers hold the gate.</summary>
    private async Task SaveListsAsync(List<FilterListEntry> lists)
    {
        _lists = lists;
        await File.WriteAllTextAsync(_manifestPath,
            JsonSerializer.Serialize(lists, ManifestOptions.GetTypeInfo<List<FilterListEntry>>()));
    }

    private string RuleFilePath(string id) => Path.Combine(_directory, $"{id}.txt");

    private void TryDelete(string path) =>
        Try.Run(() => File.Delete(path)).OnFailure(ex => Log.Warning(ex, "Failed to delete {Path}", path));

    // ------------------------------------------------------------------- cleaning

    /// <summary>
    ///     Removes the tracking parameters from a URL, so an auto-redirect can be followed from the
    ///     cleaned address. The URL keeps its raw form: only the removed parameters change.
    /// </summary>
    public async Task<string> StripTrackingParamsAsync(string url)
    {
        try
        {
            return await StripTrackingParamsCoreAsync(url);
        }
        catch (Exception ex)
        {
            Log.Warning(ex, "Failed to strip the tracking parameters from {Url}", url);
            return url;
        }
    }

    private async Task<string> StripTrackingParamsCoreAsync(string url)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri))
            return url;

        CompiledRules compiled;
        await _gate.WaitAsync();
        try
        {
            compiled = _compiledRules ??= Compile(await EffectiveRulesAsync());
        }
        finally
        {
            _gate.Release();
        }

        var fragment = url.IndexOf('#');
        var end = fragment < 0 ? url.Length : fragment;
        var question = url.IndexOf('?');
        if (question < 0 || question > end)
            return url;

        var kept = new List<string>();
        var removed = false;

        foreach (var pair in url[(question + 1)..end].Split('&', StringSplitOptions.RemoveEmptyEntries))
        {
            var equals = pair.IndexOf('=');
            var key = Uri.UnescapeDataString((equals < 0 ? pair : pair[..equals]).Replace("+", " "));

            if (IsTracked(key, compiled, uri.Host, url))
            {
                removed = true;
                continue;
            }

            kept.Add(pair);
        }

        if (!removed)
            return url;

        return url[..question] + (kept.Count == 0 ? "" : $"?{string.Join("&", kept)}") + url[end..];
    }

    /// <summary>Compiles the rule list once into the lookups the cleaner queries per URL.</summary>
    private static CompiledRules Compile(List<RemoveParamRule> rules)
    {
        var compiled = new CompiledRules();

        // Large lists repeat the same host or pattern across many rules; one compiled copy serves
        // every rule that names it.
        var expressions = new Dictionary<string, Regex>(StringComparer.Ordinal);
        var hosts = new Dictionary<string, Regex>(StringComparer.OrdinalIgnoreCase);

        Regex Expression(string pattern)
        {
            if (!expressions.TryGetValue(pattern, out var regex))
                expressions[pattern] = regex = CompileRegex(pattern);

            return regex;
        }

        Regex HostRegex(string host)
        {
            if (!hosts.TryGetValue(host, out var regex))
                hosts[host] = regex = HostPattern(host);

            return regex;
        }

        foreach (var rule in rules)
        {
            var unrestricted = rule.UrlPattern is null &&
                               rule.Include is not { Count: > 0 } &&
                               rule.Exclude is not { Count: > 0 } &&
                               rule.UrlExceptions is not { Count: > 0 };

            if (unrestricted)
            {
                if (rule.Regex)
                    compiled.GlobalRegex.Add(Expression(rule.Pattern));
                else
                    compiled.GlobalLiterals.Add(rule.Pattern);

                continue;
            }

            var included = rule.Include is { Count: > 0 } include
                ? include.Select(host => (string?)host)
                : [null];

            foreach (var host in included)
            {
                var scope = new CompiledRules.Scope
                {
                    Host = host is null ? null : HostRegex(host),
                    Url = rule.UrlPattern is null ? null : Expression(rule.UrlPattern),
                    Exclude = rule.Exclude?.Select(HostRegex).ToList(),
                    UrlExceptions = rule.UrlExceptions?.Select(Expression).ToList()
                };

                if (rule.Regex)
                    scope.Regexes.Add(Expression(rule.Pattern));
                else
                    scope.Literals.Add(rule.Pattern);

                compiled.Scopes.Add(scope);
            }
        }

        return compiled;
    }

    private static Regex CompileRegex(string pattern) =>
        new(pattern, RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);

    /// <summary>Matches a host itself or a subdomain, with <c>*</c> wildcards, like the popup does.</summary>
    private static Regex HostPattern(string pattern) =>
        CompileRegex($@"(^|\.){Regex.Escape(pattern.ToLowerInvariant()).Replace(@"\*", ".*")}$");

    private static bool IsTracked(string key, CompiledRules rules, string host, string url)
    {
        // The literals and the expressions are both case-insensitive, so the key is used as it came.
        if (rules.GlobalLiterals.Contains(key))
            return true;

        foreach (var expression in rules.GlobalRegex)
            if (expression.IsMatch(key))
                return true;

        foreach (var scope in rules.Scopes)
        {
            if (scope.Host is not null && !scope.Host.IsMatch(host))
                continue;

            if (scope.Url is not null && !scope.Url.IsMatch(url))
                continue;

            if (scope.Exclude is { } exclude && MatchesAny(exclude, host))
                continue;

            if (scope.UrlExceptions is { } urlExceptions && MatchesAny(urlExceptions, url))
                continue;

            if (scope.Literals.Contains(key))
                return true;

            foreach (var expression in scope.Regexes)
                if (expression.IsMatch(key))
                    return true;
        }

        return false;

        static bool MatchesAny(List<Regex> expressions, string value)
        {
            foreach (var expression in expressions)
                if (expression.IsMatch(value))
                    return true;

            return false;
        }
    }

    private string ReadBuiltin()
    {
        using var stream = typeof(FilterService).Assembly
            .GetManifestResourceStream("URLCheck.Resources.filters.builtin.txt");
        if (stream is null)
        {
            Log.Error("The built-in filter list is missing from the assembly");
            return "";
        }

        using var reader = new StreamReader(stream);
        return reader.ReadToEnd();
    }

    private sealed class CompiledRules
    {
        public HashSet<string> GlobalLiterals { get; } = new(StringComparer.OrdinalIgnoreCase);
        public List<Regex> GlobalRegex { get; } = [];
        public List<Scope> Scopes { get; } = [];

        public sealed class Scope
        {
            public Regex? Host { get; init; }
            public Regex? Url { get; init; }
            public List<Regex>? Exclude { get; init; }
            public List<Regex>? UrlExceptions { get; init; }
            public HashSet<string> Literals { get; } = new(StringComparer.OrdinalIgnoreCase);
            public List<Regex> Regexes { get; } = [];
        }
    }
}