using System.Collections.Concurrent;

namespace HerbCloud.Server.Core;

public sealed class Transfer
{
    public string Id { get; } = Guid.NewGuid().ToString("N")[..10];
    public string Dir { get; init; } = "";       // up · down
    public string Name { get; init; } = "";
    public string User { get; init; } = "";
    public long UserId { get; init; }
    public long Total { get; set; }
    long _done;
    public long Done => Interlocked.Read(ref _done);
    public DateTimeOffset At { get; } = DateTimeOffset.UtcNow;
    public long LastTick { get; private set; } = Environment.TickCount64;
    public void Add(long n) { Interlocked.Add(ref _done, n); LastTick = Environment.TickCount64; }
    public void SetDone(long n) { Interlocked.Exchange(ref _done, n); LastTick = Environment.TickCount64; }
}

/// <summary>동시에 옮기는 개수 · 속도를 조절해서 가게 PC가 느려지지 않게 해요.</summary>
public sealed class Transfers(Settings settings)
{
    public readonly ConcurrentDictionary<string, Transfer> Active = new();
    long _up, _down;
    public (long up, long down) Totals => (Interlocked.Read(ref _up), Interlocked.Read(ref _down));
    int _now;
    long _limitTick; int _maxAt; long _bps;
    readonly object _g = new(); double _tokens; long _last = Environment.TickCount64;

    void Refresh()
    {
        if (Environment.TickCount64 - _limitTick < 5000 && _limitTick != 0) return;
        _limitTick = Environment.TickCount64;
        try { _maxAt = Math.Clamp(settings.Get("transfer.max", 8), 1, 64); _bps = Math.Max(0, settings.Get("transfer.mbps", 0)) * 1024L * 1024L; } catch (Exception) { _maxAt = 8; }
    }

    public async Task<IDisposable> Slot(CancellationToken ct)
    {
        for (var i = 0; ; i++)
        {
            Refresh();
            var n = Interlocked.Increment(ref _now);
            if (n <= _maxAt) return new Free(this);
            Interlocked.Decrement(ref _now);
            if (i > 300) throw new HcException(503, "busy", "지금 옮기는 파일이 많아요. 잠시 뒤 다시 해 주세요.");
            await Task.Delay(100, ct);
        }
    }
    sealed class Free(Transfers t) : IDisposable { int _d; public void Dispose() { if (Interlocked.Exchange(ref _d, 1) == 0) Interlocked.Decrement(ref t._now); } }

    public Transfer Begin(string dir, string name, User u, long total) { var t = new Transfer { Dir = dir, Name = name, User = u.Name, UserId = u.Id, Total = total }; Active[t.Id] = t; return t; }
    public void End(Transfer t) => Active.TryRemove(t.Id, out _);

    /// <summary>옮긴 만큼 세고, 속도 제한이 있으면 그만큼 쉬어요.</summary>
    public async ValueTask Count(bool up, int n, CancellationToken ct)
    {
        if (up) Interlocked.Add(ref _up, n); else Interlocked.Add(ref _down, n);
        Refresh();
        if (_bps <= 0) return;
        int wait;
        lock (_g)
        {
            var now = Environment.TickCount64;
            _tokens = Math.Min(_bps, _tokens + (now - _last) / 1000.0 * _bps); _last = now; _tokens -= n;
            wait = _tokens < 0 ? (int)Math.Min(2000, -_tokens * 1000 / _bps) : 0;
        }
        if (wait > 0) await Task.Delay(wait, ct);
    }
}

/// <summary>내려받기용: 파일을 조금씩 읽으며 진행률을 세요. 전체를 메모리에 올리지 않아요.</summary>
public sealed class MeterStream(Stream inner, Transfers tr, Transfer? t, IDisposable? slot) : Stream
{
    public override bool CanRead => true; public override bool CanSeek => inner.CanSeek; public override bool CanWrite => false;
    public override long Length => inner.Length;
    public override long Position { get => inner.Position; set => inner.Position = value; }
    public override int Read(byte[] b, int o, int c) { var n = inner.Read(b, o, c); t?.Add(n); return n; }
    public override async ValueTask<int> ReadAsync(Memory<byte> b, CancellationToken ct = default)
    {
        var n = await inner.ReadAsync(b, ct);
        t?.Add(n); await tr.Count(false, n, ct);
        return n;
    }
    public override Task<int> ReadAsync(byte[] b, int o, int c, CancellationToken ct) => ReadAsync(b.AsMemory(o, c), ct).AsTask();
    public override long Seek(long o, SeekOrigin s) => inner.Seek(o, s);
    public override void Flush() { }
    public override void SetLength(long v) => throw new NotSupportedException();
    public override void Write(byte[] b, int o, int c) => throw new NotSupportedException();
    bool _d;
    void Done() { if (_d) return; _d = true; if (t != null) tr.End(t); slot?.Dispose(); }
    protected override void Dispose(bool d) { if (d) { inner.Dispose(); Done(); } base.Dispose(d); }
    public override async ValueTask DisposeAsync() { await inner.DisposeAsync(); Done(); GC.SuppressFinalize(this); }
}

