using System.Collections.Concurrent;
using HerbCloud.Shared;
using Microsoft.Data.Sqlite;

namespace HerbCloud.Server.Core;

/// <summary>
/// 찾기 · 최근 · 사진 목록용 색인. 진짜 자료는 언제나 HDD의 파일이고, 이건 빨리 찾으려고 만든 목록이에요.
/// 파일 탐색기나 SMB로 바꾼 것도 알아채서 맞춰요.
/// </summary>
public sealed class Indexer(Db db, Storage st, Spaces spaces, ILogger<Indexer> log) : BackgroundService
{
    readonly ConcurrentDictionary<string, long> _dirty = new();
    readonly List<FileSystemWatcher> _w = [];
    volatile bool _full = true;
    public bool Scanning { get; private set; }
    public DateTimeOffset? LastFull { get; private set; }

    static readonly EnumerationOptions Eo = new() { AttributesToSkip = FileAttributes.ReparsePoint, IgnoreInaccessible = true, ReturnSpecialDirectories = false };
    public static bool Hide(string n) => n.Equals("desktop.ini", StringComparison.OrdinalIgnoreCase) || n.Equals("Thumbs.db", StringComparison.OrdinalIgnoreCase) || n == ".DS_Store" || n.StartsWith("._") || n.StartsWith("~$");
    public static IEnumerable<FileSystemInfo> Entries(string abs) => new DirectoryInfo(abs).EnumerateFileSystemInfos("*", Eo).Where(x => !Hide(x.Name));

    const string Upsert = """
        INSERT INTO files(space_id,path,parent,name,norm,jamo,cho,ext,kind,is_dir,size,mtime,added_at,added_by)
        VALUES($sid,$path,$parent,$name,$norm,$jamo,$cho,$ext,$kind,$dir,$size,$mtime,$added,$by)
        ON CONFLICT(space_id,path) DO UPDATE SET kind=$kind,is_dir=$dir,size=$size,mtime=$mtime
        """;

    static void Put(SqliteConnection c, SqliteTransaction t, long sid, string path, FileSystemInfo i, long? added, long? by)
    {
        var dir = i is DirectoryInfo; var norm = Hangul.Norm(i.Name);
        Db.Run(c, t, Upsert, new
        {
            sid, path, parent = SafePath.Parent(path), name = SafePath.Name(path), norm, jamo = Hangul.Jamo(norm), cho = Hangul.ChoOf(norm), ext = dir ? "" : FileKinds.Ext(i.Name), kind = dir ? "dir" : FileKinds.Kind(i.Name), dir,
            size = dir ? 0 : ((FileInfo)i).Length, mtime = new DateTimeOffset(i.LastWriteTimeUtc).ToUnixTimeMilliseconds(),
            added = added ?? Math.Min(DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(), new DateTimeOffset(i.CreationTimeUtc).ToUnixTimeMilliseconds()), by
        });
    }

    const string Sub = "(path=$p OR (path>$p||'/' AND path<$p||'0'))"; // '0'은 '/' 바로 다음 글자예요

    public void Remove(long sid, string p) => db.Exec("DELETE FROM files WHERE space_id=$sid AND " + Sub, new { sid, p });

    /// <summary>파일이나 폴더 하나(안쪽까지)를 색인에 넣기</summary>
    public void Add(Space s, string rel, long? by)
    {
        var abs = spaces.Abs(s, rel); var now = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        db.Tx((c, t) =>
        {
            Db.Run(c, t, "DELETE FROM files WHERE space_id=$sid AND " + Sub, new { sid = s.Id, p = rel });
            if (Directory.Exists(abs)) Walk(c, t, s.Id, rel, new DirectoryInfo(abs), now, by);
            else if (File.Exists(abs)) Put(c, t, s.Id, rel, new FileInfo(abs), now, by);
        });
    }
    static void Walk(SqliteConnection c, SqliteTransaction t, long sid, string rel, DirectoryInfo d, long? added, long? by)
    {
        Put(c, t, sid, rel, d, added, by);
        foreach (var e in Entries(d.FullName))
        {
            var p = SafePath.Join(rel, e.Name);
            if (e is DirectoryInfo sub) Walk(c, t, sid, p, sub, added, by); else Put(c, t, sid, p, e, added, by);
        }
    }

