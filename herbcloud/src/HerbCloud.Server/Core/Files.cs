using HerbCloud.Shared;

namespace HerbCloud.Server.Core;

public sealed record Entry(long Space, string Path, string Name, bool Dir, long Size, long Mtime, string Ext, string Kind, bool Fav = false);
public sealed record ItemRef(long Space, string Path);

/// <summary>파일 바꾸기는 모두 여기서 해요. 지우기 · 덮어쓰기는 항상 휴지통을 거쳐요.</summary>
public sealed class Files(Db db, Storage st, Spaces spaces, Indexer ix, ActivityLog act, Jobs jobs)
{
    /// <summary>이름 바꾸기 · 옮기기 · 자리 잡기는 한 번에 하나씩 (동시에 눌러도 꼬이지 않게)</summary>
    public readonly SemaphoreSlim Gate = new(1, 1);
    static long Ms(DateTime utc) => new DateTimeOffset(utc).ToUnixTimeMilliseconds();
    public static bool Exists(string abs) => File.Exists(abs) || Directory.Exists(abs);

    public static Entry ToEntry(long space, string rel, FileSystemInfo i) => i is DirectoryInfo
        ? new(space, rel, SafePath.Name(rel), true, 0, Ms(i.LastWriteTimeUtc), "", "dir")
        : new(space, rel, SafePath.Name(rel), false, ((FileInfo)i).Length, Ms(i.LastWriteTimeUtc), FileKinds.Ext(i.Name), FileKinds.Kind(i.Name));

    public Entry Info(Space s, string rel)
    {
        var abs = spaces.Abs(s, rel);
        if (Directory.Exists(abs)) return ToEntry(s.Id, rel, new DirectoryInfo(abs));
        if (File.Exists(abs)) return ToEntry(s.Id, rel, new FileInfo(abs));
        throw HcException.NotFound();
    }

    public List<Entry> List(Space s, string rel, long? favUser)
    {
        var abs = spaces.Abs(s, rel);
        if (!Directory.Exists(abs)) { st.Check(); _ = st.Root; throw HcException.NotFound("폴더를 찾을 수 없어요."); }
        var favs = favUser is null ? [] : db.Query("SELECT path FROM favorites WHERE user_id=$u AND space_id=$s", new { u = favUser, s = s.Id }, r => r.Str("path")).ToHashSet();
        return [.. Indexer.Entries(abs).Select(e => { var p = SafePath.Join(rel, e.Name); return ToEntry(s.Id, p, e) with { Fav = favs.Contains(p) }; })];
    }

    public static string FreeName(string dirAbs, string name)
    {
        if (!Exists(Path.Combine(dirAbs, name))) return name;
        var ext = Path.GetExtension(name); var stem = Path.GetFileNameWithoutExtension(name);
        if (stem.Length == 0) { stem = name; ext = ""; }
        for (var i = 2; ; i++) { var n = $"{stem} ({i}){ext}"; if (!Exists(Path.Combine(dirAbs, n))) return n; }
    }

    public void CheckQuota(Space s, long more, string? exceptUpload = null)
    {
        if (s.Kind != "private" || s.OwnerId is null) return;
        var q = db.Scalar<long?>("SELECT quota FROM users WHERE id=$id", new { id = s.OwnerId });
        if (q is null or <= 0) return;
        var used = ix.UsedBySpace(s.Id) + db.Scalar<long>("SELECT COALESCE(SUM(size),0) FROM uploads WHERE space_id=$id AND id<>$x", new { id = s.Id, x = exceptUpload ?? "" });
        if (used + more > q) throw new HcException(507, "quota", $"내 폴더에 쓸 수 있는 공간({Text.Size(q.Value)})이 부족해요.");
    }

    // ── 휴지통 ──
    (long size, int count) Measure(string abs)
    {
        if (File.Exists(abs)) return (new FileInfo(abs).Length, 1);
        long s = 0; var n = 0;
        foreach (var f in new DirectoryInfo(abs).EnumerateFiles("*", new EnumerationOptions { RecurseSubdirectories = true, AttributesToSkip = FileAttributes.ReparsePoint, IgnoreInaccessible = true })) { s += f.Length; n++; }
        return (s, n);
    }

