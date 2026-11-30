using PhotinoNetUtils.Messaging;
using URLCheck.Messaging;
using URLCheck.Models;
using URLCheck.Services;

namespace URLCheck.Inspect;

/// <summary>Answers the <c>inspect.*</c> messages: the HTTP status of a URL, redirects included.</summary>
[Singleton]
internal partial class InspectService
{
    /// <summary>
    ///     Never follows redirects, so the response keeps its own status: a redirect comes back as the
    ///     exact 3xx it is (301, 302, 303, 307, 308, ...) together with its Location. The popup then
    ///     reports that code and jumps to the target, which is always absolute: a relative Location is
    ///     resolved against the request first, so the popup never receives a host-less URL.
    /// </summary>
    private static readonly HttpClient Client = new(new SocketsHttpHandler
    {
        AllowAutoRedirect = false
    });

    private readonly SettingsService _settings = SettingsService.Instance;

    private InspectService() => NativeBridge.MessageReceived += HandleMessageAsync;

    private Task<NativeResponse?> HandleMessageAsync(NativeContext context) => context.Request.Type switch
    {
        "inspect.status" => CheckStatusAsync(context),
        _ => Task.FromResult<NativeResponse?>(null)
    };

    private async Task<NativeResponse?> CheckStatusAsync(NativeContext context)
    {
        if (context.Payload<InspectRequest>() is not { Url: { Length: > 0 } url } payload)
            return context.Fail("inspect.status.result", "error.missingUrl");

        var settings = _settings.Current;

        var result = await Try.Run(async () =>
        {
            using var cts = new CancellationTokenSource(settings.RequestTimeoutMs);
            using var request = new HttpRequestMessage(HttpMethod.Get, url);
            request.Headers.TryAddWithoutValidation("User-Agent", ResolveUserAgent(settings, payload.UserAgentId));

            using var response = await Client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, cts.Token);

            return new InspectStatusPayload((int)response.StatusCode, response.ReasonPhrase ?? string.Empty,
                response.IsSuccessStatusCode, RedirectTarget(response, request.RequestUri!)?.ToString());
        });

        // A failed request (DNS, TLS, timeout, ...) is reported as a non-OK status.
        return context.Reply("inspect.status.result", result.GetOrElse(ex =>
            new(0, ex is TaskCanceledException ? "error.timeout" : ex.Message, false, null)));
    }

    /// <summary>
    ///     Follows exactly one redirect and returns its target, or null when the response is not a
    ///     redirect (or points at a scheme the app cannot open).
    /// </summary>
    public async Task<string?> ResolveRedirectAsync(string url)
    {
        var settings = _settings.Current;

        using var cts = new CancellationTokenSource(settings.RequestTimeoutMs);
        using var request = new HttpRequestMessage(HttpMethod.Get, url);
        request.Headers.TryAddWithoutValidation("User-Agent", ResolveUserAgent(settings, null));

        using var response = await Client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, cts.Token);

        var next = RedirectTarget(response, request.RequestUri!);
        return next?.Scheme is "http" or "https" ? next.ToString() : null;
    }

    /// <summary>
    ///     The absolute target of a redirect, or null when the response is not one. A <c>Location</c>
    ///     may be a relative reference (<c>/home/launch?worldId=...</c>), which the popup cannot open,
    ///     so it is resolved against the request that returned it, exactly like a browser does.
    /// </summary>
    private static Uri? RedirectTarget(HttpResponseMessage response, Uri requestUri)
    {
        // Only a real redirect counts: a 201 Created can carry a Location too, and following that
        // would be an unexpected jump.
        if ((int)response.StatusCode is < 300 or >= 400 || response.Headers.Location is not { } location)
            return null;

        return Uri.TryCreate(requestUri, location, out var target) ? target : null;
    }

    /// <summary>
    ///     Picks the header for an outbound request: the entry the popup asked for, otherwise the
    ///     configured default, otherwise the first entry.
    /// </summary>
    private static string ResolveUserAgent(AppSettings settings, string? requestedId)
    {
        var entry = settings.UserAgents.FirstOrDefault(agent => agent.Id == requestedId)
                    ?? settings.UserAgents.FirstOrDefault(agent => agent.Id == settings.SelectedUserAgentId)
                    ?? settings.UserAgents.FirstOrDefault();

        return entry?.Value is { Length: > 0 } value ? value : "URLCheck Desktop Agent/1.0";
    }
}