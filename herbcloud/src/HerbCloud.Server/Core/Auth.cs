using System.Security.Cryptography;
using System.Text;
using Microsoft.Data.Sqlite;

namespace HerbCloud.Server.Core;

public sealed record User(long Id, string Login, string Name, string Role, bool MustChange, bool Disabled, long? Quota, string? SmbName, bool SmbOn, long CreatedAt, long? LastLogin)
{
    public bool IsOwner => Role == "owner";
    public bool IsAdmin => Role is "owner" or "admin";
    public static User Map(Row r) => new(r.Long("id"), r.Str("login"), r.Str("name"), r.Str("role"), r.Bool("must_change"), r.Bool("disabled"), r.LongN("quota"), r.StrN("smb_name"), r.Bool("smb_on"), r.Long("created_at"), r.LongN("last_login"));
}

/// <summary>지금 요청한 사람. Token이 있으면 외부 프로그램(API 열쇠)으로 온 요청이에요.</summary>
public sealed record Who(User User, long? SessionId, ApiToken? Token, string Ip);
public sealed record ApiToken(long Id, string Name, bool Write, HashSet<long>? Spaces);

public static class Passwords
{
    const int Iter = 210_000; // PBKDF2-HMAC-SHA512
    public static string Hash(string pw)
    {
        var salt = RandomNumberGenerator.GetBytes(16);
        return $"pbkdf2-sha512${Iter}${Convert.ToBase64String(salt)}${Convert.ToBase64String(Rfc2898DeriveBytes.Pbkdf2(pw, salt, Iter, HashAlgorithmName.SHA512, 32))}";
    }
    public static bool Verify(string pw, string stored)
    {
        var p = stored.Split('$');
        if (p.Length != 4 || p[0] != "pbkdf2-sha512") return false;
        var want = Convert.FromBase64String(p[3]);
        return CryptographicOperations.FixedTimeEquals(want, Rfc2898DeriveBytes.Pbkdf2(pw, Convert.FromBase64String(p[2]), int.Parse(p[1]), HashAlgorithmName.SHA512, want.Length));
    }
    static readonly HashSet<string> Weak = new(StringComparer.OrdinalIgnoreCase) { "password", "12345678", "123456789", "1234567890", "qwertyui", "qwerty123", "11111111", "00000000", "herbcloud", "asdfasdf", "password1", "abcd1234", "1q2w3e4r", "1q2w3e4r5t" };
    public static void Check(string? pw, string login)
    {
        if (pw is null || pw.Length < 8) throw HcException.Bad("비밀번호는 8자 이상으로 정해 주세요.", "weak_password");
        if (pw.Length > 200) throw HcException.Bad("비밀번호가 너무 길어요.", "weak_password");
        if (Weak.Contains(pw) || pw.Equals(login, StringComparison.OrdinalIgnoreCase) || pw.Distinct().Count() < 3) throw HcException.Bad("너무 쉬운 비밀번호예요. 다른 것으로 정해 주세요.", "weak_password");
    }
    static readonly string Dummy = Hash("없는 아이디도 같은 시간이 걸리게");
    public static void Waste(string pw) => Verify(pw, Dummy);
}

