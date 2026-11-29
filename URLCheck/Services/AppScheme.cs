using System.Reflection;
using System.Text;
using Microsoft.Extensions.FileProviders;
using Photino.NET;
using PhotinoNetUtils.Messaging;
using Serilog;

namespace URLCheck.Services;

/// <summary>
///     Answers the app's own scheme from managed code: the built interface as files, every call the
///     page makes as one request to <c>/rpc/…</c>, and the binary list blocks under <c>/data/…</c>.
/// </summary>
/// <remarks>
///     <para>
///         Photino hands the request to this class through <c>RegisterResourceHandler</c> and the answer
///         goes back through <c>PhotinoWindow.ReplyResource</c>, so there is no local server involved:
///         no port, no Unix socket, no HTTP client forwarding the calls to a second host.
///     </para>
///     <para>
///         Calls and data routes answer later, on a thread-pool thread, which keeps a slow handler off
///         the thread the browser asked on. Files on disk are handed over as a path and streamed by the
///         native layer; a file that only exists inside the assembly is read here.
///     </para>
///     <para>
///         Push events stay on the web-message channel: a scheme can only answer, it cannot call the page.
///     </para>
/// </remarks>
internal sealed class AppScheme
{
    /// <summary>The embedded folder the interface is published to, under <c>Resources/</c>.</summary>
    private const string EmbeddedRoot = "Resources/wwwroot";

    /// <summary>Content types the interface is built from; anything else is served as bytes.</summary>
    private static readonly Dictionary<string, string> ContentTypes = new(StringComparer.OrdinalIgnoreCase)
    {
        [".html"] = "text/html; charset=utf-8",
        [".js"] = "text/javascript; charset=utf-8",
        [".mjs"] = "text/javascript; charset=utf-8",
        [".css"] = "text/css; charset=utf-8",
        [".json"] = "application/json; charset=utf-8",
        [".map"] = "application/json; charset=utf-8",
        [".svg"] = "image/svg+xml",
        [".png"] = "image/png",
        [".jpg"] = "image/jpeg",
        [".jpeg"] = "image/jpeg",
        [".gif"] = "image/gif",
        [".webp"] = "image/webp",
        [".avif"] = "image/avif",
        [".ico"] = "image/x-icon",
        [".woff"] = "font/woff",
        [".woff2"] = "font/woff2",
        [".ttf"] = "font/ttf",
        [".otf"] = "font/otf",
        [".wasm"] = "application/wasm",
        [".txt"] = "text/plain; charset=utf-8"
    };

    private readonly IFileProvider _files;

    private AppScheme(IFileProvider files) => _files = files;

    /// <summary>
    ///     Builds the handler for one assembly. A folder under <paramref name="contentRoot" /> wins over
    ///     the copy embedded in the assembly, so a build can be overridden without rebuilding it.
    /// </summary>
    public static AppScheme Create(string? contentRoot = null, Assembly? assembly = null)
    {
        var providers = new List<IFileProvider>();

        if (contentRoot is { Length: > 0 })
        {
            // Only an existing override is used: creating the folder here would let an empty one hide
            // the embedded copy on the first run.
            var overridePath = Path.Combine(contentRoot, "wwwroot");

            if (Directory.Exists(overridePath))
                providers.Add(new PhysicalFileProvider(overridePath));
        }

        providers.Add(new ManifestEmbeddedFileProvider(
            assembly ?? typeof(AppScheme).Assembly, EmbeddedRoot));

        return new AppScheme(providers.Count == 1 ? providers[0] : new CompositeFileProvider(providers));
    }

    /// <summary>The handler to register with <see cref="PhotinoWindow.RegisterResourceHandler" />.</summary>
    public PhotinoResourceResponse? Handle(object sender, ulong requestId, string method, string url,
                                           string requestHeaders, ReadOnlyMemory<byte> body)
    {
        try
        {
            var uri = new Uri(url);
            var path = Uri.UnescapeDataString(uri.AbsolutePath);
            Log.Debug("scheme {Method} {PathAndQuery}", method, uri.PathAndQuery);

            if (path.Equals("/rpc", StringComparison.Ordinal) || path.StartsWith("/rpc/", StringComparison.Ordinal))
                return Call(sender as PhotinoWindow, requestId, method, body);

            if (path.StartsWith("/data/", StringComparison.Ordinal))
                return Data(requestId, method, path["/data/".Length..]);

            return File(path, method);
        }
        catch (Exception ex)
        {
            Log.Warning(ex, "Scheme request for {Url} failed", url);
            return Error(500, "Internal Server Error");
        }
    }

