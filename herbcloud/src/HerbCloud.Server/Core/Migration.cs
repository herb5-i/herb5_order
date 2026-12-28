using HerbCloud.Shared;

namespace HerbCloud.Server.Core;

/// <summary>
/// 미니 PC 이전. A: 쓰던 HDD를 그대로 꽂아 이어 쓰기(Attach) · B: 이전 꾸러미에서 새 저장장치로(Import) · 같은 PC에서 저장장치 바꾸기(Clone).
/// 원본은 어느 경우에도 읽기만 해요. 새 자리에 다 만들고 확인이 끝난 다음에만 갈아타요.
/// </summary>
public sealed class Migration(Db db, Storage st, Settings settings, Indexer ix, Spaces spaces, Backups backups, Jobs jobs, ActivityLog act, Transfers tr)
{
    public sealed record Check(int Users, int Spaces, long Files, long Found, long Missing, List<string> Sample, bool Moved, string Version);

    public Check Attach(string parent)
    {
        var look = Storage.Inspect(parent);
        if (look.State != "herbcloud" || look.Marker is null) throw HcException.Bad("이 자리에는 HerbCloud 저장소가 없어요.");
        var f = st.DbFile(look.DataPath); if (!File.Exists(f)) throw new HcException(500, "db_missing", "저장소의 데이터베이스 파일이 없어요. 백업에서 되살려야 해요.");
        if (Platform.Win && !Win32.CanWrite(Path.Combine(look.DataPath, "Config"))) throw new HcException(403, "need_acl", "이 저장소에 쓸 권한이 없어요. 관리자 승인으로 권한을 준 뒤 다시 해 주세요.", new { path = look.DataPath });
        var (ok, ver, detail) = Db.Inspect(f);
        if (ver > Schema.Version) throw new HcException(409, "db_newer", "이 저장소는 더 새로운 HerbCloud에서 쓰던 거예요. 이 PC의 HerbCloud를 새 버전으로 올려 주세요.");
        if (!ok) throw new HcException(422, "broken", "저장소의 자료 목록이 망가졌어요. 백업에서 되살려 주세요. (" + detail + ")");
        // 갈아타기 전에 DB 사본을 하나 남겨요
        var keep = Path.Combine(look.DataPath, "Backup", "before-attach-" + DateTime.Now.ToString("yyyyMMdd-HHmmss") + ".db");
        Directory.CreateDirectory(Path.GetDirectoryName(keep)!); File.Copy(f, keep, true);
        if (File.Exists(f + "-wal")) File.Copy(f + "-wal", keep + "-wal", true);
        st.Use(look.DataPath, look.Marker.Id);
        LastMoved = AfterMove() || LastMoved; var moved = LastMoved;
        return Report(moved, look.Marker.Version);
    }

    Check Report(bool moved, string version)
    {
        var sp = spaces.All().ToDictionary(x => x.Id); long n = 0, found = 0; var miss = new List<string>();
        foreach (var (sid, path) in db.Query("SELECT space_id,path FROM files WHERE is_dir=0", null, r => (r.Long("space_id"), r.Str("path"))))
        {
            n++; if (sp.TryGetValue(sid, out var s) && File.Exists(Path.Combine(spaces.RootAbs(s), path.Replace('/', Path.DirectorySeparatorChar)))) found++; else if (miss.Count < 20) miss.Add((s?.Name ?? "?") + "/" + path);
        }
        return new(db.Scalar<int>("SELECT COUNT(*) FROM users"), sp.Count, n, found, n - found, miss, moved, version);
    }

    /// <summary>다른 PC에서 온 저장소면 그 PC에만 맞던 것(로그인 기기 · 파일 공유 · 외부 접속)을 새로 하게 비워요.</summary>
    public bool LastMoved { get; private set; }
    public bool AfterMove(bool force = false)
    {
        if (st.Cfg.InstallId == "") st.SaveCfg(c => c.InstallId = Guid.NewGuid().ToString("N"));
        var was = settings.Get<string>("machine.id", ""); if (was == st.Cfg.InstallId && !force) return false;
        settings.Set("machine.id", st.Cfg.InstallId);
        if (was == "") return false;
        LastMoved = true;
        var shares = db.Scalar<long>("SELECT COUNT(*) FROM spaces WHERE smb_share IS NOT NULL");
        db.Tx((c, t) => { foreach (var q in new[] { "DELETE FROM sessions", "DELETE FROM uploads", "DELETE FROM login_fails", "UPDATE spaces SET smb_share=NULL", "UPDATE users SET smb_on=0", "DELETE FROM settings WHERE key IN('remote.last','smb.on')" }) Db.Run(c, t, q); });
        spaces.SyncAcl();
        act.Notice("warn", "move", "새 컴퓨터로 옮겨 왔어요. 외부 접속" + (shares > 0 ? "과 파일 탐색기 공유(SMB)" : "") + "를 이 컴퓨터에서 다시 켜 주세요.");
        act.Add((long?)null, "시스템", null, "move", detail: "새 컴퓨터에서 저장소를 이어 받음"); ix.RequestFull();
        return true;
    }

