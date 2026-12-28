using System.Collections.Concurrent;
using HerbCloud.Shared;

namespace HerbCloud.Server.Core;

public sealed record UploadStart(long Space, string? Dir, string Name, long Size, long? Mtime, string? Conflict, long? ExpectMtime, string? RelDir);
public sealed record UploadRow(string Id, long UserId, long Space, string Dir, string Name, long Size, long? Mtime, string Conflict, long? ExpectMtime, long CreatedAt, long UpdatedAt)
{
    public static UploadRow Map(Row r) => new(r.Str("id"), r.Long("user_id"), r.Long("space_id"), r.Str("dir"), r.Str("name"), r.Long("size"), r.LongN("mtime"), r.Str("conflict"), r.LongN("expect_mtime"), r.Long("created_at"), r.Long("updated_at"));
}

/// <summary>
/// 나눠 올리기. 조각은 Temp에 이어 붙이고, 다 오면 진짜 자리에 한 번에 놓아요.
/// 끊겨도 받은 만큼(파일 길이)부터 이어서 올려요. 반쯤 올라간 파일이 폴더에 보이는 일은 없어요.
/// </summary>
public sealed class Uploads(Db db, Storage st, Spaces spaces, Files files, Settings settings, Transfers tr, ActivityLog act, ILogger<Uploads> log)
{
    public const int Chunk = 8 * 1024 * 1024;
    readonly ConcurrentDictionary<string, SemaphoreSlim> _lock = new();
    readonly ConcurrentDictionary<string, Transfer> _t = new();
    string Tmp(string id) => Path.Combine(st.Dir("Temp"), "up-" + id + ".part");
    static long Now => DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();

    public async Task<(string id, long offset)> Start(Who w, UploadStart q)
    {
        var s = spaces.Require(w, q.Space, Need.Write);
        var dir = SafePath.Rel(q.Dir); var name = SafePath.NewName(q.Name);
        if (q.Size < 0) throw HcException.Bad("파일 크기가 이상해요.");
        var max = settings.Get("upload.maxGb", 0L) << 30;
        if (max > 0 && q.Size > max) throw new HcException(413, "too_big", $"한 파일은 {Text.Size(max)}까지 올릴 수 있어요.");
        st.EnsureWritable();
        if (!Directory.Exists(spaces.Abs(s, dir))) throw HcException.NotFound("넣을 폴더가 없어요.");
        // 폴더째 올리기: 안쪽 폴더를 만들어요
        if (!string.IsNullOrEmpty(q.RelDir))
            foreach (var part in q.RelDir.Split('/', StringSplitOptions.RemoveEmptyEntries))
            {
                var n = SafePath.NewName(part); var next = SafePath.Join(dir, n);
                if (!Directory.Exists(spaces.Abs(s, next)))
                    try { await files.Mkdir(w, s.Id, dir, n); } catch (HcException e) when (e.Status == 409 && Directory.Exists(spaces.Abs(s, next))) { }
                dir = next;
            }
        var conflict = q.Conflict is "overwrite" or "rename" or "skip" ? q.Conflict : "ask";
        if (conflict == "ask" && Files.Exists(spaces.Abs(s, SafePath.Join(dir, name)))) throw HcException.Conflict("같은 이름이 이미 있어요.", new { names = new[] { name } });
        // 다른 사람이 올리는 중인 것까지 더해서 공간을 봐요
        var pending = db.Query("SELECT id,size FROM uploads", null, r => (id: r.Str("id"), size: r.Long("size"))).Sum(x => Math.Max(0, x.size - (File.Exists(Tmp(x.id)) ? new FileInfo(Tmp(x.id)).Length : 0)));
        st.EnsureSpace(q.Size + pending); files.CheckQuota(s, q.Size);
        if (db.Scalar<long>("SELECT COUNT(*) FROM uploads WHERE user_id=$Id", new { w.User.Id }) > 2000) throw HcException.Bad("끝나지 않은 올리기가 너무 많아요. 먼저 정리해 주세요.");
        var id = Guid.NewGuid().ToString("N");
        db.Exec("INSERT INTO uploads VALUES($id,$u,$s,$dir,$name,$Size,$Mtime,$conflict,$ExpectMtime,$Now,$Now)", new { id, u = w.User.Id, s = s.Id, dir, name, q.Size, q.Mtime, conflict, q.ExpectMtime, Now });
        return (id, 0);
    }

    public UploadRow Get(Who w, string id)
    {
        var u = db.One("SELECT * FROM uploads WHERE id=$id AND user_id=$u", new { id, u = w.User.Id }, UploadRow.Map) ?? throw HcException.NotFound("올리던 기록이 없어요. 처음부터 다시 올려 주세요.");
        spaces.Require(w, u.Space, Need.Write);
        return u;
    }
    public long Offset(string id) { var f = new FileInfo(Tmp(id)); return f.Exists ? f.Length : 0; }
    public List<(UploadRow u, long offset)> Mine(Who w) => [.. db.Query("SELECT * FROM uploads WHERE user_id=$Id ORDER BY created_at", new { w.User.Id }, UploadRow.Map).Select(u => (u, Offset(u.Id)))];

