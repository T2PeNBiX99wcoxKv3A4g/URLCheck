using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.Json.Serialization.Metadata;
using PhotinoNetUtils.Localization;
using PhotinoNetUtils.Messaging;
using PhotinoNetUtils.Services;
using PhotinoNetUtils.Updates;
using URLCheck.Filters;
using URLCheck.Forward;
using URLCheck.Models;
using URLCheck.Services;

namespace URLCheck.Messaging;

/// <summary>
///     Source-generated serializer context. The Release build is trimmed, which turns off
///     reflection-based serialization, so every shape that crosses the native bridge or lands on
///     disk must be registered here.
/// </summary>
[JsonSourceGenerationOptions(
    PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase,
    PropertyNameCaseInsensitive = true,
    NumberHandling = JsonNumberHandling.AllowReadingFromString,
    DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
    ReadCommentHandling = JsonCommentHandling.Skip,
    AllowTrailingCommas = true)]
[JsonSerializable(typeof(NativeRequest))]
[JsonSerializable(typeof(NativeResponse))]
[JsonSerializable(typeof(NativeEvent))]
[JsonSerializable(typeof(AppBootstrapPayload))]
[JsonSerializable(typeof(AppSettings))]
[JsonSerializable(typeof(SettingsPayload))]
[JsonSerializable(typeof(SettingsLimits))]
[JsonSerializable(typeof(PopupShowRequest))]
[JsonSerializable(typeof(PopupOpenRequest))]
[JsonSerializable(typeof(PopupResizeRequest))]
[JsonSerializable(typeof(ShareUrlRequest))]
[JsonSerializable(typeof(InspectRequest))]
[JsonSerializable(typeof(LocaleRequest))]
[JsonSerializable(typeof(OkPayload))]
[JsonSerializable(typeof(EventPullRequest))]
[JsonSerializable(typeof(AppEventPayload))]
[JsonSerializable(typeof(AutoRedirectRequest))]
[JsonSerializable(typeof(OpenUrlRequest))]
[JsonSerializable(typeof(ClipboardTextPayload))]
[JsonSerializable(typeof(BrowserOpenPayload))]
[JsonSerializable(typeof(RegisterPayload))]
[JsonSerializable(typeof(ProtocolStatusPayload))]
[JsonSerializable(typeof(BrowsersPayload))]
[JsonSerializable(typeof(AppInfoPayload))]
[JsonSerializable(typeof(UpdateCheckPayload))]
[JsonSerializable(typeof(UpdateAckPayload))]
[JsonSerializable(typeof(UpdateProgressPayload))]
[JsonSerializable(typeof(UpdateChangelogPayload))]
[JsonSerializable(typeof(StartupPayload))]
[JsonSerializable(typeof(WindowStatePayload))]
[JsonSerializable(typeof(WindowResizeRequest))]
[JsonSerializable(typeof(ScriptNameRequest))]
[JsonSerializable(typeof(ScriptEntryPayload))]
[JsonSerializable(typeof(ScriptListPayload))]
[JsonSerializable(typeof(ScriptContentPayload))]
[JsonSerializable(typeof(ScriptSaveRequest))]
[JsonSerializable(typeof(ScriptDownloadRequest))]
[JsonSerializable(typeof(ScriptRenameRequest))]
[JsonSerializable(typeof(ScriptTestRequest))]
[JsonSerializable(typeof(ScriptTestPayload))]
[JsonSerializable(typeof(ScriptResultPayload))]
[JsonSerializable(typeof(ScriptUpdateRequest))]
[JsonSerializable(typeof(ScriptUpdateEntryPayload))]
[JsonSerializable(typeof(List<ScriptUpdateEntryPayload>))]
[JsonSerializable(typeof(ScriptUpdatesPayload))]
[JsonSerializable(typeof(ScriptUpdateAllPayload))]
[JsonSerializable(typeof(ScriptLogPayload))]
[JsonSerializable(typeof(ScriptLogsPayload))]
[JsonSerializable(typeof(StartupRequest))]
[JsonSerializable(typeof(LocalePayload))]
[JsonSerializable(typeof(HistoryListPayload))]
[JsonSerializable(typeof(DataBasePayload))]
[JsonSerializable(typeof(InspectStatusPayload))]
[JsonSerializable(typeof(FilterListEntry))]
[JsonSerializable(typeof(List<FilterListEntry>))]
[JsonSerializable(typeof(FilterCatalogEntry))]
[JsonSerializable(typeof(List<FilterCatalogEntry>))]
[JsonSerializable(typeof(FilterAddRequest))]
[JsonSerializable(typeof(FilterIdRequest))]
[JsonSerializable(typeof(FilterToggleRequest))]
[JsonSerializable(typeof(FilterListPayload))]
[JsonSerializable(typeof(FilterRulesPayload))]
[JsonSerializable(typeof(RemoveParamRule))]
[JsonSerializable(typeof(List<RemoveParamRule>))]
[JsonSerializable(typeof(NavigatePayload))]
[JsonSerializable(typeof(PopupNavigatePayload))]
[JsonSerializable(typeof(SelectionShowPayload))]
[JsonSerializable(typeof(ForwardSendRequest))]
[JsonSerializable(typeof(ForwardSendPayload))]
[JsonSerializable(typeof(ForwardInfoPayload))]
[JsonSerializable(typeof(ForwardPairStartRequest))]
[JsonSerializable(typeof(ForwardPairRespondRequest))]
[JsonSerializable(typeof(ForwardRemoveRequest))]
[JsonSerializable(typeof(ForwardAddressRequest))]
[JsonSerializable(typeof(ForwardDiscoveredPayload))]
[JsonSerializable(typeof(ForwardPresencePayload))]
[JsonSerializable(typeof(ForwardPairStatePayload))]
[JsonSerializable(typeof(ForwardPairRequestPayload))]
[JsonSerializable(typeof(DeviceEntry))]
[JsonSerializable(typeof(List<DeviceEntry>))]
[JsonSerializable(typeof(DiscoverMessage))]
[JsonSerializable(typeof(AnnounceMessage))]
[JsonSerializable(typeof(PairRequestMessage))]
[JsonSerializable(typeof(PairChallengeMessage))]
[JsonSerializable(typeof(PairAcceptMessage))]
[JsonSerializable(typeof(PairRejectMessage))]
[JsonSerializable(typeof(ForwardHelloMessage))]
[JsonSerializable(typeof(ForwardReplyMessage))]
[JsonSerializable(typeof(ForwardDataMessage))]
[JsonSerializable(typeof(StatusMessage))]
[JsonSerializable(typeof(ForwardPayload))]
[JsonSerializable(typeof(Dictionary<string, string>))]
internal sealed partial class AppJsonContext : JsonSerializerContext
{
    /// <summary>Typed type info for a registered message, or throws when it was never registered.</summary>
    public static JsonTypeInfo<T> TypeInfo<T>() =>
        Default.GetTypeInfo(typeof(T)) as JsonTypeInfo<T> ??
        throw new InvalidOperationException($"JSON type '{typeof(T)}' is not registered in {nameof(AppJsonContext)}.");
}