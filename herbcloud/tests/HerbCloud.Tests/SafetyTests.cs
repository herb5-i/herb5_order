using System.Security.Cryptography;
using System.Text.Json;
using HerbCloud.Connector.Tailscale;
using HerbCloud.Remote;
using HerbCloud.Server.Core;
using HerbCloud.Shared;
using Xunit;

namespace HerbCloud.Tests;

/// <summary>저장장치 · 백업 · 이전: 자료를 잃지 않는지</summary>
public class SafetyTests
{
    static readonly byte[] Hi = "안녕"u8.ToArray();
    static Dictionary<string, string> Tree(string d) => Directory.GetFiles(d, "*", SearchOption.AllDirectories).ToDictionary(x => Path.GetRelativePath(d, x), x => Convert.ToHexString(SHA256.HashData(Box.Read(x))));
    static async Task Until(Func<Task<bool>> f, string why, int sec = 15) { for (var i = 0; i < sec * 10; i++) { if (await f()) return; await Task.Delay(100); } Assert.Fail(why); }

    [Fact]
    public async Task 원래_있던_파일은_안_건드려요()
    {
        using var b = new Box(false); Directory.CreateDirectory(Path.Combine(b.D, "업무")); File.WriteAllText(Path.Combine(b.D, "업무", "장부.xlsx"), "소중한 것"); File.WriteAllText(Path.Combine(b.D, "사진.jpg"), "x"); File.WriteAllText(Path.Combine(b.E, "e.txt"), "e"); var d0 = Tree(b.D); var e0 = Tree(b.E); b.Start();
        var c = b.New(); var l = await c.Post("setup/inspect", new { path = b.D }); Assert.Equal("has_data", l.GetProperty("state").GetString()); Assert.Equal(d0, Tree(b.D)); // 들여다보기만으로는 아무것도 안 생겨요
        await b.Setup(); await c.Login("boss"); await c.Up(1, "", "a.txt", Hi); foreach (var x in d0) Assert.Equal(x.Value, Tree(b.D)[x.Key]); Assert.Equal(e0, Tree(b.E));
        using var b2 = new Box(false); Directory.CreateDirectory(b2.Data); File.WriteAllText(Path.Combine(b2.Data, "남의것.txt"), "x"); b2.Start(); var c2 = b2.New(); await c2.Fail(400, HttpMethod.Post, "setup/create", new { path = b2.D, login = "boss", name = "사", password = Box.Pw }); Assert.Single(Directory.GetFileSystemEntries(b2.Data));
    }

    [LinuxFact] // Windows에서는 켜져 있는 폴더의 이름을 못 바꿔요 → tests/windows/e2e.ps1 이 진짜 가상 디스크를 빼서 시험해요
    public async Task HDD가_빠지면_멈추고_다른_글자로_꽂혀도_이어요()
    {
        using var b = new Box(); var c = await b.Setup(); await c.Up(1, "", "a.txt", Hi);
        var id = (await c.Post("uploads", new { space = 1, dir = "", name = "b.bin", size = 10 })).GetProperty("id").GetString(); await c.Ok(HttpMethod.Put, $"uploads/{id}?offset=0", new ByteArrayContent(new byte[4]));
        Directory.Move(b.D, b.D + "-빠짐"); Directory.CreateDirectory(b.D); // 같은 글자에 다른(빈) 드라이브가 꽂힌 상황
        await c.Fail(503, HttpMethod.Post, "files/mkdir", new { space = 1, path = "", name = "x" }); var (code, _) = await c.Do(HttpMethod.Put, $"uploads/{id}?offset=4", new ByteArrayContent(new byte[6])); Assert.Equal(503, code); Assert.Empty(Directory.GetFileSystemEntries(b.D)); // 엉뚱한 드라이브에 안 써요
        Assert.Equal("offline", (await c.Get("ping")).GetProperty("state").GetString()); await c.Fail(503, HttpMethod.Post, "auth/login", new { login = "boss", password = Box.Pw });
        Directory.Delete(b.E, true); Directory.Move(b.D + "-빠짐", b.E); // 이번엔 E:로 꽂혔어요
        await Until(async () => (await c.Get("ping")).GetProperty("state").GetString() == "online", "다시 안 이어졌어요\n" + b.Log); Assert.Equal(Hi, await c.Down(1, "a.txt")); await c.Ok(HttpMethod.Put, $"uploads/{id}?offset=4", new ByteArrayContent(new byte[6])); await c.Post($"uploads/{id}/finish"); Assert.Equal(["a.txt", "b.bin"], await c.Names(1)); b.Restart(); await c.Get("me"); Assert.Empty(Directory.GetFileSystemEntries(b.D));
    }

