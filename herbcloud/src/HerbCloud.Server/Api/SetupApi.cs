using HerbCloud.Remote;
using HerbCloud.Server.Core;
using HerbCloud.Shared;

namespace HerbCloud.Server.Api;

/// <summary>처음 설정. 이 PC의 브라우저에서만 열리고, 설정이 끝나면 다시는 안 열려요.</summary>
public static class SetupApi
{
    sealed record CreateReq(string Path, string Login, string Name, string Password);
    sealed record PathReq(string Path, string? Repo, string? Id, string? Name);
    static readonly SemaphoreSlim One = new(1, 1);
    static string? _job;

    static void Only(HttpContext c, Storage st)
    {
        if (!Gate.IsLocal(c)) throw HcException.Forbidden("처음 설정은 HerbCloud를 설치한 컴퓨터에서만 할 수 있어요.");
        if (st.Cfg.SetupDone) throw HcException.Conflict("이미 설정을 마쳤어요.");
    }

    public static void Map(RouteGroupBuilder g)
    {
        var s = g.MapGroup("/setup").Open();
        s.MapGet("", (HttpContext c, Storage st, Ops ops) => new { done = st.Cfg.SetupDone, wizard = st.Cfg.WizardDone, local = Gate.IsLocal(c), computer = Gate.IsLocal(c) ? Environment.MachineName : null, agent = ops.AgentAlive, version = AppInfo.Version, state = st.State });
        s.MapGet("/drives", (HttpContext c, Storage st) => { Only(c, st); return Platform.Drives(); });
        s.MapGet("/browse", (string? path, HttpContext c, Storage st) => { Only(c, st); return AdminApi.Browse(path); });
        s.MapPost("/browse", (PathReq q, HttpContext c, Storage st) => { Only(c, st); return AdminApi.MakeDir(q.Path, q.Name ?? ""); });
        s.MapPost("/inspect", (PathReq q, HttpContext c, Storage st) => { Only(c, st); return Storage.Inspect(q.Path); });
        s.MapPost("/acl", (PathReq q, HttpContext c, Storage st, Ops ops) => { Only(c, st); return AdminApi.OpView(ops.Request("처음 설정", "저장 폴더 권한 주기", true, [new() { Kind = "storage.acl", Args = new() { ["path"] = Path.GetFullPath(q.Path) } }])); });
        s.MapGet("/ops/{id}", (string id, HttpContext c, Storage st, Ops ops) => { Only(c, st); return new { agent = ops.AgentAlive, op = AdminApi.OpView(ops.Get(id) ?? throw HcException.NotFound()) }; });
        s.MapGet("/repo", (string path, HttpContext c, Storage st) => { Only(c, st); var r = Repo.TryOpen(path) ?? throw HcException.NotFound("이 폴더에서 HerbCloud 이전 꾸러미를 찾지 못했어요. 'HerbCloud_Backup' 폴더가 있는 자리를 골라 주세요."); return new { path = r.Dir, items = r.List().Where(x => x.Kind == "full" || !x.Ok) }; });

        s.MapPost("/create", async (CreateReq q, HttpContext c, Storage st, Auth auth, Spaces sp, ActivityLog act, Settings set) =>
        {
            Only(c, st); await One.WaitAsync();
            try
            {
                Only(c, st); var login = Auth.CheckLogin(q.Login); Passwords.Check(q.Password, login); if (q.Name.Trim().Length is 0 or > 40) throw HcException.Bad("이름을 적어 주세요. (40자까지)");
                st.Create(q.Path);
                try
                {
                    var id = auth.CreateUser(login, q.Name, "owner", q.Password, false, null); sp.Create(login, "private", id);
                    var a = sp.Create("직원 공용", "shared", null); sp.SetPerms(a.Id, [("staff", new Perm(true, true, true))]); sp.Create("관리자 전용", "admin", null); sp.SyncAcl();
                    act.Add(id, q.Name, Gate.Ip(c), "setup", detail: "HerbCloud를 처음 설정함");
                    var (t, life) = auth.NewSession(id, false, Gate.Ip(c), c.Request.Headers.UserAgent); AuthApi.SetCookie(c, t, life, false);
                    return new { user = AuthApi.View(auth.Find(id)!) };
                }
                catch { st.SaveCfg(x => { x.SetupDone = false; x.StoragePath = null; x.StorageId = null; }); st.Check(); throw; }
            }
            finally { One.Release(); }
        });
        s.MapPost("/attach", async (PathReq q, HttpContext c, Storage st, Migration m) => { Only(c, st); await One.WaitAsync(); try { Only(c, st); return await Task.Run(() => m.Attach(q.Path)); } finally { One.Release(); } });
        s.MapPost("/import", (PathReq q, HttpContext c, Storage st, Migration m) => { Only(c, st); var j = m.Import(q.Repo ?? "", q.Id, q.Path); _job = j.Id; return new { job = j.Id }; });
        // 불러오기가 끝나면 설정도 끝난 상태라, 방금 시작한 그 작업의 결과만 이 PC에서 볼 수 있어요
        s.MapGet("/job/{id}", (string id, HttpContext c, Jobs jobs) => { if (!Gate.IsLocal(c) || id != _job) throw HcException.NotFound(); var j = jobs.Get(id) ?? throw HcException.NotFound(); return new { j.Id, j.State, j.Total, j.Done, j.Bytes, j.TotalBytes, j.Now, j.Error, j.Result }; });
        s.MapPost("/job/{id}/cancel", (string id, HttpContext c, Jobs jobs) => { if (!Gate.IsLocal(c) || id != _job) throw HcException.NotFound(); jobs.Get(id)?.Cts.Cancel(); return new { ok = true }; });
    }
}