public sealed class Auth(Db db, Settings settings, ActivityLog act)
{
    static long Now => DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
    static string Sha(string s) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(s)));
    public static string NewSecret(int n = 32) => Convert.ToBase64String(RandomNumberGenerator.GetBytes(n)).Replace('+', '-').Replace('/', '_').TrimEnd('=');
    // 비밀번호 계산은 무거워서 한꺼번에 너무 많이 안 하게
    static readonly SemaphoreSlim Heavy = new(2, 2);

    public User? Find(long id) => db.One("SELECT * FROM users WHERE id=$id", new { id }, User.Map);
    public List<User> All() => db.Query("SELECT * FROM users ORDER BY CASE role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 WHEN 'staff' THEN 2 ELSE 3 END, name", null, User.Map);

    // ── 로그인 시도 제한: 아이디마다 5번 틀리면 15분, 주소마다 30번 틀리면 15분 ──
    void Guard(params (string key, int max)[] keys)
    {
        foreach (var (key, _) in keys)
        {
            var until = db.Scalar<long>("SELECT until FROM login_fails WHERE key=$key", new { key });
            if (until > Now) throw new HcException(429, "locked", $"비밀번호를 여러 번 틀려서 잠깐 잠갔어요. {Math.Max(1, (int)Math.Ceiling((until - Now) / 60000.0))}분 뒤에 다시 해 주세요.");
        }
    }
    void Fail(params (string key, int max)[] keys)
    {
        foreach (var (key, max) in keys)
            db.Exec("""
                INSERT INTO login_fails(key,count,last,until) VALUES($key,1,$now,0)
                ON CONFLICT(key) DO UPDATE SET count=CASE WHEN last<$old THEN 1 ELSE count+1 END, last=$now,
                  until=CASE WHEN (CASE WHEN last<$old THEN 1 ELSE count+1 END)>=$max THEN $until ELSE 0 END
                """, new { key, now = Now, old = Now - 15 * 60000, max, until = Now + 15 * 60000 });
    }

    public async Task<(User user, string token, TimeSpan life)> Login(string? login, string? pw, bool remember, string ip, string? ua)
    {
        login = (login ?? "").Trim(); pw ??= "";
        if (login.Length is 0 or > 64 || pw.Length is 0 or > 200) throw HcException.Bad("아이디와 비밀번호를 적어 주세요.");
        (string, int)[] keys = [("u:" + login.ToLowerInvariant(), 5), ("ip:" + ip, 30)];
        Guard(keys);
        await Heavy.WaitAsync();
        bool ok; User? u; string? hash;
        try
        {
            u = db.One("SELECT * FROM users WHERE login=$login", new { login }, User.Map);
            hash = u is null ? null : db.Scalar<string>("SELECT pw FROM users WHERE id=$Id", new { u.Id });
            ok = await Task.Run(() => { if (hash is null) { Passwords.Waste(pw); return false; } return Passwords.Verify(pw, hash); });
        }
        finally { Heavy.Release(); }
        if (!ok || u!.Disabled)
        {
            Fail(keys);
            act.Add(u?.Id, u?.Name ?? login, ip, "login.fail", detail: ok ? "사용 중지된 계정" : null, ok: false);
            throw new HcException(401, "login", "아이디 또는 비밀번호가 맞지 않아요.");
        }
        db.Exec("DELETE FROM login_fails WHERE key=$key", new { key = keys[0].Item1 });
        db.Exec("UPDATE users SET last_login=$Now WHERE id=$Id", new { Now, u.Id });
        act.Add(u.Id, u.Name, ip, "login.ok");
        var (t, life) = NewSession(u.Id, remember, ip, ua);
        return (u, t, life);
    }

    public (string token, TimeSpan life) NewSession(long userId, bool remember, string ip, string? ua)
    {
        var token = NewSecret();
        var idle = TimeSpan.FromMinutes(settings.Get("session.idleMin", 720));
        var life = remember ? TimeSpan.FromDays(settings.Get("session.rememberDays", 30)) : TimeSpan.FromHours(24);
        if (remember) idle = life;
        db.Exec("INSERT INTO sessions(hash,user_id,created_at,seen_at,expires_at,idle_ms,ip,ua) VALUES($hash,$userId,$now,$now,$exp,$idle,$ip,$ua)",
            new { hash = Sha(token), userId, now = Now, exp = Now + (long)life.TotalMilliseconds, idle = (long)idle.TotalMilliseconds, ip, ua = ua is { Length: > 300 } ? ua[..300] : ua });
        db.Exec("DELETE FROM sessions WHERE expires_at<$Now OR seen_at+idle_ms<$Now", new { Now });
        return (token, life);
    }

    public Who? FromSession(string token, string ip)
    {
        using var c = db.Open();
        var x = Db.List(c, null, "SELECT s.id sid, s.seen_at, u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.hash=$h AND s.expires_at>$Now AND s.seen_at+s.idle_ms>$Now AND u.disabled=0",
            new { h = Sha(token), Now }, r => (sid: r.Long("sid"), seen: r.Long("seen_at"), user: User.Map(r)));
        if (x.Count == 0) return null;
        if (Now - x[0].seen > 60000) db.Exec("UPDATE sessions SET seen_at=$Now, ip=$ip WHERE id=$id", new { Now, ip, id = x[0].sid });
        return new Who(x[0].user, x[0].sid, null, ip);
    }

    public Who? FromToken(string token, string ip)
    {
        var x = db.Query("SELECT t.id tid, t.name tname, t.scope, t.spaces, t.last_used, u.* FROM tokens t JOIN users u ON u.id=t.user_id WHERE t.hash=$h AND t.revoked=0 AND (t.expires_at IS NULL OR t.expires_at>$Now) AND u.disabled=0 AND u.must_change=0",
            new { h = Sha(token), Now }, r => (t: new ApiToken(r.Long("tid"), r.Str("tname"), r.Str("scope") == "write", r.StrN("spaces") is { } s ? [.. s.Split(',').Select(long.Parse)] : null), used: r.LongN("last_used") ?? 0, user: User.Map(r)));
        if (x.Count == 0) return null;
        if (Now - x[0].used > 60000) db.Exec("UPDATE tokens SET last_used=$Now WHERE id=$id", new { Now, id = x[0].t.Id });
        return new Who(x[0].user, null, x[0].t, ip);
    }

    public (long id, string secret) NewToken(string name, long userId, bool write, IEnumerable<long>? spaces, int? days)
    {
        var secret = "hc_" + NewSecret();
        var id = db.Tx((c, t) =>
        {
            Db.Run(c, t, "INSERT INTO tokens(name,hash,user_id,scope,spaces,created_at,expires_at) VALUES($name,$h,$userId,$scope,$spaces,$Now,$exp)",
                new { name, h = Sha(secret), userId, scope = write ? "write" : "read", spaces = spaces is null ? null : string.Join(',', spaces), Now, exp = days is { } d ? Now + d * 86400000L : (long?)null });
            return Db.Val<long>(c, t, "SELECT last_insert_rowid()");
        });
        return (id, secret);
    }

    public bool CheckPassword(long id, string pw) => db.Scalar<string>("SELECT pw FROM users WHERE id=$id", new { id }) is { } h && Passwords.Verify(pw, h);

    /// <summary>본인 확인이 필요한 일(비밀번호 바꾸기 · 이전 등). 여기도 시도 제한이 있어요.</summary>
    public void Confirm(Who w, string? pw)
    {
        (string, int)[] keys = [("c:" + w.User.Id, 5)];
        Guard(keys);
        if (pw is null || !CheckPassword(w.User.Id, pw)) { Fail(keys); throw HcException.Forbidden("비밀번호가 맞지 않아요."); }
    }

    public void SetPassword(long id, string pw, bool mustChange, long? keepSession = null)
    {
        var u = Find(id) ?? throw HcException.NotFound();
        Passwords.Check(pw, u.Login);
        db.Exec("UPDATE users SET pw=$h, must_change=$mustChange WHERE id=$id", new { h = Passwords.Hash(pw), mustChange, id });
        db.Exec("DELETE FROM sessions WHERE user_id=$id AND id<>$keep", new { id, keep = keepSession ?? -1 });
        db.Exec("DELETE FROM login_fails WHERE key=$key", new { key = "u:" + u.Login.ToLowerInvariant() });
    }

    public static string CheckLogin(string? login)
    {
        login = (login ?? "").Trim();
        if (login.Length is < 2 or > 32 || !login.All(c => char.IsLetterOrDigit(c) || c is '.' or '_' or '-')) throw HcException.Bad("아이디는 2~32자, 글자 · 숫자 · . _ - 만 쓸 수 있어요.");
        return SafePath.NewName(login);
    }

    public long CreateUser(string login, string name, string role, string pw, bool mustChange, long? quota)
    {
        login = CheckLogin(login);
        name = (name ?? "").Trim(); if (name.Length is 0 or > 40) throw HcException.Bad("이름을 적어 주세요. (40자까지)");
        if (role is not ("owner" or "admin" or "staff" or "personal")) throw HcException.Bad("등급을 골라 주세요.");
        Passwords.Check(pw, login);
        var hash = Passwords.Hash(pw);
        try
        {
            return db.Tx((c, t) =>
            {
                Db.Run(c, t, "INSERT INTO users(login,name,role,pw,must_change,quota,created_at) VALUES($login,$name,$role,$hash,$mustChange,$quota,$Now)", new { login, name, role, hash, mustChange, quota, Now });
                return Db.Val<long>(c, t, "SELECT last_insert_rowid()");
            });
        }
        catch (SqliteException e) when (e.SqliteErrorCode == 19) { throw HcException.Conflict("이미 있는 아이디예요."); }
    }
}

