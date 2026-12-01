using System.Drawing;
using System.Runtime.InteropServices;
using System.Runtime.Versioning;
using Photino.NET;
using PhotinoNetUtils.Interop;

namespace URLCheck.Platform;

/// <summary>Win32 implementation of the platform window operations.</summary>
[SupportedOSPlatform("windows")]
[Singleton]
internal partial class WindowsWindowPlatform  : IWindowPlatform
{
    /// <summary>
    ///     HWND_TOPMOST. <see cref="PhotinoWindow.SetTopMost" /> sets the same style, but the button has
    ///     to be shown, placed and sized in one call: a separate move can be swallowed by the show.
    /// </summary>
    private static readonly IntPtr HwndTopMost = new(-1);

    /// <summary>The native frame rounds the window and draws its border, so the interface does not.</summary>
    public bool DrawsWindowCorners => false;

    public void ConfigureMainWindow(PhotinoWindow window)
    {
        // The native window procedure drops the non-client area while the shell keeps seeing an
        // ordinary window, which is what keeps tiling window managers arranging it.
        window.SetChromeless(true, keepFrame: true);
    }

    /// <summary>Nothing to do: the frame was configured before the window existed.</summary>
    public void OnMainWindowCreated(PhotinoWindow window)
    {
    }

    /// <summary>Hides the window outright, the way closing it to the tray always has.</summary>
    public void Hide(PhotinoWindow window) =>
        UseHandle(window, handle => NativeMethods.ShowWindow(handle, NativeMethods.SwHide));

    /// <summary>Brings the window back, restored and focused.</summary>
    public void Show(PhotinoWindow window) => UseHandle(window, handle =>
    {
        NativeMethods.ShowWindow(handle, NativeMethods.SwRestore);
        NativeMethods.SetForegroundWindow(handle);
    });

    public void KeepOnTop(PhotinoWindow window) => window.SetTopMost(true);

    public void Resize(PhotinoWindow window, int width, int height)
    {
        UseHandle(window, handle => NativeMethods.SetWindowPos(handle, IntPtr.Zero, 0, 0, width, height,
            NativeMethods.SwpNoMove | NativeMethods.SwpNoZOrder | NativeMethods.SwpNoActivate));

        // Keep it centered on every fit.
        window.Center();
    }

    public void RoundCorners(PhotinoWindow window) => UseHandle(window, handle =>
    {
        var preference = NativeMethods.DwmwcpRound;
        NativeMethods.DwmSetWindowAttribute(handle, NativeMethods.DwmwaWindowCornerPreference, ref preference,
            sizeof(int));
    });

    public bool ConfigurePopup(PhotinoWindow window, bool borderless)
    {
        window
            .SetUseOsDefaultSize(false)
            .SetUseOsDefaultLocation(false)
            .SetSize(new(560, 640))
            .SetResizable(false)
            .SetChromeless(borderless)
            .SetTopMost(true)
            .Center()
            // Registering for toast notifications makes Photino drop a Start Menu shortcut named after
            // the window, which is right for the main window but not for a transient popup.
            .SetNotificationsEnabled(false);

        return borderless;
    }

    /// <summary>Nothing to do: Win32 draws whatever frame it was asked for.</summary>
    public void OnPopupCreated(PhotinoWindow window, bool borderless)
    {
    }

    /// <summary>
    ///     Top-level, deliberately not owned: an owned Win32 window is hidden together with its owner,
    ///     which would take the popup down whenever the host hides to the tray.
    /// </summary>
    public PhotinoWindow CreatePopupWindow(PhotinoWindow? parent) => new();

    /// <summary>
    ///     Like the popup, top-level and unowned: an owned window follows its owner to the tray, which
    ///     must not happen to a button that appears over other applications.
    /// </summary>
    public PhotinoWindow CreateSelectionButtonWindow(PhotinoWindow? parent) => new();

