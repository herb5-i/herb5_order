using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using HerbCloud.Shared;

namespace HerbCloud.Server.Core;

public sealed record SnapFile(string P, long S, long M, string H);
public sealed class Snapshot
{
    public string App { get; set; } = "HerbCloud";
    public int Format { get; set; } = 1;
    public string Id { get; set; } = "";
    public DateTimeOffset At { get; set; }
    /// <summary>settings · folders · full</summary>
    public string Kind { get; set; } = "";
    public string Version { get; set; } = "";
    public int Schema { get; set; }
    public string Computer { get; set; } = "";
    public string? StorageId { get; set; }
    public List<string> Roots { get; set; } = [];
    public List<string> Dirs { get; set; } = [];
    public List<SnapFile> Files { get; set; } = [];
    public string Db { get; set; } = "";
    public long DbSize { get; set; }
    /// <summary>다른 프로그램이 쓰고 있어서 못 담은 파일</summary>
    public List<string> Skipped { get; set; } = [];
    public long Bytes => Files.Sum(x => x.S);
}
public sealed record SnapInfo(string Id, DateTimeOffset At, string Kind, string Version, int Schema, string Computer, int Files, long Bytes, int Skipped, List<string> Roots, bool Ok);
public sealed record RepoInfo(string App, string Id, DateTimeOffset CreatedAt);

/// <summary>
/// 백업 보관함. 파일 내용은 objects에 한 번만 담고(내용이 같으면 다시 안 담아요 = 증분), 
/// '그날 어떤 파일이 있었는지'는 snapshots의 목록으로 남겨요. 이전용 꾸러미도 같은 모양이에요.
/// </summary>
public sealed class Repo
{
    public const string Folder = "HerbCloud_Backup";
    public string Dir { get; }
    public RepoInfo Info { get; }
    Repo(string dir, RepoInfo i) { Dir = dir; Info = i; }
    public string Obj(string h) { if (h.Length != 64 || !h.All(char.IsAsciiHexDigit)) throw HcException.Bad("백업 목록이 망가졌어요."); return Path.Combine(Dir, "objects", h[..2], h); }
    string SnapFile(string id) { if (id.Length is < 10 or > 40 || !id.All(c => char.IsAsciiLetterOrDigit(c) || c == '-')) throw HcException.NotFound("백업을 찾을 수 없어요."); return Path.Combine(Dir, "snapshots", id + ".json"); }

    public static Repo? TryOpen(string parentOrDir)
    {
        foreach (var d in new[] { parentOrDir, Path.Combine(parentOrDir, Folder) })
            try { if (File.Exists(Path.Combine(d, "repo.json")) && Json.From<RepoInfo>(File.ReadAllText(Path.Combine(d, "repo.json"))) is { App: "HerbCloud" } i) return new Repo(d, i); }
            catch (Exception e) when (e is IOException or JsonException or UnauthorizedAccessException) { }
        return null;
    }
    public static Repo OpenOrCreate(string parent)
    {
        if (TryOpen(parent) is { } r) return r;
        var d = Path.Combine(parent, Folder);
        try
        {
            if (Directory.Exists(d) && Directory.EnumerateFileSystemEntries(d).Any()) throw HcException.Bad($"이 자리에 {Folder} 폴더가 이미 있는데 HerbCloud 백업이 아니에요. 다른 자리를 골라 주세요.");
            Directory.CreateDirectory(Path.Combine(d, "objects")); Directory.CreateDirectory(Path.Combine(d, "snapshots"));
            File.WriteAllText(Path.Combine(d, "읽어 보세요.txt"), "HerbCloud 백업 폴더예요.\r\n\r\n이 폴더는 이름을 바꾸거나 안의 파일을 지우지 마세요.\r\n되살리기: HerbCloud › 백업 및 복원, 또는 새 PC의 HerbCloud 첫 설정에서 '이전 자료 불러오기'\r\n", new UTF8Encoding(true));
            var i = new RepoInfo("HerbCloud", Guid.NewGuid().ToString("N"), DateTimeOffset.UtcNow);
            File.WriteAllText(Path.Combine(d, "repo.json"), JsonSerializer.Serialize(i, Json.Pretty));
            return new Repo(d, i);
        }
        catch (UnauthorizedAccessException) { throw HcException.Forbidden("백업할 자리에 쓸 권한이 없어요. 드라이브 맨 위 말고 새 폴더를 만들어 고르거나, 관리자 승인으로 권한을 주세요."); }
    }