    [Fact]
    public async Task DB가_사라지면_빈_DB를_새로_만들지_않아요()
    {
        using var b = new Box(); await b.Setup(); b.Kill(); var db = Path.Combine(b.Data, "Database"); foreach (var f in Directory.GetFiles(db)) File.Delete(f); b.Start(); var p = await b.New().Get("ping"); Assert.Equal("offline", p.GetProperty("state").GetString()); Assert.Empty(Directory.GetFiles(db));
    }

    [Fact]
    public async Task 백업은_바뀐_것만_확인하고_되살려요()
    {
        using var b = new Box(); var c = await b.Setup(); var big = RandomNumberGenerator.GetBytes(3_000_000); await c.Up(1, "", "a.txt", Hi); await c.Up(2, "", "big.bin", big, relDir: "폴더"); await c.Up(3, "", "big 사본.bin", big);
        await c.Fail(400, HttpMethod.Post, "admin/backup/plans", new { name = "x", kind = "full", target = Path.Combine(b.Data, "Files") }); Assert.True((await c.Post("admin/backup/check", new { target = Path.Combine(b.D, "bk"), kind = "full" })).GetProperty("sameDisk").GetBoolean()); Assert.False((await c.Post("admin/backup/check", new { target = Path.Combine(b.E, "bk"), kind = "full" })).GetProperty("sameDisk").GetBoolean());
        var pid = (await c.Post("admin/backup/plans", new { name = "전체", kind = "full", target = Path.Combine(b.E, "bk"), keep = 2, schedule = new { every = "off", time = "03:00", days = Array.Empty<int>() } })).GetProperty("id").GetString();
        var before = Tree(Path.Combine(b.Data, "Shared")); var j = await c.JobOk(await c.Post($"admin/backup/plans/{pid}/run")); var s1 = j.GetProperty("result").GetProperty("snapshot").GetString(); Assert.Equal(before, Tree(Path.Combine(b.Data, "Shared")));
        await c.Up(1, "", "a.txt", "고침!"u8.ToArray(), "overwrite"); await c.JobOk(await c.Post($"admin/backup/plans/{pid}/run")); var run = (await c.Get("admin/backup")).GetProperty("runs")[0]; Assert.Equal("ok", run.GetProperty("state").GetString()); Assert.Equal(1, run.GetProperty("newFiles").GetInt32());
        var repo = Path.Combine(b.E, "bk", "HerbCloud_Backup"); var v = await c.JobOk(await c.Post("admin/backup/verify", new { repo, id = s1 })); Assert.True(v.GetProperty("result").GetProperty("ok").GetBoolean());
        // 새 폴더로 되살리기 · 원래 자리(없어진 것만)
        await c.Fail(403, HttpMethod.Post, "admin/backup/restore-files", new { repo, id = s1, password = "틀림틀림12" }); await c.JobOk(await c.Post("admin/backup/restore-files", new { repo, id = s1, password = Box.Pw, mode = "folder" })); var n = (await c.Names(1)).First(x => x.StartsWith("복원_")); Assert.Equal(Hi, await c.Down(1, n + "/a.txt")); Assert.Equal("고침!"u8.ToArray(), await c.Down(1, "a.txt"));
        File.Delete(Path.Combine(b.Data, "Shared", "직원 공용", "폴더", "big.bin")); await c.JobOk(await c.Post("admin/backup/restore-files", new { repo, id = s1, password = Box.Pw, mode = "missing" })); Assert.Equal(big, await c.Down(2, "폴더/big.bin")); Assert.Equal("고침!"u8.ToArray(), await c.Down(1, "a.txt"));
        // 계정 되살리기
        await b.User(c, "kim"); await c.Post("admin/backup/restore-db", new { repo, id = s1, password = Box.Pw }); await c.Fail(401, HttpMethod.Get, "me"); await c.Login("boss"); Assert.Equal(1, (await c.Get("users")).GetArrayLength());
        // 망가진 백업은 알아채요
        var obj = Directory.GetFiles(Path.Combine(repo, "objects"), "*", SearchOption.AllDirectories).First(x => new FileInfo(x).Length == big.Length); var bytes = File.ReadAllBytes(obj); bytes[100] ^= 1; File.WriteAllBytes(obj, bytes); v = await c.JobOk(await c.Post("admin/backup/verify", new { repo, id = s1 })); Assert.False(v.GetProperty("result").GetProperty("ok").GetBoolean());
        var bad = await c.Job((await c.Post("admin/backup/restore-files", new { repo, id = s1, password = Box.Pw, mode = "folder", paths = new[] { "Shared" } })).GetProperty("job").GetString()!); Assert.Equal("fail", bad.GetProperty("state").GetString());
        File.AppendAllText(Path.Combine(repo, "snapshots", s1 + ".json"), " "); await c.Fail(422, HttpMethod.Get, $"admin/backup/files?repo={Client.Q(repo)}&id={s1}"); await c.Fail(422, HttpMethod.Post, "admin/backup/restore-db", new { repo, id = s1, password = Box.Pw }); await c.Get("me");
    }

