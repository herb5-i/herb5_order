using System.Net;
using System.Text;
using System.Text.Json;
using HerbCloud.Remote;
using HerbCloud.Server.Core;
using HerbCloud.Shared;

namespace HerbCloud.Server.Api;

public static class AdminApi
{
    sealed record PermDto(string Subject, bool R, bool W, bool D);
    sealed record SpaceReq(string? Name, string? Kind, List<PermDto>? Perms, bool? Hidden);
    sealed record TokenReq(string Name, bool Write, List<long>? Spaces, int? Days, long? UserId);
    sealed record PlanReq(string? Name, string? Kind, string? Target, List<long>? Spaces, Schedule? Schedule, int? Keep, bool? On);
    sealed record RepoReq(string Repo, string? Id, List<string>? Paths, string? Mode, string? Password);
    sealed record PathReq(string Path, string? Password, bool? Freeze, string? Name);
    sealed record OnReq(bool On, string? Password, long? Id);
    sealed record NetReq(bool? Lan, int? Port, List<string>? ExtraHosts);
    sealed record AgentResult(string Id, bool Ok, string Message, string? ActionUrl);
    sealed record HelperResult(List<StepResult> Results, bool Cancelled);

    public static object OpView(AdminOp o) => new { o.Id, o.At, o.By, o.Title, o.State, steps = o.Steps.Select(StepText.Describe), results = o.Results.Select(x => new { x.Ok, x.Message }) };
    static object JobView(Job j) => new { j.Id, j.Kind, j.Title, j.State, j.Total, j.Done, j.Bytes, j.TotalBytes, j.Now, j.Error, j.Result, j.At, j.EndedAt };

    public static object Browse(string? path)
    {
        if (string.IsNullOrEmpty(path)) return new { path = "", parent = (string?)null, dirs = Platform.Drives().Where(x => x.Ready).Select(x => new { name = $"{(x.Label == "" ? "로컬 디스크" : x.Label)} ({x.Letter})", path = x.Root, drive = true }) };
        if (!Path.IsPathFullyQualified(path) || path.StartsWith(@"\\")) throw HcException.Bad("이 PC에 있는 폴더만 고를 수 있어요.");
        path = Path.GetFullPath(path);
        try
        {
            var l = new DirectoryInfo(path).EnumerateDirectories("*", new EnumerationOptions { AttributesToSkip = FileAttributes.System | FileAttributes.Hidden | FileAttributes.ReparsePoint, IgnoreInaccessible = true }).OrderBy(x => x.Name).Take(1000).Select(x => new { name = x.Name, path = x.FullName, drive = false });
            return new { path, parent = Platform.Drives().Any(x => Path.GetFullPath(x.Root) == path) ? "" : Path.GetDirectoryName(path), dirs = l.ToList() };
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { throw HcException.Forbidden("이 폴더를 열 수 없어요."); }
    }
    public static object MakeDir(string parent, string name)
    {
        if (!Path.IsPathFullyQualified(parent) || parent.StartsWith(@"\\")) throw HcException.Bad("이 PC에 있는 폴더만 고를 수 있어요.");
        var p = Path.Combine(Path.GetFullPath(parent), SafePath.NewName(name));
        try { Directory.CreateDirectory(p); } catch (Exception e) when (e is IOException or UnauthorizedAccessException) { throw HcException.Forbidden("이 자리에 폴더를 만들 권한이 없어요. 다른 자리를 골라 주세요."); }
        return new { path = p };
    }

