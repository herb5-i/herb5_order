using System.Text.Json;
using Xunit;

namespace HerbCloud.Tests;

public class SecurityTests
{
    static readonly byte[] Hi = "안녕"u8.ToArray();

    [Fact]
    public async Task 로그인_안_하면_아무것도_못_봐요()
    {
        using var b = new Box(); var n = b.New(); await n.Fail(503, HttpMethod.Get, "files?space=1"); await b.Setup();
        foreach (var u in new[] { "me", "files?space=1", "spaces", "home", "users", "search?q=a", "admin/settings", "admin/backup", "trash", "shares", "activity", "admin/log", "admin/ops", "people", "jobs", "files/download?space=1&path=a", "files/thumb?space=1&path=a.jpg" }) await n.Fail(401, HttpMethod.Get, u);
        await n.Fail(409, HttpMethod.Post, "setup/create", new { path = b.E, login = "hack", name = "h", password = Box.Pw }); await n.Fail(409, HttpMethod.Get, "setup/drives"); await n.Fail(404, HttpMethod.Get, "agent/poll"); await n.Fail(404, HttpMethod.Post, "helper/x/take", new { }); await n.Fail(404, HttpMethod.Get, "../../server.json");
    }

    [Fact]
    public async Task 직원은_관리_기능을_못_써요()
    {
        using var b = new Box(); var c = await b.Setup(); var k = await b.User(c, "kim");
        foreach (var u in new[] { "users", "admin/spaces", "admin/settings", "admin/tokens", "admin/storage", "admin/browse", "admin/backup", "admin/ops", "admin/network", "admin/smb", "admin/remote", "admin/log", "admin/test", "notices", "sessions?all=true" }) await k.Fail(403, HttpMethod.Get, u);
        foreach (var u in new[] { "users", "admin/spaces", "admin/tokens", "admin/backup/restore-db", "admin/migration/export", "admin/storage/change", "admin/smb", "admin/restart", "admin/finish", "users/1/password", "admin/remote-commit" }) await k.Fail(403, HttpMethod.Post, u, new { });
        Assert.Equal(["kim", "직원 공용"], (await k.Get("spaces")).EnumerateArray().Select(x => x.GetProperty("name").GetString()!)); await k.Fail(404, HttpMethod.Get, "files?space=1"); await k.Fail(404, HttpMethod.Get, "files?space=3"); Assert.True((await k.Get("home")).GetProperty("system").ValueKind == JsonValueKind.Null);
        // 관리자도 남의 개인 폴더는 못 봐요
        var ks = (await k.Get("spaces"))[0].GetProperty("id").GetInt64(); await k.Up(ks, "", "비밀일기.txt", Hi); await c.Fail(404, HttpMethod.Get, $"files?space={ks}"); Assert.Equal(0, (await c.Get("search?q=" + Client.Q("비밀일기"))).GetArrayLength()); Assert.DoesNotContain("비밀일기", (await c.Get("activity")).ToString());
        // 관리자(중간 등급): 사용자 · 저장장치 · 백업 · 이전 · 접속 기록 · 기기 로그아웃은 서버관리자만
        var a = await b.User(c, "mgr", "admin");
        foreach (var u in new[] { "users", "admin/spaces", "admin/storage", "admin/browse", "admin/backup", "admin/backup/snapshots?repo=x", "admin/settings", "admin/tokens", "notices", "sessions?all=true" }) await a.Fail(403, HttpMethod.Get, u);
        foreach (var u in new[] { "admin/spaces", "admin/browse", "admin/storage/inspect", "admin/storage/acl", "admin/reindex", "admin/backup/check", "admin/backup/plans", "admin/backup/verify", "admin/backup/restore-files", "admin/backup/restore-db", "admin/migration/export", "admin/storage/change", "notices/seen", "users/2/kick" }) await a.Fail(403, HttpMethod.Post, u, new { path = "x" });
        await a.Fail(403, HttpMethod.Post, "admin/settings", new { logDays = 30 }); await a.Fail(403, HttpMethod.Post, "admin/smb/user", new { id = 1, on = true, password = Box.Pw }); await a.Fail(403, HttpMethod.Post, "admin/tokens", new { name = "x", userId = 2, spaces = new[] { ks } });
        foreach (var u in new[] { "admin/remote", "admin/network", "admin/smb", "admin/ops", "admin/log", "admin/test" }) await a.Fail(403, HttpMethod.Get, u); foreach (var u in new[] { "admin/remote/tailscale/enable", "admin/network", "admin/smb", "admin/smb/share", "admin/autostart", "admin/nosleep", "admin/restart", "admin/finish", "admin/update-check" }) await a.Fail(403, HttpMethod.Post, u, new { });
        await a.Get("files?space=3"); // 관리자 전용 폴더는 써요
        Assert.All((await a.Get("activity")).EnumerateArray(), x => Assert.Equal("mgr님", x.GetProperty("user").GetString())); Assert.Contains((await c.Get("activity")).EnumerateArray(), x => x.GetProperty("user").GetString() == "kim님");
        Assert.Equal(JsonValueKind.Null, (await a.Get("home")).GetProperty("system").ValueKind);
        // 기기 로그아웃: 내 기기라도 서버관리자만
        var a2 = b.New(); await a2.Login("mgr"); var sid = (await a.Get("sessions")).EnumerateArray().First(x => !x.GetProperty("current").GetBoolean()).GetProperty("id").GetInt64();
        await a.Fail(403, HttpMethod.Delete, $"sessions/{sid}"); await a2.Get("me"); await c.Ok(HttpMethod.Delete, $"sessions/{sid}"); await a2.Fail(401, HttpMethod.Get, "me");
        await a.Fail(403, HttpMethod.Post, "users/1/password", new { password = "hacked-123" }); await a.Fail(403, HttpMethod.Patch, "users/1", new { disabled = true }); await a.Fail(403, HttpMethod.Post, "users", new { login = "x2", name = "x", role = "admin", password = Box.Pw }); await a.Fail(403, HttpMethod.Post, "users", new { login = "x2", name = "x", role = "owner", password = Box.Pw });
    }