    /// <summary>Gate를 잡고 불러야 해요.</summary>
    string ToTrash(Who? w, Space s, string rel, string reason)
    {
        var abs = spaces.Abs(s, rel); var id = Guid.NewGuid().ToString("N"); var name = SafePath.Name(rel);
        var dir = Directory.Exists(abs); var (size, count) = Measure(abs);
        var box = Path.Combine(st.Dir("Trash"), id); Directory.CreateDirectory(box);
        // 기록을 먼저 남겨요. 그래야 중간에 꺼져도 휴지통에 주인 없는 파일이 안 생겨요.
        db.Exec("INSERT INTO trash(id,space_id,path,name,is_dir,size,count,user_id,at,reason) VALUES($id,$sid,$rel,$name,$dir,$size,$count,$u,$at,$reason)",
            new { id, sid = s.Id, rel, name, dir, size, count, u = w?.User.Id, at = DateTimeOffset.UtcNow, reason });
        try { if (dir) Directory.Move(abs, Path.Combine(box, name)); else File.Move(abs, Path.Combine(box, name)); }
        catch { db.Exec("DELETE FROM trash WHERE id=$id", new { id }); try { Directory.Delete(box); } catch (IOException) { } throw; }
        Platform.ReInherit(box);
        ix.Remove(s.Id, rel);
        return id;
    }

    void Undo(string trashId, string abs)
    {
        var box = Path.Combine(st.Dir("Trash"), trashId); var src = Directory.EnumerateFileSystemEntries(box).First();
        if (Directory.Exists(src)) Directory.Move(src, abs); else File.Move(src, abs);
        Platform.ReInherit(abs);
        db.Exec("DELETE FROM trash WHERE id=$trashId", new { trashId }); Directory.Delete(box);
    }

    /// <summary>
    /// 준비된 것(src)을 자리에 놓기. conflict: ask(물어보기) · overwrite(예전 것은 휴지통) · rename · skip. 건너뛰면 null
    /// </summary>
    public async Task<string?> Place(Who w, Space s, string dirRel, string name, string src, string conflict, long? expectMtime = null, CancellationToken ct = default)
    {
        await Gate.WaitAsync(ct);
        try
        {
            st.EnsureWritable();
            var dirAbs = spaces.Abs(s, dirRel);
            if (!Directory.Exists(dirAbs)) throw HcException.NotFound("넣을 폴더가 없어졌어요.");
            var rel = SafePath.Join(dirRel, name); var abs = spaces.Abs(s, rel); string? old = null;
            if (Exists(abs))
            {
                switch (conflict)
                {
                    case "skip": return null;
                    case "rename": name = FreeName(dirAbs, name); rel = SafePath.Join(dirRel, name); abs = spaces.Abs(s, rel); break;
                    case "overwrite":
                        if (Directory.Exists(abs) != Directory.Exists(src)) throw HcException.Conflict("같은 이름의 폴더(또는 파일)가 있어서 덮어쓸 수 없어요.");
                        if (Directory.Exists(abs)) spaces.Require(w, s.Id, Need.Delete);
                        if (expectMtime is { } m && Math.Abs(Info(s, rel).Mtime - m) > 2000) throw new HcException(409, "changed", "그 사이에 다른 사람이 이 파일을 고쳤어요. 다시 열어서 확인해 주세요.");
                        old = ToTrash(w, s, rel, "overwrite"); break;
                    default: throw HcException.Conflict("같은 이름이 이미 있어요.", new { names = new[] { name } });
                }
            }
            try { if (Directory.Exists(src)) Directory.Move(src, abs); else File.Move(src, abs, false); }
            catch { if (old != null) { Undo(old, abs); ix.Add(s, rel, w.User.Id); } throw; }
            Platform.ReInherit(abs);
            ix.Add(s, rel, w.User.Id);
            return rel;
        }
        finally { Gate.Release(); }
    }

    public async Task<Entry> Mkdir(Who w, long sid, string dir, string name)
    {
        var s = spaces.Require(w, sid, Need.Write); name = SafePath.NewName(name); dir = SafePath.Rel(dir);
        await Gate.WaitAsync();
        try
        {
            st.EnsureWritable();
            var pa = spaces.Abs(s, dir); if (!Directory.Exists(pa)) throw HcException.NotFound("폴더를 찾을 수 없어요.");
            var rel = SafePath.Join(dir, name); var abs = spaces.Abs(s, rel);
            if (Exists(abs)) throw HcException.Conflict("같은 이름이 이미 있어요.", new { names = new[] { name } });
            Directory.CreateDirectory(abs); ix.Add(s, rel, w.User.Id);
            act.Add(w, "mkdir", sid, rel);
            return Info(s, rel);
        }
        finally { Gate.Release(); }
    }