    /// <summary>자리 옮기기: 색인 · 즐겨찾기 · 최근 · 공유 링크가 같이 따라가요.</summary>
    public void Moved(long s1, string p, long s2, string to) => db.Tx((c, t) =>
    {
        var a = new { s1, s2, p, to, par = SafePath.Parent(to), name = SafePath.Name(to), norm = Hangul.Norm(SafePath.Name(to)), jamo = Hangul.Jamo(Hangul.Norm(SafePath.Name(to))), cho = Hangul.ChoOf(Hangul.Norm(SafePath.Name(to))), ext = FileKinds.Ext(to), kind = FileKinds.Kind(to) };
        var cs = SafePath.Inside(to, p); // 대소문자만 바꾼 경우 등
        if (!cs) Db.Run(c, t, "DELETE FROM files WHERE space_id=$s2 AND (path=$to OR (path>$to||'/' AND path<$to||'0'))", a);
        Db.Run(c, t, $"UPDATE files SET space_id=$s2, parent=$to||substr(parent,length($p)+1), path=$to||substr(path,length($p)+1) WHERE space_id=$s1 AND path>$p||'/' AND path<$p||'0'", a);
        Db.Run(c, t, "UPDATE files SET space_id=$s2, path=$to, parent=$par, name=$name, norm=$norm, jamo=$jamo, cho=$cho, ext=CASE is_dir WHEN 1 THEN '' ELSE $ext END, kind=CASE is_dir WHEN 1 THEN 'dir' ELSE $kind END WHERE space_id=$s1 AND path=$p", a);
        foreach (var tb in new[] { "favorites", "recents" })
            Db.Run(c, t, $"UPDATE OR REPLACE {tb} SET space_id=$s2, path=$to||substr(path,length($p)+1) WHERE space_id=$s1 AND {Sub}", a);
        Db.Run(c, t, $"UPDATE shares SET space_id=$s2, path=$to||substr(path,length($p)+1) WHERE space_id=$s1 AND {Sub}", a);
        Db.Run(c, t, "UPDATE shares SET name=$name WHERE space_id=$s2 AND path=$to", a);
    });

    public long UsedBySpace(long sid) => db.Scalar<long>("SELECT COALESCE(SUM(size),0) FROM files WHERE space_id=$sid", new { sid });

