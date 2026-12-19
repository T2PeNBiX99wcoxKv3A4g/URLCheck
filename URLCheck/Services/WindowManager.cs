using System.Drawing;
using System.Runtime.CompilerServices;
using System.Text.Json;
using JetBrains.Annotations;
using Photino.NET;
using PhotinoNetUtils;
using PhotinoNetUtils.Hosting;
using PhotinoNetUtils.Messaging;
using PhotinoNetUtils.Platform;
using PhotinoNetUtils.Services;
using URLCheck.Inspect;
using URLCheck.Messaging;
using URLCheck.Models;
using URLCheck.Platform;
using URLCheck.Scripting;

namespace URLCheck.Services;

/// <summary>
///     Owns the Photino windows: a hidden "host" window that keeps the message loop alive while the
///     app sits in the tray, and an on-demand borderless popup used to inspect a URL.
/// </summary>
[Singleton]
internal partial class WindowManager
{
    /// <summary>
    ///     Side of the floating button's square window, in physical pixels. It is a little larger than
    ///     the button itself so the button's shadow has room inside the window's round clip.
    /// </summary>
    private const int ButtonSize = 52;

    /// <summary>Offset from the pointer, so the button does not sit under the cursor.</summary>
    private const int ButtonOffset = 16;

    /// <summary>Slack around the button, so a press on its edge still counts as a click on it.</summary>
    private const int ButtonPressMargin = 8;

    /// <summary>Longer than any sane URL; a clipboard value this big is never one.</summary>
    private const int MaxUrlLength = 2048;

    /// <summary>
    ///     How much URL is still put in a window's start URL. The older native layer copied that URL
    ///     into a fixed 2048-byte buffer, and a longer one aborted the process; the current one has no
    ///     such limit, so this only keeps the address within what the page and the browser handle
    ///     comfortably. Anything longer travels as an event once the page is listening.
    /// </summary>
    private const int MaxStartUrlLength = 6000;

    /// <summary>
    ///     How many listed hosts a link may be followed through. Every hop has to be on the auto-redirect
    ///     list by itself; this is only a guard against a loop between two listed hosts.
    /// </summary>
    private const int MaxAutoRedirects = 10;

    /// <summary>
    ///     Per-app web view data folder. On Windows, Photino defaults to a WebView2 folder shared by
    ///     every Photino app, which breaks when another app holds it, so keep URLCheck's separate. It is
    ///     prepared once, before any window exists, so the browser can be warmed for the same folder.
    /// </summary>
    public static string WebViewDataPath { get; internal set; } = Path.Combine(Constants.DataDirectory, "webview");

    /// <summary>How often the pointer is checked while the button is visible.</summary>
    private static readonly TimeSpan PointerPollInterval = TimeSpan.FromMilliseconds(90);

    /// <summary>
    ///     How long the message loop is given to end after an exit request before the process is
    ///     forced down. Long enough for a slow close, short enough to never look stuck.
    /// </summary>
    private static readonly TimeSpan ExitTimeout = TimeSpan.FromSeconds(5);

    /// <summary>How long the interface is given to paint its first frame before the window is hidden.</summary>
    private static readonly TimeSpan FirstRenderDelay = TimeSpan.FromMilliseconds(750);

    /// <summary>How long a hidden start waits for the interface to report in before hiding anyway.</summary>
    private static readonly TimeSpan StartupHideTimeout = TimeSpan.FromSeconds(10);

    /// <summary>How long after showing the button its position is re-asserted, once everything settled.</summary>
    private static readonly TimeSpan PositionNudgeDelay = TimeSpan.FromMilliseconds(400);

    /// <summary>
    ///     How long the window may stay hidden before its page is dropped. A window that comes back
    ///     within it is exactly as fast as before; one left in the tray gives the page's memory back
    ///     after a minute instead of holding it all day.
    /// </summary>
    private static readonly TimeSpan SuspendDelay = TimeSpan.FromMinutes(1);

    private readonly Lock _gate = new();

    /// <summary>
    ///     The newest event of each type, held until the page reports in again. Only the payload is
    ///     kept, so nothing is serialized until the page is really able to receive it.
    /// </summary>
    private readonly Dictionary<string, PendingEvent> _pending = new();

    /// <summary>The same, for events that go out as a ping; their bodies are in <see cref="_latest" />.</summary>
    private readonly Dictionary<string, PendingEvent> _pendingPings = new();

    /// <summary>
    ///     The newest event of each type as it was pushed, so a page that only received a ping can
    ///     read the body back through <c>app.pull</c>. The payload is serialized only when pulled.
    /// </summary>
    private readonly Dictionary<string, object?> _latest = new();

    private readonly IClipboardWatcher _clipboard = PlatformServices.Clipboard;
    private readonly HistoryService _history = HistoryService.Instance;
    private readonly IWindowPlatform _platform = PlatformServices.Window;
    private readonly Timer _pointerTimer;
    private readonly SettingsService _settings = SettingsService.Instance;
    private bool _allowClose;

    /// <summary>Set by the first exit request, so a repeated one does not run the path again.</summary>
    private bool _exiting;

    /// <summary>Where the button was really placed, so a press on it is told apart from a press away.</summary>
    private Point? _buttonAt;

    private PhotinoWindow? _buttonWindow;

    /// <summary>Set while a hidden start is still waiting for the interface's first render.</summary>
    private bool _hideWhenRendered;

    private PhotinoWindow? _mainWindow;

    /// <summary>Whether the host window's interface has reported in; before that, messages crash.</summary>
    private bool _mainWindowReady;

