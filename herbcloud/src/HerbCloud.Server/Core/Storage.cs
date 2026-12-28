using System.Text.Json;
using HerbCloud.Shared;
using Microsoft.Data.Sqlite;

namespace HerbCloud.Server.Core;

public sealed class StorageMarker
{
    public string App { get; set; } = "HerbCloud";
    public string Id { get; set; } = "";
    public int Schema { get; set; }
    public string Version { get; set; } = "";
    public DateTimeOffset CreatedAt { get; set; }
}

/// <summary>
/// 저장소(HerbCloud_Data) 관리. 표식(storage.json)의 번호가 맞을 때만 읽고 써요.
/// 그래서 드라이브가 빠지거나 다른 드라이브가 같은 글자를 차지해도 엉뚱한 곳에 쓰지 않아요.
/// </summary>
public sealed class Storage(Db db, ILogger<Storage> log)
{
    public static readonly string[] Dirs = ["Files", "Shared", "Private", "Trash", "Thumbnails", "Database", "Config", "Logs", "Backup", "Temp"];
    readonly object _gate = new();
    public MachineConfig Cfg { get; private set; } = MachineConfig.Load();
    /// <summary>none(설정 전) · online · offline</summary>
    public string State { get; private set; } = "none";
    public string? Problem { get; private set; }
    public DateTimeOffset? OfflineSince { get; private set; }
    /// <summary>복원 · 이전 중에는 바꾸기를 잠깐 막아요</summary>
    public string? Frozen { get; set; }
    public event Action? Online;
    public event Action<string>? WentOffline;

    public string Root => State == "online" ? Cfg.StoragePath! : throw HcException.Offline(State == "none" ? "아직 저장소를 정하지 않았어요." : "저장장치가 연결돼 있지 않아요. 연결을 확인해 주세요.");
    public string Dir(string name) => Path.Combine(Root, name);
    public string DbFile(string root) => Path.Combine(root, "Database", "herbcloud.db");

