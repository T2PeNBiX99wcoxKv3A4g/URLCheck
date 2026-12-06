#if WINDOWS
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.Marshalling;
using System.Runtime.Versioning;
using Windows.ApplicationModel.DataTransfer;

namespace URLCheck.Platform;

/// <summary>
///     Opens the Windows share sheet for a link, anchored to one of the app's windows. The WinRT
///     projection is reached through the interop interface, because an unpackaged desktop app has no
///     "current view" for <see cref="DataTransferManager" /> to attach to.
/// </summary>
[SupportedOSPlatform("windows10.0.10240.0")]
internal static partial class WindowsShare
{
    private const string TransferManagerClass = "Windows.ApplicationModel.DataTransfer.DataTransferManager";

    /// <summary><c>IDataTransferManager</c>; the manager the interop call must return.</summary>
    private static readonly Guid ManagerId = new("A5CAEE9B-8708-49D1-8D36-67D25A8DA00C");

    private static readonly Lock Gate = new();

    /// <summary>
    ///     One manager per window. The same manager is returned every time, so it gets one handler and
    ///     the URL is swapped before each share instead of accumulating handlers.
    /// </summary>
    private static readonly Dictionary<IntPtr, PendingShare> Shares = [];

    private static IDataTransferManagerInterop? _interop;

    /// <summary>Shows the system share sheet for <paramref name="url" />.</summary>
    public static void Show(IntPtr window, string url, string? title = null)
    {
        if (window == IntPtr.Zero || !Uri.TryCreate(url, UriKind.Absolute, out var uri))
            return;

        var interop = Interop;
        PendingShare share;

        lock (Gate)
        {
            if (!Shares.TryGetValue(window, out share!))
            {
                var id = ManagerId;
                share = new PendingShare(DataTransferManager.FromAbi(interop.GetForWindow(window, ref id)));
                share.Manager.DataRequested += (_, args) => share.Fill(args);
                Shares[window] = share;
            }

            share.Url = uri;
            share.Title = title;
        }

        interop.ShowShareUIForWindow(window);
    }

    /// <summary>
    ///     The activation factory, asked for the desktop interop interface. <c>DataTransferManager.As&lt;T&gt;()</c>
    ///     does this in one line, but it hands the interface to built-in COM for marshalling, and that
    ///     stub is generated at run time: Native AOT cannot compile the call. Asking the factory
    ///     directly and wrapping the result with the source-generated COM marshaller needs no stub.
    /// </summary>
    private static IDataTransferManagerInterop Interop
    {
        get
        {
            lock (Gate)
                return _interop ??= CreateInterop();
        }
    }

    private static IDataTransferManagerInterop CreateInterop()
    {
        var classId = CreateHString(TransferManagerClass);

        try
        {
            var iid = InteropId;
            Marshal.ThrowExceptionForHR(RoGetActivationFactory(classId, ref iid, out var factory));

            try
            {
                return (IDataTransferManagerInterop)InteropWrappers.GetOrCreateObjectForComInstance(
                    factory, CreateObjectFlags.None);
            }
            finally
            {
                Marshal.Release(factory);
            }
        }
        finally
        {
            WindowsDeleteString(classId);
        }
    }

    private static readonly StrategyBasedComWrappers InteropWrappers = new();

    private static readonly Guid InteropId = new("3A3DCD6C-3EAB-43DC-BCDE-45671CE800C8");

    private static IntPtr CreateHString(string value)
    {
        Marshal.ThrowExceptionForHR(WindowsCreateString(value, (uint)value.Length, out var handle));
        return handle;
    }

    [LibraryImport("combase.dll", StringMarshalling = StringMarshalling.Utf16)]
    private static partial int WindowsCreateString(string sourceString, uint length, out IntPtr hstring);

    [LibraryImport("combase.dll")]
    private static partial int WindowsDeleteString(IntPtr hstring);

    [LibraryImport("combase.dll")]
    private static partial int RoGetActivationFactory(IntPtr activatableClassId, ref Guid iid, out IntPtr factory);

    private sealed class PendingShare(DataTransferManager manager)
    {
        /// <summary>Kept alive so the event above stays attached to a live manager.</summary>
        public DataTransferManager Manager { get; } = manager;

        public Uri? Url { get; set; }

        public string? Title { get; set; }

        public void Fill(DataRequestedEventArgs args)
        {
            if (Url is not { } url)
                return;

            var data = args.Request.Data;
            data.Properties.Title = string.IsNullOrWhiteSpace(Title) ? url.Host : Title;
            data.Properties.Description = url.AbsoluteUri;
            data.SetWebLink(url);
            data.SetText(url.AbsoluteUri);
        }
    }
}

/// <summary>
///     Desktop-only face of <c>DataTransferManager</c>. The projected class has no
///     <c>GetForWindow</c>; the interop interface supplies the window-associated manager. Source
///     generated, because a <c>[ComImport]</c> interface would need the run-time COM stub that
///     Native AOT does not have.
/// </summary>
[GeneratedComInterface]
[Guid("3A3DCD6C-3EAB-43DC-BCDE-45671CE800C8")]
internal partial interface IDataTransferManagerInterop
{
    IntPtr GetForWindow(IntPtr window, ref Guid riid);

    void ShowShareUIForWindow(IntPtr window);
}
#endif