    /// <summary>
    ///     Whether the host window is maximized, as this app last asked for it. Some compositors never
    ///     report the state back, so the toggle needs an answer of its own to alternate reliably.
    /// </summary>
    private bool _maximized;

    /// <summary>The popup's URL when it was too long to travel in the start URL; null once delivered.</summary>
    private string? _pendingPopupUrl;

    /// <summary>The button's URL when it did not fit in the start URL, or arrived before it was ready.</summary>
    private string? _pendingSelectionUrl;

    /// <summary>The tab the interface should open once it has reported in.</summary>
    private string? _pendingTab;

    /// <summary>Whether the popup's page is listening for <c>popup.navigate</c> yet.</summary>
    private volatile bool _popupReady;

    private PhotinoWindow? _popupWindow;

    /// <summary>Whether the button's page is listening for <c>selection.show</c> yet.</summary>
    private bool _selectionReady;

    /// <summary>
    ///     Drops the host window's page while it stays hidden, and brings it back before the window
    ///     appears; null until the window exists.
    /// </summary>
    private PageSuspension? _pageSuspension;

    private WebViewRecovery? _webViewRecovery;

    private WindowManager()
    {
        _clipboard.TextCopied += OnTextCopied;
        _pointerTimer = new(_ => PollPointer(), null, Timeout.Infinite, Timeout.Infinite);

        _settings.Changed += _ => ApplyClipboardWatching();
        NativeBridge.MessageReceived += HandleMessageAsync;
    }

    /// <summary>Address the windows load the interface from, set before the host window is created.</summary>
    public string AppUrl { get; set; } = "";

    /// <summary>The scheme the page is served from, for example <c>urlcheck</c>.</summary>
    public const string AppScheme = "urlcheck";

    /// <summary>
    ///     The local data plane the scheme forwards <c>/data</c> requests to. Set before any window
    ///     is created.
    /// </summary>
    public StaticServer? DataServer { get; set; }

    /// <summary>
    ///     One scheme server per window, so a bridge call is answered for the window that sent it
    ///     (closing and resizing apply to that window, not always the main one).
    /// </summary>
    private readonly ConditionalWeakTable<PhotinoWindow, SchemeServer> _schemes = new();

    /// <summary>Answers the page's requests; every window that loads the scheme needs this.</summary>
    private PhotinoResourceResponse? HandleResource(object sender, ulong requestId, string method, string url,
                                                    string headers, ReadOnlyMemory<byte> body)
    {
        // A null answer means "reply later", so it must not be turned into a 404 here.
        if (sender is PhotinoWindow window && DataServer is { } data)
            return _schemes.GetValue(window,
                    target => SchemeServer.Create(Constants.DataDirectory, typeof(Program).Assembly)
                        .Attach(target)
                        .ForwardData(data))
                .Handle(sender, requestId, method, url, headers, body);

        return new PhotinoResourceResponse
        {
            StatusCode = 404,
            Headers = "Content-Type: text/plain",
            Body = new MemoryStream("Not found"u8.ToArray())
        };
    }

    /// <summary>When true the host window is shown at startup instead of hiding to the tray.</summary>
    public bool ShowMainWindowOnStartup { get; set; }

    /// <summary>
    ///     Whether closing the host window hides it. Set once the tray reports whether it was really
    ///     created, so a missing tray can never leave the window hidden with no way back.
    /// </summary>
    public bool CloseToTray { get; set; }

    /// <summary>Path to the extracted <c>.ico</c> for the window icons, or null to keep the default.</summary>
    public string? IconPath { get; set; }

    /// <summary>Raised once the host window's native handle exists (message loop is about to start).</summary>
    public event Action? MainWindowCreated;

