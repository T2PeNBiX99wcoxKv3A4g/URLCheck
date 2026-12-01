using System.Drawing;
using System.Runtime.Versioning;
using Photino.NET;
using PhotinoNetUtils.Platform;

namespace URLCheck.Platform;

/// <summary>GTK implementation of the platform window operations.</summary>
[SupportedOSPlatform("linux")]
[Singleton]
internal partial class LinuxWindowPlatform  : IWindowPlatform
{
    /// <summary>
    ///     GTK windows get no frame at all without decorations, so the corners and the border are the
    ///     interface's job — as long as the screen can make the window transparent behind them.
    /// </summary>
    public bool DrawsWindowCorners { get; private set; }

    /// <summary>
    ///     When a resize that did not take is asked again. The first tries cover a window that is still
    ///     being mapped; the later ones a compositor that only applies it once the surface has settled.
    /// </summary>
    private static readonly TimeSpan[] ResizeRetries =
    [
        TimeSpan.FromMilliseconds(300), TimeSpan.FromMilliseconds(900), TimeSpan.FromMilliseconds(1800)
    ];

    public void ConfigureMainWindow(PhotinoWindow window) => window.SetChromeless(true);

    public void OnMainWindowCreated(PhotinoWindow window)
    {
        // Wayland only lets a client draw its own decorations, so ask GTK for exactly that — without
        // any — and the compositor stops adding its own frame.
        LinuxWindow.UseClientSideFrame(window.WindowHandle);

        // The canvas and the visual only exist once GTK realised the window, so the capability check
        // and the RGBA visual have to happen here, not before the window is created.
#pragma warning disable CS0618 // Replaced by Photino's creation-time transparency, which is too early here.
        DrawsWindowCorners = LinuxWindow.EnableTransparency(window.WindowHandle);
#pragma warning restore CS0618

        if (!DrawsWindowCorners)
            Log.Warning("The window cannot be transparent; its corners stay square");
    }

    public void Hide(PhotinoWindow window)
    {
        // Minimising leaves the window in the taskbar; hiding it outright does not.
        if (!LinuxGtk.Hide(window.WindowHandle))
            window.SetMinimized(true);
    }

    public void Show(PhotinoWindow window)
    {
        if (LinuxGtk.Present(window.WindowHandle))
            return;

        window.SetMinimized(false);
        window.SetTopMost(true);
    }

    public void KeepOnTop(PhotinoWindow window) => window.SetTopMost(true);

    public void Resize(PhotinoWindow window, int width, int height)
    {
        ApplySize(window, width, height);

        // A Wayland surface that is still being mapped ignores a resize request, and the page asks for
        // one as soon as it has rendered — which is exactly that moment. The window is asked again a
        // few times, and a repeat does nothing once the size has taken.
        foreach (var delay in ResizeRetries)
            _ = Task.Delay(delay).ContinueWith(_ => Try.Run(() => window.Invoke(() =>
                {
                    if (window.Size.Height != height)
                        ApplySize(window, width, height);
                }))
                .OnFailure(ex => Log.Debug(ex, "A repeated resize of {Title} failed", window.Title)));
    }

    /// <summary>The resize itself, with whatever the compositor has to be told.</summary>
    private static void ApplySize(PhotinoWindow window, int width, int height)
    {
        window.SetSize(width, height);

        // Wayland gives a client no way to change its own size: the request above is only a hint, and
        // Hyprland ignores it for a floating window, which then keeps the size it was mapped with. The
        // compositor is the one that can, and Hyprland takes the size over its command socket — it
        // centres the window again as well, since a compositor-side resize grows from the top left.
        if (LinuxHyprland.Resize(window.Title, width, height))
            return;

        // Keep it centered on every fit.
        window.Center();
    }

    /// <summary>
    ///     GTK draws square window corners. Transparent corners need RGBA visuals that Photino does not
    ///     expose, so on Linux the popup keeps its CSS-rounded content on a square window.
    /// </summary>
    public void RoundCorners(PhotinoWindow window)
    {
    }

    /// <summary>
    ///     Unlike Win32, GTK ignores <c>gtk_window_resize</c> on a window that is not resizable — which is
    ///     exactly what the popup's auto-fit relies on — so the popup deliberately stays resizable here.
    /// </summary>
    public bool ConfigurePopup(PhotinoWindow window, bool borderless)
    {
        // The RGBA visual has to be known before the window is built, so fall back here rather than
        // finding out too late: a frameless popup with a filled-in background just looks broken.
        if (borderless && !LinuxGtk.CanBeTransparent)
        {
            Log.Information("This screen cannot do transparent windows; falling back to a framed popup");
            borderless = false;
        }

        window
            .SetUseOsDefaultSize(false)
            .SetUseOsDefaultLocation(false)
            .SetSize(new(560, 640))
            .SetChromeless(borderless)
            .SetTopMost(true)
            .Center();

        return borderless;
    }