    public void Save(Snapshot s)
    {
        var bytes = JsonSerializer.SerializeToUtf8Bytes(s, Json.Opt); var f = SnapFile(s.Id);
        using (var fs = new FileStream(f + ".tmp", FileMode.Create)) { fs.Write(bytes); fs.Flush(true); }
        File.WriteAllText(f + ".sha256", Convert.ToHexString(SHA256.HashData(bytes)));
        File.Move(f + ".tmp", f, true);
    }
    /// <summary>목록이 멀쩡할 때만 돌려줘요.</summary>
    public Snapshot Load(string id)
    {
        var f = SnapFile(id); if (!File.Exists(f)) throw HcException.NotFound("백업을 찾을 수 없어요.");
        var b = File.ReadAllBytes(f);
        if (!File.Exists(f + ".sha256") || !File.ReadAllText(f + ".sha256").Trim().Equals(Convert.ToHexString(SHA256.HashData(b)), StringComparison.OrdinalIgnoreCase)) throw new HcException(422, "broken", "백업 목록이 망가졌어요. 다른 날짜의 백업을 골라 주세요.");
        var s = JsonSerializer.Deserialize<Snapshot>(b, Json.Opt)!;
        if (s.Format != 1) throw HcException.Bad("더 새로운 버전에서 만든 백업이에요. HerbCloud를 새 버전으로 올려 주세요.");
        foreach (var x in s.Files) if (SafePath.Rel(x.P) != x.P) throw new HcException(422, "broken", "백업 목록에 이상한 경로가 있어요.");
        foreach (var x in s.Dirs) SafePath.Rel(x);
        return s;
    }
    public List<string> Ids() => Directory.Exists(Path.Combine(Dir, "snapshots")) ? [.. Directory.EnumerateFiles(Path.Combine(Dir, "snapshots"), "*.json").Select(x => Path.GetFileNameWithoutExtension(x)).OrderDescending()] : [];
    public List<SnapInfo> List(int max = 60) => [.. Ids().Take(max).Select(id =>
    {
        try { var s = Load(id); return new SnapInfo(id, s.At, s.Kind, s.Version, s.Schema, s.Computer, s.Files.Count, s.Bytes, s.Skipped.Count, s.Roots, true); }
        catch (Exception e) when (e is HcException or IOException or JsonException) { return new SnapInfo(id, default, "", "", 0, "", 0, 0, 0, [], false); }
    })];

    /// <summary>원본 → 보관함. 읽으면서 바로 지문(SHA-256)을 떠요. (지문, 새로 담았는지)</summary>
    public async Task<(string h, bool isNew)> Put(string src, Func<int, ValueTask> tick, CancellationToken ct)
    {
        var tmp = Path.Combine(Dir, "objects", "tmp-" + Guid.NewGuid().ToString("N"));
        try
        {
            string h;
            await using (var i = new FileStream(src, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete, 1, FileOptions.Asynchronous | FileOptions.SequentialScan))
            await using (var o = new FileStream(tmp, FileMode.CreateNew, FileAccess.Write, FileShare.None, 1, FileOptions.Asynchronous)) { h = await Verified.Pump(i, o, tick, ct); o.Flush(true); }
            var dst = Obj(h); if (File.Exists(dst) && new FileInfo(dst).Length == new FileInfo(tmp).Length) { File.Delete(tmp); return (h, false); }
            Directory.CreateDirectory(Path.GetDirectoryName(dst)!); File.Move(tmp, dst, true);
            return (h, true);
        }
        finally { if (File.Exists(tmp)) File.Delete(tmp); }
    }