    /// <summary>Handles the <c>popup.*</c> and <c>window.*</c> messages.</summary>
    private async Task<NativeResponse?> HandleMessageAsync(NativeContext context)
    {
        switch (context.Request.Type)
        {
            case "popup.show":
            {
                var payload = context.Payload<PopupShowRequest>();
                if (string.IsNullOrWhiteSpace(payload?.Url))
                    return context.Fail("popup.show.result", "error.missingUrl");

                await ShowPopupAsync(payload.Url);
                return context.Reply("popup.show.result", new OkPayload());
            }

            case "popup.open":
            {
                var payload = context.Payload<PopupOpenRequest>();
                if (string.IsNullOrWhiteSpace(payload?.Url))
                    return context.Fail("popup.open.result", "error.missingUrl");

                var settings = _settings.Current;
                var browser = ResolveBrowser(settings, payload.BrowserId);
                if (browser is null)
                    return context.Fail("popup.open.result", "error.noBrowser");

                // Track usage so the most-used browser becomes the default entry.
                browser.UseCount++;
                await _settings.SaveSilentlyAsync(settings);

                BrowserService.Launch(browser, payload.Url, payload.Private);
                return context.Reply("popup.open.result", new BrowserOpenPayload(true, browser.Name));
            }

            case "popup.close":
                CloseWindow(context.Window ?? _popupWindow);
                return null;

            case "share.url":
            {
#if WINDOWS
                var share = context.Payload<ShareUrlRequest>();
                if (string.IsNullOrWhiteSpace(share?.Url))
                    return context.Fail("share.url.result", "error.missing_url");

                if (!OperatingSystem.IsWindowsVersionAtLeast(10, 0, 10240))
                    return context.Fail("share.url.result", "error.unsupported");

                if ((context.Window ?? _popupWindow ?? _mainWindow) is not { } shareWindow)
                    return context.Fail("share.url.result", "error.unsupported");

                try
                {
                    WindowsShare.Show(shareWindow.WindowHandle, share.Url, share.Title);
                }
                catch (Exception exception)
                {
                    Log.Warning(exception, "Failed to open the Windows share sheet");
                    return context.Fail("share.url.result", "error.share_failed");
                }

                return context.Reply("share.url.result", new OkPayload());
#else
                return context.Fail("share.url.result", "error.unsupported");
#endif
            }

            case "selection.hide":
                HideSelectionButton();
                return null;

            case "app.ready":
                lock (_gate)
                    _mainWindowReady = true;
                FlushPending();

                if (_pendingTab is { } pending)
                {
                    _pendingTab = null;
                    TrySend(_mainWindow, NativeBridge.SerializeEvent("app.navigate", new NavigatePayload(pending)));
                }

                HideWhenRendered();
                return null;

            case "popup.ready":
                lock (_gate)
                    _popupReady = true;
                FlushPendingPopupUrl(context.Window);
                return null;

            case "selection.ready":
                _selectionReady = true;
                FlushPendingSelectionUrl(context.Window);
                return null;

            case "clipboard.read":
                return context.Reply("clipboard.read.result", new ClipboardTextPayload(_clipboard.ReadText()));

            case "popup.resize":
            {
                var height = context.Payload<PopupResizeRequest>()?.Height ?? 0;
                if (height > 0)
                    Invoke(context.Window ?? _popupWindow, window => _platform.Resize(window, window.Width, height));

                return null;
            }

            case "window.minimize":
                Invoke(context.Window ?? _mainWindow, window => window.SetMinimized(true));
                return null;

            case "window.toggleMaximize":
                Invoke(context.Window ?? _mainWindow, ToggleMaximize);
                return null;

            case "window.close":
                CloseWindow(context.Window ?? _mainWindow);
                return null;

            case "window.drag":
                Invoke(context.Window ?? _mainWindow, BeginWindowDrag);
                return null;

            case "window.resize":
            {
                var direction = context.Payload<WindowResizeRequest>()?.Direction ?? "";
                Invoke(context.Window ?? _mainWindow, window => BeginWindowResize(window, direction));

                return null;
            }

            case "app.pull":
                return Pull(context);

            case "system.openUrl":
                return OpenSystemUrl(context);

            default:
                return null;
        }
    }

    public void CreateMainWindow()
    {
        var window = new PhotinoWindow()
            // The native layer logs every property and every message it handles. That is useful while
            // debugging and floods the log with payloads otherwise.
            .SetLogVerbosity(Constants.IsDebugMode ? 3 : 0)
            .SetTitle(Constants.WindowTitle)
            .SetTemporaryFilesPath(WebViewDataPath)
            .SetUseOsDefaultSize(false)
            .SetSize(new(1024, 720))
            .SetMinSize(720, 480)
            // Windows creates a hidden start unshown below; the other platforms keep the native
            // minimized startup until their first render.
            .SetMinimized(!ShowMainWindowOnStartup && !OperatingSystem.IsWindows())
            .ApplyAppPolicy(AppUrl)
            .RegisterWebMessageReceivedHandler((sender, message) =>
                _ = NativeBridge.HandleMessageAsync(sender as PhotinoWindow, message))
            // The maximize state is reported back when the window manager changes it, not only when
            // this app asks, so the interface's button always matches the window.
            .RegisterMaximizedHandler((_, _) => NotifyWindowState(_maximized = true))
            .RegisterRestoredHandler((_, _) => NotifyWindowState(_maximized = false))
            // Everything the page asks for arrives through the app's own scheme.
            .RegisterResourceHandler(AppScheme, HandleResource)
            .RegisterWindowClosingHandler((_, _) =>
            {
                // Stay resident: closing the host window hides it instead of shutting down.
                if (_allowClose || !CloseToTray)
                {
                    Log.Information("Main window closing (allowed)");
                    return false;
                }

                Log.Information("Main window closing -> hiding to the tray");
                HideMainWindow();
                return true;
            });

        ApplyIcon(window);
        _platform.ConfigureMainWindow(window);

        _webViewRecovery = WebViewRecovery.Attach(window, AppUrl);
        window.Load(AppUrl);
        _mainWindow = window;

        // A hidden window's page is most of what the app holds in memory, so it is dropped once the
        // window stayed out of sight long enough. The service also brings it back before the window
        // appears, and tells us to hold pushes until the interface reports in again.
        _pageSuspension = new PageSuspension(window, SuspendDelay);
        _pageSuspension.Suspended += () =>
        {
            lock (_gate)
                _mainWindowReady = false;
        };
        _pageSuspension.Resumed += AskInterfaceToReportIn;

        window.RegisterWindowCreatedHandler((_, _) =>
        {
            _platform.OnMainWindowCreated(window);

            ApplyClipboardWatching();

            // Photino drops a Start Menu shortcut for the toast registration and never revisits it,
            // so a build that moved would keep one pointing at the old copy.
            if (OperatingSystem.IsWindows())
                StartMenuShortcut.Refresh(Constants.WindowTitle);

            // Starting hidden creates the native window without showing it, so nothing flashes on
            // startup. The window stays unshown until the interface has rendered, then the tray hide
            // path runs like any other close to tray.
            if (ShowMainWindowOnStartup)
            {
                MainWindowCreated?.Invoke();
                return;
            }

            _hideWhenRendered = true;
            Log.Information("Starting hidden; the window stays unshown until its interface has rendered");

            // The interface is expected to report in; this makes sure the window still ends up hidden
            // when it cannot (a broken bundle, for instance) instead of sitting in the taskbar.
            _ = Task.Delay(StartupHideTimeout).ContinueWith(_ => HideWhenRendered());
            MainWindowCreated?.Invoke();
        });
    }