public sealed class Job
{
    public string Id { get; } = Guid.NewGuid().ToString("N");
    public long UserId { get; init; }
    public string Kind { get; init; } = "";
    public string Title { get; init; } = "";
    /// <summary>run · done · fail · cancel</summary>
    public string State { get; set; } = "run";
    public long Total { get; set; }
    public long Done { get; set; }
    public long Bytes { get; set; }
    public long TotalBytes { get; set; }
    public string? Now { get; set; }
    public string? Error { get; set; }
    public object? Result { get; set; }
    public DateTimeOffset At { get; } = DateTimeOffset.UtcNow;
    public DateTimeOffset? EndedAt { get; set; }
    internal CancellationTokenSource Cts { get; } = new();
}

/// <summary>오래 걸리는 일(복사 · 백업 · 이전)을 뒤에서 하면서 진행률을 알려 줘요.</summary>
public sealed class Jobs(ILogger<Jobs> log)
{
    readonly ConcurrentDictionary<string, Job> _j = new();
    public Job Start(Who? w, string kind, string title, Func<Job, CancellationToken, Task> run)
    {
        var j = new Job { UserId = w?.User.Id ?? 0, Kind = kind, Title = title };
        foreach (var o in _j.Values.Where(x => x.EndedAt < DateTimeOffset.UtcNow.AddHours(-1))) _j.TryRemove(o.Id, out _);
        _j[j.Id] = j;
        _ = Task.Run(async () =>
        {
            try { await run(j, j.Cts.Token); j.State = "done"; }
            catch (OperationCanceledException) { j.State = "cancel"; j.Error = "멈췄어요."; }
            catch (HcException e) { j.State = "fail"; j.Error = e.Message; }
            catch (Exception e) { j.State = "fail"; j.Error = Problems.Friendly(e); log.LogError(e, "작업 실패: {T}", title); }
            j.EndedAt = DateTimeOffset.UtcNow;
        });
        return j;
    }
    public Job? Get(string id) => _j.GetValueOrDefault(id);
    public IEnumerable<Job> All => _j.Values;
    public bool Running(params string[] kinds) => _j.Values.Any(x => x.State == "run" && kinds.Contains(x.Kind));
}

public static class Problems
{
    static bool Full(Exception e) => e is IOException && (e.HResult & 0xFFFF) is 112 or 39 or 28 && e is not FileNotFoundException || e is Microsoft.Data.Sqlite.SqliteException { SqliteErrorCode: 13 };
    /// <summary>화면이 '멈출지 · 다시 해 볼지' 정할 수 있게 상태 번호도 맞춰요</summary>
    public static (int status, string code) Kind(Exception e) => Full(e) ? (507, "no_space")
        : e is UnauthorizedAccessException || Platform.Win && e is IOException && (e.HResult & 0xFFFF) is 32 or 33 ? (409, "in_use") : (500, "error");
    /// <summary>Windows 오류를 쉬운 말로</summary>
    public static string Friendly(Exception e)
    {
        var code = e.HResult & 0xFFFF;
        return e switch
        {
            HcException h => h.Message,
            UnauthorizedAccessException => "파일을 바꿀 권한이 없어요. 읽기 전용이거나 다른 프로그램이 쓰고 있을 수 있어요.",
            PathTooLongException => "폴더 이름들이 너무 길어서 저장할 수 없어요.",
            IOException when Platform.Win && code is 32 or 33 => "다른 프로그램에서 열려 있는 파일이에요. 닫고 다시 해 주세요.",
            IOException when code is 112 or 39 or 28 => "저장 공간이 부족해요.",
            IOException when Platform.Win && code is 21 or 55 or 1167 or 433 or 483 => "저장장치가 끊겼어요. 연결을 확인해 주세요.",
            IOException when Platform.Win && code == 206 => "폴더 이름들이 너무 길어서 저장할 수 없어요.",
            Microsoft.Data.Sqlite.SqliteException { SqliteErrorCode: 13 } => "저장 공간이 부족해요.",
            Microsoft.Data.Sqlite.SqliteException => "자료 목록을 읽거나 쓰지 못했어요. 저장장치 상태를 확인해 주세요.",
            _ => "처리하지 못했어요. 잠시 뒤 다시 해 주세요.",
        };
    }
}