    [Fact]
    public async Task 서버관리자는_여럿_둘_수_있고_한_명은_꼭_남아요()
    {
        using var b = new Box(); var c = await b.Setup(); var d = await b.User(c, "boss2", "owner"); var id = (await d.Get("me")).GetProperty("user").GetProperty("id").GetInt64(); await d.Get("users");
        await c.Fail(400, HttpMethod.Patch, "users/1", new { role = "staff" }); await c.Fail(400, HttpMethod.Patch, "users/1", new { disabled = true }); await c.Fail(400, HttpMethod.Patch, $"users/{id}", new { role = "king" });
        await c.Ok(HttpMethod.Patch, $"users/{id}", new { role = "admin" }); await d.Fail(403, HttpMethod.Get, "users"); await d.Fail(403, HttpMethod.Patch, $"users/{id}", new { role = "owner" }); // 바로 적용
        await c.Ok(HttpMethod.Patch, $"users/{id}", new { role = "owner" });
        await Task.WhenAll(c.Do(HttpMethod.Patch, $"users/{id}", new { role = "staff" }), d.Do(HttpMethod.Patch, "users/1", new { role = "staff" })); // 둘이 동시에 서로를 내려도
        var left = 0; foreach (var x in new[] { c, d }) if ((await x.Do(HttpMethod.Get, "users")).code == 200) left++; Assert.Equal(1, left);
    }

    [Fact]
    public async Task 폴더_권한은_읽기_쓰기_지우기_따로_바로_적용돼요()
    {
        using var b = new Box(); var c = await b.Setup(); var k = await b.User(c, "kim"); var p = await b.User(c, "fam", "personal"); await c.Up(2, "", "a.txt", Hi); await p.Fail(404, HttpMethod.Get, "files?space=2");
        async Task Set(bool r, bool w, bool d) => await c.Ok(HttpMethod.Patch, "admin/spaces/2", new { perms = new[] { new { subject = "staff", r, w, d } } });
        await Set(true, false, false); await k.Down(2, "a.txt"); await k.Fail(403, HttpMethod.Post, "uploads", new { space = 2, dir = "", name = "b.txt", size = 1 }); await k.Fail(403, HttpMethod.Post, "files/delete", new { items = new[] { new { space = 2, path = "a.txt" } } }); await k.Fail(403, HttpMethod.Post, "files/rename", new { space = 2, path = "a.txt", name = "c.txt" });
        await Set(true, true, false); await k.Up(2, "", "b.txt", Hi); await k.Fail(403, HttpMethod.Post, "files/delete", new { items = new[] { new { space = 2, path = "a.txt" } } });
        var ks = (await k.Get("spaces"))[0].GetProperty("id").GetInt64(); await k.Fail(403, HttpMethod.Post, "files/move", new { items = new[] { new { space = 2, path = "a.txt" } }, toSpace = ks, toPath = "" }); // 옮기기로 몰래 지우기
        var id = (await k.Post("uploads", new { space = 2, dir = "", name = "늦은것.txt", size = 6 })).GetProperty("id").GetString(); await k.Ok(HttpMethod.Put, $"uploads/{id}?offset=0", new ByteArrayContent(Hi)); await Set(true, false, false); await k.Fail(403, HttpMethod.Post, $"uploads/{id}/finish", new { }); // 올리는 사이에 권한이 없어졌어요
        await Set(false, false, false); await k.Fail(404, HttpMethod.Get, "files?space=2"); await k.Fail(404, HttpMethod.Get, "files/download?space=2&path=a.txt");
    }

