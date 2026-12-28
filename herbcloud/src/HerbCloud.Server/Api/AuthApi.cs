using HerbCloud.Server.Core;
using HerbCloud.Shared;

namespace HerbCloud.Server.Api;

public static class AuthApi
{
    sealed record LoginReq(string? Login, string? Password, bool Remember);
    sealed record PwReq(string? Current, string? Next);
    sealed record UserReq(string? Login, string? Name, string? Role, string? Password, bool? MustChange, long? QuotaGb, bool? Disabled);
    sealed record ProfileReq(string? Name);

    public static object View(User u) => new { u.Id, u.Login, u.Name, u.Role, u.MustChange, u.Disabled, u.Quota, u.SmbName, u.SmbOn, u.CreatedAt, u.LastLogin };

    public static void SetCookie(HttpContext c, string token, TimeSpan life, bool remember) => c.Response.Cookies.Append(Gate.Cookie, token, new CookieOptions
    { HttpOnly = true, SameSite = SameSiteMode.Strict, Secure = Gate.IsHttps(c), Path = "/", IsEssential = true, MaxAge = remember ? life : null });

    public static void Map(RouteGroupBuilder g)
    {
        g.MapGet("/ping", (Storage st) => new { app = "HerbCloud", version = AppInfo.Version, state = st.State, problem = st.State == "offline" ? st.Problem : null }).Open();

        g.MapPost("/auth/login", async (LoginReq q, HttpContext c, Auth auth, Storage st) =>
        {
            if (st.State != "online") throw st.State == "none" ? new HcException(503, "setup", "아직 처음 설정을 하지 않았어요.") : HcException.Offline(st.Problem ?? "");
            var (u, t, life) = await auth.Login(q.Login, q.Password, q.Remember, Gate.Ip(c), c.Request.Headers.UserAgent);
            SetCookie(c, t, life, q.Remember);
            return new { user = View(u) };
        }).Open();

        g.MapPost("/auth/logout", (HttpContext c, Db db, ActivityLog act) =>
        {
            var w = c.Who();
            if (w.SessionId is { } id) db.Exec("DELETE FROM sessions WHERE id=$id", new { id });
            c.Response.Cookies.Delete(Gate.Cookie); act.Add(w, "logout");
            return new { ok = true };
        }).WithMetadata(new EvenIfMustChangeAttribute());

        g.MapGet("/me", (HttpContext c, Spaces sp, Indexer ix, Settings s, Db db) =>
        {
            var w = c.Who(); var mine = sp.Visible(w).FirstOrDefault(x => x.s.Kind == "private").s;
            return new { user = View(w.User), used = mine is null ? 0 : ix.UsedBySpace(mine.Id), local = Gate.IsLocal(c), version = AppInfo.Version, api = w.Token?.Name,
                notices = w.User.IsAdmin ? db.Scalar<long>("SELECT COUNT(*) FROM notices WHERE seen=0") : 0 };
        }).WithMetadata(new EvenIfMustChangeAttribute());

        g.MapPost("/me", (ProfileReq q, HttpContext c, Db db) =>
        {
            var w = c.Who(); var name = (q.Name ?? "").Trim();
            if (name.Length is 0 or > 40) throw HcException.Bad("이름을 적어 주세요. (40자까지)");
            db.Exec("UPDATE users SET name=$name WHERE id=$Id", new { name, w.User.Id });
            return new { ok = true };
        });

        g.MapPost("/me/password", (PwReq q, HttpContext c, Auth auth, ActivityLog act) =>
        {
            var w = c.Who(); if (w.Token != null) throw HcException.Forbidden();
            auth.Confirm(w, q.Current);
            if (q.Next == q.Current) throw HcException.Bad("지금과 다른 비밀번호로 정해 주세요.");
            auth.SetPassword(w.User.Id, q.Next!, false, w.SessionId); act.Add(w, "password", detail: "본인이 바꿈");
            return new { ok = true };
        }).WithMetadata(new EvenIfMustChangeAttribute());

        // ── 로그인된 기기 ──
        g.MapGet("/sessions", (HttpContext c, Db db, bool? all) =>
        {
            var w = c.Who(); if (all == true && !w.User.IsAdmin) throw HcException.Forbidden();
            var now = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            return db.Query("SELECT s.*, u.name uname, u.role urole FROM sessions s JOIN users u ON u.id=s.user_id WHERE ($all OR s.user_id=$me) AND s.expires_at>$now AND s.seen_at+s.idle_ms>$now ORDER BY s.seen_at DESC LIMIT 500",
                new { all = all == true, me = w.User.Id, now }, r => new { id = r.Long("id"), userId = r.Long("user_id"), user = r.Str("uname"), ip = r.StrN("ip"), ua = r.StrN("ua"), at = r.Long("created_at"), seen = r.Long("seen_at"), current = r.Long("id") == w.SessionId });
        });
        g.MapDelete("/sessions/{id:long}", (long id, HttpContext c, Db db, Auth auth, ActivityLog act) =>
        {
            var w = c.Who(); var owner = auth.Find(db.Scalar<long>("SELECT user_id FROM sessions WHERE id=$id", new { id })) ?? throw HcException.NotFound();
            if (owner.Id != w.User.Id) Rank(w.User, owner);
            db.Exec("DELETE FROM sessions WHERE id=$id", new { id }); act.Add(w, "session.kick", detail: owner.Name);
            return new { ok = true };
        });

        // ── 사용자 관리 ──
        g.MapGet("/people", (Auth auth) => auth.All().Where(x => !x.Disabled).Select(x => new { x.Id, x.Name, x.Role })); // 공유할 사람 고르기용 (이름만)
        var a = g.MapGroup("/users").Admin();
        a.MapGet("", (Auth auth, Spaces sp, Indexer ix, Db db) =>
        {
            var spaces = sp.All(); var now = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            return auth.All().Select(u => new { user = View(u), used = spaces.FirstOrDefault(s => s.Kind == "private" && s.OwnerId == u.Id) is { } s ? ix.UsedBySpace(s.Id) : 0,
                sessions = db.Scalar<long>("SELECT COUNT(*) FROM sessions WHERE user_id=$Id AND expires_at>$now AND seen_at+idle_ms>$now", new { u.Id, now }) });
        });
        a.MapPost("", (UserReq q, HttpContext c, Auth auth, Spaces sp, ActivityLog act) =>
        {
            var w = c.Who(); var role = q.Role ?? "staff";
            if (role == "owner" || role == "admin" && !w.User.IsOwner) throw HcException.Forbidden("관리자 계정은 최고 관리자만 만들 수 있어요.");
            var login = Auth.CheckLogin(q.Login);
            var id = auth.CreateUser(login, q.Name ?? "", role, q.Password ?? "", q.MustChange ?? true, Quota(q.QuotaGb));
            sp.Create(login, "private", id);
            act.Add(w, "user.new", detail: q.Name);
            return View(auth.Find(id)!);
        });
        a.MapPatch("/{id:long}", (long id, UserReq q, HttpContext c, Auth auth, Db db, Spaces sp, ActivityLog act) =>
        {
            var w = c.Who(); var u = auth.Find(id) ?? throw HcException.NotFound();
            if (u.Id != w.User.Id) Rank(w.User, u);
            if (q.Role is { } role && role != u.Role)
            {
                if (u.IsOwner || role == "owner") throw HcException.Bad("최고 관리자 등급은 바꿀 수 없어요.");
                if (!w.User.IsOwner && role == "admin") throw HcException.Forbidden("관리자로 올리는 건 최고 관리자만 할 수 있어요.");
                if (role is not ("admin" or "staff" or "personal")) throw HcException.Bad("등급이 이상해요.");
                if (u.Id == w.User.Id) throw HcException.Bad("내 등급은 내가 바꿀 수 없어요.");
                db.Exec("UPDATE users SET role=$role WHERE id=$id", new { role, id });
            }
            if (q.Name is { } n) { n = n.Trim(); if (n.Length is 0 or > 40) throw HcException.Bad("이름을 적어 주세요. (40자까지)"); db.Exec("UPDATE users SET name=$n WHERE id=$id", new { n, id }); }
            if (q.QuotaGb is { } gb) db.Exec("UPDATE users SET quota=$v WHERE id=$id", new { v = Quota(gb), id });
            if (q.Disabled is { } off && off != u.Disabled)
            {
                if (u.IsOwner) throw HcException.Bad("최고 관리자는 사용 중지할 수 없어요.");
                if (u.Id == w.User.Id) throw HcException.Bad("내 계정은 내가 중지할 수 없어요.");
                db.Exec("UPDATE users SET disabled=$off WHERE id=$id", new { off, id });
                if (off) db.Exec("DELETE FROM sessions WHERE user_id=$id", new { id });
            }
            sp.SyncAcl(); act.Add(w, "user.edit", detail: u.Name + (q.Disabled is { } d ? d ? " · 사용 중지" : " · 다시 사용" : ""));
            return View(auth.Find(id)!);
        });
        a.MapPost("/{id:long}/password", (long id, UserReq q, HttpContext c, Auth auth, ActivityLog act) =>
        {
            var w = c.Who(); var u = auth.Find(id) ?? throw HcException.NotFound();
            if (u.Id == w.User.Id) throw HcException.Bad("내 비밀번호는 환경설정에서 바꿔 주세요.");
            Rank(w.User, u);
            auth.SetPassword(id, q.Password ?? "", q.MustChange ?? true); act.Add(w, "password", detail: u.Name + " (관리자가 바꿈)");
            return new { ok = true };
        });
        a.MapPost("/{id:long}/kick", (long id, HttpContext c, Auth auth, Db db, ActivityLog act) =>
        {
            var w = c.Who(); var u = auth.Find(id) ?? throw HcException.NotFound(); if (u.Id != w.User.Id) Rank(w.User, u);
            var n = db.Exec("DELETE FROM sessions WHERE user_id=$id AND id<>$me", new { id, me = w.SessionId ?? -1 }); act.Add(w, "session.kick", detail: u.Name);
            return new { n };
        });
    }

    static long? Quota(long? gb) => gb is null or <= 0 ? null : Math.Min(gb.Value, 1_000_000) << 30;
    /// <summary>자기보다 높거나 같은 등급은 못 건드려요 (최고 관리자는 모두 가능)</summary>
    static void Rank(User me, User u) { if (!me.IsAdmin || !me.IsOwner && u.IsAdmin) throw HcException.Forbidden("이 계정은 최고 관리자만 바꿀 수 있어요."); }
}