    /// <summary>Starts the message loop; blocks until the host window is closed for real.</summary>
    public void Run()
    {
        // The popup and the selection button are Photino windows too, and they are never closed —
        // one is hidden, the other destroyed with its parent — so "the last window closed" never
        // comes. The host window is the application; when it goes, the loop ends with it.
        PhotinoApplication.Current.ShutdownMode = PhotinoShutdownMode.OnMainWindowClose;

        if (_mainWindow is { } window)
        {
            // On Windows a hidden start must create the window without showing it first: the normal
            // startup show() displays the window before applying a minimized state, which showed the
            // main window at launch before it hid to the tray. Linux needs the window realized so its
            // transparency can be applied, so it keeps the native minimized startup there.
            if (!ShowMainWindowOnStartup && OperatingSystem.IsWindows())
                window.Initialize();

            window.WaitForClose();
        }
    }

    /// <summary>
    ///     Records that the platform could not deliver a borderless popup, so the setting stops claiming
    ///     something the window does not actually do.
    /// </summary>
    private void RecordBorderlessFallback()
    {
        if (_settings.Current is not { BorderlessPopup: true } current)
            return;

        current.BorderlessPopup = false;
        _ = _settings.SaveAsync(current);
    }

    /// <summary>Runs an action on the UI thread, once the message loop is running.</summary>
    public void RunOnMainWindow(Action action) => Invoke(_mainWindow, _ => action());

    /// <summary>
    ///     Hides the main window the way the close button does, but only once the interface has really
    ///     rendered. Hiding it any earlier — while the web view is still starting up — leaves that view
    ///     blank for good, so a hidden start keeps the window unshown until then.
    /// </summary>
    private void HideWhenRendered()
    {
        if (!_hideWhenRendered)
            return;

        _hideWhenRendered = false;
        Log.Information("The interface has rendered; hiding the main window to the tray");

        _ = Task.Delay(FirstRenderDelay).ContinueWith(_ => HideMainWindow());
    }

    /// <summary>Starts or stops clipboard watching so it always matches the setting.</summary>
    private void ApplyClipboardWatching() => RunOnMainWindow(() =>
    {
        if (_settings.Current?.ShowUrlButton ?? false)
        {
            _clipboard.Start();
            return;
        }

        _clipboard.Stop();
        HideSelectionButton();
    });

    /// <summary>Shows the floating button when a copied text is a lone http(s) URL.</summary>
    private void OnTextCopied(string text)
    {
        if ((_settings.Current?.ShowUrlButton ?? false) is false)
            return;

        if (UrlFromText(text) is not { } url)
        {
            Log.Debug("Copied text is not a URL; hiding the button");
            HideSelectionButton();
            return;
        }

        ShowSelectionButton(url);
    }

    /// <summary>The trimmed clipboard text when it is a lone http(s) URL; anything else is not a link.</summary>
    private static string? UrlFromText(string text)
    {
        var value = text.Trim().Trim('<', '>', '"', '\'');
        if (value.Length is 0 or > MaxUrlLength)
            return null;

        return Uri.TryCreate(value, UriKind.Absolute, out var uri) && uri.Scheme is "http" or "https"
            ? uri.ToString()
            : null;
    }

    private void ShowSelectionButton(string url)
    {
        RunOnMainWindow(() =>
        {
            // Wayland hides the global pointer, so the compositor places the window instead.
            _platform.TryGetCursorPosition(out var cursorX, out var cursorY);
            var x = cursorX + ButtonOffset;
            var y = cursorY + ButtonOffset;

            // The first show loads the page with the URL in its fragment; later shows reuse the
            // already loaded page and push the new URL through an event.
            var created = _buttonWindow is null;
            if (EnsureButtonWindow(url, x, y) is not { } button)
                return;

            // A fresh window carries the URL in its fragment, or collects it from the pending field
            // once the page reports ready. A reused one gets the event, or replaces the pending URL.
            if (!created && _selectionReady)
                TrySend(button, NativeBridge.SerializeEvent("selection.show", new SelectionShowPayload(url)));
            else if (!created)
                _pendingSelectionUrl = url;

            _buttonAt = _platform.ShowSelectionButton(button, x, y, ButtonSize, ButtonOffset);

            // Wayland hides the pointer from clients, so the compositor is the only one that can put
            // the button next to it.
            if (OperatingSystem.IsLinux())
                LinuxOverlay.MoveToCursor(Constants.SelectionButtonTitle, ButtonOffset);

            // Placing it again shortly after gives anything that resized or moved the window while it
            // was coming back — a window manager, say — a chance to settle, so the button still ends
            // up the right size under the pointer.
            _ = Task.Delay(PositionNudgeDelay).ContinueWith(_ => ReassertButtonPosition(button, x, y));

            _pointerTimer.Change(PointerPollInterval, PointerPollInterval);
        });
    }

    /// <summary>Re-places the button, unless it has been dismissed in the meantime.</summary>
    private void ReassertButtonPosition(PhotinoWindow button, int x, int y)
    {
        if (_buttonAt is null || !ReferenceEquals(_buttonWindow, button))
            return;

        RunOnMainWindow(() =>
        {
            if (_buttonAt is not null && ReferenceEquals(_buttonWindow, button))
                _platform.ShowSelectionButton(button, x, y, ButtonSize, ButtonOffset);
        });
    }