    [Fact]
    public async Task 로그인_여러번_틀리면_잠가요()
    {
        using var b = new Box(); var c = await b.Setup(); var n = b.New(); for (var i = 0; i < 5; i++) await n.Fail(401, HttpMethod.Post, "auth/login", new { login = "boss", password = "틀림" + i }); await n.Fail(429, HttpMethod.Post, "auth/login", new { login = "boss", password = Box.Pw }); await n.Fail(401, HttpMethod.Post, "auth/login", new { login = "없는사람", password = Box.Pw });
        Assert.Contains("login.fail", (await c.Get("activity?fails=true")).ToString());
    }

    [Fact]
    public async Task 비밀번호_바꾸기와_강제_로그아웃()
    {
        using var b = new Box(); var c = await b.Setup(); await c.Fail(400, HttpMethod.Post, "users", new { login = "kim", name = "김", role = "staff", password = "1234" }); await c.Post("users", new { login = "kim", name = "김", role = "staff", password = Box.Pw });
        var k = b.New(); await k.Login("kim"); await k.Fail(403, HttpMethod.Get, "spaces"); await k.Fail(403, HttpMethod.Post, "me/password", new { current = "틀린것12", next = "new-pass-22" }); await k.Post("me/password", new { current = Box.Pw, next = "new-pass-22" }); await k.Get("spaces");
        var uid = (await k.Get("me")).GetProperty("user").GetProperty("id").GetInt64(); await c.Post($"users/{uid}/kick"); await k.Fail(401, HttpMethod.Get, "me"); await k.Login("kim", "new-pass-22"); await c.Ok(HttpMethod.Patch, $"users/{uid}", new { disabled = true }); await k.Fail(401, HttpMethod.Get, "me"); await k.Fail(401, HttpMethod.Post, "auth/login", new { login = "kim", password = "new-pass-22" });
        await c.Post("auth/logout"); await c.Fail(401, HttpMethod.Get, "me");
        var raw = Box.Read(Path.Combine(b.Data, "Database", "herbcloud.db")).Concat(File.Exists(Path.Combine(b.Data, "Database", "herbcloud.db-wal")) ? Box.Read(Path.Combine(b.Data, "Database", "herbcloud.db-wal")) : []).ToArray(); Assert.DoesNotContain("new-pass-22", System.Text.Encoding.UTF8.GetString(raw)); Assert.DoesNotContain(Box.Pw, System.Text.Encoding.UTF8.GetString(raw));
    }

    [Fact]
    public async Task 위조_요청과_모르는_주소를_막아요()
    {
        using var b = new Box(); var c = await b.Setup();
        async Task<int> Try(Action<HttpRequestMessage> f, HttpMethod? m = null, string u = "files/mkdir") => (await c.Do(m ?? HttpMethod.Post, u, m == HttpMethod.Get ? null : new { space = 1, path = "", name = "x" + Guid.NewGuid().ToString("N")[..5] }, f)).code;
        Assert.Equal(200, await Try(_ => { })); Assert.Equal(200, await Try(r => r.Headers.Add("Origin", $"http://localhost:{b.Port}"))); Assert.Equal(403, await Try(r => r.Headers.Add("Origin", "https://evil.example")));
        c.H.DefaultRequestHeaders.Remove("X-HerbCloud"); Assert.Equal(403, await Try(_ => { })); c.H.DefaultRequestHeaders.Add("X-HerbCloud", "1");
        Assert.Equal(421, await Try(r => r.Headers.Host = "evil.example", HttpMethod.Get, "me")); Assert.Equal(421, await Try(r => r.Headers.Host = "192.168.0.5", HttpMethod.Get, "me")); Assert.Equal(403, await Try(r => { r.Headers.Host = "shop.tail1.ts.net"; r.Headers.Add("Tailscale-Funnel-Request", "?1"); }, HttpMethod.Get, "me"));
        Assert.Equal(200, await Try(r => { r.Headers.Host = "shop.tail1.ts.net"; r.Headers.Add("X-Forwarded-For", "100.70.1.2"); r.Headers.Add("X-Forwarded-Proto", "https"); }, HttpMethod.Get, "me"));
        var x = await c.H.GetAsync("me"); Assert.Contains("frame-ancestors 'none'", x.Headers.GetValues("Content-Security-Policy").First());
    }

    [Fact]
    public async Task 밖에서는_처음_설정을_못_해요()
    {
        using var b = new Box(); var c = b.New(); async Task<int> Try(Action<HttpRequestMessage> f) => (await c.Do(HttpMethod.Post, "setup/create", new { path = b.D, login = "hack", name = "h", password = Box.Pw }, f)).code;
        Assert.Equal(403, await Try(r => { r.Headers.Host = "shop.tail1.ts.net"; r.Headers.Add("X-Forwarded-For", "100.70.1.2"); })); Assert.Equal(403, await Try(r => r.Headers.Add("X-Forwarded-For", "100.70.1.2"))); Assert.False(Directory.Exists(b.Data));
    }