/// <summary>공용 설정 (DB에 저장 → 백업 · 이전 때 같이 가요)</summary>
public sealed class Settings(Db db)
{
    public T Get<T>(string key, T def)
    {
        if (!db.Attached) return def;
        var s = db.Scalar<string>("SELECT value FROM settings WHERE key=$key", new { key });
        if (s is null) return def;
        try { return HerbCloud.Shared.Json.From<T>(s) ?? def; } catch (System.Text.Json.JsonException) { return def; }
    }
    public void Set(string key, object? value) => db.Exec("INSERT INTO settings(key,value) VALUES($key,$v) ON CONFLICT(key) DO UPDATE SET value=$v", new { key, v = HerbCloud.Shared.Json.To(value) });
    public void Remove(string key) => db.Exec("DELETE FROM settings WHERE key=$key", new { key });
}

public sealed class ActivityLog(Db db, ILogger<ActivityLog> log)
{
    public void Add(long? userId, string? name, string? ip, string action, long? space = null, string? path = null, string? detail = null, bool ok = true)
    {
        try
        {
            db.Exec("INSERT INTO activity(at,user_id,user_name,ip,action,space_id,path,detail,ok) VALUES($at,$userId,$name,$ip,$action,$space,$path,$detail,$ok)",
                new { at = DateTimeOffset.UtcNow, userId, name, ip, action, space, path, detail, ok });
        }
        catch (Exception e) when (e is SqliteException or HcException) { log.LogWarning("기록을 남기지 못했어요: {A} {E}", action, e.Message); }
    }
    public void Add(Who w, string action, long? space = null, string? path = null, string? detail = null, bool ok = true)
        => Add(w.User.Id, w.Token is null ? w.User.Name : $"{w.User.Name} (연동: {w.Token.Name})", w.Ip, action, space, path, detail, ok);

    /// <summary>알림 (백업 실패 · 저장장치 끊김 같은 것)</summary>
    public void Notice(string level, string kind, string text)
    {
        try { db.Exec("INSERT INTO notices(at,level,kind,text) VALUES($at,$level,$kind,$text)", new { at = DateTimeOffset.UtcNow, level, kind, text }); }
        catch (Exception e) when (e is SqliteException or HcException) { log.LogWarning("알림을 남기지 못했어요: {T}", text); }
    }
}
