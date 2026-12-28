using System.Net.NetworkInformation;
using HerbCloud.Shared;

namespace HerbCloud.Server.Core;

public sealed record Sample(long At, double Cpu, double Mem, double DiskR, double DiskW, double Up, double Down);

/// <summary>이 PC 상태 지켜보기 + 저장장치 감시 + 날마다 하는 정리</summary>
public sealed class PcMonitor(Storage st, Db db, Transfers tr, Uploads up, Thumbs thumbs, Files files, Settings settings, ActivityLog act, Jobs jobs, Spaces spaces, Migration mig, Smb smb, ILogger<PcMonitor> log) : BackgroundService
{
    readonly Queue<Sample> _q = new(); readonly object _g = new();
    public List<Sample> Samples { get { lock (_g) return [.. _q]; } }
    public DriveFacts? Drive { get; private set; }
    public uint? SleepSeconds { get; private set; }
    public (long total, long avail) Mem { get; private set; }
    public static DateTimeOffset BootAt => DateTimeOffset.UtcNow - TimeSpan.FromMilliseconds(Environment.TickCount64);
    (long idle, long total) _cpu; (long r, long w)? _io; (long up, long down) _t; long _at;
    readonly HashSet<string> _warned = [];

    void Take()
    {
        var now = Environment.TickCount64; var dt = Math.Max(0.5, (now - _at) / 1000.0); var c = Platform.Cpu(); Mem = Platform.Memory();
        var io = st.State == "online" && st.Cfg.StoragePath != null ? Platform.DiskIo(st.Cfg.StoragePath) : null; var t = tr.Totals;
        if (_at != 0)
        {
            var total = Math.Max(1, c.total - _cpu.total);
            var s = new Sample(DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(), Math.Clamp(100.0 * (1 - (double)(c.idle - _cpu.idle) / total), 0, 100), Mem.total > 0 ? 100.0 * (Mem.total - Mem.avail) / Mem.total : 0,
                io is { } a && _io is { } b ? Math.Max(0, (a.read - b.r) / dt) : 0, io is { } a2 && _io is { } b2 ? Math.Max(0, (a2.written - b2.w) / dt) : 0, (t.up - _t.up) / dt, (t.down - _t.down) / dt);
            lock (_g) { _q.Enqueue(s); while (_q.Count > 90) _q.Dequeue(); }
        }
        (_cpu, _io, _t, _at) = (c, io, t, now);
    }

    void Warn(string key, bool on, string level, string text)
    {
        if (!on) { _warned.Remove(key); return; }
        if (_warned.Add(key)) act.Notice(level, "storage", text);
    }

    void Look()
    {
        if (st.Cfg.StoragePath is not { } p || st.State != "online") { Drive = null; return; }
        Drive = Platform.Drives().Where(x => p.StartsWith(x.Root, SafePath.Cmp)).MaxBy(x => x.Root.Length);
        if (OperatingSystem.IsWindows()) SleepSeconds = Win32.SleepSecondsOnAc();
        if (Drive is not { Total: > 0 } d) return;
        Warn("low", d.Free < Math.Min(d.Total / 10, 50L << 30), d.Free < Math.Min(d.Total / 50, 5L << 30) ? "bad" : "warn", $"저장 공간이 얼마 안 남았어요. 남은 공간 {Text.Size(d.Free)}. 휴지통을 비우거나 저장장치를 바꿔 주세요.");
        Warn("smart", d.Health == "bad", "bad", "저장장치가 곧 고장 날 수 있다고 알려 왔어요(SMART). 지금 바로 다른 저장장치에 백업해 주세요.");
        Warn("hot", d.Temperature > (d.Media == "ssd" ? 70 : 55), "warn", $"저장장치가 뜨거워요({d.Temperature}°C). 바람이 통하게 해 주세요.");
    }