    public async Task<long> Append(Who w, string id, long offset, Stream body, CancellationToken ct)
    {
        var u = Get(w, id); var g = _lock.GetOrAdd(id, _ => new(1, 1));
        if (!await g.WaitAsync(TimeSpan.FromSeconds(20), ct)) throw new HcException(409, "upload_busy", "이 파일은 다른 창에서 올리는 중이에요.");
        try
        {
            st.EnsureWritable();
            var at = Offset(id);
            if (at != offset) throw new HcException(409, "offset", "이어 올릴 자리가 달라요.", new { offset = at });
            using var slot = await tr.Slot(ct);
            var t = _t.GetOrAdd(id, _ => tr.Begin("up", u.Name, w.User, u.Size)); t.SetDone(at);
            await using var fs = new FileStream(Tmp(id), FileMode.Append, FileAccess.Write, FileShare.Read, 1, FileOptions.Asynchronous);
            var buf = System.Buffers.ArrayPool<byte>.Shared.Rent(128 * 1024);
            try
            {
                int n;
                while ((n = await body.ReadAsync(buf, ct)) > 0)
                {
                    if (at + n > u.Size) throw HcException.Bad("처음 알려 준 크기보다 파일이 커요.");
                    await fs.WriteAsync(buf.AsMemory(0, n), CancellationToken.None);
                    at += n; t.Add(n); await tr.Count(true, n, ct);
                }
            }
            finally { System.Buffers.ArrayPool<byte>.Shared.Return(buf); }
            db.Exec("UPDATE uploads SET updated_at=$Now WHERE id=$id", new { Now, id });
            return at;
        }
        finally { g.Release(); }
    }

    public async Task<string?> Finish(Who w, string id, string? conflict)
    {
        var u = Get(w, id); var g = _lock.GetOrAdd(id, _ => new(1, 1));
        await g.WaitAsync();
        try
        {
            u = Get(w, id); st.EnsureWritable();
            var tmp = Tmp(id);
            if (u.Size == 0 && !File.Exists(tmp)) File.Create(tmp).Dispose();
            if (Offset(id) != u.Size) throw new HcException(409, "offset", "아직 다 올라오지 않았어요.", new { offset = Offset(id) });
            await using (var fs = new FileStream(tmp, FileMode.Open, FileAccess.ReadWrite, FileShare.None)) fs.Flush(true); // HDD에 확실히 적은 다음 놓아요
            var s = spaces.Require(w, u.Space, Need.Write);
            files.CheckQuota(s, u.Size, id);
            if (u.Mtime is { } m && m > 0 && m < Now + 86400000L) try { File.SetLastWriteTimeUtc(tmp, DateTimeOffset.FromUnixTimeMilliseconds(m).UtcDateTime); } catch (Exception e) when (e is ArgumentException or IOException) { }
            var rel = await files.Place(w, s, u.Dir, u.Name, tmp, conflict is "overwrite" or "rename" or "skip" ? conflict : u.Conflict, u.ExpectMtime);
            Drop(id);
            if (rel != null) act.Add(w, "upload", s.Id, rel, Text.Size(u.Size));
            return rel;
        }
        finally { g.Release(); }
    }

    void Drop(string id)
    {
        db.Exec("DELETE FROM uploads WHERE id=$id", new { id });
        if (_t.TryRemove(id, out var t)) tr.End(t);
        try { File.Delete(Tmp(id)); } catch (IOException) { }
        _lock.TryRemove(id, out _);
    }
    public async Task Cancel(Who w, string id)
    {
        Get(w, id); var g = _lock.GetOrAdd(id, _ => new(1, 1)); await g.WaitAsync();
        try { Drop(id); } finally { g.Release(); }
    }

    /// <summary>7일 넘게 안 이어진 올리기와 주인 없는 임시 파일 정리 (Temp 안만)</summary>
    public void Sweep()
    {
        foreach (var t in _t.Where(x => Environment.TickCount64 - x.Value.LastTick > 60000)) if (_t.TryRemove(t.Key, out var x)) tr.End(x);
        foreach (var id in db.Query("SELECT id FROM uploads WHERE updated_at<$old", new { old = Now - 7 * 86400000L }, r => r.Str("id"))) Drop(id);
        var live = db.Query("SELECT id FROM uploads", null, r => "up-" + r.Str("id") + ".part").ToHashSet();
        foreach (var f in new DirectoryInfo(st.Dir("Temp")).EnumerateFiles("up-*.part"))
            if (!live.Contains(f.Name) && f.LastWriteTimeUtc < DateTime.UtcNow.AddHours(-1)) try { f.Delete(); } catch (IOException e) { log.LogDebug("{E}", e.Message); }
    }
}
