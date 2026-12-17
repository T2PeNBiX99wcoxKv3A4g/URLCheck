namespace URLCheck.Models;

/// <summary>
///     One ready-made filter list offered by the settings page. The list only names the file and its
///     download URL; installing it still downloads and parses it like a custom URL.
/// </summary>
internal sealed record FilterCatalogEntry(string Name, string Url, string DescriptionKey);