    async Task Daily()
    {
        if (st.State != "online" || st.Frozen != null) return;
        var today = DateTime.Now.ToString("yyyy-MM-dd");
        up.Sweep();
        var days = settings.Get("trash.days", 0);
        if (days > 0) foreach (var id in db.Query("SELECT id FROM trash WHERE at<$old LIMIT 500", new { old = DateTimeOffset.UtcNow.AddDays(-days) }, r => r.Str("id"))) files.Purge(null, id);
        if (settings.Get("daily.last", "") == today || jobs.Running("restore", "import", "clone")) return;
        // 계정 · 권한 · 설정(DB) 사본을 날마다 하나씩, 14개까지
        var f = Path.Combine(st.Dir("Backup"), $"herbcloud-{DateTime.Now:yyyyMMdd}.db");
        await Task.Run(() => { if (!File.Exists(f)) { db.BackupTo(f + ".tmp"); File.Move(f + ".tmp", f); } });
        foreach (var o in new DirectoryInfo(st.Dir("Backup")).GetFiles("herbcloud-????????.db").OrderByDescending(x => x.Name).Skip(14)) o.Delete();
        db.Exec("DELETE FROM activity WHERE at<$old", new { old = DateTimeOffset.UtcNow.AddDays(-Math.Clamp(settings.Get("log.days", 365), 30, 3650)) });
        db.Exec("DELETE FROM notices WHERE at<$old", new { old = DateTimeOffset.UtcNow.AddDays(-180) });
        db.Exec("DELETE FROM backup_runs WHERE at<$old", new { old = DateTimeOffset.UtcNow.AddDays(-400) });
        thumbs.Sweep(); settings.Set("daily.last", today);
    }

    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        var lost = false; st.WentOffline += _ => lost = true;
        st.Online += () => { try { mig.AfterMove(); spaces.SyncAcl(); smb.PathCheck(); if (lost) { lost = false; act.Notice("ok", "storage", "저장장치가 다시 연결됐어요."); } } catch (Exception e) { log.LogWarning("저장소 연결 뒤 확인: {E}", e.Message); } };
        st.Start(); var i = 0;
        while (!ct.IsCancellationRequested)
        {
            try
            {
                Take();
                if (i % 2 == 0) await Task.Run(st.Check, ct);
                if (i % 30 == 0) await Task.Run(Look, ct);
                if (i % 300 == 10) await Daily();
            }
            catch (OperationCanceledException) { break; }
            catch (Exception e) { log.LogWarning("상태 확인 중 문제: {E}", e.Message); }
            i++; await Task.Delay(2000, ct);
        }
    }
}

/// <summary>오류 기록 파일 (ProgramData\HerbCloud\logs · 하루 하나 · 30일)</summary>
public sealed class FileLog : ILoggerProvider
{
    readonly object _g = new();
    public ILogger CreateLogger(string c) => new L(this, c.Split('.')[^1]);
    public void Dispose() { }
    public static string Today => Path.Combine(HcPaths.LogDir, $"herbcloud-{DateTime.Now:yyyyMMdd}.log");
    void Write(string s)
    {
        try
        {
            lock (_g)
            {
                Directory.CreateDirectory(HcPaths.LogDir); var f = new FileInfo(Today);
                if (!f.Exists) foreach (var o in new DirectoryInfo(HcPaths.LogDir).GetFiles("herbcloud-*.log").Where(x => x.LastWriteTime < DateTime.Now.AddDays(-30))) o.Delete();
                if (f.Exists && f.Length > 20 << 20) return; // 기록 때문에 디스크가 차지 않게
                File.AppendAllText(f.FullName, s);
            }
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
    }
    sealed class L(FileLog p, string cat) : ILogger
    {
        public IDisposable? BeginScope<T>(T s) where T : notnull => null;
        public bool IsEnabled(LogLevel l) => l >= LogLevel.Information;
        public void Log<T>(LogLevel l, EventId id, T s, Exception? e, Func<T, Exception?, string> f)
        { if (IsEnabled(l)) p.Write($"{DateTime.Now:HH:mm:ss} [{(l >= LogLevel.Error ? "오류" : l == LogLevel.Warning ? "주의" : "정보")}] {cat}: {f(s, e)}{(e is null ? "" : "\n" + e)}\n"); }
    }
}