    public async Task<Entry> Rename(Who w, long sid, string rel, string name)
    {
        var s = spaces.Require(w, sid, Need.Write); rel = SafePath.Rel(rel); name = SafePath.NewName(name);
        if (rel == "") throw HcException.Bad("맨 위 폴더 이름은 여기서 못 바꿔요.");
        await Gate.WaitAsync();
        try
        {
            st.EnsureWritable();
            var from = spaces.Abs(s, rel); if (!Exists(from)) throw HcException.NotFound();
            var to = SafePath.Join(SafePath.Parent(rel), name); var abs = spaces.Abs(s, to);
            if (to == rel) return Info(s, rel);
            var same = from.Equals(abs, SafePath.Cmp);
            if (Exists(abs) && !same) throw HcException.Conflict("같은 이름이 이미 있어요.", new { names = new[] { name } });
            if (Directory.Exists(from))
            {
                if (same) { var tmp = from + ".hc" + Guid.NewGuid().ToString("N")[..6]; Directory.Move(from, tmp); Directory.Move(tmp, abs); } else Directory.Move(from, abs);
            }
            else File.Move(from, abs);
            ix.Moved(sid, rel, sid, to);
            act.Add(w, "rename", sid, to, SafePath.Name(rel) + " → " + name);
            return Info(s, to);
        }
        finally { Gate.Release(); }
    }

    /// <summary>같은 자리에 겹치는 이름 찾기 (물어보기 전에)</summary>
    void AskConflicts(Space to, string dir, IEnumerable<ItemRef> items, string conflict)
    {
        if (conflict != "ask") return;
        var hit = items.Select(x => SafePath.Name(x.Path)).Where(n => Exists(spaces.Abs(to, SafePath.Join(dir, n)))).ToList();
        if (hit.Count > 0) throw HcException.Conflict($"같은 이름이 {hit.Count}개 있어요.", new { names = hit });
    }

    static void CheckInto(Space s, string rel, Space to, string dir)
    {
        if (s.Id == to.Id && SafePath.Inside(dir, rel)) throw HcException.Bad("폴더를 자기 안으로 넣을 수 없어요.");
    }

    public async Task<List<ItemRef>> Move(Who w, List<ItemRef> items, long toSid, string dir, string conflict)
    {
        dir = SafePath.Rel(dir); var to = spaces.Require(w, toSid, Need.Write);
        items = Clean(items); var list = new List<(Space s, string rel)>();
        foreach (var i in items)
        {
            // 옮기기 = 원래 자리에서 없어지는 것 → 지우기 권한도 필요해요
            var s = spaces.Require(w, i.Space, i.Space == toSid ? Need.Write : Need.Delete);
            CheckInto(s, i.Path, to, dir); list.Add((s, i.Path));
            if (i.Space != toSid) CheckQuota(to, Measure(spaces.Abs(s, i.Path)).size);
        }
        AskConflicts(to, dir, items.Where(i => !(i.Space == toSid && SafePath.Parent(i.Path) == dir)), conflict);
        var done = new List<ItemRef>();
        foreach (var (s, rel) in list)
        {
            if (s.Id == toSid && SafePath.Parent(rel) == dir) { done.Add(new(s.Id, rel)); continue; }
            await Gate.WaitAsync();
            try
            {
                st.EnsureWritable();
                var from = spaces.Abs(s, rel); if (!Exists(from)) throw HcException.NotFound($"'{SafePath.Name(rel)}'이(가) 없어졌어요.");
                var dirAbs = spaces.Abs(to, dir); if (!Directory.Exists(dirAbs)) throw HcException.NotFound("넣을 폴더가 없어졌어요.");
                var name = SafePath.Name(rel); var nrel = SafePath.Join(dir, name); var abs = spaces.Abs(to, nrel); string? old = null;
                if (Exists(abs))
                {
                    if (conflict == "skip") continue;
                    if (conflict == "rename") { name = FreeName(dirAbs, name); nrel = SafePath.Join(dir, name); abs = spaces.Abs(to, nrel); }
                    else if (conflict == "overwrite")
                    {
                        if (Directory.Exists(abs) != Directory.Exists(from)) throw HcException.Conflict("같은 이름의 폴더(또는 파일)가 있어서 덮어쓸 수 없어요.");
                        if (Directory.Exists(abs)) spaces.Require(w, toSid, Need.Delete);
                        old = ToTrash(w, to, nrel, "overwrite");
                    }
                    else throw HcException.Conflict("같은 이름이 이미 있어요.", new { names = new[] { name } });
                }
                try { if (Directory.Exists(from)) Directory.Move(from, abs); else File.Move(from, abs, false); }
                catch { if (old != null) { Undo(old, abs); ix.Add(to, nrel, w.User.Id); } throw; }
                if (s.Id != to.Id) Platform.ReInherit(abs);
                ix.Moved(s.Id, rel, to.Id, nrel);
                act.Add(w, "move", to.Id, nrel, (s.Id == to.Id ? "" : s.Name + "/") + rel + " 에서");
                done.Add(new(to.Id, nrel));
            }
            finally { Gate.Release(); }
        }
        return done;
    }