    /// <summary>오래된 백업 정리: 남길 백업이 쓰는 내용은 절대 지우지 않아요. 목록 하나라도 못 읽으면 아무것도 안 지워요.</summary>
    public int Prune(string kind, int keep)
    {
        var all = List(100000); if (all.Any(x => !x.Ok)) return 0;
        var drop = all.Where(x => x.Kind == kind).Skip(Math.Max(1, keep)).ToList(); if (drop.Count == 0) return 0;
        var gone = drop.Select(x => x.Id).ToHashSet(); var used = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var s in all.Where(x => !gone.Contains(x.Id))) { var m = Load(s.Id); used.Add(m.Db); foreach (var f in m.Files) used.Add(f.H); }
        foreach (var id in gone) { File.Delete(SnapFile(id)); File.Delete(SnapFile(id) + ".sha256"); }
        foreach (var f in Directory.EnumerateFiles(Path.Combine(Dir, "objects"), "*", SearchOption.AllDirectories)) if (!used.Contains(Path.GetFileName(f))) File.Delete(f);
        return drop.Count;
    }
}

public static class Verified
{
    public static async Task<string> Pump(Stream i, Stream? o, Func<int, ValueTask>? tick, CancellationToken ct)
    {
        using var sha = IncrementalHash.CreateHash(HashAlgorithmName.SHA256); var buf = new byte[256 * 1024]; int n;
        while ((n = await i.ReadAsync(buf, ct)) > 0) { sha.AppendData(buf, 0, n); if (o != null) await o.WriteAsync(buf.AsMemory(0, n), ct); if (tick != null) await tick(n); }
        return Convert.ToHexString(sha.GetHashAndReset());
    }
    public static async Task<string> HashOf(string f, Func<int, ValueTask>? tick, CancellationToken ct)
    { await using var i = new FileStream(f, FileMode.Open, FileAccess.Read, FileShare.ReadWrite, 1, FileOptions.Asynchronous | FileOptions.SequentialScan); return await Pump(i, null, tick, ct); }

    /// <summary>복사하고, 적은 것을 다시 읽어서 지문이 같은지 확인해요.</summary>
    public static async Task<string> Copy(string src, string dst, string? want, long mtime, Func<int, ValueTask>? tick, CancellationToken ct)
    {
        string h; Directory.CreateDirectory(Path.GetDirectoryName(dst)!);
        await using (var i = new FileStream(src, FileMode.Open, FileAccess.Read, FileShare.ReadWrite, 1, FileOptions.Asynchronous | FileOptions.SequentialScan))
        await using (var o = new FileStream(dst, FileMode.CreateNew, FileAccess.Write, FileShare.None, 1, FileOptions.Asynchronous)) { h = await Pump(i, o, tick, ct); o.Flush(true); }
        if (want != null && !h.Equals(want, StringComparison.OrdinalIgnoreCase)) { File.Delete(dst); throw new HcException(422, "broken", $"'{Path.GetFileName(src)}' 내용이 처음과 달라요. 저장장치에 문제가 있을 수 있어요."); }
        if (!(await HashOf(dst, null, ct)).Equals(h, StringComparison.OrdinalIgnoreCase)) { File.Delete(dst); throw new HcException(422, "broken", "적은 내용을 다시 읽어 보니 달라요. 새 저장장치 상태를 확인해 주세요."); }
        if (mtime > 0) File.SetLastWriteTimeUtc(dst, DateTimeOffset.FromUnixTimeMilliseconds(mtime).UtcDateTime);
        return h;
    }
}