    /// <summary>
    ///     Starts the bridge on a worker thread and answers when it is done, so the page's thread is
    ///     free while a handler works.
    /// </summary>
    private static PhotinoResourceResponse? Call(PhotinoWindow? window, ulong requestId, string method,
                                                 ReadOnlyMemory<byte> body)
    {
        if (!string.Equals(method, "POST", StringComparison.OrdinalIgnoreCase))
            return Error(405, "Method Not Allowed");

        var request = body.IsEmpty ? "{}" : Encoding.UTF8.GetString(body.Span);

        _ = Task.Run(async () =>
        {
            try
            {
                var reply = await NativeBridge.HandleAndReplyAsync(window, request);

                Reply(requestId, new PhotinoResourceResponse
                {
                    Headers = "Content-Type: application/json; charset=utf-8\r\nCache-Control: no-store",
                    Body = new MemoryStream(Encoding.UTF8.GetBytes(reply ?? "null"))
                });
            }
            catch (Exception ex)
            {
                Log.Error(ex, "Scheme call failed");
                Reply(requestId, Error(500, "Internal Server Error"));
            }
        });

        // The answer is sent above; the browser waits for it on the request that was left open.
        return null;
    }

    /// <summary>One binary list block, built on a worker thread like a call.</summary>
    private static PhotinoResourceResponse? Data(ulong requestId, string method, string route)
    {
        if (!string.Equals(method, "GET", StringComparison.OrdinalIgnoreCase) &&
            !string.Equals(method, "HEAD", StringComparison.OrdinalIgnoreCase))
            return Error(405, "Method Not Allowed");

        var path = route.Trim('/');

        _ = Task.Run(async () =>
        {
            try
            {
                var answer = await DataRoutes.ReadAsync(path, CancellationToken.None);

                if (answer is not { } block)
                {
                    Reply(requestId, Error(404, "Not Found"));
                    return;
                }

                Reply(requestId, new PhotinoResourceResponse
                {
                    Headers = "Content-Type: " + block.ContentType +
                              "\r\nCache-Control: no-store" +
                              "\r\n" + DataRoutes.TotalHeader + ": " + block.Total,
                    Body = new MemoryStream(block.Body)
                });
            }
            catch (Exception ex)
            {
                Log.Warning(ex, "Scheme data request for {Path} failed", path);
                Reply(requestId, Error(500, "Internal Server Error"));
            }
        });

        return null;
    }

    /// <summary>One file from the embedded copy or the folder that overrides it.</summary>
    private PhotinoResourceResponse? File(string path, string method)
    {
        var relative = path.TrimStart('/');

        // Nothing outside the root, and nothing that climbs out of it.
        if (relative.Length == 0)
            relative = "index.html";

        if (relative.Contains("..", StringComparison.Ordinal) || Path.IsPathRooted(relative))
            return Error(400, "Bad Request");

        var file = _files.GetFileInfo(relative);

        if (!file.Exists || file.IsDirectory)
        {
            // The interface owns extension-less routes: they all load the page. A missing asset is a
            // real 404, because answering it with the page hides the mistake.
            if (Path.HasExtension(relative))
            {
                Log.Warning("Scheme file {Relative} not found", relative);
                return Error(404, "Not Found");
            }

            relative = "index.html";
            file = _files.GetFileInfo(relative);

            if (!file.Exists || file.IsDirectory)
            {
                Log.Warning("Scheme file {Relative} not found", relative);
                return Error(404, "Not Found");
            }
        }

        var contentType = ContentTypes.GetValueOrDefault(Path.GetExtension(relative), "application/octet-stream");

        // The bundler fingerprints everything under assets/, so those never change under one name.
        var cache = relative.StartsWith("assets/", StringComparison.OrdinalIgnoreCase)
            ? "public, max-age=31536000, immutable"
            : "no-cache";

        var headers = $"Content-Type: {contentType}\r\nCache-Control: {cache}\r\nContent-Length: {file.Length}";

        // A file on disk is streamed by the native layer, which is the only way it can skip this
        // process's heap; opening a stream here as well would read the whole file for nothing. A file
        // that only exists inside the assembly has to be read here, and a HEAD answer carries no body.
        var physical = file.PhysicalPath is { Length: > 0 } onDisk ? onDisk : null;
        var body = physical is null && !method.Equals("HEAD", StringComparison.OrdinalIgnoreCase)
            ? file.CreateReadStream()
            : null;

        return new PhotinoResourceResponse
        {
            Headers = headers,
            FilePath = physical,
            Body = body
        };
    }

    /// <summary>Sends an answer for a request that was left open, and never throws into the pool.</summary>
    private static void Reply(ulong requestId, PhotinoResourceResponse response)
    {
        try
        {
            PhotinoWindow.ReplyResource(requestId, response);
        }
        catch (Exception ex)
        {
            Log.Warning(ex, "Could not answer scheme request {Request}", requestId);
        }
    }

    private static PhotinoResourceResponse Error(int status, string reason) =>
        new()
        {
            StatusCode = status,
            Headers = "Content-Type: application/json; charset=utf-8\r\nCache-Control: no-store",
            Body = new MemoryStream(Encoding.UTF8.GetBytes($"{{\"ok\":false,\"error\":\"{reason}\"}}"))
        };
}