    public static void Map(RouteGroupBuilder g)
    {
        // ── 홈 ──
        g.MapGet("/home", (HttpContext c, Storage st, Db db, Spaces sp, Indexer ix, PcMonitor mo, RemoteHub rh, Transfers tr, Settings settings) =>
        {
            var w = c.Who(); var ids = sp.VisibleIds(w); var adm = w.User.IsAdmin && w.Token is null; var own = adm && w.User.IsOwner; var (total, free) = Platform.Space(st.Root);
            var kinds = db.Query($"SELECT kind, COUNT(*) n, COALESCE(SUM(size),0) s FROM files WHERE is_dir=0 AND space_id IN {ids} GROUP BY kind", null, r => new { kind = r.Str("kind"), n = r.Long("n"), size = r.Long("s") });
            var now = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            return new
            {
                total, free, kinds, files = kinds.Sum(x => x.n), scanning = ix.Scanning, trash = db.Scalar<long>($"SELECT COALESCE(SUM(size),0) FROM trash WHERE space_id IN {ids}"),
                system = !adm ? null : new
                {
                    samples = mo.Samples, memTotal = mo.Mem.total, memAvail = mo.Mem.avail, startedAt = AppInfo.StartedAt, bootAt = PcMonitor.BootAt, drive = mo.Drive, sleep = mo.SleepSeconds,
                    online = !own ? null : db.Query("SELECT u.id, u.name, MAX(s.seen_at) at, COUNT(*) n FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.seen_at>$t AND s.expires_at>$now GROUP BY u.id ORDER BY at DESC", new { t = now - 5 * 60000, now }, r => new { id = r.Long("id"), name = r.Str("name"), at = r.Long("at"), n = r.Long("n") }),
                    transfers = tr.Active.Values.Where(x => (own || x.UserId == w.User.Id) && Environment.TickCount64 - x.LastTick < 15000).OrderBy(x => x.At).Select(x => new { x.Id, x.Dir, name = x.UserId == w.User.Id ? x.Name : null, x.User, x.Total, x.Done }),
                    remote = rh.Active is { } a ? new { name = rh.Manifests.FirstOrDefault(m => m.Id == a)?.Name, state = rh.State(a), fresh = rh.Fresh(a) } : null, st.Cfg.Lan,
                    backup = !own ? null : db.Query("SELECT * FROM backup_runs ORDER BY at DESC LIMIT 1", null, Run).FirstOrDefault(), plans = !own ? (long?)null : db.Scalar<long>("SELECT COUNT(*) FROM backup_plans WHERE on_=1 AND kind<>'settings'"),
                    smb = settings.Get("smb.on", false)
                }
            };
        });

        g.MapGet("/activity", (HttpContext c, Db db, Spaces sp, long? user, string? action, string? q, long? before, long? from, long? to, bool? fails) =>
        {
            var w = c.Who(); if (!w.User.IsOwner || w.Token != null) user = w.User.Id;
            var vis = sp.Visible(w).ToDictionary(x => x.s.Id, x => x.s.Name);
            // 남의 개인 폴더 일은 관리자에게도 파일 이름을 안 보여 줘요
            return db.Query("SELECT * FROM activity WHERE ($user IS NULL OR user_id=$user) AND ($action IS NULL OR action LIKE $action||'%') AND ($before IS NULL OR id<$before) AND ($from IS NULL OR at>=$from) AND ($to IS NULL OR at<$to) AND ($fails=0 OR ok=0) AND ($q IS NULL OR user_name LIKE '%'||$q||'%' OR path LIKE '%'||$q||'%' OR detail LIKE '%'||$q||'%') ORDER BY id DESC LIMIT 200",
                new { user, action = action is "" ? null : action, before, from, to, fails = fails == true, q = q is "" ? null : q }, r =>
                {
                    var s = r.LongN("space_id"); var ok = s is null || vis.ContainsKey(s.Value); var priv = !ok;
                    return new { id = r.Long("id"), at = r.Long("at"), user = r.StrN("user_name"), ip = r.StrN("ip"), action = r.Str("action"), space = s is { } x && ok ? vis[x] : priv ? "개인 폴더" : null, spaceId = ok ? s : null, path = ok ? r.StrN("path") : null, detail = r.StrN("detail"), ok = r.Bool("ok") };
                });
        });

        g.MapGet("/jobs", (HttpContext c, Jobs jobs) => { var w = c.Who(); return jobs.All.Where(x => x.UserId == w.User.Id || w.User.IsOwner && x.Kind is "backup" or "export" or "clone" or "restore" or "verify").OrderByDescending(x => x.At).Select(JobView); });
        g.MapGet("/jobs/{id}", (string id, HttpContext c, Jobs jobs) => JobView(Mine(c, jobs, id)));
        g.MapPost("/jobs/{id}/cancel", (string id, HttpContext c, Jobs jobs) => { Mine(c, jobs, id).Cts.Cancel(); return new { ok = true }; });

        var a = g.MapGroup("").Admin(); var o = g.MapGroup("").Owner(); // o = 서버관리자만: 사용자 · 저장장치 · 백업 · 이전 · 접속 기록 · 세부 설정
        o.MapGet("/notices", (Db db) => db.Query("SELECT * FROM notices ORDER BY id DESC LIMIT 100", null, r => new { id = r.Long("id"), at = r.Long("at"), level = r.Str("level"), kind = r.Str("kind"), text = r.Str("text"), seen = r.Bool("seen") }));
        o.MapPost("/notices/seen", (Db db) => { db.Exec("UPDATE notices SET seen=1 WHERE seen=0"); return new { ok = true }; });

        // ── 공유 폴더 · 권한 ──
        o.MapGet("/admin/spaces", (Spaces sp, Indexer ix, Auth auth) =>
        {
            var names = auth.All().ToDictionary(x => x.Id, x => x.Name);
            return sp.All().Select(s => new { s.Id, s.Name, s.Kind, s.SmbShare, s.Hidden, owner = s.OwnerId is { } o ? names.GetValueOrDefault(o) : null, used = ix.UsedBySpace(s.Id), perms = sp.Perms(s.Id).Select(p => new PermDto(p.subject, p.p.R, p.p.W, p.p.D)) });
        });
        o.MapPost("/admin/spaces", (SpaceReq q, HttpContext c, Spaces sp, ActivityLog act, Auth auth) =>
        {
            var w = c.Who(); if (q.Kind is not ("shared" or "admin")) throw HcException.Bad("폴더 종류를 골라 주세요.");
            var s = sp.Create(q.Name ?? "", q.Kind, null); if (q.Kind == "shared") sp.SetPerms(s.Id, Perms(q.Perms, auth)); sp.SyncAcl(s);
            act.Add(w, "space.new", s.Id, detail: s.Name); return s;
        });
        o.MapPatch("/admin/spaces/{id:long}", (long id, SpaceReq q, HttpContext c, Spaces sp, Db db, ActivityLog act, Auth auth) =>
        {
            var w = c.Who(); var s = sp.Find(id) ?? throw HcException.NotFound(); if (s.Kind == "private") throw HcException.Bad("개인 폴더는 주인만 쓸 수 있어요. 권한을 바꿀 수 없어요.");
            if (q.Name is { } n && n != s.Name) { n = SafePath.NewName(n); if (sp.All().Any(x => x.Id != id && x.Kind != "private" && x.Name.Equals(n, StringComparison.OrdinalIgnoreCase))) throw HcException.Conflict("같은 이름의 공유 폴더가 있어요."); db.Exec("UPDATE spaces SET name=$n WHERE id=$id", new { n, id }); }
            if (q.Perms != null && s.Kind == "shared") sp.SetPerms(id, Perms(q.Perms, auth));
            if (q.Hidden is { } h) db.Exec("UPDATE spaces SET hidden=$h WHERE id=$id", new { h, id }); // 감추기만 해요. 파일은 HDD에 그대로예요
            sp.SyncAcl(sp.Find(id)); act.Add(w, "space.edit", id, detail: s.Name + (q.Perms != null ? " · 권한 바꿈" : q.Hidden == true ? " · 감춤" : "")); return sp.Find(id);
        });

        // ── 설정 ──
        o.MapGet("/admin/settings", (Settings s, Storage st) => new
        {
            transferMax = s.Get("transfer.max", 8), transferMbps = s.Get("transfer.mbps", 0), uploadMaxGb = s.Get("upload.maxGb", 0L), trashDays = s.Get("trash.days", 0), logDays = s.Get("log.days", 365),
            idleMin = s.Get("session.idleMin", 720), rememberDays = s.Get("session.rememberDays", 30), origins = s.Get<List<string>>("api.origins", []), port = st.Cfg.Port, lan = st.Cfg.Lan, extraHosts = st.Cfg.ExtraHosts, version = AppInfo.Version
        });
        o.MapPost("/admin/settings", (Dictionary<string, JsonElement> q, HttpContext c, Settings s, ActivityLog act) =>
        {
            foreach (var (k, v) in q)
            {
                int N(int min, int max) => v.TryGetInt32(out var n) && n >= min && n <= max ? n : throw HcException.Bad($"{min}~{max} 사이 숫자로 적어 주세요.");
                switch (k)
                {
                    case "transferMax": s.Set("transfer.max", N(1, 64)); break;
                    case "transferMbps": s.Set("transfer.mbps", N(0, 10000)); break;
                    case "uploadMaxGb": s.Set("upload.maxGb", N(0, 100000)); break;
                    case "trashDays": s.Set("trash.days", N(0, 3650)); break;
                    case "logDays": s.Set("log.days", N(30, 3650)); break;
                    case "idleMin": s.Set("session.idleMin", N(5, 10080)); break;
                    case "rememberDays": s.Set("session.rememberDays", N(1, 365)); break;
                    case "origins":
                        var l = v.Deserialize<List<string>>() ?? []; if (l.Count > 10 || l.Any(x => !Uri.TryCreate(x, UriKind.Absolute, out var u) || u.Scheme != "https" || u.GetLeftPart(UriPartial.Authority) != x)) throw HcException.Bad("주소는 https://예시.com 처럼 적어 주세요. (뒤에 / 없이)");
                        s.Set("api.origins", l); break;
                    default: throw HcException.Bad("모르는 설정이에요: " + k);
                }
            }
            act.Add(c.Who(), "settings", detail: string.Join(", ", q.Keys)); return new { ok = true };
        });

        // ── 연동 열쇠 (Herb5 주문관리 등에서 쓸 때) ──
        o.MapGet("/admin/tokens", (Db db) => db.Query("SELECT t.*, u.name uname FROM tokens t JOIN users u ON u.id=t.user_id WHERE revoked=0 ORDER BY t.id DESC", null, r => new { id = r.Long("id"), name = r.Str("name"), user = r.Str("uname"), write = r.Str("scope") == "write", spaces = r.StrN("spaces")?.Split(',').Select(long.Parse), at = r.Long("created_at"), expires = r.LongN("expires_at"), used = r.LongN("last_used") }));
        o.MapPost("/admin/tokens", (TokenReq q, HttpContext c, Auth auth, Spaces sp, ActivityLog act) =>
        {
            var w = c.Who(); var name = q.Name.Trim(); if (name.Length is 0 or > 40) throw HcException.Bad("열쇠 이름을 적어 주세요.");
            var u = auth.Find(q.UserId ?? w.User.Id) ?? throw HcException.NotFound(); if (u.Id != w.User.Id && u.IsAdmin) throw HcException.Forbidden("다른 관리자 이름으로는 만들 수 없어요.");
            if (q.Spaces is not { Count: > 0 }) throw HcException.Bad("이 열쇠로 쓸 폴더를 골라 주세요.");
            foreach (var x in q.Spaces) if (sp.Find(x) is not { } s || !sp.Base(u, s).R) throw HcException.Bad("이 사용자가 볼 수 없는 폴더가 들어 있어요.");
            var (id, secret) = auth.NewToken(name, u.Id, q.Write, q.Spaces, q.Days is > 0 ? Math.Min(q.Days.Value, 3650) : null); act.Add(w, "token.new", detail: name); return new { id, secret };
        });
        o.MapDelete("/admin/tokens/{id:long}", (long id, HttpContext c, Db db, ActivityLog act) => { db.Exec("UPDATE tokens SET revoked=1 WHERE id=$id", new { id }); act.Add(c.Who(), "token.off"); return new { ok = true }; });

        // ── 저장장치 ──
        o.MapGet("/admin/storage", (Storage st, PcMonitor mo, Settings s) => new { path = st.Cfg.StoragePath, id = st.Cfg.StorageId, drive = mo.Drive, drives = Platform.Drives(), sleep = mo.SleepSeconds, home = HcPaths.Home });
        o.MapGet("/admin/browse", (string? path) => Browse(path));
        o.MapPost("/admin/browse", (PathReq q) => MakeDir(q.Path, q.Name ?? ""));
        o.MapPost("/admin/storage/inspect", (PathReq q, Storage st) => new { look = Storage.Inspect(q.Path), sameDisk = Platform.SameDisk(st.Root, q.Path) });
        o.MapPost("/admin/reindex", (Indexer ix) => { ix.RequestFull(); return new { ok = true }; });
        g.MapPost("/admin/storage/change", (PathReq q, HttpContext c, Auth auth, Migration m) => { auth.Confirm(c.Who(), q.Password); return new { job = m.Clone(q.Path, c.Who()).Id }; }).Owner();
        o.MapPost("/admin/storage/acl", (PathReq q, HttpContext c, Ops ops) => OpView(ops.Request(c.Who().User.Name, "폴더 권한 주기", Gate.IsLocal(c), [new() { Kind = "storage.acl", Args = new() { ["path"] = Path.GetFullPath(q.Path) } }])));

        // ── 백업 ──
        o.MapGet("/admin/backup", (Backups b, Db db, Storage st) => new
        {
            plans = b.Plans().Select(p => new { p.Id, p.Name, p.Kind, p.Target, p.Spaces, p.Schedule, p.Keep, p.On, p.LastAt, p.LastOk, p.LastMsg, sameDisk = Platform.SameDisk(st.Root, p.Target), connected = Repo.TryOpen(p.Target) != null }),
            runs = db.Query("SELECT * FROM backup_runs ORDER BY at DESC LIMIT 60", null, Run), daily = new DirectoryInfo(st.Dir("Backup")).GetFiles("herbcloud-????????.db").Select(x => x.Name).OrderDescending()
        });
        o.MapPost("/admin/backup/check", (PlanReq q, Backups b) => { var (path, same) = b.CheckTarget(q.Target ?? "", q.Kind ?? "full"); return new { path, sameDisk = same, space = Platform.Space(path) is var s ? new { s.total, s.free } : null, existing = Repo.TryOpen(path) != null }; });
        o.MapPost("/admin/backup/plans", (PlanReq q, HttpContext c, Backups b, Db db, ActivityLog act, Spaces sp) => { var id = Guid.NewGuid().ToString("N"); Save(id, q, null, b, db, sp); act.Add(c.Who(), "backup.plan", detail: q.Name); return new { id }; });
        o.MapPatch("/admin/backup/plans/{id}", (string id, PlanReq q, HttpContext c, Backups b, Db db, ActivityLog act, Spaces sp) => { var p = b.Plans().FirstOrDefault(x => x.Id == id) ?? throw HcException.NotFound(); Save(id, q, p, b, db, sp); act.Add(c.Who(), "backup.plan", detail: q.Name ?? p.Name); return new { id }; });
        o.MapDelete("/admin/backup/plans/{id}", (string id, HttpContext c, Db db, ActivityLog act) => { db.Exec("DELETE FROM backup_plans WHERE id=$id", new { id }); act.Add(c.Who(), "backup.plan", detail: "예약 지움 (담아 둔 백업은 그대로)"); return new { ok = true }; });
        o.MapPost("/admin/backup/plans/{id}/run", (string id, HttpContext c, Backups b) => new { job = b.Run(b.Plans().FirstOrDefault(x => x.Id == id) ?? throw HcException.NotFound(), c.Who()).Id });
        o.MapGet("/admin/backup/snapshots", (string repo) => { var r = Repo.TryOpen(repo) ?? throw HcException.NotFound("이 자리에서 HerbCloud 백업을 찾지 못했어요. 외장 하드가 꽂혀 있는지 봐 주세요."); return new { path = r.Dir, items = r.List() }; });
        o.MapGet("/admin/backup/files", (string repo, string id, HttpContext c, Spaces sp) =>
        {
            var s = (Repo.TryOpen(repo) ?? throw HcException.NotFound()).Load(id); var mine = sp.All();
            // 폴더(공간)마다 몇 개인지. 남의 개인 폴더는 안쪽 이름 없이 개수만
            return s.Files.Where(f => !f.P.StartsWith("Trash/")).GroupBy(f => string.Join('/', f.P.Split('/').Take(2))).Select(x => new { path = x.Key, name = mine.FirstOrDefault(m => m.Root == x.Key)?.Name ?? x.Key.Split('/')[^1], kind = x.Key.Split('/')[0], files = x.Count(), bytes = x.Sum(f => f.S) });
        });
        o.MapPost("/admin/backup/verify", (RepoReq q, HttpContext c, Backups b) => new { job = b.Verify(q.Repo, q.Id!, c.Who()).Id });
        g.MapPost("/admin/backup/restore-files", (RepoReq q, HttpContext c, Backups b, Auth auth) => { auth.Confirm(c.Who(), q.Password); return new { job = b.RestoreFiles(q.Repo, q.Id!, q.Paths, q.Mode ?? "folder", c.Who()).Id }; }).Owner();
        g.MapPost("/admin/backup/restore-db", async (RepoReq q, HttpContext c, Backups b, Auth auth) => { auth.Confirm(c.Who(), q.Password); await b.RestoreDb(q.Repo, q.Id!, c.Who()); return new { ok = true }; }).Owner();
        g.MapPost("/admin/migration/export", (PathReq q, HttpContext c, Migration m, Auth auth) => { auth.Confirm(c.Who(), q.Password); return new { job = m.Export(q.Path, q.Freeze ?? true, c.Who()).Id }; }).Owner();

        // ── 승인이 필요한 일 ──
        a.MapGet("/admin/ops", (Ops ops) => new { agent = ops.AgentAlive, items = ops.List().Take(20).Select(OpView) });
        a.MapGet("/admin/ops/{id}", (string id, Ops ops) => OpView(ops.Get(id) ?? throw HcException.NotFound()));
        a.MapDelete("/admin/ops/{id}", (string id, Ops ops) => { ops.Cancel(id); return new { ok = true }; });
        a.MapPost("/admin/autostart", (OnReq q, HttpContext c, Ops ops) => OpView(ops.Request(c.Who().User.Name, q.On ? "자동 시작 켜기" : "자동 시작 끄기", Gate.IsLocal(c), [new() { Kind = "service.autostart", Args = new() { ["on"] = q.On ? "true" : "false" } }])));
        a.MapPost("/admin/nosleep", (OnReq q, HttpContext c, Ops ops) => OpView(ops.Request(c.Who().User.Name, "절전 설정", Gate.IsLocal(c), [new() { Kind = "power.nosleep", Args = new() { ["on"] = q.On ? "true" : "false" } }])));
        a.MapPost("/admin/restart", (HttpContext c, Ops ops) => OpView(ops.Request(c.Who().User.Name, "HerbCloud 다시 시작", Gate.IsLocal(c), [new() { Kind = "service.restart" }])));
        a.MapPost("/admin/network", (NetReq q, HttpContext c, Ops ops, Storage st, ActivityLog act) =>
        {
            var w = c.Who(); if (!w.User.IsOwner) throw HcException.Forbidden("네트워크 설정은 서버관리자만 바꿀 수 있어요.");
            var port = q.Port ?? st.Cfg.Port; if (port is < 1024 or > 65000) throw HcException.Bad("포트는 1024~65000 사이로 적어 주세요."); var lan = q.Lan ?? st.Cfg.Lan;
            if (q.ExtraHosts is { } eh) { if (eh.Count > 10 || eh.Any(x => Uri.CheckHostName(x) == UriHostNameType.Unknown)) throw HcException.Bad("주소가 이상해요."); st.SaveCfg(x => x.ExtraHosts = [.. eh.Select(h => h.ToLowerInvariant())]); }
            act.Add(w, "network", detail: $"가게 안 접속 {(lan ? "켬" : "끔")} · {port}번");
            if (port == st.Cfg.Port && lan == st.Cfg.Lan) return new { op = (object?)null };
            return new { op = (object?)OpView(ops.Request(w.User.Name, lan ? "가게 안 네트워크 접속 켜기" : "네트워크 설정 바꾸기", Gate.IsLocal(c), [new() { Kind = "firewall.lan", Args = new() { ["on"] = lan ? "true" : "false", ["port"] = port.ToString() } }, new() { Kind = "service.restart" }])) };
        });
        a.MapGet("/admin/network", (Storage st, HttpContext c) => new { st.Cfg.Lan, st.Cfg.Port, local = $"http://localhost:{st.Cfg.Port}", computer = Environment.MachineName, addresses = Gate.LanAddresses().Select(x => $"http://{x}:{st.Cfg.Port}"), https = Gate.IsHttps(c) });

        // ── 파일 탐색기 공유 ──
        a.MapGet("/admin/smb", (Smb smb, Spaces sp, Auth auth) => new { on = smb.On, computer = Environment.MachineName, addresses = Gate.LanAddresses().Select(x => x.ToString()), spaces = sp.All().Where(x => !x.Hidden).Select(s => new { s.Id, s.Name, s.Kind, s.SmbShare }), users = auth.All().Where(x => !x.Disabled).Select(u => new { u.Id, u.Name, u.Login, on = u.SmbOn, account = Smb.AccountFor(u) }) });
        a.MapPost("/admin/smb", (OnReq q, HttpContext c, Smb smb) => OpView(smb.Turn(c.Who(), q.On, Gate.IsLocal(c))));
        a.MapPost("/admin/smb/share", (OnReq q, HttpContext c, Smb smb) => OpView(smb.SetShare(c.Who(), q.Id ?? 0, q.On, Gate.IsLocal(c))));
        a.MapPost("/admin/smb/user", (OnReq q, HttpContext c, Smb smb, Auth auth) => { var u = auth.Find(q.Id ?? 0) ?? throw HcException.NotFound(); if (u.Id != c.Who().User.Id && !c.Who().User.IsOwner) throw HcException.Forbidden("다른 사람의 공유 계정은 서버관리자만 바꿀 수 있어요."); return OpView(smb.SetUser(c.Who(), u, q.On, q.Password, Gate.IsLocal(c))); });
        a.MapPost("/admin/smb/relink", (HttpContext c, Smb smb) => OpView(smb.Relink(c.Who(), Gate.IsLocal(c))));

        // ── 외부 접속 ──
        a.MapGet("/admin/remote", (RemoteHub r, Ops ops) =>
        {
            var up = System.Net.NetworkInformation.NetworkInterface.GetAllNetworkInterfaces().Where(n => n.OperationalStatus == System.Net.NetworkInformation.OperationalStatus.Up).Select(n => (n.Name + " " + n.Description).ToLowerInvariant()).ToList();
            var (ready, why) = r.Ready();
            return new { agent = ops.AgentAlive, active = r.Active, candidate = r.Candidate, url = r.Url, pending = r.Pending?.Action, ready, why, connectors = r.Manifests.Select(m => new { m.Id, m.Name, m.Version, m.InstallUrl, m.HelpText, m.Preview, state = r.State(m.Id), fresh = r.Fresh(m.Id), seen = r.SeenAt(m.Id), adapter = m.AdapterNames.Any(x => up.Any(u => u.Contains(x))) }) };
        });
        a.MapPost("/admin/remote/{id}/{action}", (string id, string action, RemoteHub r, Ops ops) => { if (!ops.AgentAlive) throw NoAgent(); return new { cmd = r.Send(id, action) }; });
        a.MapGet("/admin/remote/cmd/{id}", (string id, RemoteHub r) => new { result = r.Result(id) });
        g.MapPost("/admin/remote-switch/{id}", (string id, RemoteHub r, Ops ops) => { if (!ops.AgentAlive) throw NoAgent(); return new { cmd = r.SwitchTo(id) }; }).Owner();
        g.MapPost("/admin/remote-commit", (RemoteHub r, HttpContext c, ActivityLog act) => { var old = r.Commit(); act.Add(c.Who(), "remote", detail: "외부 접속 방식을 바꿨어요"); return new { old }; }).Owner();
        g.MapPost("/admin/remote-rollback", (RemoteHub r, HttpContext c, ActivityLog act) => { var cmd = r.Rollback(); act.Add(c.Who(), "remote", detail: "예전 외부 접속으로 되돌렸어요"); return new { cmd }; }).Owner();

        // ── 상태 · 오류 기록 · 업데이트 ──
        a.MapGet("/admin/log", async (string? day) =>
        {
            if (day != null && (day.Length != 8 || !day.All(char.IsAsciiDigit))) throw HcException.Bad("날짜가 이상해요."); var f = day is null ? FileLog.Today : Path.Combine(HcPaths.LogDir, $"herbcloud-{day}.log");
            var days = Directory.Exists(HcPaths.LogDir) ? Directory.GetFiles(HcPaths.LogDir, "herbcloud-*.log").Select(x => Path.GetFileNameWithoutExtension(x)[10..]).OrderDescending().ToList() : [];
            if (!File.Exists(f)) return new { days, text = "" };
            await using var fs = new FileStream(f, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete); fs.Seek(Math.Max(0, fs.Length - 200_000), SeekOrigin.Begin); using var r = new StreamReader(fs);
            return new { days, text = await r.ReadToEndAsync() };
        });
        a.MapPost("/admin/finish", (Storage st) => { st.SaveCfg(x => x.WizardDone = true); return new { ok = true }; });
        a.MapGet("/admin/test", (Storage st, RemoteHub r, Ops ops, PcMonitor mo) =>
        {
            var l = new List<object>(); void T(string n, bool? ok, string t) => l.Add(new { name = n, ok, text = t });
            try { st.EnsureWritable(); var f = Path.Combine(st.Dir("Temp"), "test-" + Guid.NewGuid().ToString("N")); File.WriteAllText(f, "ok"); var ok = File.ReadAllText(f) == "ok"; File.Delete(f); T("저장장치 쓰기 · 읽기", ok, st.Cfg.StoragePath!); } catch (Exception e) { T("저장장치 쓰기 · 읽기", false, Problems.Friendly(e)); }
            T("이 컴퓨터에서 접속", true, $"http://localhost:{st.Cfg.Port}");
            T("가게 안 네트워크", st.Cfg.Lan ? true : null, st.Cfg.Lan ? string.Join(" · ", Gate.LanAddresses().Select(x => $"http://{x}:{st.Cfg.Port}")) : "꺼져 있어요 (외부 접속을 쓰면 켜지 않아도 돼요)");
            T("외부 접속", r.Url is null ? null : true, r.Url ?? "아직 켜지 않았어요"); T("작업 표시줄 프로그램", ops.AgentAlive, ops.AgentAlive ? "켜져 있어요" : "꺼져 있어요. 시작 메뉴에서 HerbCloud를 열어 주세요.");
            T("절전", mo.SleepSeconds is null ? null : mo.SleepSeconds == 0, mo.SleepSeconds switch { null => "확인하지 못했어요", 0 => "잠들지 않아요", var s => $"{s / 60}분 뒤 잠들어요. 잠들면 접속이 끊겨요." });
            return l;
        });
        a.MapPost("/admin/update-check", async (IHttpClientFactory hf) =>
        {
            try
            {
                var h = hf.CreateClient(); h.Timeout = TimeSpan.FromSeconds(12); h.DefaultRequestHeaders.UserAgent.ParseAdd("HerbCloud");
                using var d = JsonDocument.Parse(await h.GetStringAsync("https://api.github.com/repos/herb5-i/herb5_order/releases?per_page=30"));
                foreach (var r in d.RootElement.EnumerateArray())
                {
                    var tag = r.GetProperty("tag_name").GetString() ?? ""; if (!tag.StartsWith("herbcloud-v") || r.GetProperty("draft").GetBoolean() || r.GetProperty("prerelease").GetBoolean() || !Version.TryParse(tag[11..], out var v)) continue;
                    return new { current = AppInfo.Version, latest = tag[11..], newer = v > Version.Parse(AppInfo.Version), url = r.GetProperty("html_url").GetString(), notes = r.GetProperty("body").GetString() is { } b ? b.Length > 4000 ? b[..4000] : b : "", error = (string?)null };
                }
                return new { current = AppInfo.Version, latest = AppInfo.Version, newer = false, url = (string?)null, notes = "", error = (string?)null };
            }
            catch (Exception e) when (e is HttpRequestException or TaskCanceledException or JsonException or KeyNotFoundException) { return new { current = AppInfo.Version, latest = "", newer = false, url = (string?)null, notes = "", error = (string?)"새 버전을 확인하지 못했어요. 인터넷 연결을 봐 주세요." }; }
        });

        Agent(g);
    }

