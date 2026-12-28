using System.Diagnostics;
using HerbCloud.Shared;

namespace HerbCloud.Server.Core;

public sealed class DriveFacts
{
    public string Root { get; set; } = "";
    public string Letter { get; set; } = "";
    public string Label { get; set; } = "";
    public string? Model { get; set; }
    /// <summary>hdd · ssd · usb · unknown</summary>
    public string Media { get; set; } = "unknown";
    public string? Bus { get; set; }
    public long Total { get; set; }
    public long Free { get; set; }
    public string FileSystem { get; set; } = "";
    public bool Ready { get; set; }
    public bool IsSystem { get; set; }
    public bool Removable { get; set; }
    public int? DiskNumber { get; set; }
    /// <summary>good · bad · unknown (SMART 고장 예고)</summary>
    public string Health { get; set; } = "unknown";
    public int? Temperature { get; set; }
}

/// <summary>운영체제마다 다른 부분. 실제 운영은 Windows, 리눅스는 개발 · 시험용이에요.</summary>
public static class Platform
{
    public static readonly bool Win = OperatingSystem.IsWindows();
    static string? TestDrives => Environment.GetEnvironmentVariable("HERBCLOUD_TEST_DRIVES");

    public static List<DriveFacts> Drives()
    {
        var l = new List<DriveFacts>();
        if (TestDrives is { Length: > 0 } t)
        {
            foreach (var x in t.Split('|', StringSplitOptions.RemoveEmptyEntries))
            {
                var kv = x.Split('=', 2);
                if (!Directory.Exists(kv[1])) continue;
                var (total, free) = Space(kv[1]);
                l.Add(new DriveFacts { Root = kv[1], Letter = kv[0], Label = "시험 " + kv[0], Media = "hdd", Total = total, Free = free, FileSystem = "TEST", Ready = true, DiskNumber = l.Count });
            }
            return l;
        }
        var sys = Path.GetPathRoot(Environment.SystemDirectory);
        foreach (var d in DriveInfo.GetDrives())
        {
            if (d.DriveType is not (DriveType.Fixed or DriveType.Removable)) continue;
            if (!Win && d.Name != "/") continue;
            var f = new DriveFacts { Root = d.Name, Letter = d.Name.TrimEnd('\\'), Removable = d.DriveType == DriveType.Removable, IsSystem = Win && string.Equals(d.Name, sys, StringComparison.OrdinalIgnoreCase) };
            try
            {
                f.Ready = d.IsReady;
                if (d.IsReady) { f.Label = d.VolumeLabel; f.Total = d.TotalSize; f.Free = d.AvailableFreeSpace; f.FileSystem = d.DriveFormat; }
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { f.Ready = false; }
            if (Win && f.Ready) Fill(f);
            l.Add(f);
        }
        return l;
    }

    static void Fill(DriveFacts f)
    {
        try
        {
            var x = Win32.Facts(f.Root[0]);
            f.DiskNumber = x.DiskNumber; f.Model = x.Model; f.Bus = x.Bus; f.Temperature = x.Temperature;
            f.Media = x.Bus == "USB" ? "usb" : x.IsHdd switch { true => "hdd", false => "ssd", _ => "unknown" };
            f.Health = x.PredictFail switch { true => "bad", false => "good", _ => "unknown" };
        }
        catch (Exception) { /* 못 읽는 장치는 '모름'으로 보여요 */ }
    }

    public static (long total, long free) Space(string path)
    {
        try { var d = new DriveInfo(Win ? Path.GetPathRoot(Path.GetFullPath(path))! : path); return (d.TotalSize, d.AvailableFreeSpace); }
        catch (Exception e) when (e is IOException or ArgumentException or UnauthorizedAccessException) { return (0, 0); }
    }

    /// <summary>같은 '실제 디스크'인지. 모르면 null</summary>
    public static bool? SameDisk(string a, string b)
    {
        if (TestDrives is { Length: > 0 } t)
        {
            string? Of(string p) => t.Split('|').Select(x => x.Split('=', 2)[1]).FirstOrDefault(r => Path.GetFullPath(p).StartsWith(r));
            return Of(a) == Of(b);
        }
        if (!Win) return null;
        try
        {
            var x = Win32.Facts(Path.GetFullPath(a)[0]).DiskNumber; var y = Win32.Facts(Path.GetFullPath(b)[0]).DiskNumber;
            return x is null || y is null ? char.ToUpper(Path.GetFullPath(a)[0]) == char.ToUpper(Path.GetFullPath(b)[0]) ? true : null : x == y;
        }
        catch (Exception) { return null; }
    }

    public static (long read, long written)? DiskIo(string path)
    {
        try
        {
            if (Win) return Win32.DiskIo(Path.GetFullPath(path)[0]);
            long r = 0, w = 0;
            foreach (var line in File.ReadLines("/proc/diskstats"))
            {
                var p = line.Split(' ', StringSplitOptions.RemoveEmptyEntries);
                if (p.Length > 10 && !char.IsDigit(p[2][^1])) { r += long.Parse(p[5]) * 512; w += long.Parse(p[9]) * 512; }
            }
            return (r, w);
        }
        catch (Exception) { return null; }
    }

    public static (long idle, long total) Cpu()
    {
        if (Win) return Win32.CpuTimes();
        try { var p = File.ReadLines("/proc/stat").First().Split(' ', StringSplitOptions.RemoveEmptyEntries).Skip(1).Select(long.Parse).ToArray(); return (p[3] + p[4], p.Sum()); }
        catch (Exception) { return (0, 0); }
    }

    public static (long total, long avail) Memory()
    {
        if (Win) { var (t, a) = Win32.Memory(); return ((long)t, (long)a); }
        try
        {
            var m = File.ReadLines("/proc/meminfo").Take(3).Select(x => long.Parse(x.Split(' ', StringSplitOptions.RemoveEmptyEntries)[1]) * 1024).ToArray();
            return (m[0], m[2]);
        }
        catch (Exception) { return (0, 0); }
    }

    public static void ReInherit(string path)
    {
        if (!Win) return;
        try { Win32.ReInherit(path); } catch (Exception e) when (e is UnauthorizedAccessException or IOException or InvalidOperationException or NotSupportedException) { }
    }

    public static void LowerPriority(bool on)
    {
        try { using var p = Process.GetCurrentProcess(); p.PriorityClass = on ? ProcessPriorityClass.BelowNormal : ProcessPriorityClass.Normal; } catch (Exception) { }
    }
}