    /// <summary>이전 꾸러미 만들기: 전부 담고, 다시 읽어 확인까지 해요. 두 번째부터는 바뀐 것만 담아서 빨라요.</summary>
    public Job Export(string target, bool freeze, Who w)
    {
        if (jobs.Running("backup", "import", "clone", "export", "restore")) throw HcException.Conflict("다른 백업 · 이전 작업을 하는 중이에요.");
        var (path, _) = backups.CheckTarget(target, "full");
        return jobs.Start(w, "export", "이전 꾸러미 만들기", async (j, ct) =>
        {
            if (freeze) st.Frozen = "다른 컴퓨터로 옮기는 중이라 잠깐 저장을 멈췄어요. 보기 · 받기는 돼요.";
            try
            {
                var repo = Repo.OpenOrCreate(path); var (s, nf, nb) = await backups.Take(repo, "full", null, j, ct);
                j.Now = "담은 것 다시 읽어 확인"; j.Done = 0; j.Bytes = 0; j.TotalBytes = s.Files.DistinctBy(x => x.H).Sum(x => x.S);
                foreach (var f in s.Files.DistinctBy(x => x.H))
                {
                    if (!(await Verified.HashOf(repo.Obj(f.H), n => { j.Bytes += n; return tr.Count(false, n, ct); }, ct)).Equals(f.H, StringComparison.OrdinalIgnoreCase)) throw new HcException(422, "broken", $"'{f.P}'을(를) 다시 읽어 보니 내용이 달라요. 저장장치를 확인해 주세요.");
                    j.Done++;
                }
                act.Add(w, "move.export", detail: Text.Size(s.Bytes));
                j.Result = new { path = repo.Dir, snapshot = s.Id, files = s.Files.Count, bytes = s.Bytes, newFiles = nf, newBytes = nb, skipped = s.Skipped.Take(30), skippedCount = s.Skipped.Count };
            }
            finally { if (freeze) st.Frozen = null; }
        });
    }

    /// <summary>이전 꾸러미 → 새 저장소. 임시 이름으로 다 만든 뒤 마지막에 이름을 붙여요. 실패하면 임시 것만 지우고 꾸러미는 그대로예요.</summary>
    public Job Import(string repoPath, string? id, string parent)
    {
        if (jobs.Running("import")) throw HcException.Conflict("이미 불러오는 중이에요.");
        var repo = Repo.TryOpen(repoPath) ?? throw HcException.NotFound("이 폴더에서 HerbCloud 백업 · 이전 꾸러미를 찾지 못했어요.");
        id ??= repo.List().FirstOrDefault(x => x is { Ok: true, Kind: "full" })?.Id ?? throw HcException.NotFound("전체를 담은 백업이 없어요. 예전 PC에서 '이전 꾸러미 만들기'를 해 주세요.");
        var look = Storage.Inspect(parent); if (look.State is "herbcloud" or "foreign") throw HcException.Bad("이 자리에는 이미 HerbCloud_Data 폴더가 있어요. 다른 저장장치나 폴더를 골라 주세요.");
        var full = Path.GetFullPath(look.DataPath); if (full.StartsWith(Path.GetFullPath(repo.Dir) + Path.DirectorySeparatorChar, SafePath.Cmp)) throw HcException.Bad("이전 꾸러미 폴더 안에는 만들 수 없어요.");
        return jobs.Start(null, "import", "이전 자료 불러오기", async (j, ct) =>
        {
            var s = repo.Load(id); if (s.Kind != "full") throw HcException.Bad("전체를 담은 백업이 아니에요.");
            if (s.Schema > Schema.Version) throw HcException.Bad("더 새로운 HerbCloud에서 만든 자료예요. 이 PC의 HerbCloud를 새 버전으로 올려 주세요.");
            j.Total = s.Files.Count; j.TotalBytes = s.Bytes;
            if (Platform.Space(Platform.Win ? parent : look.DataPath is var dp && Directory.Exists(parent) ? parent : "/").free is var free && free < s.Bytes + (1L << 30) && Environment.GetEnvironmentVariable("HERBCLOUD_TEST_DRIVES") is null) throw HcException.Full($"새 저장장치의 공간이 부족해요. 필요한 공간 {Text.Size(s.Bytes)}, 남은 공간 {Text.Size(free)}.");
            var box = look.DataPath + ".importing-" + j.Id[..6];
            try
            {
                Storage.MakeFolders(box);
                foreach (var d in s.Dirs) Directory.CreateDirectory(Path.Combine(box, SafePath.Rel(d).Replace('/', Path.DirectorySeparatorChar)));
                foreach (var f in s.Files) { ct.ThrowIfCancellationRequested(); j.Now = SafePath.Name(f.P); await Verified.Copy(repo.Obj(f.H), SafePath.Abs(box, f.P), f.H, f.M, n => { j.Bytes += n; return ValueTask.CompletedTask; }, ct); j.Done++; }
                j.Now = "계정 · 권한 · 설정"; var dbf = st.DbFile(box); await Verified.Copy(repo.Obj(s.Db), dbf, s.Db, 0, null, ct);
                var (ok, ver, detail) = Db.Inspect(dbf); if (!ok) throw new HcException(422, "broken", "이전 자료의 데이터베이스가 망가졌어요: " + detail);
                var m = new StorageMarker { Id = Guid.NewGuid().ToString("N"), Schema = ver, Version = s.Version, CreatedAt = DateTimeOffset.UtcNow }; Storage.WriteMarker(box, m);
                Directory.Move(box, look.DataPath);
                st.Use(look.DataPath, m.Id); AfterMove(true);
                j.Result = Report(true, s.Version);
            }
            catch { if (Directory.Exists(box)) try { Directory.Delete(box, true); } catch (IOException) { } throw; }
        });
    }