    void SyncDir(Space s, string rel, bool deep, CancellationToken ct)
    {
        ct.ThrowIfCancellationRequested();
        if (st.State != "online") return;
        string abs;
        try { abs = spaces.Abs(s, rel); } catch (HcException) { return; }
        if (!Directory.Exists(abs))
        {
            if (rel != "" && Directory.Exists(spaces.RootAbs(s)) && Storage.ReadMarker(st.Root)?.Id == st.Cfg.StorageId) Remove(s.Id, rel);
            return;
        }
        List<FileSystemInfo> now;
        try { now = [.. Entries(abs)]; } catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return; }
        var was = db.Query("SELECT path,name,is_dir,size,mtime FROM files WHERE space_id=$sid AND parent=$rel", new { sid = s.Id, rel }, r => (path: r.Str("path"), name: r.Str("name"), dir: r.Bool("is_dir"), size: r.Long("size"), mtime: r.Long("mtime"))).Where(x => x.path != "").ToDictionary(x => x.name);
        var put = new List<FileSystemInfo>();
        foreach (var e in now)
        {
            var dir = e is DirectoryInfo;
            if (was.Remove(e.Name, out var o) && o.dir == dir && (dir || o.size == ((FileInfo)e).Length && o.mtime == new DateTimeOffset(e.LastWriteTimeUtc).ToUnixTimeMilliseconds())) continue;
            put.Add(e);
        }
        if (put.Count + was.Count > 0)
        {
            if (Storage.ReadMarker(st.Root)?.Id != st.Cfg.StorageId) return; // 훑는 사이에 뽑혔으면 지우지 않아요
            db.Tx((c, t) =>
            {
                foreach (var x in was.Values) Db.Run(c, t, "DELETE FROM files WHERE space_id=$sid AND " + Sub, new { sid = s.Id, p = x.path });
                foreach (var e in put) Put(c, t, s.Id, SafePath.Join(rel, e.Name), e, null, null);
            });
        }
        foreach (var e in now.OfType<DirectoryInfo>())
            if (deep || put.Contains(e)) SyncDir(s, SafePath.Join(rel, e.Name), true, ct);
    }

    public void RequestFull() => _full = true;
    /// <summary>시험용: 지금 바로 다 훑기</summary>
    public void FullNow(CancellationToken ct = default)
    {
        Scanning = true;
        try { foreach (var s in spaces.All()) SyncDir(s, "", true, ct); LastFull = DateTimeOffset.UtcNow; }
        finally { Scanning = false; }
    }

    void Watch()
    {
        foreach (var w in _w) w.Dispose();
        _w.Clear();
        foreach (var d in new[] { "Files", "Shared", "Private" })
            try
            {
                var top = st.Dir(d);
                var w = new FileSystemWatcher(top) { IncludeSubdirectories = true, InternalBufferSize = 64 * 1024, NotifyFilter = NotifyFilters.FileName | NotifyFilters.DirectoryName | NotifyFilters.Size | NotifyFilters.LastWrite };
                void Mark(string full)
                {
                    if (Path.GetDirectoryName(full) is { } dir && dir.Length > top.Length) _dirty[d + "/" + Path.GetRelativePath(top, dir).Replace('\\', '/')] = Environment.TickCount64;
                }
                w.Created += (_, e) => Mark(e.FullPath); w.Deleted += (_, e) => Mark(e.FullPath); w.Changed += (_, e) => Mark(e.FullPath);
                w.Renamed += (_, e) => { Mark(e.OldFullPath); Mark(e.FullPath); };
                w.Error += (_, _) => _full = true;
                w.EnableRaisingEvents = true; _w.Add(w);
            }
            catch (Exception e) when (e is IOException or ArgumentException or HcException) { log.LogWarning("바뀐 파일 알림을 켜지 못했어요: {E}", e.Message); }
    }

    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        st.Online += () => { _full = true; };
        st.WentOffline += _ => { foreach (var w in _w) w.EnableRaisingEvents = false; };
        await Task.Delay(1500, ct);
        while (!ct.IsCancellationRequested)
        {
            try
            {
                if (st.State == "online")
                {
                    if (_full || LastFull is null || DateTimeOffset.UtcNow - LastFull > TimeSpan.FromHours(6))
                    {
                        _full = false; Watch();
                        await Task.Run(() => FullNow(ct), ct);
                    }
                    var due = _dirty.Where(x => Environment.TickCount64 - x.Value > 1500).Select(x => x.Key).Take(200).ToList();
                    if (due.Count > 0)
                    {
                        var all = spaces.All();
                        foreach (var k in due)
                        {
                            _dirty.TryRemove(k, out _);
                            if (all.FirstOrDefault(x => k.Equals(x.Root, SafePath.Cmp) || k.StartsWith(x.Root + "/", SafePath.Cmp)) is { } s)
                                SyncDir(s, k.Length > s.Root.Length ? k[(s.Root.Length + 1)..] : "", false, ct);
                        }
                    }
                }
            }
            catch (OperationCanceledException) { break; }
            catch (Exception e) { log.LogWarning("색인 맞추기를 건너뛰었어요: {E}", e.Message); }
            await Task.Delay(1000, ct);
        }
    }
    public override void Dispose() { foreach (var w in _w) w.Dispose(); base.Dispose(); }
}