    /// <summary>
    ///     Hides the button as soon as a mouse button goes down away from it, which is what clicking any
    ///     other window looks like from here. The button itself acts on mouse-down, so its own click is
    ///     never lost to this.
    /// </summary>
    private void PollPointer()
    {
        if (!_platform.PointerButtonPressed())
            return;

        // Without a pointer position (Wayland) any press counts, since the button cannot be located.
        if (_buttonAt is { } at &&
            _platform.TryGetCursorPosition(out var x, out var y) &&
            x >= at.X - ButtonPressMargin && x <= at.X + ButtonSize + ButtonPressMargin &&
            y >= at.Y - ButtonPressMargin && y <= at.Y + ButtonSize + ButtonPressMargin)
            return;

        Log.Debug("Mouse pressed away from the button; hiding it");
        HideSelectionButton();
    }

    private void HideSelectionButton()
    {
        _pointerTimer.Change(Timeout.Infinite, Timeout.Infinite);

        var button = _buttonWindow;
        if (button is null)
            return;

        _buttonAt = null;
        RunOnMainWindow(() => _platform.Hide(button));
    }

    /// <summary>
    ///     Builds the button window on first use, already at the place it belongs. It is created hidden
    ///     and then reused, so copying a URL does not pay for a fresh WebView every time. The URL
    ///     travels in the fragment because the page is not listening for events yet while it loads.
    /// </summary>
    private PhotinoWindow? EnsureButtonWindow(string url, int x, int y)
    {
        if (_buttonWindow is { } current)
        {
            // Normally the button is only hidden and can be reused. If something destroyed it anyway,
            // handing back the stale reference is exactly what makes the button never appear again, so
            // rebuild it instead.
            if (_platform.IsAlive(current))
                return current;

            Log.Warning("The selection button window is gone; recreating it");
            _buttonWindow = null;
        }

        return Try.Run<PhotinoWindow?>(() =>
        {
            var button = _platform.CreateSelectionButtonWindow(_mainWindow)
                .SetLogVerbosity(Constants.IsDebugMode ? 3 : 0)
                .SetTitle(Constants.SelectionButtonTitle)
                .SetTemporaryFilesPath(WebViewDataPath)
                .ApplyAppPolicy(AppUrl)
                .SetUseOsDefaultSize(false)
                .SetUseOsDefaultLocation(false)
                .SetLocation(new(x, y))
                .SetSize(new(ButtonSize, ButtonSize))
                .SetMinSize(ButtonSize, ButtonSize)
                .SetMaxSize(ButtonSize, ButtonSize)
                .SetChromeless(true)
                .SetTransparent(true)
                .SetTopMost(true)
                // Registering for notifications would drop a Start Menu shortcut named after the button.
                .SetNotificationsEnabled(false)
                // The button is only ever hidden, never closed. An OS-initiated close — the taskbar's
                // close button, for instance — would destroy the native window while this reference
                // lives on, and the button would then never appear again.
                .RegisterWindowClosingHandler((_, _) => true)
                .RegisterResourceHandler(AppScheme, HandleResource)
                .RegisterWebMessageReceivedHandler((sender, message) =>
                    _ = NativeBridge.HandleMessageAsync(sender as PhotinoWindow, message));

            // The window exists from here on, which is when the platform can still shape it.
            button.RegisterWindowCreatedHandler((_, _) =>
            {
                _platform.ConfigureSelectionButtonWindow(button);
                _platform.Hide(button);
            });

            // Same fixed-buffer limit as the popup: the URL travels in the fragment only when it fits.
            var startUrl = $"{AppUrl}#selection";
            _selectionReady = false;
            _pendingSelectionUrl = FitsInStartUrl(startUrl, url) ? null : url;
            if (_pendingSelectionUrl is null)
                startUrl += $"?url={Uri.EscapeDataString(url)}";

            ApplyIcon(button);
            button.Load(startUrl);
            button.WaitForClose();

            _buttonWindow = button;
            return button;
        }).GetOrElse(ex =>
        {
            Log.Warning(ex, "Failed to create the selection button window");
            return null;
        });
    }

    [PublicAPI]
    public void HideMainWindow()
    {
        Log.Information("Hiding the main window");
        Invoke(_mainWindow, _platform.Hide);
        _pageSuspension?.Hidden();

        // A window nobody can see is the best moment to hand the heap back. The web view has its own
        // process, so this only trims what the host itself hoards after the window stays hidden.
        AppMemory.TrimWhenIdle();
    }

    public void ShowMainWindow(string? tab = null)
    {
        Log.Information("Showing the main window");
        AppMemory.KeepActive();

        // A link or tray action that asks for the window wins over a hidden start.
        _hideWhenRendered = false;

        Invoke(_mainWindow, window =>
        {
            // The page starts loading before the window appears, so it is already there when it does.
            _pageSuspension?.Shown();
            _platform.Show(window);
        });

        if (tab is { Length: > 0 })
            Navigate(tab);
    }

    /// <summary>
    ///     Asks the interface to switch tabs. Before the page has reported in the request waits: a
    ///     message sent to a web view that is still loading aborts the process.
    /// </summary>
    private void Navigate(string tab)
    {
        if (!_mainWindowReady)
        {
            _pendingTab = tab;
            return;
        }

        TrySend(_mainWindow, NativeBridge.SerializeEvent("app.navigate", new NavigatePayload(tab)));
    }

