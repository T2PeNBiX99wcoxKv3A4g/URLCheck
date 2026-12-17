using JetBrains.Annotations;
using PhotinoNetUtils.Data;
using PhotinoNetUtils.Messaging;
using URLCheck.Messaging;

namespace URLCheck.Services;

/// <summary>
///     Stores the URLs that were intercepted (clicked) in a local SQLite database through the shared
///     <see cref="SqliteDatabase" />: readers run on their own connections, writes are serialized per
///     file, and busy operations are retried.
/// </summary>
[PublicAPI]
[Singleton]
internal partial class HistoryService
{
    private const string CreateSchema =
        """
        CREATE TABLE IF NOT EXISTS History (
            Id INTEGER NOT NULL CONSTRAINT PK_History PRIMARY KEY AUTOINCREMENT,
            Url TEXT NOT NULL,
            Timestamp INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS IX_History_Timestamp ON History (Timestamp);
        """;

    private readonly SqliteDatabase _database;

    private HistoryService()
    {
        DatabasePath = Path.Combine(Constants.SettingsDirectory, "history.db");
        _database = new SqliteDatabase(DatabasePath);

        _database.WriteAsync(async (connection, transaction, token) =>
        {
            await using var command = connection.CreateCommand();
            command.Transaction = transaction;
            command.CommandText = CreateSchema;
            await command.ExecuteNonQueryAsync(token);
        }).GetAwaiter().GetResult()
            .OnFailure(ex => Log.Warning(ex, "Failed to initialize the history database"));

        NativeBridge.MessageReceived += HandleMessageAsync;
    }

    public string DatabasePath { get; }

    /// <summary>Records an intercepted URL. Fire-and-forget; failures are only logged.</summary>
    public void Record(string url)
    {
        if (string.IsNullOrWhiteSpace(url))
            return;

        _ = Task.Run(async () =>
        {
            var result = await _database.WriteAsync(async (connection, transaction, token) =>
            {
                await using var command = connection.CreateCommand();
                command.Transaction = transaction;
                command.CommandText = "INSERT INTO History (Url, Timestamp) VALUES ($url, $timestamp)";
                command.Parameters.AddWithValue("$url", url);
                command.Parameters.AddWithValue("$timestamp", DateTimeOffset.UtcNow.ToUnixTimeMilliseconds());
                await command.ExecuteNonQueryAsync(token);
            });

            result.OnFailure(ex => Log.Warning(ex, "Failed to record a history entry"));
            if (result.IsSuccess)
                NotifyChanged();
        });
    }

    private Task<NativeResponse?> HandleMessageAsync(NativeContext context) => context.Request.Type switch
    {
        "history.list" => ListAsync(context),
        "history.clear" => ClearAsync(context),
        _ => Task.FromResult<NativeResponse?>(null)
    };

    private async Task<NativeResponse?> ListAsync(NativeContext context) =>
        context.Reply("history.list.result", new HistoryListPayload(await DataEntriesAsync()));

    /// <summary>The newest entries, for the binary data route.</summary>
    public async Task<IReadOnlyList<HistoryItemPayload>> DataEntriesAsync(int limit = 500,
        CancellationToken cancellationToken = default)
    {
        var result = await _database.ReadAsync(async (connection, token) =>
        {
            await using var command = connection.CreateCommand();
            command.CommandText =
                "SELECT Id, Url, Timestamp FROM History ORDER BY Timestamp DESC LIMIT $limit";
            command.Parameters.AddWithValue("$limit", limit);

            var entries = new List<HistoryItemPayload>();
            await using var reader = await command.ExecuteReaderAsync(token);
            while (await reader.ReadAsync(token))
                entries.Add(new(reader.GetInt32(0), reader.GetString(1), reader.GetInt64(2)));

            return (IReadOnlyList<HistoryItemPayload>)entries;
        }, cancellationToken);

        return result.GetOrElse(ex =>
        {
            Log.Warning(ex, "Failed to read the history entries");
            return [];
        });
    }

    private async Task<NativeResponse?> ClearAsync(NativeContext context)
    {
        var result = await _database.WriteAsync(async (connection, transaction, token) =>
        {
            await using var command = connection.CreateCommand();
            command.Transaction = transaction;
            command.CommandText = "DELETE FROM History";
            await command.ExecuteNonQueryAsync(token);
        });

        if (!result.IsSuccess)
            return context.Fail("history.clear.result", result.Exception!.Message);

        NotifyChanged();
        return context.Reply("history.clear.result", new OkPayload());
    }

    /// <summary>Tells the open history view that the list changed; it re-reads the list itself.</summary>
    private static void NotifyChanged() => WindowManager.Instance.NotifyMainWindowPing("history.changed");
}