public sealed class Schedule { public string Every { get; set; } = "day"; public string Time { get; set; } = "03:00"; public List<int> Days { get; set; } = []; }
public sealed record Plan(string Id, string Name, string Kind, string Target, string? RepoId, List<long>? Spaces, Schedule Schedule, int Keep, bool On, long CreatedAt, long? LastAt, bool? LastOk, string? LastMsg)
{
    public static Plan Map(Row r) => new(r.Str("id"), r.Str("name"), r.Str("kind"), r.Str("target"), r.StrN("volume"), r.StrN("spaces") is { } s ? Json.From<List<long>>(s) : null, Json.From<Schedule>(r.Str("schedule"))!, r.Int("keep"), r.Bool("on_"), r.Long("created_at"), r.LongN("last_at"), r.LongN("last_ok") is { } o ? o != 0 : null, r.StrN("last_msg"));
}

public sealed class Backups(Db db, Storage st, Spaces spaces, Indexer ix, Jobs jobs, ActivityLog act, Transfers tr, ILogger<Backups> log) : BackgroundService
{
    static readonly EnumerationOptions Eo = new() { AttributesToSkip = FileAttributes.ReparsePoint, IgnoreInaccessible = false };
    public List<Plan> Plans() => db.Query("SELECT * FROM backup_plans ORDER BY created_at", null, Plan.Map);

    /// <summary>백업 자리 확인: 저장소 안쪽(내부 Backup 제외)에는 못 만들어요.</summary>
    public (string path, bool? sameDisk) CheckTarget(string target, string kind)
    {
        if (!Path.IsPathFullyQualified(target)) throw HcException.Bad("백업할 폴더를 전체 주소로 골라 주세요. (예: E:\\백업)");
        target = Path.GetFullPath(target); var root = Path.GetFullPath(st.Root); var inner = Path.Combine(root, "Backup");
        if (target.Equals(inner, SafePath.Cmp)) { if (kind != "settings") throw HcException.Bad("파일 백업은 저장소 바깥(다른 HDD · 외장 하드)을 골라 주세요."); return (target, true); }
        if (target.Equals(root, SafePath.Cmp) || target.StartsWith(root + Path.DirectorySeparatorChar, SafePath.Cmp)) throw HcException.Bad("저장소 안쪽에는 백업할 수 없어요. 다른 저장장치를 골라 주세요.");
        if (Platform.Win && !Directory.Exists(Path.GetPathRoot(target))) throw HcException.Bad("드라이브를 찾을 수 없어요. 외장 하드가 꽂혀 있는지 봐 주세요.");
        try { Directory.CreateDirectory(target); } catch (Exception e) when (e is UnauthorizedAccessException or IOException) { throw HcException.Forbidden("이 자리에 폴더를 만들 수 없어요. 다른 폴더를 골라 주세요."); }
        return (target, Platform.SameDisk(st.Root, target));
    }

    /// <summary>외장 하드 글자가 바뀌었으면 백업 번호로 다시 찾아요.</summary>
    Repo Locate(Plan p)
    {
        if (Repo.TryOpen(p.Target) is { } r && (p.RepoId is null || r.Info.Id == p.RepoId)) return r;
        if (p.RepoId is null) return Repo.OpenOrCreate(CheckTarget(p.Target, p.Kind).path);
        if (Platform.Win && p.Target.Length > 3)
            foreach (var d in Platform.Drives().Where(x => x.Ready))
                if (Repo.TryOpen(Path.Combine(d.Root, p.Target[3..])) is { } m && m.Info.Id == p.RepoId) { db.Exec("UPDATE backup_plans SET target=$t WHERE id=$Id", new { t = Path.Combine(d.Root, p.Target[3..]), p.Id }); return m; }
        throw HcException.NotFound("백업 저장장치를 찾을 수 없어요. 외장 하드가 꽂혀 있는지 봐 주세요.");
    }