    [Fact]
    public async Task 오래된_백업_정리는_남은_백업을_안_망가뜨려요()
    {
        using var b = new Box(); var c = await b.Setup(); await c.Up(1, "", "늘.txt", Hi); var pid = (await c.Post("admin/backup/plans", new { name = "전체", kind = "full", target = b.E, keep = 2, schedule = new { every = "off", time = "03:00", days = Array.Empty<int>() } })).GetProperty("id").GetString(); string last = "";
        for (var i = 0; i < 4; i++) { await c.Up(1, "", $"f{i}.txt", BitConverter.GetBytes(i * 7919 + 1)); last = (await c.JobOk(await c.Post($"admin/backup/plans/{pid}/run"))).GetProperty("result").GetProperty("snapshot").GetString()!; await Task.Delay(1050); }
        var repo = Path.Combine(b.E, "HerbCloud_Backup"); Assert.Equal(2, Directory.GetFiles(Path.Combine(repo, "snapshots"), "*.json").Length); Assert.True((await c.JobOk(await c.Post("admin/backup/verify", new { repo, id = last }))).GetProperty("result").GetProperty("ok").GetBoolean());
    }

    static async Task<(Client c, Dictionary<string, string> files)> Fill(Box b)
    {
        var c = await b.Setup(); var k = await b.User(c, "kim"); await c.Up(1, "", "사장.txt", Hi); await c.Up(2, "", "공용.bin", RandomNumberGenerator.GetBytes(200_000), relDir: "거래처/꽃집"); await k.Up((await k.Get("spaces"))[0].GetProperty("id").GetInt64(), "", "김.txt", Hi); await c.Post("files/mkdir", new { space = 2, path = "", name = "빈 폴더" }); await c.Up(1, "", "버림.txt", Hi); await c.Post("files/delete", new { items = new[] { new { space = 1, path = "버림.txt" } } });
        await c.Post("favorites", new { space = 1, path = "사장.txt" }); await c.Ok(HttpMethod.Patch, "admin/spaces/2", new { perms = new[] { new { subject = "staff", r = true, w = false, d = false } } }); return (c, new[] { "Files", "Shared", "Private", "Trash" }.SelectMany(d => Tree(Path.Combine(b.Data, d)).Select(x => (d + "/" + x.Key, x.Value))).ToDictionary(x => x.Item1, x => x.Value));
    }
    static async Task Same(Box n, string data, Dictionary<string, string> files)
    {
        Assert.Equal(files, new[] { "Files", "Shared", "Private", "Trash" }.SelectMany(d => Tree(Path.Combine(data, d)).Select(x => (d + "/" + x.Key, x.Value))).ToDictionary(x => x.Item1, x => x.Value)); var c = n.New(); await c.Login("boss"); Assert.Equal(1, (await c.Get("favorites")).GetArrayLength()); Assert.Equal(1, (await c.Get("trash")).GetArrayLength()); Assert.Contains("빈 폴더", await c.Names(2)); var k = n.New(); await k.Login("kim"); await k.Fail(403, HttpMethod.Post, "files/mkdir", new { space = 2, path = "", name = "x" }); Assert.Equal(["김.txt"], await k.Names((await k.Get("spaces"))[0].GetProperty("id").GetInt64()));
        Assert.Equal(1, (await c.Get("sessions?all=true")).EnumerateArray().Count(x => x.GetProperty("user").GetString() == "사장님")); Assert.Contains("새 컴퓨터로 옮겨", (await c.Get("notices")).ToString());
    }