    static HcException NoAgent() => new(409, "no_agent", "작업 표시줄의 HerbCloud 프로그램이 꺼져 있어서 할 수 없어요. 서버 컴퓨터의 시작 메뉴에서 HerbCloud를 한 번 열어 주세요.");
    static Job Mine(HttpContext c, Jobs jobs, string id) { var w = c.Who(); var j = jobs.Get(id) ?? throw HcException.NotFound("없는 작업이에요."); return j.UserId == w.User.Id || w.User.IsOwner && w.Token is null ? j : throw HcException.NotFound("없는 작업이에요."); }
    static object Run(Row r) => new { id = r.Long("id"), plan = r.StrN("plan_id"), name = r.StrN("name"), at = r.Long("at"), ended = r.LongN("ended_at"), state = r.Str("state"), snapshot = r.StrN("snapshot"), files = r.Long("files"), newFiles = r.Long("new_files"), bytes = r.Long("bytes"), newBytes = r.Long("new_bytes"), message = r.StrN("message") };
    static IEnumerable<(string, Perm)> Perms(List<PermDto>? l, Auth auth)
    {
        var ids = auth.All().Select(x => "u:" + x.Id).Append("staff").ToHashSet();
        foreach (var p in l ?? []) yield return ids.Contains(p.Subject) ? (p.Subject, new Perm(p.R, p.W, p.D)) : throw HcException.Bad("없는 사용자예요.");
    }
    static void Save(string id, PlanReq q, Plan? old, Backups b, Db db, Spaces sp)
    {
        var name = (q.Name ?? old?.Name ?? "백업").Trim(); if (name.Length is 0 or > 40) throw HcException.Bad("백업 이름을 적어 주세요."); var kind = q.Kind ?? old?.Kind ?? "full"; if (kind is not ("settings" or "folders" or "full")) throw HcException.Bad("백업 종류를 골라 주세요.");
        var target = q.Target ?? old?.Target ?? ""; if (old is null || q.Target != null && q.Target != old.Target) target = b.CheckTarget(target, kind).path;
        var s = q.Schedule ?? old?.Schedule ?? new(); if (s.Every is not ("off" or "day" or "week") || !TimeOnly.TryParse(s.Time, out _) || s.Every == "week" && s.Days.Count == 0) throw HcException.Bad("언제 백업할지 골라 주세요.");
        var spaces = q.Spaces ?? old?.Spaces; if (kind == "folders" && (spaces is not { Count: > 0 } || spaces.Any(x => sp.Find(x) is null))) throw HcException.Bad("백업할 폴더를 골라 주세요.");
        db.Exec("INSERT INTO backup_plans(id,name,kind,target,volume,spaces,schedule,keep,on_,created_at) VALUES($id,$name,$kind,$target,NULL,$sp,$sc,$keep,$on,$at) ON CONFLICT(id) DO UPDATE SET name=$name,kind=$kind,volume=CASE WHEN target=$target THEN volume ELSE NULL END,target=$target,spaces=$sp,schedule=$sc,keep=$keep,on_=$on",
            new { id, name, kind, target, sp = spaces is null ? null : Json.To(spaces), sc = Json.To(s), keep = Math.Clamp(q.Keep ?? old?.Keep ?? 14, 1, 365), on = q.On ?? old?.On ?? true, at = DateTimeOffset.UtcNow });
    }