    public Job Run(Plan p, Who? w)
    {
        if (jobs.Running("backup", "import", "clone")) throw HcException.Conflict("다른 백업 · 이전 작업을 하는 중이에요. 끝난 뒤 다시 해 주세요.");
        return jobs.Start(w, "backup", p.Name, async (j, ct) =>
        {
            var at = DateTimeOffset.UtcNow;
            var run = db.Tx((c, t) => { Db.Run(c, t, "INSERT INTO backup_runs(plan_id,name,at,state) VALUES($Id,$Name,$at,'run')", new { p.Id, p.Name, at }); return Db.Val<long>(c, t, "SELECT last_insert_rowid()"); });
            try
            {
                var repo = Locate(p); db.Exec("UPDATE backup_plans SET volume=$v WHERE id=$Id", new { v = repo.Info.Id, p.Id });
                var (s, nf, nb) = await Take(repo, p.Kind, p.Spaces, j, ct);
                var pruned = repo.Prune(p.Kind, p.Keep);
                var msg = s.Kind == "settings" ? "설정 · 계정 · 권한을 담았어요." : $"파일 {s.Files.Count:N0}개 중 새로 바뀐 {nf:N0}개({Text.Size(nb)})를 담았어요.";
                if (s.Skipped.Count > 0) msg += $" 쓰는 중이라 못 담은 파일 {s.Skipped.Count}개가 있어요.";
                db.Exec("UPDATE backup_runs SET state=$state,ended_at=$end,snapshot=$sid,files=$f,new_files=$nf,bytes=$b,new_bytes=$nb,message=$msg WHERE id=$run", new { state = s.Skipped.Count > 0 ? "warn" : "ok", end = DateTimeOffset.UtcNow, sid = s.Id, f = s.Files.Count, nf, b = s.Bytes, nb, msg, run });
                db.Exec("UPDATE backup_plans SET last_at=$at,last_ok=1,last_msg=$msg WHERE id=$Id", new { at, msg, p.Id });
                if (s.Kind != "settings" || s.Skipped.Count > 0) act.Notice(s.Skipped.Count > 0 ? "warn" : "ok", "backup", $"[{p.Name}] {msg}");
                j.Result = new { snapshot = s.Id, message = msg };
                if (w != null) act.Add(w, "backup", detail: p.Name); else act.Add((long?)null, "자동", null, "backup", detail: p.Name);
            }
            catch (Exception e)
            {
                var msg = e is OperationCanceledException ? "멈췄어요." : Problems.Friendly(e);
                if (st.State == "online")
                {
                    db.Exec("UPDATE backup_runs SET state='fail',ended_at=$end,message=$msg WHERE id=$run", new { end = DateTimeOffset.UtcNow, msg, run });
                    db.Exec("UPDATE backup_plans SET last_at=$at,last_ok=0,last_msg=$msg WHERE id=$Id", new { at, msg, p.Id });
                    act.Notice("bad", "backup", $"[{p.Name}] 백업하지 못했어요. {msg}");
                }
                throw;
            }
        });
    }

