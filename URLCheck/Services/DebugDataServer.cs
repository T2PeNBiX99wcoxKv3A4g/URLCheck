#if DEBUG
using System.Net;
using System.Net.Sockets;
using System.Text;
using Serilog;

namespace URLCheck.Services;

/// <summary>
///     A Debug build loads the page from the Vite dev server, so its data routes cannot come from the
///     app's scheme: the page would have to fetch a different origin. This listens on the port Vite
///     forwards <c>/data</c> to and answers the same routes over plain HTTP.
/// </summary>
/// <remarks>
///     It exists in a Debug build only. A release build carries no HTTP listener at all — the scheme
///     answers the very same routes. The request parsing is deliberately minimal: one request per
///     connection, no body, no keep-alive, which is all a dev server's proxy sends.
/// </remarks>
internal static class DebugDataServer
{
    /// <summary>The port <c>vite.config.ts</c> forwards <c>/data</c> to.</summary>
    private const int Port = 3001;

    /// <summary>Where the page finds the routes, as the bridge reports it.</summary>
    public const string BasePath = "/data";

    /// <summary>Starts the listener and returns the data base the page should use.</summary>
    public static string Start()
    {
        try
        {
            var listener = new TcpListener(IPAddress.Loopback, Port);
            listener.Start();
            _ = Task.Run(() => AcceptAsync(listener));
            Log.Information("Dev data routes on http://127.0.0.1:{Port}{Base}", Port, BasePath);
        }
        catch (SocketException ex)
        {
            Log.Warning(ex, "The dev data routes could not listen on port {Port}", Port);
        }

        return BasePath;
    }

    private static async Task AcceptAsync(TcpListener listener)
    {
        while (true)
        {
            TcpClient client;

            try
            {
                client = await listener.AcceptTcpClientAsync();
            }
            catch (Exception ex)
            {
                Log.Debug(ex, "The dev data listener stopped accepting");
                return;
            }

            _ = Task.Run(() => ServeAsync(client));
        }
    }

    private static async Task ServeAsync(TcpClient client)
    {
        using (client)
        {
            try
            {
                var stream = client.GetStream();
                var request = await ReadRequestLineAsync(stream);

                if (request is not { Length: > 0 })
                    return;

                // "GET /data/history HTTP/1.1"
                var parts = request.Split(' ');
                var path = parts.Length > 1 ? parts[1] : "";

                if (!path.StartsWith(BasePath, StringComparison.Ordinal))
                {
                    await WriteAsync(stream, 404, "Not Found", "", "Not Found"u8.ToArray());
                    return;
                }

                var answer = await DataRoutes.ReadAsync(path[BasePath.Length..].Trim('/'), CancellationToken.None);

                if (answer is not { } block)
                {
                    await WriteAsync(stream, 404, "Not Found", "", "Not Found"u8.ToArray());
                    return;
                }

                await WriteAsync(stream, 200, "OK",
                    $"Content-Type: {block.ContentType}\r\n" +
                    $"Cache-Control: no-store\r\n" +
                    $"{DataRoutes.TotalHeader}: {block.Total}\r\n",
                    block.Body);
            }
            catch (Exception ex)
            {
                Log.Debug(ex, "A dev data request failed");
            }
        }
    }

    /// <summary>Reads the request line, then throws the headers away.</summary>
    private static async Task<string?> ReadRequestLineAsync(NetworkStream stream)
    {
        var line = new StringBuilder();
        var buffer = new byte[1];
        string? request = null;

        // The whole head is read: a proxy may send a request line and then wait for it to be consumed.
        while (await stream.ReadAsync(buffer) is 1)
        {
            if (buffer[0] == '\n')
            {
                var text = line.ToString().TrimEnd('\r');
                line.Clear();

                if (text.Length == 0)
                    return request;

                request ??= text;
            }
            else
            {
                line.Append((char)buffer[0]);
            }
        }

        return request;
    }

    private static async Task WriteAsync(NetworkStream stream, int status, string reason, string headers,
                                         byte[] body)
    {
        var head = Encoding.ASCII.GetBytes(
            $"HTTP/1.1 {status} {reason}\r\n{headers}Content-Length: {body.Length}\r\n" +
            "Connection: close\r\n\r\n");

        await stream.WriteAsync(head);
        await stream.WriteAsync(body);
        await stream.FlushAsync();
    }
}
#endif