    [Fact]
    public async Task 공유_링크는_로그인한_사람만_그_안쪽만()
    {
        using var b = new Box(); var c = await b.Setup(); var k = await b.User(c, "kim"); var p = await b.User(c, "lee"); await c.Up(3, "", "a.txt", Hi, relDir: "공유할것"); await c.Up(3, "", "숨은것.txt", Hi); var kid = (await k.Get("me")).GetProperty("user").GetProperty("id").GetInt64();
        var t = (await c.Post("shares", new { space = 3, path = "공유할것", days = 7, download = false, audience = new[] { kid } })).GetProperty("token").GetString();
        Assert.Equal(1, (await k.Get("shares")).GetProperty("got").GetArrayLength()); await k.Get("shares/" + t); Assert.Equal(1, (await k.Get($"files?space=3&path={Client.Q("공유할것")}&share={t}")).GetProperty("items").GetArrayLength()); await k.Get($"files/text?space=3&path={Client.Q("공유할것/a.txt")}&share={t}");
        await k.Fail(403, HttpMethod.Get, $"files/download?space=3&path={Client.Q("공유할것/a.txt")}&share={t}"); await k.Fail(404, HttpMethod.Get, $"files?space=3&share={t}"); await k.Fail(404, HttpMethod.Get, $"files/text?space=3&path={Client.Q("숨은것.txt")}&share={t}"); await k.Fail(404, HttpMethod.Get, $"files/text?space=1&path=a.txt&share={t}"); await k.Fail(403, HttpMethod.Post, "files/zip", new { items = new[] { new { space = 3, path = "공유할것" } }, share = t });
        await p.Fail(404, HttpMethod.Get, "shares/" + t); await b.New().Fail(401, HttpMethod.Get, "shares/" + t); await k.Fail(404, HttpMethod.Delete, "shares/" + t); await c.Ok(HttpMethod.Delete, "shares/" + t); await k.Fail(404, HttpMethod.Get, "shares/" + t);
        var t2 = (await k.Post("shares", new { space = 2, path = await k.Up(2, "", "k.txt", Hi) })).GetProperty("token").GetString(); await c.Get("shares/" + t2); await c.Ok(HttpMethod.Patch, "admin/spaces/2", new { perms = Array.Empty<object>() }); await c.Fail(404, HttpMethod.Get, "shares/" + t2); // 만든 사람 권한이 없어지면 같이 멈춰요
    }

    [Fact]
    public async Task 연동_열쇠는_정한_폴더만_관리는_못_해요()
    {
        using var b = new Box(); var c = await b.Setup(); await c.Up(1, "", "내것.txt", Hi); var s = (await c.Post("admin/tokens", new { name = "주문관리", write = true, spaces = new[] { 2 } })).GetProperty("secret").GetString()!; var r = (await c.Post("admin/tokens", new { name = "읽기", write = false, spaces = new[] { 2 } })).GetProperty("secret").GetString()!;
        var t = b.New(); t.H.DefaultRequestHeaders.Remove("X-HerbCloud"); t.H.DefaultRequestHeaders.Add("Authorization", "Bearer " + s); await t.Up(2, "", "발주서.txt", Hi, relDir: "거래처/꽃집"); Assert.Equal(1, (await t.Get("spaces")).GetArrayLength());
        foreach (var u in new[] { "files?space=1", "files?space=3", "files/download?space=1&path=" + Client.Q("내것.txt") }) await t.Fail(404, HttpMethod.Get, u); foreach (var u in new[] { "users", "admin/tokens", "admin/settings", "notices" }) await t.Fail(403, HttpMethod.Get, u); await t.Fail(403, HttpMethod.Post, "admin/migration/export", new { path = b.E, password = Box.Pw }); await t.Fail(403, HttpMethod.Post, "trash/purge", new { all = true });
        var ro = b.New(); ro.H.DefaultRequestHeaders.Add("Authorization", "Bearer " + r); await ro.Get("files?space=2"); await ro.Fail(403, HttpMethod.Post, "files/mkdir", new { space = 2, path = "", name = "x" });
        async Task<int> Cors(string o) => (await t.Do(HttpMethod.Get, "files?space=2", null, q => q.Headers.Add("Origin", o))).code; Assert.Equal(403, await Cors("https://herb5-i.github.io")); await c.Post("admin/settings", new { origins = new[] { "https://herb5-i.github.io" } }); Assert.Equal(200, await Cors("https://herb5-i.github.io")); Assert.Equal(403, await Cors("https://evil.example"));
    }
}