    /// <summary>같은 PC의 트레이 · 도우미만 쓰는 길. 이 PC에서 직접 온 요청 + 파일로 나눈 열쇠가 둘 다 맞아야 해요.</summary>
    static void Agent(RouteGroupBuilder g)
    {
        static void Key(HttpContext c, string file)
        {
            var k = LocalKeys.Read(file); var got = c.Request.Headers["X-Agent-Key"].ToString();
            if (!Gate.IsLocal(c) || k is not { Length: >= 40 } || !System.Security.Cryptography.CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(k), Encoding.ASCII.GetBytes(got))) throw HcException.NotFound();
        }
        g.MapGet("/agent/poll", (HttpContext c, Ops ops, RemoteHub r, Storage st) =>
        {
            Key(c, HcPaths.AgentKey); ops.AgentSeen();
            return new AgentPoll { Ops = ops.ForAgent(), Command = r.Pending, Watch = st.State != "online" ? [] : [.. r.Manifests.Select(x => x.Id)], Port = st.Cfg.Port, Url = $"http://localhost:{st.Cfg.Port}", Storage = st.State, SetupDone = st.Cfg.SetupDone, Version = AppInfo.Version, ExternalUrl = st.State == "online" ? r.Url : null };
        }).Open();
        g.MapPost("/agent/remote", (RemoteState s, HttpContext c, RemoteHub r, Storage st) => { Key(c, HcPaths.AgentKey); if (st.State == "online") r.Report(s); return new { ok = true }; }).Open();
        g.MapPost("/agent/command", (AgentResult q, HttpContext c, RemoteHub r) => { Key(c, HcPaths.AgentKey); r.CommandDone(q.Id, new(q.Ok, q.Message, q.ActionUrl)); return new { ok = true }; }).Open();
        g.MapPost("/agent/ops/{id}/cancel", (string id, HttpContext c, Ops ops) => { Key(c, HcPaths.AgentKey); ops.Cancel(id); return new { ok = true }; }).Open();
        g.MapPost("/helper/{id}/take", (string id, HttpContext c, Ops ops) => { Key(c, HcPaths.HelperKey); return ops.Take(id); }).Open();
        g.MapPost("/helper/{id}/done", (string id, HelperResult q, HttpContext c, Ops ops) => { Key(c, HcPaths.HelperKey); ops.Done(id, q.Results, q.Cancelled); return new { ok = true }; }).Open();
    }
}