    public static string MarkerFile(string root) => Path.Combine(root, "Config", "storage.json");
    public static StorageMarker? ReadMarker(string root)
    {
        try { var m = Json.From<StorageMarker>(File.ReadAllText(MarkerFile(root))); return m is { App: "HerbCloud", Id.Length: > 0 } ? m : null; }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException) { return null; }
    }
    public static void WriteMarker(string root, StorageMarker m)
    {
        var f = MarkerFile(root);
        File.WriteAllText(f + ".tmp", JsonSerializer.Serialize(m, Json.Pretty));
        File.Move(f + ".tmp", f, true);
    }

    /// <summary>바꾸기 전에 부르는 확인: 표식을 직접 다시 읽어요.</summary>
    public void EnsureWritable()
    {
        if (Frozen != null) throw new HcException(503, "frozen", Frozen);
        var r = Root;
        if (ReadMarker(r)?.Id != Cfg.StorageId) { Check(); throw HcException.Offline(); }
    }

    /// <summary>공간 확인: 전체의 1% 또는 1GB 중 작은 만큼은 늘 남겨 둬요.</summary>
    public void EnsureSpace(long need)
    {
        var (total, free) = Platform.Space(Root);
        var keep = Math.Min(1L << 30, total / 100);
        if (free - keep < need) throw HcException.Full($"저장 공간이 부족해요. 필요한 공간 {Text.Size(need)}, 쓸 수 있는 공간 {Text.Size(Math.Max(0, free - keep))}.");
    }

    public void Start() { lock (_gate) { if (Cfg.SetupDone) Check(); } }

    /// <summary>몇 초마다 불러요. 끊기면 멈추고, 다시 꽂히면(글자가 바뀌어도) 이어요.</summary>
    public void Check()
    {
        lock (_gate)
        {
            if (!Cfg.SetupDone || Cfg.StoragePath is null) { State = "none"; return; }
            var ok = ReadMarker(Cfg.StoragePath)?.Id == Cfg.StorageId;
            if (ok && State == "online") return;
            if (!ok && Find(Cfg.StorageId!) is { } moved)
            {
                log.LogWarning("저장소 자리가 {Old} → {New} 로 바뀌어서 다시 이었어요", Cfg.StoragePath, moved);
                if (State == "online") Detach();
                Cfg.StoragePath = moved; Cfg.Save(); ok = true;
            }
            if (ok)
            {
                try
                {
                    foreach (var d in Dirs) Directory.CreateDirectory(Path.Combine(Cfg.StoragePath, d));
                    var m = ReadMarker(Cfg.StoragePath)!;
                    // 쓰던 저장소인데 DB가 사라졌으면 빈 DB를 새로 만들지 않아요 (사용자 · 권한이 없어진 것처럼 보이니까)
                    if (m.Schema > 0 && !File.Exists(DbFile(Cfg.StoragePath))) throw new HcException(500, "db_missing", "저장소의 데이터베이스 파일이 없어요. 백업에서 되살려야 해요. 파일은 그대로 있어요.");
                    db.Attach(DbFile(Cfg.StoragePath));
                    if (m.Schema != Schema.Version || m.Version != AppInfo.Version) { m.Schema = Schema.Version; m.Version = AppInfo.Version; WriteMarker(Cfg.StoragePath, m); }
                    State = "online"; Problem = null; OfflineSince = null;
                    log.LogInformation("저장소 연결됨: {Path}", Cfg.StoragePath);
                    Online?.Invoke();
                }
                catch (Exception e) when (e is HcException or SqliteException or IOException or UnauthorizedAccessException)
                { db.Detach(); Set("offline", e is HcException ? e.Message : "저장소를 열지 못했어요: " + e.Message); }
            }
            else if (State != "offline") Set("offline", "저장장치를 찾을 수 없어요. HDD 연결을 확인해 주세요.");
        }
    }

    void Set(string s, string problem)
    {
        var was = State; State = s; Problem = problem; OfflineSince ??= DateTimeOffset.UtcNow;
        if (was == "online") Detach();
        if (was != s) { log.LogError("저장소 끊김: {P}", problem); WentOffline?.Invoke(problem); }
    }
    void Detach() => db.Detach();

    /// <summary>연결된 드라이브에서 같은 번호의 저장소 찾기 (원래 있던 안쪽 위치와 맨 위 폴더를 봐요)</summary>
    public string? Find(string id)
    {
        var inner = Cfg.StoragePath is { } p && Platform.Win && p.Length > 3 ? p[3..] : HcPaths.DataFolderName;
        foreach (var d in Platform.Drives().Where(x => x.Ready))
            foreach (var rel in new[] { inner, HcPaths.DataFolderName }.Distinct())
            {
                var c = Path.Combine(d.Root, rel);
                if (ReadMarker(c)?.Id == id) return c;
            }
        return null;
    }

    public sealed record Look(string Path, string DataPath, string State, int Items, long Free, long Total, string FileSystem, string Message, StorageMarker? Marker, List<string> Sample);

    /// <summary>고른 폴더 들여다보기 (읽기만 해요). parent = 사용자가 고른 폴더 → 그 안에 HerbCloud_Data를 만들어요.</summary>
    public static Look Inspect(string parent)
    {
        if (!Path.IsPathFullyQualified(parent)) throw HcException.Bad("드라이브 글자부터 시작하는 폴더를 골라 주세요. (예: D:\\)");
        parent = Path.GetFullPath(parent);
        if (Platform.Win && parent.StartsWith(@"\\")) throw HcException.Bad("네트워크 폴더에는 저장소를 만들 수 없어요. 이 PC에 꽂힌 저장장치를 골라 주세요.");
        if (Path.GetFileName(parent.TrimEnd('\\', '/')).Equals(HcPaths.DataFolderName, StringComparison.OrdinalIgnoreCase)) parent = Path.GetDirectoryName(parent.TrimEnd('\\', '/'))!;
        if (!Directory.Exists(Path.GetPathRoot(parent) ?? parent)) throw HcException.Bad("드라이브를 찾을 수 없어요.");
        var data = Path.Combine(parent, HcPaths.DataFolderName);
        var (total, free) = Platform.Space(Platform.Win ? parent : Directory.Exists(parent) ? parent : "/");
        var fsName = Platform.Drives().FirstOrDefault(x => parent.StartsWith(x.Root, SafePath.Cmp))?.FileSystem ?? "";
        if (SafePath.IsLink(data)) return new(parent, data, "foreign", 0, free, total, fsName, "이 자리에는 바로 가기 폴더가 있어서 쓸 수 없어요.", null, []);
        if (ReadMarker(data) is { } m)
            return new(parent, data, "herbcloud", 0, free, total, fsName, "이미 HerbCloud에서 쓰던 저장소가 있어요. 그대로 이어서 쓸 수 있어요.", m, []);
        List<string> Peek(string d) { try { return [.. Directory.EnumerateFileSystemEntries(d).Select(x => Path.GetFileName(x)).Where(x => x is not ("$RECYCLE.BIN" or "System Volume Information")).Take(200)]; } catch (Exception e) when (e is UnauthorizedAccessException or IOException) { return []; } }
        if (Directory.Exists(data) && Peek(data).Count > 0)
            return new(parent, data, "foreign", Peek(data).Count, free, total, fsName, $"이 자리에 {HcPaths.DataFolderName} 폴더가 이미 있는데 HerbCloud가 만든 게 아니에요. 안의 파일을 지키려고 쓰지 않아요. 다른 폴더를 골라 주세요.", null, [.. Peek(data).Take(8)]);
        var items = Directory.Exists(parent) ? Peek(parent) : [];
        return new(parent, data, items.Count == 0 ? "empty" : "has_data", items.Count, free, total, fsName,
            items.Count == 0 ? "비어 있어요. 바로 쓸 수 있어요." : "이미 파일이 있어요. 원래 있던 파일은 하나도 건드리지 않고, 새 폴더(HerbCloud_Data)만 더 만들어요.", null, [.. items.Take(8)]);
    }

    /// <summary>새 저장소 만들기. 포맷 · 삭제는 하지 않고 폴더만 만들어요.</summary>
    public void Create(string parent)
    {
        var look = Inspect(parent);
        if (look.State is "foreign") throw HcException.Bad(look.Message);
        if (look.State is "herbcloud") throw HcException.Bad("이미 HerbCloud 저장소가 있어요. '기존 저장소 이어 쓰기'를 골라 주세요.");
        if (look.Free < 2L << 30 && Environment.GetEnvironmentVariable("HERBCLOUD_TEST_DRIVES") is null) throw HcException.Full("남은 공간이 2GB보다 적어서 저장소로 쓸 수 없어요.");
        var m = new StorageMarker { Id = Guid.NewGuid().ToString("N"), CreatedAt = DateTimeOffset.UtcNow, Schema = 0 /* DB를 새로 만들어도 된다는 뜻 */, Version = AppInfo.Version };
        MakeFolders(look.DataPath);
        WriteMarker(look.DataPath, m);
        Use(look.DataPath, m.Id);
    }

    public static void MakeFolders(string data)
    {
        try
        {
            Directory.CreateDirectory(data);
            foreach (var d in Dirs) Directory.CreateDirectory(Path.Combine(data, d));
            if (Platform.Win) Win32.LockDown(data);
        }
        catch (UnauthorizedAccessException) { throw new HcException(403, "need_acl", "이 폴더에 쓸 권한이 없어요. 관리자 승인으로 권한을 준 뒤 다시 해 주세요.", new { path = data }); }
        catch (PlatformNotSupportedException) { }
        catch (IOException e) { throw HcException.Bad("폴더를 만들지 못했어요: " + e.Message); }
    }

    /// <summary>정해진 저장소로 갈아타기 (이미 만들어진 것)</summary>
    public void Use(string data, string id)
    {
        lock (_gate)
        {
            if (State == "online") { db.Detach(); State = "offline"; }
            Cfg.StoragePath = data; Cfg.StorageId = id; Cfg.SetupDone = true; Cfg.Save();
        }
        Check();
        if (State != "online") throw new HcException(500, "storage_open", Problem ?? "저장소를 열지 못했어요.");
    }

    /// <summary>DB 파일 바꿔 끼우기: 지금 것을 안전하게 두고, 실패하면 되돌려요.</summary>
    public void SwapDb(string newDb)
    {
        lock (_gate)
        {
            var root = Root; var cur = DbFile(root); var keep = cur + ".before-" + DateTime.Now.ToString("yyyyMMdd-HHmmss");
            db.Scalar<string>("PRAGMA wal_checkpoint(TRUNCATE)");
            db.Detach(); State = "offline";
            try
            {
                foreach (var x in new[] { "-wal", "-shm" }) if (File.Exists(cur + x)) File.Move(cur + x, keep + x, true);
                File.Move(cur, keep);
                File.Copy(newDb, cur);
                Check();
                if (State != "online") throw new HcException(500, "restore_failed", Problem ?? "복원한 자료를 열지 못했어요.");
            }
            catch
            {
                db.Detach(); State = "offline";
                if (File.Exists(keep)) { if (File.Exists(cur)) File.Move(cur, cur + ".failed", true); foreach (var x in new[] { "-wal", "-shm" }) { if (File.Exists(cur + x)) File.Delete(cur + x); if (File.Exists(keep + x)) File.Move(keep + x, cur + x); } File.Move(keep, cur); }
                Check();
                throw;
            }
        }
    }

    public void SaveCfg(Action<MachineConfig> f) { lock (_gate) { f(Cfg); Cfg.Save(); } }
}

public static class AppInfo
{
    public static readonly string Version = typeof(AppInfo).Assembly.GetName().Version is { } v ? $"{v.Major}.{v.Minor}.{v.Build}" : "0.0.0";
    public static readonly DateTimeOffset StartedAt = DateTimeOffset.UtcNow;
}

public static class Text
{
    public static string Size(long b)
    {
        string[] u = ["B", "KB", "MB", "GB", "TB"]; double v = b; var i = 0;
        while (v >= 1024 && i < 4) { v /= 1024; i++; }
        return i == 0 ? $"{b}B" : $"{v:0.#}{u[i]}";
    }
}