    /// <summary>고른 것 정리: 폴더와 그 안의 파일을 같이 고르면 폴더 하나만 남겨요.</summary>
    static List<ItemRef> Clean(List<ItemRef> l)
    {
        if (l is null || l.Count == 0) throw HcException.Bad("고른 것이 없어요.");
        if (l.Count > 5000) throw HcException.Bad("한 번에 5,000개까지 할 수 있어요.");
        var c = l.Select(x => new ItemRef(x.Space, SafePath.Rel(x.Path))).Distinct().ToList();
        if (c.Any(x => x.Path == "")) throw HcException.Bad("맨 위 폴더는 여기서 바꿀 수 없어요.");
        var dirs = c.ToHashSet();
        return [.. c.Where(x => { for (var p = SafePath.Parent(x.Path); p != ""; p = SafePath.Parent(p)) if (dirs.Contains(new(x.Space, p))) return false; return true; })];
    }

    public Job Copy(Who w, List<ItemRef> items, long toSid, string dir, string conflict)
    {
        dir = SafePath.Rel(dir); var to = spaces.Require(w, toSid, Need.Write); items = Clean(items); long total = 0; var count = 0;
        foreach (var i in items) { var s = spaces.Require(w, i.Space, Need.Read); CheckInto(s, i.Path, to, dir); var abs = spaces.Abs(s, i.Path); if (!Exists(abs)) throw HcException.NotFound(); var (z, n) = Measure(abs); total += z; count += n; }
        AskConflicts(to, dir, items.Where(i => !(i.Space == toSid && SafePath.Parent(i.Path) == dir)), conflict);
        st.EnsureWritable(); st.EnsureSpace(total); CheckQuota(to, total);
        return jobs.Start(w, "copy", items.Count == 1 ? $"'{SafePath.Name(items[0].Path)}' 복사" : $"{items.Count}개 복사", async (j, ct) =>
        {
            j.TotalBytes = total; j.Total = count;
            var box = Path.Combine(st.Dir("Temp"), "copy-" + j.Id); Directory.CreateDirectory(box);
            try
            {
                foreach (var i in items)
                {
                    var s = spaces.Require(w, i.Space, Need.Read); var name = SafePath.Name(i.Path); var tmp = Path.Combine(box, name);
                    await CopyTree(spaces.RootAbs(s), spaces.Abs(s, i.Path), tmp, j, ct);
                    // 같은 폴더 안에서 복사하면 묻지 않고 (2)를 붙여요
                    var here = i.Space == toSid && SafePath.Parent(i.Path) == dir;
                    var rel = await Place(w, to, dir, name, tmp, here ? "rename" : conflict == "ask" ? "rename" : conflict, null, ct);
                    if (rel != null) act.Add(w, "copy", to.Id, rel); else if (Directory.Exists(tmp)) Directory.Delete(tmp, true); else File.Delete(tmp);
                }
            }
            finally { try { Directory.Delete(box, true); } catch (IOException) { } }
        });
    }

    static async Task CopyTree(string root, string from, string to, Job j, CancellationToken ct)
    {
        ct.ThrowIfCancellationRequested();
        if (Directory.Exists(from))
        {
            Directory.CreateDirectory(to);
            foreach (var e in Indexer.Entries(from)) await CopyTree(root, e.FullName, Path.Combine(to, e.Name), j, ct);
            return;
        }
        j.Now = Path.GetFileName(from);
        await using (var i = SafePath.OpenChecked(root, from, FileMode.Open, FileAccess.Read, FileShare.Read, FileOptions.Asynchronous | FileOptions.SequentialScan))
        await using (var o = new FileStream(to, FileMode.CreateNew, FileAccess.Write, FileShare.None, 1, FileOptions.Asynchronous))
        {
            var buf = new byte[256 * 1024]; int n;
            while ((n = await i.ReadAsync(buf, ct)) > 0) { await o.WriteAsync(buf.AsMemory(0, n), ct); j.Bytes += n; }
        }
        File.SetLastWriteTimeUtc(to, File.GetLastWriteTimeUtc(from));
        j.Done++;
    }