    /// <summary>
    ///     Opens the popup for a URL, first following its redirects when its host is on the auto-redirect
    ///     list. The history then records the destination instead of the short link.
    /// </summary>
    public async Task ShowPopupAsync(string url)
    {
        if (string.IsNullOrWhiteSpace(url))
            return;

        // The scripts only see the URL the popup will really open: after the redirects are followed.
        var resolved = await ResolveAutoRedirectAsync(url);
        var outcome = await ScriptEngine.Instance.ProcessAsync(resolved, AppIdentity.Version);

        ShowPopup(outcome.Url, outcome.Error);
    }

    /// <summary>Asks the user for script files; empty when they cancel or there is no window yet.</summary>
    public Task<string[]> PickFilesAsync() =>
        _mainWindow is { } window
            ? window.ShowOpenFileAsync("Choose a script", null, true, [
                ("Lua script", new[]
                {
                    "lua"
                })
            ])
            : Task.FromResult(Array.Empty<string>());

    /// <summary>
    ///     Follows a short link through its redirects. Each hop is only followed when its own host is
    ///     also on the list, so a chain cannot drag the app somewhere unexpected.
    /// </summary>
    private async Task<string> ResolveAutoRedirectAsync(string url)
    {
        var settings = _settings.Current;
        var current = url;

        for (var hop = 0; hop < MaxAutoRedirects; hop++)
        {
            if (!Uri.TryCreate(current, UriKind.Absolute, out var uri) ||
                uri.Scheme is not ("http" or "https") ||
                !settings.ShouldAutoRedirect(uri))
                break;

            var attempt = await Try.Run(() => InspectService.Instance.ResolveRedirectAsync(current));
            if (attempt.Exception is { } exception)
            {
                Log.Warning(exception, "Failed to follow {Url} through its redirect", current);
                break;
            }

            if (attempt.Value is not { } next)
                break;

            Log.Information("Auto-redirected {From} to {To}", current, next);
            current = next;
        }

        return current;
    }

    /// <summary>Opens a popup for <paramref name="url" />, or navigates the existing popup to it.</summary>
    public void ShowPopup(string url, string? scriptError = null)
    {
        if (string.IsNullOrWhiteSpace(url))
            return;

        // The popup replaces the button, so the button never lingers on top of it.
        HideSelectionButton();

        // History keeps the URL that was clicked, not whatever the popup later edits it into.
        _history.Record(url);

        _mainWindow?.Invoke(() =>
        {
            var existing = _popupWindow;
            if (existing is not null)
            {
                if (!_popupReady)
                {
                    // Still loading: it collects the URL when it reports ready.
                    _pendingPopupUrl = url;
                    _platform.Show(existing);
                    _platform.KeepOnTop(existing);
                    return;
                }

                if (Try.Run(() =>
                    {
                        existing.SendWebMessage(NativeBridge.SerializeEvent("popup.navigate",
                            new PopupNavigatePayload(url, scriptError)));
                        _platform.Show(existing);
                        _platform.KeepOnTop(existing);
                    }))
                    return;

                _popupWindow = null;
            }

            // Top-level on Win32, a transient child of the host on GTK (see CreatePopupWindow).
            var popup = _platform.CreatePopupWindow(_mainWindow)
                .SetLogVerbosity(Constants.IsDebugMode ? 3 : 0)
                .SetTitle(Constants.PopupTitle)
                .SetTemporaryFilesPath(WebViewDataPath)
                .ApplyAppPolicy(AppUrl)
                .RegisterResourceHandler(AppScheme, HandleResource)
                .RegisterWebMessageReceivedHandler((sender, message) =>
                    _ = NativeBridge.HandleMessageAsync(sender as PhotinoWindow, message))
                .RegisterWindowClosingHandler((_, _) =>
                {
                    _popupWindow = null;
                    _popupReady = false;
                    _pendingPopupUrl = null;
                    return false;
                });

            var requested = _settings.Current?.BorderlessPopup ?? true;
            var borderless = _platform.ConfigurePopup(popup, requested);
            if (borderless != requested)
                RecordBorderlessFallback();

            // The window only exists from here on, which is when a platform can still shape it.
            popup.RegisterWindowCreatedHandler((_, _) =>
            {
                Log.Information("Popup window created");
                _platform.OnPopupCreated(popup, borderless);
            });

            var stripTracking = _settings.Current?.AutoStripTrackingParams ?? true;

            // Keep the start URL short enough for Photino's fixed buffer; a long one travels as an event.
            var startUrl = $"{AppUrl}#popup?borderless={(borderless ? 1 : 0)}&strip={(stripTracking ? 1 : 0)}";
            _popupReady = false;
            _pendingPopupUrl = FitsInStartUrl(startUrl, url) ? null : url;
            if (_pendingPopupUrl is null)
                startUrl += $"&url={Uri.EscapeDataString(url)}";

            // The popup says so when a script could not handle the URL, instead of silently showing
            // the URL the script meant to change.
            if (scriptError is { Length: > 0 })
                startUrl +=
                    $"&scriptError={Uri.EscapeDataString(scriptError.Length > 300 ? scriptError[..300] : scriptError)}";

            ApplyIcon(popup);
            popup.Load(startUrl);
            _popupWindow = popup;

            Try.Run(() =>
            {
                popup.WaitForClose();

                _platform.KeepOnTop(popup);
                _platform.RoundCorners(popup);

                // The native show/center runs after the created callback and clears the style,
                // so re-assert it once the window has settled.
                _ = Task.Delay(700).ContinueWith(_ => ReassertTopMost(popup));
            }).OnFailure(ex =>
            {
                Log.Warning(ex, "Failed to create popup");
                _popupWindow = null;
                _popupReady = false;
                _pendingPopupUrl = null;
            });

            Log.Information("Popup message loop returned");
        });
    }

