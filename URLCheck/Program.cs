using System.Diagnostics.CodeAnalysis;
using Photino.NET;
using PhotinoNetUtils;
using PhotinoNetUtils.Hosting;
using PhotinoNetUtils.Localization;
using PhotinoNetUtils.Messaging;
using PhotinoNetUtils.Platform;
using PhotinoNetUtils.Services;
using PhotinoNetUtils.Updates;
using Serilog;
using URLCheck.Filters;
using URLCheck.Forward;
using URLCheck.Inspect;
using URLCheck.Messaging;
using URLCheck.Platform;
using URLCheck.Scripting;
using URLCheck.Services;

namespace URLCheck;
//NOTE: To hide the console window, go to the project properties and change the Output Type to Windows Application.
// Or edit the .csproj file and change the <OutputType> tag from "WinExe" to "Exe".

internal static class Program
{
    [STAThread]
    [SuppressMessage("ReSharper", "HeuristicUnreachableCode")]
    private static void Main(string[] args)
    {
        if (!OperatingSystem.IsWindows() && !OperatingSystem.IsLinux())
            throw new PlatformNotSupportedException("URLCheck supports Windows and Linux.");

        // Main must stay synchronous: [STAThread] is ignored for an async entry point, and the
        // Photino message loop / WebView2 require an STA thread.
        Logging.Initialize(Constants.Name, "urlcheck");

        // The bridge serializes through this context; it has to know it before the interface speaks.
        NativeBridge.Initialize(AppJsonContext.Default);

        // The strings come from this assembly's Resources/i18n, and the language lives in the settings.
        Localization.Initialize(typeof(Program).Assembly, "URLCheck.Resources.i18n.",
            () => SettingsService.Instance.Language);

        if (OperatingSystem.IsLinux())
        {
            LinuxDiagnostics.Write();

            // The Wayland app id must match the desktop entry's file name, or the compositor will not
            // associate our windows with our icon.
            LinuxGtk.SetProgramName(LinuxProtocolRegistrar.ProcessName);
        }

        try
        {
            foreach (var arg in args)
                Log.Information("arg: {Arg}", arg);

            var startupUrls = ExtractUrls(args);

            // Without a tray the window is the only way back into the app, so always show it there.
            var hasTray = OperatingSystem.IsWindows() ||
                          OperatingSystem.IsLinux() && LinuxDiagnostics.AppIndicatorLibrary is not null;

            // Only one instance may run; later launches hand their URLs to it and exit.
            using var singleInstance = new SingleInstance(Constants.Name);
            if (!singleInstance.IsFirstInstance)
            {
                // Blocking here is fine: this process only forwards its args and exits.
                singleInstance.ForwardAsync(args).GetAwaiter().GetResult();
                return;
            }

            // The browser takes the longest to come up, so it is started here: everything below
            // (settings, filter lists, scripts, the icon) happens while it starts, and the window
            // then attaches to an environment that is already running. It needs the profile this
            // build will use, and the schemes that profile answers.
            WindowManager.WebViewDataPath =
                WebViewCache.Prepare(Constants.DataDirectory, AppIdentity.BuildToken);

            if (!PhotinoWindow.Prewarm(new PhotinoPrewarmOptions
                {
                    TemporaryFilesPath = WindowManager.WebViewDataPath,
                    CustomSchemes = [WindowManager.AppScheme]
                }))
                Log.Warning("The browser environment could not be warmed; it starts with the window instead");

            // One origin for the page, its assets, its calls and its data: the shared static server
            // owns the data routes, and the scheme forwards /data to it.
            using var dataServer = StartDataServer();
#if DEBUG
            // A Debug build loads the interface from the Vite dev server, which is where hot reload
            // lives, and Vite proxies /data to the same static server.
            var appUrl = $"{Constants.DevServerUrl}/index.html?v={AppIdentity.BuildToken}";
#else
            var appUrl = $"{WindowManager.AppScheme}://app/index.html?v={AppIdentity.BuildToken}";
#endif

            Log.Information("Serving React app at {AppUrl}", appUrl);

            // Touching each singleton constructs it, which is what registers its message handlers.
            var settings = SettingsService.Instance;
            settings.LoadAsync().GetAwaiter().GetResult(); // know the language before the tray is built

            // Show the management window unless we were launched to stay in the tray or the settings
            // say to start hidden. A link launch does not hide it by itself: the setting is the only
            // thing that decides. Without a tray there is no way back to the window, so it always
            // shows. The popup is its own window and is never affected.
            var startHidden = args.Contains("--tray") || (settings.Current?.HideOnLaunch ?? false);
            var showMainWindow = !hasTray || !startHidden;

            _ = HistoryService.Instance;
            var iconPath = AppIcon.EnsureExtracted(typeof(Program).Assembly, Constants.Name);
            _ = BrowserService.Instance;
            _ = ProtocolRegistrationService.Instance;
            _ = InspectService.Instance;
            _ = FilterService.Instance;
            _ = ScriptsService.Instance;
            _ = BootstrapService.Instance;

            // Repairs a checkurl:// handler left pointing at an executable that no longer exists.
            ProtocolRegistrationService.Instance.EnsureCustomScheme();

            // The settings decide whether the filter lists are refreshed now and on a timer.
            FilterService.Instance.ApplyAutoUpdate(settings.Current);

            var manager = WindowManager.Instance;
            manager.AppUrl = appUrl;
            manager.ShowMainWindowOnStartup = showMainWindow;
            manager.IconPath = iconPath;

            // The page, its assets, its calls and its data all arrive on the app's own scheme.
            manager.DataServer = dataServer;

            using var appInfo = new AppInfoService(new AppInfoOptions(
                typeof(Program).Assembly,
                Constants.LogDirectory,
                Constants.IsDebugMode,
                () => PlatformServices.Window.DrawsWindowCorners));

            using var startup = new StartupService(new StartupRegistration(
                typeof(Program).Assembly,
                Constants.Name,
                "web-browser",
                $"{Constants.WindowTitle} URL intermediary",
                OperatingSystem.IsLinux() ? LinuxProtocolRegistrar.ProcessName : null));

            using var updates = new UpdateService(new UpdateOptions(
                Owner: "T2PeNBiX99wcoxKv3A4g",
                Repository: "URLCheck",
                AppName: Constants.Name,
                CurrentVersion: AppIdentity.Version,
                AssetPattern: "URLCheck-{version}-win-x64.msi",
                ReleasePageUrl: "https://github.com/T2PeNBiX99wcoxKv3A4g/URLCheck/releases/latest",
                LogDirectory: Constants.LogDirectory,
                Shutdown: manager.Exit,
                Notify: manager.NotifyMainWindow));

            manager.MainWindowCreated += [SuppressMessage("ReSharper", "AccessToDisposedClosure")]() =>
            {
                // The message loop is about to start, so windows can now be created safely.
                singleInstance.StartServer(DispatchUrls);

                // The tray icon is a toolkit object, so it is only built once the window owns the
                // toolkit. Asked for any earlier, the request is merely queued and the answer can
                // only say that nothing exists yet — which is the answer that closes the window for
                // real instead of hiding it.
                StartTray(iconPath);

                if (startupUrls.Count > 0)
                    _ = Task.Run(() => Task.WhenAll(startupUrls.Select(DispatchUrlAsync)));
            };

            manager.CreateMainWindow();

            // Wayland gives a window no way to stay above the others; on KDE that is KWin's script
            // interface instead, and the popup and the button are the windows that need it.
            if (OperatingSystem.IsLinux())
                LinuxOverlay.Start(Constants.PopupTitle, Constants.SelectionButtonTitle);

            // Needs the window manager: a forwarded URL is opened in the inspection popup.
            _ = ForwardService.Instance;

            using var termination = TerminationSignals.Handle(manager.Exit);
            manager.Run();

            Log.Information("Exiting");
        }
        catch (Exception ex)
        {
            // The window procedure runs native code, so a failure there surfaces here. Record it
            // before the runtime prints its own crash dialog.
            Log.Fatal(ex, "Unhandled exception");
            throw;
        }
        finally
        {
            if (OperatingSystem.IsLinux())
                LinuxOverlay.Stop();

            PhotinoTray.Hide();
            Logging.Shutdown();
        }
    }