    [Fact]
    public async Task 이전_방법A_HDD를_새_PC에_꽂아_이어_쓰기()
    {
        using var old = new Box(); var (_, files) = await Fill(old); old.Kill(); using var pc = new Box(false); Directory.Delete(pc.E, true); Directory.Move(old.D, pc.E); pc.Start(); // 새 PC에서는 E:로 잡혔어요
        var c = pc.New(); Assert.Equal("herbcloud", (await c.Post("setup/inspect", new { path = pc.E })).GetProperty("state").GetString()); var r = await c.Post("setup/attach", new { path = pc.E }); Assert.Equal(0, r.GetProperty("missing").GetInt64()); Assert.Equal(2, r.GetProperty("users").GetInt32()); Assert.True(r.GetProperty("moved").GetBoolean()); await Same(pc, Path.Combine(pc.E, "HerbCloud_Data"), files);
    }

    [Fact]
    public async Task 이전_방법B_꾸러미로_새_PC에_불러오기()
    {
        using var old = new Box(); var (c, files) = await Fill(old); var j = await c.JobOk(await c.Post("admin/migration/export", new { path = Path.Combine(old.E, "이전"), password = Box.Pw })); Assert.Equal(files.Count, j.GetProperty("result").GetProperty("files").GetInt32()); await c.Post("files/mkdir", new { space = 1, path = "", name = "끝난 뒤엔 다시 돼요" }); Directory.Delete(Path.Combine(old.Data, "Private", "boss", "끝난 뒤엔 다시 돼요"));
        using var pc = new Box(); var n = pc.New(); var ext = Path.Combine(old.E, "이전"); var pack = Tree(ext); Assert.Equal(1, (await n.Get("setup/repo?path=" + Client.Q(ext))).GetProperty("items").GetArrayLength());
        // 한 파일이 망가진 꾸러미 → 실패하고 새 PC는 처음 상태 그대로
        var obj = Directory.GetFiles(Path.Combine(ext, "HerbCloud_Backup", "objects"), "*", SearchOption.AllDirectories).First(x => new FileInfo(x).Length == 200_000); var good = File.ReadAllBytes(obj); File.WriteAllBytes(obj, new byte[200_000]); var bad = await n.Job((await n.Post("setup/import", new { path = pc.D, repo = ext })).GetProperty("job").GetString()!, "setup/job"); Assert.Equal("fail", bad.GetProperty("state").GetString()); Assert.Empty(Directory.GetFileSystemEntries(pc.D)); Assert.False((await n.Get("setup")).GetProperty("done").GetBoolean()); File.WriteAllBytes(obj, good);
        var r = await n.JobOk(await n.Post("setup/import", new { path = pc.D, repo = ext }), "setup/job"); Assert.Equal(0, r.GetProperty("result").GetProperty("missing").GetInt64()); await Same(pc, pc.Data, files); Assert.Equal(pack, Tree(ext)); await c.Get("me"); // 꾸러미 · 예전 PC는 그대로
    }