    /// <summary>
    ///     A tool window that never activates: the button must not steal focus from whatever the user is
    ///     working in when it pops up.
    /// </summary>
    public void ConfigureSelectionButtonWindow(PhotinoWindow window)
    {
        // The button window is created resizable because GTK ignores a resize on a window that is not
        // resizable; on Windows the size is fixed here instead, after SetSize has run.
        window.SetResizable(false);

        // GetWindowLongPtrW only exists on 64-bit Windows; the styles are a nicety, not a requirement.
        if (!Environment.Is64BitProcess)
            return;

        UseHandle(window, handle =>
        {
            var style = (long)NativeMethods.GetWindowLongPtr(handle, NativeMethods.GwlExStyle);
            style |= NativeMethods.WsExNoActivate | NativeMethods.WsExToolWindow;
            NativeMethods.SetWindowLongPtr(handle, NativeMethods.GwlExStyle, new(style));

            if (NativeMethods.GetClientRect(handle, out var client))
                ClipToCircle(handle, client.Right - client.Left);
        });
    }

    public Point ShowSelectionButton(PhotinoWindow window, int x, int y, int size, int offset)
    {
        var placed = ClampToMonitor(x, y, size);

        // Shown without stealing focus, and placed and sized in the same call: a separate move can be
        // swallowed by the show, and Photino's own clamp mixes logical and physical pixels.
        UseHandle(window, handle =>
        {
            NativeMethods.ShowWindow(handle, NativeMethods.SwShowNoActivate);
            NativeMethods.SetWindowPos(handle, HwndTopMost, placed.Left, placed.Top, size, size,
                NativeMethods.SwpNoActivate | NativeMethods.SwpShowWindow);
            ClipToCircle(handle, size);
        });

        Log.Debug("Selection button placed at {Left},{Top}", placed.Left, placed.Top);
        return new(placed.Left, placed.Top);
    }

    public bool PointerButtonPressed() =>
        IsPressed(NativeMethods.VkLButton) || IsPressed(NativeMethods.VkRButton) || IsPressed(NativeMethods.VkMButton);

    /// <summary>A handle that is still a live window; a destroyed one must never be handed back.</summary>
    public bool IsAlive(PhotinoWindow window)
    {
        var handle = window.WindowHandle;
        return handle != IntPtr.Zero && NativeMethods.IsWindow(handle);
    }

    public bool TryGetCursorPosition(out int x, out int y)
    {
        if (NativeMethods.GetCursorPos(out var point))
        {
            x = point.X;
            y = point.Y;
            return true;
        }

        x = 0;
        y = 0;
        return false;
    }

    private static bool IsPressed(int key) => (NativeMethods.GetAsyncKeyState(key) & 0x8000) != 0;

    /// <summary>Keeps the button inside the work area of the monitor the pointer is on.</summary>
    private static (int Left, int Top) ClampToMonitor(int x, int y, int size)
    {
        var pointer = new NativeMethods.Point
        {
            X = x,
            Y = y
        };
        var monitor = NativeMethods.MonitorFromPoint(pointer, NativeMethods.MonitorDefaultToNearest);
        var info = new NativeMethods.MonitorInfo
        {
            cbSize = Marshal.SizeOf<NativeMethods.MonitorInfo>()
        };

        if (monitor == IntPtr.Zero || !NativeMethods.GetMonitorInfo(monitor, ref info))
            return (x, y);

        var left = Math.Clamp(x, info.rcWork.Left, Math.Max(info.rcWork.Left, info.rcWork.Right - size));
        var top = Math.Clamp(y, info.rcWork.Top, Math.Max(info.rcWork.Top, info.rcWork.Bottom - size));
        return (left, top);
    }

    /// <summary>
    ///     Clips a window to a circle. Photino paints its window class's background brush behind the
    ///     transparent web view, which otherwise shows as a dark square around the round button.
    /// </summary>
    private static void ClipToCircle(IntPtr handle, int size)
    {
        if (size <= 0)
            return;

        var region = NativeMethods.CreateEllipticRgn(0, 0, size, size);
        if (region != IntPtr.Zero)
            NativeMethods.SetWindowRgn(handle, region, true);
    }

    private static void UseHandle(PhotinoWindow window, Action<IntPtr> action)
    {
        var handle = window.WindowHandle;
        if (handle != IntPtr.Zero)
            action(handle);
    }
}