    /// <summary>지금 모습을 보관함에 담기. 원본은 읽기만 해요.</summary>
    public async Task<(Snapshot s, int newFiles, long newBytes)> Take(Repo repo, string kind, List<long>? only, Job j, CancellationToken ct)
    {
        var s = new Snapshot { Id = DateTime.Now.ToString("yyyyMMdd-HHmmss") + "-" + Guid.NewGuid().ToString("N")[..4], At = DateTimeOffset.UtcNow, Kind = kind, Version = AppInfo.Version, Schema = Schema.Version, Computer = Environment.MachineName, StorageId = st.Cfg.StorageId };
        var tmp = Path.Combine(st.Dir("Temp"), "db-" + s.Id); int nf = 0; long nb = 0;
        ValueTask Tick(int n) { j.Bytes += n; return tr.Count(false, n, ct) ; }
        try
        {
            j.Now = "설정 · 계정 · 권한"; db.BackupTo(tmp);
            if (Db.Inspect(tmp) is { ok: false, detail: var d }) throw new HcException(500, "db", "자료 목록에 문제가 있어요: " + d);
            (s.Db, _) = await repo.Put(tmp, _ => ValueTask.CompletedTask, ct); s.DbSize = new FileInfo(tmp).Length;
        }
        finally { File.Delete(tmp); }

        if (kind != "settings")
        {
            var roots = kind == "full" ? new List<string> { "Files", "Shared", "Private", "Trash" } : [.. spaces.All().Where(x => only != null && only.Contains(x.Id)).Select(x => x.Root)];
            if (roots.Count == 0) throw HcException.Bad("백업할 폴더를 골라 주세요.");
            s.Roots = roots; var list = new List<(string p, FileInfo f)>(); var root = st.Root;
            void Walk(DirectoryInfo d, string rel)
            {
                ct.ThrowIfCancellationRequested(); s.Dirs.Add(rel);
                foreach (var e in d.EnumerateFileSystemInfos("*", Eo)) { var p = rel + "/" + e.Name; if (e is DirectoryInfo x) Walk(x, p); else list.Add((p, (FileInfo)e)); }
            }
            foreach (var r in roots) { var d = new DirectoryInfo(Path.Combine(root, r.Replace('/', Path.DirectorySeparatorChar))); if (!d.Exists) throw HcException.NotFound($"'{r}' 폴더를 찾을 수 없어요."); Walk(d, r); }
            var prev = new Dictionary<string, SnapFile>();
            foreach (var id in repo.Ids()) try { var m = repo.Load(id); if (m.Kind == "settings") continue; foreach (var f in m.Files) prev.TryAdd(f.P, f); if (m.Kind == "full" || prev.Count > 0) break; } catch (HcException) { }
            j.Total = list.Count;
            var need = list.Where(x => !(prev.TryGetValue(x.p, out var o) && o.S == x.f.Length)).Sum(x => x.f.Length);
            var free = Platform.Space(repo.Dir).free; if (free > 0 && free < need + (200L << 20) && Environment.GetEnvironmentVariable("HERBCLOUD_TEST_DRIVES") is null) throw HcException.Full($"백업할 저장장치의 공간이 부족해요. 필요한 공간 약 {Text.Size(need)}, 남은 공간 {Text.Size(free)}.");
            j.TotalBytes = need;
            foreach (var (p, f) in list)
            {
                ct.ThrowIfCancellationRequested(); j.Now = f.Name; j.Done++;
                try
                {
                    f.Refresh(); long size = f.Length, m = new DateTimeOffset(f.LastWriteTimeUtc).ToUnixTimeMilliseconds();
                    if (prev.TryGetValue(p, out var o) && o.S == size && o.M == m && File.Exists(repo.Obj(o.H))) { s.Files.Add(o); continue; }
                    string h; bool isNew; var tries = 0;
                    while (true) // 담는 사이에 바뀌었으면 다시 담아요
                    {
                        (h, isNew) = await repo.Put(f.FullName, Tick, ct); f.Refresh();
                        var m2 = new DateTimeOffset(f.LastWriteTimeUtc).ToUnixTimeMilliseconds(); if (f.Length == size && m2 == m) break;
                        size = f.Length; m = m2; if (++tries > 2) throw new IOException("계속 바뀌는 파일");
                    }
                    s.Files.Add(new(p, size, m, h)); if (isNew) { nf++; nb += size; }
                }
                catch (FileNotFoundException) { } // 그 사이 지워진 파일
                catch (Exception e) when (e is IOException or UnauthorizedAccessException)
                {
                    if (Storage.ReadMarker(root)?.Id != st.Cfg.StorageId || !Directory.Exists(repo.Dir)) throw;
                    if ((e.HResult & 0xFFFF) is 112 or 39) throw;
                    s.Skipped.Add(p);
                }
            }
        }
        j.Now = "목록 적기"; repo.Save(s); _ = repo.Load(s.Id);
        return (s, nf, nb);
    }