    /// <summary>Starts the shared static server that answers the data routes.</summary>
    private static StaticServer StartDataServer()
    {
#if DEBUG
        var server = StaticServer.Start(
            Constants.DataDirectory,
            typeof(Program).Assembly,
            "Resources/wwwroot",
            DataRoutes.Map,
            [],
            scheme: WindowManager.AppScheme,
            useUnixSocket: false,
            // Vite's proxy points here, so the dev build fixes the port.
            port: 3001,
            relativeDataUrl: true);
#else
        var server = StaticServer.Start(
            Constants.DataDirectory,
            typeof(Program).Assembly,
            "Resources/wwwroot",
            DataRoutes.Map,
            scheme: WindowManager.AppScheme,
            // Windows temp cleanup removes the socket file of a long-running process, after which
            // every /data request fails with connection refused; keep the loopback listener there.
            useUnixSocket: OperatingSystem.IsLinux());
#endif
        DataPlaneService.DataUrl = server.DataUrl;
        Log.Information("Data routes at {Url}", server.DataUrl);
        return server;
    }

    private static void DispatchUrls(IReadOnlyList<string> args)
    {
        foreach (var url in ExtractUrls(args))
            _ = DispatchUrlAsync(url);
    }

    /// <summary>
    ///     Sends one incoming link where it belongs: a <c>checkurl://</c> script link installs it and
    ///     opens the Scripts page, anything else goes to the inspection popup.
    /// </summary>
    private static async Task DispatchUrlAsync(string url)
    {
        if (Uri.TryCreate(url, UriKind.Absolute, out var uri) &&
            uri.Scheme is "checkurl")
        {
            await InstallFromLinkAsync(url);
            return;
        }

        await WindowManager.Instance.ShowPopupAsync(url);
    }