    [PublicAPI]
    public void CloseWindow(PhotinoWindow? window)
    {
        if (window is null)
            return;

        if (ReferenceEquals(window, _popupWindow))
            _popupWindow = null;

        Invoke(window, target =>
            Try.Run(target.Close).OnFailure(ex => Log.Warning(ex, "Failed to close window")));
    }

    /// <summary>Pushes an event to every window that has reported in.</summary>
    /// <remarks>
    ///     A web view that is still loading aborts the process when it is sent to, and a page that
    ///     has not reported in loads its own state when it mounts, so nothing is lost by waiting.
    /// </remarks>
    [PublicAPI]
    public void BroadcastEvent(string type, object? data) => BroadcastEventIfReady(type, data);

    /// <summary>Sends an event to the host window only; views that live there are the only listeners.</summary>
    /// <remarks>
    ///     This keeps the body: the shared bridge and the update service read it straight from the
    ///     message (window state, update progress), so those events cannot become a ping.
    /// </remarks>
    public void NotifyMainWindow(string type, object? data)
    {
        // Sending to a web view that is still loading aborts the process, so the newest event of each
        // type waits until the page reports in again; a page that mounts loads its own state anyway.
        bool ready;

        lock (_gate)
        {
            ready = _mainWindowReady;
            if (!ready)
                _pending[type] = new(type, data);
        }

        if (!ready)
            return;

        if (SerializeEvent(type, data) is { } message)
            TrySend(_mainWindow, message);
    }

    /// <summary>
    ///     Pushes a change as a bare ping: the page receives the event type and reads the newest body
    ///     back with <c>app.pull</c>, so the same data is never sent twice.
    /// </summary>
    public void NotifyMainWindowPing(string type, object? data = null)
    {
        bool ready;

        lock (_gate)
        {
            _latest[type] = data;
            ready = _mainWindowReady;

            if (!ready)
                _pendingPings[type] = new(type, data);
        }

        if (ready && Push(type, data) is { } message)
            TrySend(_mainWindow, message);
    }

    /// <summary>
    ///     Pushes a change to every window that has reported in. Like <see cref="NotifyMainWindowPing" />,
    ///     a release build only sends the type; a debug build, whose page is served by Vite, still gets
    ///     the body with it.
    /// </summary>
    public void BroadcastEventIfReady(string type, object? data = null)
    {
        bool ready;
        bool popupReady;

        lock (_gate)
        {
            _latest[type] = data;
            ready = _mainWindowReady;
            popupReady = _popupReady;

            if (!ready)
                _pendingPings[type] = new(type, data);
        }

        if (!ready && !popupReady)
            return;

        if (Push(type, data) is not { } message)
            return;

        if (ready)
            TrySend(_mainWindow, message);

        if (popupReady)
            TrySend(_popupWindow, message);
    }

    /// <summary>
    ///     What the web view receives for a pushed event: the whole event in a debug build, which has
    ///     no scheme of its own to read the body from, and a bare ping in release, where the page asks
    ///     for the body instead. The release build never serializes the payload to push a ping.
    /// </summary>
    private static string? Push(string type, object? data) =>
#if DEBUG
        SerializeEvent(type, data);
#else
        SerializeEvent(type, null);
#endif

    /// <summary>Serializes one unsolicited event, turning a payload failure into a logged warning.</summary>
    private static string? SerializeEvent(string type, object? data)
    {
        var result = Try.Run(() => NativeBridge.SerializeEvent(type, data));

        if (result.Exception is { } exception)
            Constants.Logger.Warning(exception, "Could not serialize event {Type}", type);

        return result.GetOrNull();
    }

    /// <summary>
    ///     Answers a ping with the newest body pushed for that type. A release build sends only the
    ///     type, so this is how the page learns what changed.
    /// </summary>
    private NativeResponse? Pull(NativeContext context)
    {
        if (context.Payload<EventPullRequest>()?.Type is not { Length: > 0 } type)
            return context.Fail("app.pull.result", "error.unknown");

        object? data;

        lock (_gate)
            _latest.TryGetValue(type, out data);

        JsonElement? payload = null;

        if (data is not null)
        {
            var result = Try.Run(() =>
                JsonSerializer.SerializeToElement(data, AppJsonContext.Default.GetTypeInfo(data.GetType())!));

            if (result.TryGet(out var element))
                payload = element;
            else if (result.Exception is { } exception)
                Constants.Logger.Warning(exception, "Could not serialize the pulled body of {Type}", type);
        }

        return context.Reply("app.pull.result", new AppEventPayload(type, payload));
    }

    /// <summary>
    ///     Opens a link the interface owns (the release page, a changelog link) with the system's
    ///     handler. That is the user's own browser unless they made this app the default handler, in
    ///     which case the URL comes back as a forwarded link and opens the inspection popup.
    /// </summary>
    private NativeResponse? OpenSystemUrl(NativeContext context)
    {
        if (context.Payload<OpenUrlRequest>()?.Url is not { Length: > 0 } url ||
            !Uri.TryCreate(url, UriKind.Absolute, out var uri) ||
            uri.Scheme is not ("http" or "https"))
            return context.Fail("system.openUrl.result", "error.missing_url");

        var started = Try.Run(() => SystemLauncher.Open(uri.AbsoluteUri));
        if (started.Exception is { } exception)
        {
            Log.Warning(exception, "Failed to open {Url} with the system handler", uri);
            return context.Fail("system.openUrl.result", "error.open_failed");
        }

        return context.Reply("system.openUrl.result", new OkPayload());
    }