    /// <summary>
    ///     The window exists now and has not been realised yet, which is the only moment the visual can
    ///     still be set — at ConfigurePopup time Photino has not created it at all.
    /// </summary>
    public void OnPopupCreated(PhotinoWindow window, bool borderless)
    {
        if (!borderless)
            return;

        // Wayland leaves an undecorated window to the compositor's frame, so the popup asks GTK for
        // client-side decorations without a titlebar — the same as the host window.
        LinuxWindow.UseClientSideFrame(window.WindowHandle);

        // GTK only applies the visual while the window is being realised, and Photino shows it before
        // calling back, so the helpers unrealise and realise it again.
#pragma warning disable CS0618 // The creation-time replacement cannot be used for a popup.
        if (!LinuxGtk.MakeTransparent(window.WindowHandle))
        {
            Log.Warning("The popup could not be made transparent after all");
            return;
        }
#pragma warning restore CS0618

        // The window being transparent is not enough: WebKit paints its own opaque background behind the
        // page, which is what shows through the rounded corners.
        if (!LinuxGtk.MakeWebViewTransparent(window.WindowHandle))
            Log.Warning("The popup window is transparent but the web view still paints a background");
    }

    /// <summary>
    ///     A transient child of the host window. GTK quits the shared main loop when a <em>top-level</em>
    ///     window is destroyed, so a popup that is allowed to close needs a parent; being transient also
    ///     lets the compositor place it relative to the host, which is the only way to centre a window on
    ///     Wayland.
    /// </summary>
    public PhotinoWindow CreatePopupWindow(PhotinoWindow? parent) =>
        parent is null ? new() : new PhotinoWindow(parent);

    /// <summary>
    ///     A transient child of the host, exactly like the popup: a top-level GTK window that closes
    ///     would take the whole message loop down with it.
    /// </summary>
    public PhotinoWindow CreateSelectionButtonWindow(PhotinoWindow? parent) =>
        parent is null ? new() : new PhotinoWindow(parent);

    /// <summary>
    ///     Reuses the popup's transparency treatment so the pill's rounded corners are not filled in, and
    ///     keeps the window out of the taskbar so it has no reachable close button.
    /// </summary>
    public void ConfigureSelectionButtonWindow(PhotinoWindow window)
    {
        LinuxGtk.SkipTaskbar(window.WindowHandle);

        // The pill is drawn by the interface, so it must not get the compositor's frame either.
        LinuxWindow.UseClientSideFrame(window.WindowHandle);

        // The visual has to be applied to the realized toplevel; the creation-time setter does not
        // unrealise it, so the helper is still the one that works.
#pragma warning disable CS0618 // Replaced by Photino's creation-time transparency, which is too early here.
        if (!LinuxGtk.MakeTransparent(window.WindowHandle))
            return;
#pragma warning restore CS0618

        LinuxGtk.MakeWebViewTransparent(window.WindowHandle);
    }

    /// <summary>
    ///     Wayland ignores a client's requested position, so <c>MoveTo</c> is best-effort there and the
    ///     compositor places the button instead; the requested place is reported back either way.
    /// </summary>
    public Point ShowSelectionButton(PhotinoWindow window, int x, int y, int size, int offset)
    {
        window.SetSize(size, size);
        window.MoveTo(x, y);
        LinuxGtk.ShowOnTop(window.WindowHandle);

        // Wayland hides the pointer from clients as well, so the compositor is the only one that can
        // put the button next to it. It is asked after the window is shown, since a hidden window has
        // no surface for it to move yet; the call after the show settles covers that race.
        LinuxHyprland.MoveNextToCursor(window.Title, offset, size);

        return new(x, y);
    }

    /// <summary>
    ///     Wayland only tells a client about input aimed at its own surfaces, so this stays false there
    ///     and the button simply falls back to its own timeout. X11 does report it.
    /// </summary>
    /// <summary>
    ///     Whether the window still exists. Photino reports the GTK pointer once the window is built and
    ///     this app only ever hides the button, so a handle that can still be read is a live window.
    /// </summary>
    public bool IsAlive(PhotinoWindow window) =>
        Try.Run(() => window.WindowHandle != IntPtr.Zero).GetOrElse(_ => false);

    public bool PointerButtonPressed() => LinuxGtk.IsPointerButtonPressed();

    public bool TryGetCursorPosition(out int x, out int y) => LinuxGtk.TryGetPointerPosition(out x, out y);
}