    [Fact]
    public async Task 같은_PC에서_저장장치_바꾸기()
    {
        using var b = new Box(); var (c, files) = await Fill(b); await c.Fail(400, HttpMethod.Post, "admin/storage/change", new { path = Path.Combine(b.Data, "Files"), password = Box.Pw }); await c.JobOk(await c.Post("admin/storage/change", new { path = b.E, password = Box.Pw })); var nd = Path.Combine(b.E, "HerbCloud_Data"); Assert.Equal(files, new[] { "Files", "Shared", "Private", "Trash" }.SelectMany(d => Tree(Path.Combine(nd, d)).Select(x => (d + "/" + x.Key, x.Value))).ToDictionary(x => x.Item1, x => x.Value));
        await c.Up(1, "", "새것.txt", Hi); Assert.True(File.Exists(Path.Combine(nd, "Private", "boss", "새것.txt"))); Assert.False(File.Exists(Path.Combine(b.Data, "Private", "boss", "새것.txt"))); Assert.True(File.Exists(Path.Combine(b.Data, "Private", "boss", "사장.txt")));
    }

    [Fact]
    public void 예약_시간_계산()
    {
        var k = TimeSpan.FromHours(9); DateTimeOffset T(int d, int h, int m = 0) => new(2026, 12, d, h, m, 0, k); var day = new Schedule { Every = "day", Time = "03:00" }; var made = T(1, 0);
        Assert.True(Backups.Due(day, T(10, 3, 1), made, T(9, 3))); Assert.False(Backups.Due(day, T(10, 2, 59), made, T(9, 3))); Assert.False(Backups.Due(day, T(10, 9), made, T(10, 3, 1))); Assert.True(Backups.Due(day, T(10, 9), made, T(8, 3))); // 밤새 꺼져 있었으면 켠 뒤에
        Assert.False(Backups.Due(day, T(10, 9), T(10, 8), null)); var wk = new Schedule { Every = "week", Time = "22:00", Days = [1] }; Assert.True(Backups.Due(wk, T(29, 1), made, T(21, 22, 1))); Assert.False(Backups.Due(wk, T(27, 23), made, T(21, 22, 1))); Assert.False(Backups.Due(new() { Every = "off" }, T(10, 9), made, null));
    }