    public void Exit()
    {
        lock (_gate)
        {
            if (_exiting)
                return;

            _exiting = true;
        }

        _allowClose = true;
        _pageSuspension?.Dispose();
        _webViewRecovery?.Dispose();
        _clipboard.Stop();

        // The icon goes first, so the tray never shows an application that is already leaving.
        PhotinoTray.Hide();
        CloseWindow(_mainWindow);

        // Closing the host window ends the loop, but a toolkit that fails to report that back
        // would leave the process resident with nothing to show. Nothing else may keep it alive.
        _ = Task.Delay(ExitTimeout).ContinueWith(_ => ForceExit());
    }

    /// <summary>Ends the process when the exit request did not end the message loop by itself.</summary>
    private void ForceExit()
    {
        Log.Warning("The message loop did not end after the exit request; forcing the process down");
        Try.Run(Logging.Shutdown).OnFailure(ex => Log.Debug(ex, "Could not flush the log"));

        Environment.Exit(0);
    }

    /// <summary>Reloads the main UI from the tray's recovery action.</summary>
    public void ReloadWebView() => _webViewRecovery?.Reload();

    /// <summary>Gives the window the app icon, when one was extracted.</summary>
    private void ApplyIcon(PhotinoWindow window)
    {
        if (IconPath is { Length: > 0 })
            window.SetIconFile(IconPath);
    }

    private static BrowserEntry? ResolveBrowser(AppSettings current, string? browserId) =>
        current.Browsers.Count == 0
            ? null
            : current.Browsers.FirstOrDefault(browser => browser.Id == browserId) ?? current.Browsers[0];

    private static void Invoke(PhotinoWindow? window, Action<PhotinoWindow> action)
    {
        window?.Invoke(() => action(window));
    }

    /// <summary>Starts a native move from the interface's own title bar.</summary>
    private void BeginWindowDrag(PhotinoWindow window) =>
        Try.Run(window.StartDragging).OnFailure(ex => Log.Debug(ex, "Could not start the window drag"));

    /// <summary>Starts a native resize from one of the interface's edge grips.</summary>
    private void BeginWindowResize(PhotinoWindow window, string direction) =>
        Try.Run(() => window.StartResizing(direction))
            .OnFailure(ex => Log.Debug(ex, "Could not start the window resize from {Direction}", direction));

    /// <summary>
    ///     Maximizes or restores, then tells the interface which it did. The state is tracked here as
    ///     well as read back, because a window manager may answer with a tile or report nothing at all.
    /// </summary>
    private void ToggleMaximize(PhotinoWindow window)
    {
        _maximized = !_maximized;
        window.SetMaximized(_maximized);
        NotifyWindowState(_maximized);
    }

    private void NotifyWindowState(bool maximized) =>
        NotifyMainWindow("window.state", new WindowStatePayload(maximized));

    private void ReassertTopMost(PhotinoWindow popup) =>
        Try.Run(() =>
        {
            if (ReferenceEquals(_popupWindow, popup))
                popup.Invoke(() => _platform.KeepOnTop(popup));
        }).OnFailure(ex => Log.Debug(ex, "Failed to re-assert topmost"));

    private void TrySend(PhotinoWindow? window, string json) =>
        Try.Run(() => window?.SendWebMessage(json)).OnFailure(ex => Log.Warning(ex, "Failed to send event"));

    /// <summary>
    ///     Asks a resumed interface to report in. A frozen page (Windows) answers at once; a dropped
    ///     one (Linux) reports when it has loaded again, and nothing is pushed until then.
    /// </summary>
    private void AskInterfaceToReportIn()
    {
        var message = Try.Run(() => NativeBridge.SerializeEvent("app.resume")).GetOrNull();
        if (message is not null)
            TrySend(_mainWindow, message);
    }

    /// <summary>Sends what waited while the page was not listening.</summary>
    private void FlushPending()
    {
        PendingEvent[] pending;
        PendingEvent[] pings;

        lock (_gate)
        {
            pending = [.. _pending.Values];
            _pending.Clear();
            pings = [.. _pendingPings.Values];
            _pendingPings.Clear();
        }

        foreach (var item in pending)
            if (SerializeEvent(item.Type, item.Data) is { } message)
                TrySend(_mainWindow, message);

        foreach (var item in pings)
            if (Push(item.Type, item.Data) is { } message)
                TrySend(_mainWindow, message);
    }

    /// <summary>Hands over a URL that was too long to travel in the popup's start URL.</summary>
    private void FlushPendingPopupUrl(PhotinoWindow? window)
    {
        if (_pendingPopupUrl is not { } url)
            return;

        _pendingPopupUrl = null;
        TrySend(window, NativeBridge.SerializeEvent("popup.navigate", new PopupNavigatePayload(url, null)));
    }

    /// <summary>Hands over a URL that was too long to travel in the button's start URL.</summary>
    private void FlushPendingSelectionUrl(PhotinoWindow? window)
    {
        if (_pendingSelectionUrl is not { } url)
            return;

        _pendingSelectionUrl = null;
        TrySend(window, NativeBridge.SerializeEvent("selection.show", new SelectionShowPayload(url)));
    }

    /// <summary>
    ///     Whether a URL can travel in a window's start URL without overflowing Photino's fixed buffer.
    ///     The extra five characters cover the <c>?url=</c> / <c>&amp;url=</c> that introduces it.
    /// </summary>
    private static bool FitsInStartUrl(string startUrl, string url) =>
        startUrl.Length + Uri.EscapeDataString(url).Length + 5 <= MaxStartUrlLength;

    /// <summary>One event payload waiting for a page that is still starting.</summary>
    private sealed record PendingEvent(string Type, object? Data);
}