    /// <summary>담아 둔 내용을 하나하나 다시 읽어 지문을 맞춰 봐요.</summary>
    public Job Verify(string repoPath, string id, Who w) => jobs.Start(w, "verify", "백업 확인", async (j, ct) =>
    {
        var repo = Repo.TryOpen(repoPath) ?? throw HcException.NotFound("백업 폴더를 찾을 수 없어요."); var s = repo.Load(id);
        var all = s.Files.Select(x => (x.H, x.P, x.S)).Append((s.Db, "설정 · 계정 · 권한", s.DbSize)).DistinctBy(x => x.Item1).ToList();
        j.Total = all.Count; j.TotalBytes = all.Sum(x => x.Item3); var bad = new List<string>();
        foreach (var (h, p, _) in all)
        {
            ct.ThrowIfCancellationRequested(); j.Now = p; var f = repo.Obj(h);
            if (!File.Exists(f) || !(await Verified.HashOf(f, n => { j.Bytes += n; return tr.Count(false, n, ct); }, ct)).Equals(h, StringComparison.OrdinalIgnoreCase)) bad.Add(p);
            j.Done++;
        }
        j.Result = new { ok = bad.Count == 0, checkedCount = all.Count, bad = bad.Take(50) };
        act.Notice(bad.Count == 0 ? "ok" : "bad", "backup", bad.Count == 0 ? $"백업({s.At.ToLocalTime():M/d HH:mm})을 확인했어요. {all.Count:N0}개 모두 멀쩡해요." : $"백업에 망가진 파일이 {bad.Count}개 있어요. 새로 백업해 주세요.");
    });

    /// <summary>
    /// 파일 되살리기. mode: folder = 새 폴더(복원_날짜)에 · missing = 원래 자리에서 없어진 것만.
    /// 지금 있는 파일은 절대 덮어쓰지 않아요.
    /// </summary>
    public Job RestoreFiles(string repoPath, string id, List<string>? prefixes, string mode, Who w) => jobs.Start(w, "restore", "파일 되살리기", async (j, ct) =>
    {
        var repo = Repo.TryOpen(repoPath) ?? throw HcException.NotFound("백업 폴더를 찾을 수 없어요."); var s = repo.Load(id); st.EnsureWritable();
        var pick = s.Files.Where(f => !f.P.StartsWith("Trash/") && (prefixes is not { Count: > 0 } || prefixes.Any(p => SafePath.Inside(f.P, p)))).ToList();
        if (pick.Count == 0) throw HcException.Bad("되살릴 파일이 없어요.");
        st.EnsureSpace(pick.Sum(x => x.S)); j.Total = pick.Count; j.TotalBytes = pick.Sum(x => x.S);
        var tag = "복원_" + DateTime.Now.ToString("yyyyMMdd_HHmmss"); var all = spaces.All(); Space? extra = null; int done = 0, skip = 0; var touched = new Dictionary<long, Space>();
        foreach (var f in pick)
        {
            ct.ThrowIfCancellationRequested(); j.Now = SafePath.Name(f.P);
            var sp = all.FirstOrDefault(x => f.P.StartsWith(x.Root + "/", SafePath.Cmp)); string rel;
            if (sp != null) { rel = f.P[(sp.Root.Length + 1)..]; if (mode != "missing") rel = tag + "/" + rel; }
            else { extra ??= spaces.Create(tag, "admin", null); sp = extra; rel = f.P; }
            var abs = spaces.Abs(sp, rel);
            if (Files.Exists(abs)) { skip++; j.Done++; continue; }
            var tmp = Path.Combine(st.Dir("Temp"), "rs-" + Guid.NewGuid().ToString("N"));
            await Verified.Copy(repo.Obj(f.H), tmp, f.H, f.M, n => { j.Bytes += n; return tr.Count(true, n, ct); }, ct);
            try { st.EnsureWritable(); Directory.CreateDirectory(Path.GetDirectoryName(abs)!); File.Move(tmp, abs, false); Platform.ReInherit(abs); done++; } finally { if (File.Exists(tmp)) File.Delete(tmp); }
            touched[sp.Id] = sp; j.Done++;
        }
        foreach (var sp in touched.Values) if (mode != "missing" && sp != extra) ix.Add(sp, tag, w.User.Id);
        ix.RequestFull(); act.Add(w, "backup.restore", detail: $"파일 {done}개");
        j.Result = new { done, skip, folder = mode == "missing" ? null : tag };
    });