    [Fact]
    public async Task 외부_접속_모듈_갈아타기와_되돌리기()
    {
        using var b = new Box(); var c = await b.Setup(); var g = b.New(); g.H.DefaultRequestHeaders.Add("X-Agent-Key", File.ReadAllText(Path.Combine(b.Home, "agent.key")));
        async Task Cmd(string id, bool ok = true) { var p = (await g.Get("agent/poll")).GetProperty("command"); Assert.Equal(id, p.GetProperty("connector").GetString()); await g.Post("agent/command", new { id = p.GetProperty("id").GetString(), ok, message = "" }); }
        async Task Rep(string id, bool on, bool pub = false) => await g.Post("agent/remote", new { connector = id, installed = true, status = "connected", serving = on, url = on ? $"https://shop.{id}" : null, publicExposed = pub });
        async Task<JsonElement> R() => await c.Get("admin/remote"); await c.Fail(409, HttpMethod.Post, "admin/remote/tailscale/enable", new { }); await g.Get("agent/poll"); await c.Post("admin/remote/tailscale/enable"); await Cmd("tailscale"); await Rep("tailscale", true); Assert.Equal("tailscale", (await R()).GetProperty("active").GetString()); Assert.Equal("https://shop.tailscale", (await R()).GetProperty("url").GetString());
        await c.Post("admin/remote-switch/herblink"); await Cmd("herblink"); Assert.Equal("tailscale", (await R()).GetProperty("active").GetString()); await c.Fail(409, HttpMethod.Post, "admin/remote-commit", new { }); await Rep("herblink", true); await c.Fail(409, HttpMethod.Post, "admin/remote-commit", new { }); // 실제로 들어와 보기 전엔 못 바꿔요
        await c.Do(HttpMethod.Get, "me", null, r => { r.Headers.Host = "shop.herblink.test"; r.Headers.Add("X-Forwarded-For", "10.9.0.2"); }); await Rep("herblink", true, true); await c.Fail(409, HttpMethod.Post, "admin/remote-commit", new { }); await Rep("herblink", true); await c.Post("admin/remote-commit"); Assert.Equal("herblink", (await R()).GetProperty("active").GetString());
        await c.Post("admin/remote-rollback"); await Cmd("tailscale"); Assert.Equal("tailscale", (await R()).GetProperty("active").GetString()); await c.Post("admin/remote-switch/herblink"); await Cmd("herblink", false); await c.Post("admin/remote-rollback"); var x = await R(); Assert.Equal("tailscale", x.GetProperty("active").GetString()); Assert.Equal(JsonValueKind.Null, x.GetProperty("candidate").ValueKind); await c.Get("me"); // 외부 접속과 상관없이 이 PC에서는 계속 돼요
    }

    [Fact]
    public async Task 승인이_필요한_일은_도우미만_가져가요()
    {
        using var b = new Box(); var c = await b.Setup(); var g = b.New(); g.H.DefaultRequestHeaders.Add("X-Agent-Key", File.ReadAllText(Path.Combine(b.Home, "agent.key"))); var h = b.New(); h.H.DefaultRequestHeaders.Add("X-Agent-Key", File.ReadAllText(Path.Combine(b.Home, "helper.key")));
        await c.Fail(400, HttpMethod.Post, "admin/smb/user", new { id = 1, on = true, password = "smb-pass-77" }); var op = (await c.Post("admin/smb", new { on = true })).GetProperty("id").GetString(); await g.Fail(404, HttpMethod.Post, $"helper/{op}/take", new { }); await h.Post($"helper/{op}/take"); await h.Fail(409, HttpMethod.Post, $"helper/{op}/take", new { }); await h.Post($"helper/{op}/done", new { results = new[] { new { kind = "smb.enable", ok = true, message = "" } }, cancelled = false }); Assert.True((await c.Get("admin/smb")).GetProperty("on").GetBoolean());
        op = (await c.Post("admin/smb/user", new { id = 1, on = true, password = "smb-pass-77" })).GetProperty("id").GetString(); Assert.DoesNotContain("smb-pass-77", (await g.Get("agent/poll")).ToString()); Assert.DoesNotContain("smb-pass-77", (await c.Get("admin/ops")).ToString()); Assert.Contains("smb-pass-77", (await h.Post($"helper/{op}/take")).ToString()); await h.Post($"helper/{op}/done", new { results = Array.Empty<object>(), cancelled = true }); Assert.False((await c.Get("admin/smb")).GetProperty("users")[0].GetProperty("on").GetBoolean());
        // 밖에서 부탁하면 승인 창이 저절로 뜨지 않아요
        op = (await c.Do(HttpMethod.Post, "admin/nosleep", new { on = true }, r => { r.Headers.Host = "shop.tail1.ts.net"; r.Headers.Add("X-Forwarded-For", "100.70.1.2"); })).body.GetProperty("id").GetString(); Assert.False((await g.Get("agent/poll")).GetProperty("ops").EnumerateArray().First(x => x.GetProperty("id").GetString() == op).GetProperty("autoLaunch").GetBoolean());
    }

