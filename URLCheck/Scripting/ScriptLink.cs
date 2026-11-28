namespace URLCheck.Scripting;

/// <summary>
///     Reads the custom-scheme links the app registers. Today there is one form:
///     <c>checkurl://script?url=&lt;encoded http(s) url&gt;</c> installs that script.
/// </summary>
internal static class ScriptLink
{
    /// <summary>The script URL the link points at, or null when it is not a script link.</summary>
    public static string? Parse(string link)
    {
        if (!Uri.TryCreate(link, UriKind.Absolute, out var uri) ||
            uri.Scheme is not "checkurl" ||
            !string.Equals(uri.Host, "script", StringComparison.OrdinalIgnoreCase))
            return null;

        if (QueryValue(uri.Query, "url") is not { Length: > 0 } value)
            return null;

        return Uri.TryCreate(value, UriKind.Absolute, out var script) &&
               script.Scheme is "http" or "https"
            ? script.AbsoluteUri
            : null;
    }

    /// <summary>The decoded value of one query parameter, or null when the query does not carry it.</summary>
    private static string? QueryValue(string query, string key)
    {
        foreach (var pair in query.TrimStart('?').Split('&', StringSplitOptions.RemoveEmptyEntries))
        {
            var equals = pair.IndexOf('=');
            var name = equals < 0 ? pair : pair[..equals];

            if (name.Equals(key, StringComparison.OrdinalIgnoreCase))
                return equals < 0 ? "" : Uri.UnescapeDataString(pair[(equals + 1)..].Replace('+', ' '));
        }

        return null;
    }
}