    /// <summary>계정 · 권한 · 설정 되살리기. 지금 DB는 옆에 남겨 두고, 실패하면 그대로 되돌려요.</summary>
    public async Task RestoreDb(string repoPath, string id, Who w)
    {
        var repo = Repo.TryOpen(repoPath) ?? throw HcException.NotFound("백업 폴더를 찾을 수 없어요."); var s = repo.Load(id);
        if (s.StorageId != null && s.StorageId != st.Cfg.StorageId) throw HcException.Bad("다른 저장소의 백업이에요. 새 PC의 첫 설정에서 '이전 자료 불러오기'로 써 주세요.");
        var tmp = Path.Combine(st.Dir("Temp"), "rdb-" + Guid.NewGuid().ToString("N"));
        try
        {
            st.EnsureWritable(); await Verified.Copy(repo.Obj(s.Db), tmp, s.Db, 0, null, CancellationToken.None);
            var (ok, ver, detail) = Db.Inspect(tmp); if (!ok || ver > Schema.Version) throw HcException.Bad("백업 속 자료를 쓸 수 없어요: " + detail);
            st.Frozen = "설정을 되살리는 중이에요. 잠시 뒤 다시 해 주세요.";
            st.SwapDb(tmp);
            db.Exec("DELETE FROM sessions"); db.Exec("DELETE FROM uploads");
            act.Add(w, "backup.restore", detail: "계정 · 권한 · 설정"); act.Notice("ok", "backup", $"{s.At.ToLocalTime():M/d HH:mm} 백업의 계정 · 권한 · 설정으로 되돌렸어요.");
            ix.RequestFull(); spaces.SyncAcl();
        }
        finally { st.Frozen = null; if (File.Exists(tmp)) File.Delete(tmp); }
    }

    /// <summary>예약한 때가 지났는지. PC가 꺼져 있었으면 켜진 뒤에 해요.</summary>
    public static bool Due(Schedule s, DateTimeOffset now, DateTimeOffset created, DateTimeOffset? last)
    {
        if (s.Every == "off" || !TimeOnly.TryParse(s.Time, out var t)) return false;
        for (var d = 0; d < 8; d++)
        {
            var at = new DateTimeOffset(now.Date.AddDays(-d) + t.ToTimeSpan(), now.Offset); if (at > now) continue;
            if (s.Every == "week" && !s.Days.Contains((int)at.DayOfWeek)) continue;
            return at > created && (last is null || last < at);
        }
        return false;
    }

    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        await Task.Delay(20000, ct);
        while (!ct.IsCancellationRequested)
        {
            try
            {
                if (st.State == "online" && st.Frozen is null)
                    foreach (var p in Plans().Where(x => x.On))
                    {
                        DateTimeOffset? last = p.LastAt is { } l ? DateTimeOffset.FromUnixTimeMilliseconds(l).ToLocalTime() : null;
                        // 실패했으면 30분 뒤에 다시 (하루 안에서)
                        var again = p.LastOk == false && last < DateTimeOffset.Now.AddMinutes(-30) && last > DateTimeOffset.Now.AddHours(-6);
                        if ((Due(p.Schedule, DateTimeOffset.Now, DateTimeOffset.FromUnixTimeMilliseconds(p.CreatedAt).ToLocalTime(), last) || again && p.Schedule.Every != "off") && !jobs.Running("backup", "import", "clone", "restore")) { Run(p, null); break; }
                    }
            }
            catch (Exception e) { log.LogWarning("백업 예약을 보다가 문제가 생겼어요: {E}", e.Message); }
            await Task.Delay(60000, ct);
        }
    }
}