    [Fact]
    public void Tailscale_상태_읽기()
    {
        var s = new RemoteState(); TailscaleConnector.ParseStatus("""{"Version":"1.80.0","BackendState":"Running","Self":{"DNSName":"shop.tail1234.ts.net.","TailscaleIPs":["100.70.1.2","fd7a::1"]},"Health":["경고"]}""", s); Assert.Equal(("connected", "shop.tail1234.ts.net", "100.70.1.2", "1.80.0"), (s.Status, s.HostName, s.Ip, s.Version)); Assert.Single(s.Problems);
        TailscaleConnector.ParseServe("""{"Web":{"shop.tail1234.ts.net:443":{"Handlers":{"/":{"Proxy":"http://127.0.0.1:8420"}}}}}""", s); Assert.True(s.Serving); Assert.False(s.PublicExposed); TailscaleConnector.ParseServe("""{"AllowFunnel":{"shop.tail1234.ts.net:443":true}}""", s); Assert.True(s.PublicExposed);
        s = new(); TailscaleConnector.ParseStatus("""{"BackendState":"NeedsLogin"}""", s); Assert.Equal("login", s.Status); s = new(); TailscaleConnector.ParseStatus("failed to connect", s); Assert.Equal("error", s.Status);
    }

    [Fact]
    public async Task 비상용_비밀번호_다시_정하기()
    {
        using var b = new Box(); await b.Setup(); var p = System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo("dotnet", [Box.ServerDll, "reset-admin", "rescue-9988"]) { Environment = { ["HERBCLOUD_HOME"] = b.Home } })!; await p.WaitForExitAsync(); Assert.Equal(0, p.ExitCode); var c = b.New(); await c.Fail(401, HttpMethod.Post, "auth/login", new { login = "boss", password = Box.Pw }); await c.Login("boss", "rescue-9988"); await c.Fail(403, HttpMethod.Get, "spaces");
    }

    [Fact]
    public async Task 일하는_중에_전원이_나가도_멀쩡해요()
    {
        using var b = new Box(); var c = await b.Setup(); var all = new System.Collections.Concurrent.ConcurrentDictionary<string, byte[]>(); var rnd = new Random(7);
        for (var round = 0; round < 3; round++)
        {
            using var stop = new CancellationTokenSource(); var r0 = round;
            var jobs = Enumerable.Range(0, 6).Select(k => Task.Run(async () =>
            {
                for (var n = 0; !stop.IsCancellationRequested; n++)
                {
                    var name = $"{r0}-{k}-{n}.bin"; var d = RandomNumberGenerator.GetBytes(200_000 + 7 * n); all[name] = d;
                    try { await c.Up(1, "", name, d); if (n % 3 == 0) { await c.Post("files/rename", new { space = 1, path = name, name = "R" + name }); } if (n % 5 == 0) await c.Post("files/delete", new { items = new[] { new { space = 1, path = "R" + name } } }); } catch (Exception) { return; }
                }
            })).ToArray();
            await Task.Delay(rnd.Next(500, 1300)); b.Kill(); stop.Cancel(); await Task.WhenAll(jobs); b.Start();
            Assert.Equal("online", (await c.Get("ping")).GetProperty("state").GetString());
        }
        var names = await c.Names(1); Assert.True(names.Count > 10, names.Count + "개"); // 보이는 파일은 모두 온전해요 (반쯤 쓴 파일이 없어요)
        foreach (var n in names) Assert.Equal(all[n.TrimStart('R')], await c.Down(1, n));
        b.Kill(); using var db = new Microsoft.Data.Sqlite.SqliteConnection($"Data Source={Path.Combine(b.Data, "Database", "herbcloud.db")};Pooling=False"); db.Open(); using var q = db.CreateCommand(); q.CommandText = "PRAGMA integrity_check"; Assert.Equal("ok", q.ExecuteScalar());
    }
}