    /// <summary>Handles <c>checkurl://script?url=...</c>, the link that installs a script.</summary>
    private static async Task InstallFromLinkAsync(string link)
    {
        if (ScriptLink.Parse(link) is not { } source)
        {
            Log.Warning("Ignoring an unsupported script link: {Link}", link);
            return;
        }

        var error = await ScriptsService.InstallAsync(source);

        if (error is not null)
            Log.Warning("Could not install the script from {Url}: {Error}", source, error);
        else
            Log.Information("Installed the script from {Url}", source);

        // The page opens either way: a failed download used to leave the click with no visible result.
        WindowManager.Instance.ShowMainWindow("scripts");
    }

    /// <summary>
    ///     Shows the tray icon on the window's thread and records whether it exists, so closing the
    ///     window only hides it when there is really something to restore it from.
    /// </summary>
    /// <remarks>
    ///     The icon is native, so it is shown on the thread that owns the window: it reports clicks
    ///     through that window's message queue. Call it once that window exists — a request made
    ///     while the toolkit is still starting is only queued, and its answer says the icon is not
    ///     there yet. The answer can be kept because the icon is built exactly once and never
    ///     changes afterwards, so the state it reports is the state the close handler will see.
    /// </remarks>
    private static void StartTray(string? iconPath)
    {
        var manager = WindowManager.Instance;

        manager.RunOnMainWindow(() =>
        {
            var shown = PhotinoTray.Show(
                Constants.WindowTitle,
                iconPath,
                [
                    new PhotinoTrayMenuItem
                    {
                        Id = "open",
                        Label = Localization.Get("tray.open"),
                        Clicked = () => manager.ShowMainWindow()
                    },
                    new PhotinoTrayMenuItem
                    {
                        Id = "reload",
                        Label = Localization.Get("tray.reload"),
                        Clicked = manager.ReloadWebView
                    },
                    new PhotinoTrayMenuItem
                    {
                        Id = "settings",
                        Label = Localization.Get("tray.settings"),
                        Clicked = () => manager.ShowMainWindow("settings"),
                        SeparatorBefore = true
                    },
                    new PhotinoTrayMenuItem
                    {
                        Id = "exit",
                        Label = Localization.Get("tray.exit"),
                        Clicked = manager.Exit,
                        SeparatorBefore = true
                    }
                ],
                () => manager.ShowMainWindow());

            manager.CloseToTray = shown;

            if (shown)
                Log.Information("Tray icon shown");
            else
                Log.Warning("The tray icon could not be created; the window keeps its close button");
        });
    }

    /// <summary>Pulls the http/https/checkurl URLs out of a raw argument list.</summary>
    private static List<string> ExtractUrls(IEnumerable<string> args) =>
    [
        .. args.Where(arg =>
            Uri.TryCreate(arg, UriKind.Absolute, out var uri) &&
            uri.Scheme is "http" or "https" or "checkurl")
    ];
}