    /// <summary>같은 PC에서 다른 저장장치로 갈아타기. 예전 저장장치의 자료는 지우지 않고 그대로 둬요.</summary>
    public Job Clone(string parent, Who w)
    {
        if (jobs.Running("backup", "import", "clone", "export", "restore")) throw HcException.Conflict("다른 백업 · 이전 작업을 하는 중이에요.");
        var look = Storage.Inspect(parent); if (look.State is "herbcloud" or "foreign") throw HcException.Bad(look.State == "foreign" ? look.Message : "이 자리에는 이미 HerbCloud 저장소가 있어요.");
        var src = Path.GetFullPath(st.Root); if (Path.GetFullPath(look.DataPath).StartsWith(src, SafePath.Cmp)) throw HcException.Bad("지금 저장소 안쪽에는 만들 수 없어요.");
        return jobs.Start(w, "clone", "저장장치 바꾸기", async (j, ct) =>
        {
            st.Frozen = "저장장치를 바꾸는 중이라 잠깐 저장을 멈췄어요. 보기 · 받기는 돼요."; var box = look.DataPath + ".importing-" + j.Id[..6];
            try
            {
                var opt = new EnumerationOptions { RecurseSubdirectories = true, AttributesToSkip = FileAttributes.ReparsePoint };
                string[] tops = ["Files", "Shared", "Private", "Trash", "Backup"];
                var files = tops.SelectMany(t => new DirectoryInfo(Path.Combine(src, t)).EnumerateFiles("*", opt)).ToList();
                j.Total = files.Count; j.TotalBytes = files.Sum(x => x.Length);
                if (look.Free < j.TotalBytes + (1L << 30) && Environment.GetEnvironmentVariable("HERBCLOUD_TEST_DRIVES") is null) throw HcException.Full($"새 저장장치의 공간이 부족해요. 필요한 공간 {Text.Size(j.TotalBytes)}, 남은 공간 {Text.Size(look.Free)}.");
                Storage.MakeFolders(box);
                foreach (var d in tops.SelectMany(t => new DirectoryInfo(Path.Combine(src, t)).EnumerateDirectories("*", opt))) Directory.CreateDirectory(Path.Combine(box, Path.GetRelativePath(src, d.FullName)));
                foreach (var f in files) { ct.ThrowIfCancellationRequested(); j.Now = f.Name; await Verified.Copy(f.FullName, Path.Combine(box, Path.GetRelativePath(src, f.FullName)), null, new DateTimeOffset(f.LastWriteTimeUtc).ToUnixTimeMilliseconds(), n => { j.Bytes += n; return tr.Count(false, n, ct); }, ct); j.Done++; }
                db.BackupTo(st.DbFile(box)); if (Db.Inspect(st.DbFile(box)) is { ok: false, detail: var d2 }) throw new HcException(500, "db", d2);
                var m = new StorageMarker { Id = Guid.NewGuid().ToString("N"), Schema = Schema.Version, Version = AppInfo.Version, CreatedAt = DateTimeOffset.UtcNow }; Storage.WriteMarker(box, m);
                var (oldPath, oldId) = (st.Cfg.StoragePath!, st.Cfg.StorageId!);
                Directory.Move(box, look.DataPath);
                try { st.Use(look.DataPath, m.Id); } catch { st.Use(oldPath, oldId); throw; }
                spaces.SyncAcl(); ix.RequestFull(); act.Add(w, "storage.change", detail: $"{oldPath} → {look.DataPath}");
                act.Notice("ok", "storage", $"저장장치를 바꿨어요. 예전 자료는 {oldPath}에 그대로 남아 있어요.");
                j.Result = new { old = oldPath, path = look.DataPath, files = files.Count };
            }
            catch { if (Directory.Exists(box)) try { Directory.Delete(box, true); } catch (IOException) { } throw; }
            finally { st.Frozen = null; }
        });
    }
}