    public async Task<int> Delete(Who w, List<ItemRef> items)
    {
        items = Clean(items); foreach (var i in items) spaces.Require(w, i.Space, Need.Delete);
        var n = 0;
        foreach (var i in items)
        {
            await Gate.WaitAsync();
            try
            {
                st.EnsureWritable();
                var s = spaces.Require(w, i.Space, Need.Delete);
                if (!Exists(spaces.Abs(s, i.Path))) { ix.Remove(s.Id, i.Path); continue; }
                ToTrash(w, s, i.Path, "delete"); n++;
                act.Add(w, "delete", s.Id, i.Path, "휴지통으로");
            }
            finally { Gate.Release(); }
        }
        return n;
    }

    public async Task<ItemRef> Restore(Who w, string id, string conflict)
    {
        var t = db.One("SELECT * FROM trash WHERE id=$id", new { id }, r => new TrashRow(r.Long("space_id"), r.Str("path"), r.Str("name"))) ?? throw HcException.NotFound();
        var s = spaces.Require(w, t.Space, Need.Write);
        await Gate.WaitAsync();
        try
        {
            st.EnsureWritable();
            var box = Path.Combine(st.Dir("Trash"), id); var src = Path.Combine(box, t.Name);
            if (!Exists(src)) { db.Exec("DELETE FROM trash WHERE id=$id", new { id }); throw HcException.NotFound("휴지통에 파일이 없어요."); }
            // 원래 폴더가 없어졌으면 다시 만들어요
            var dir = SafePath.Parent(t.Path); var dirAbs = spaces.Abs(s, dir); var made = dir;
            while (made != "" && !Directory.Exists(spaces.Abs(s, made)) && SafePath.Parent(made) is var up && up != "" && !Directory.Exists(spaces.Abs(s, up))) made = up;
            var newDir = !Directory.Exists(dirAbs); Directory.CreateDirectory(dirAbs);
            var name = t.Name;
            if (Exists(Path.Combine(dirAbs, name))) { if (conflict == "ask") throw HcException.Conflict("원래 자리에 같은 이름이 있어요.", new { names = new[] { name } }); name = FreeName(dirAbs, name); }
            var rel = SafePath.Join(dir, name); var abs = spaces.Abs(s, rel);
            if (Directory.Exists(src)) Directory.Move(src, abs); else File.Move(src, abs);
            Platform.ReInherit(abs);
            db.Exec("DELETE FROM trash WHERE id=$id", new { id }); try { Directory.Delete(box); } catch (IOException) { }
            ix.Add(s, newDir ? made : rel, w.User.Id);
            act.Add(w, "restore", s.Id, rel);
            return new(s.Id, rel);
        }
        finally { Gate.Release(); }
    }
    sealed record TrashRow(long Space, string Path, string Name);

    public void Purge(Who? w, string id)
    {
        st.EnsureWritable();
        var t = db.One("SELECT * FROM trash WHERE id=$id", new { id }, r => new TrashRow(r.Long("space_id"), r.Str("path"), r.Str("name"))) ?? throw HcException.NotFound();
        if (w != null) spaces.Require(w, t.Space, Need.Delete);
        if (!Guid.TryParseExact(id, "N", out _)) throw HcException.NotFound();
        var box = Path.Combine(st.Dir("Trash"), id);
        if (Directory.Exists(box) && !SafePath.IsLink(box)) { ClearReadOnly(box); Directory.Delete(box, true); }
        db.Exec("DELETE FROM trash WHERE id=$id", new { id });
        if (w != null) act.Add(w, "purge", t.Space, t.Path, "완전히 지움"); else act.Add(null, "자동", null, "purge", t.Space, t.Path, "휴지통 보관 기간이 지남");
    }
    static void ClearReadOnly(string dir)
    {
        foreach (var f in new DirectoryInfo(dir).EnumerateFiles("*", new EnumerationOptions { RecurseSubdirectories = true, AttributesToSkip = FileAttributes.ReparsePoint, IgnoreInaccessible = true })) if (f.IsReadOnly) f.IsReadOnly = false;
    }
}
