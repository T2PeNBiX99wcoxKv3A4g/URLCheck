using System.Diagnostics;
using System.Runtime;
using System.Runtime.InteropServices;
using Serilog;

namespace URLCheck.Services;

/// <summary>
///     Gives memory back to the system at the moments the app is idle. The web view has a process of
///     its own, so this only trims what this process itself holds: the parsed filter lists, the script
///     caches and the buffers a check left behind.
/// </summary>
internal static partial class AppMemory
{
    /// <summary>Set while a trim is running; a second request collapses into it.</summary>
    private static int _running;

    /// <summary>
    ///     Collects and releases pages off the UI thread. Hiding the window is the usual caller: nothing
    ///     is being drawn, so a short pause cannot be seen.
    /// </summary>
    public static void TrimWhenIdle()
    {
        if (Interlocked.Exchange(ref _running, 1) == 1)
            return;

        _ = Task.Run(() =>
        {
            try
            {
                Trim();
            }
            catch (Exception ex)
            {
                Log.Debug(ex, "Could not trim the heap");
            }
            finally
            {
                Volatile.Write(ref _running, 0);
            }
        });
    }

    /// <summary>
    ///     Collects every generation — the large object heap included — and hands the unused pages back
    ///     to the system.
    /// </summary>
    public static void Trim()
    {
        GCSettings.LargeObjectHeapCompactionMode = GCLargeObjectHeapCompactionMode.CompactOnce;
        GC.Collect(GC.MaxGeneration, GCCollectionMode.Aggressive, true, true);
        GC.WaitForPendingFinalizers();
        GC.Collect(GC.MaxGeneration, GCCollectionMode.Aggressive, true, true);

        ReleasePages();
    }

    /// <summary>
    ///     Asks Windows to drop the pages it does not need. They stay owned by the process and are
    ///     faulted back on demand, so this trims the working set rather than freeing memory.
    /// </summary>
    private static void ReleasePages()
    {
        if (!OperatingSystem.IsWindows())
            return;

        using var process = Process.GetCurrentProcess();
        Try.Run(() => SetProcessWorkingSetSize(process.Handle, -1, -1))
            .OnFailure(ex => Log.Debug(ex, "Could not trim the working set"));
    }

    [LibraryImport("kernel32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static partial bool SetProcessWorkingSetSize(IntPtr process, nint minimum, nint maximum);
}
