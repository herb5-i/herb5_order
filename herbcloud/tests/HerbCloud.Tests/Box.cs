using System.Diagnostics;
using System.Net;
using System.Net.Http.Json;
using System.Net.Sockets;
using System.Text;
using System.Text.Json;
using HerbCloud.Shared;
using Xunit;

[assembly: CollectionBehavior(DisableTestParallelization = false, MaxParallelThreads = 4)]
namespace HerbCloud.Tests;

/// <summary>리눅스에서만 도는 시험. 까닭은 시험 옆에 적어요.</summary>
public sealed class LinuxFactAttribute : FactAttribute { public LinuxFactAttribute() { if (OperatingSystem.IsWindows()) Skip = "Windows에서는 e2e.ps1이 대신 시험해요"; } }

/// <summary>진짜 서버 프로그램을 시험 폴더에서 켜요. 실제 HDD · 업무 폴더는 쓰지 않아요.</summary>
public sealed class Box : IDisposable
{
    /// <summary>서버가 쓰고 있는 파일도 읽어요(Windows는 같이 쓰기를 허락해야 열려요).</summary>
    public static byte[] Read(string p) { using var f = new FileStream(p, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete); using var m = new MemoryStream(); f.CopyTo(m); return m.ToArray(); }
    public string Dir { get; } = Path.Combine(Path.GetTempPath(), "hc-test-" + Guid.NewGuid().ToString("N")[..10]);
    public string Home => Path.Combine(Dir, "home");
    public string D => Path.Combine(Dir, "D"); public string E => Path.Combine(Dir, "E");
    public string Data => Path.Combine(D, "HerbCloud_Data");
    public int Port { get; } = FreePort();
    Process? _p; readonly StringBuilder _log = new();
    public string Log { get { lock (_log) return _log.ToString(); } }
    public const string Pw = "herb-test-01";
    public string Drives;
    public static int FreePort() { var l = new TcpListener(IPAddress.Loopback, 0); l.Start(); var p = ((IPEndPoint)l.LocalEndpoint).Port; l.Stop(); return p; }
    public static string ServerDll => Path.Combine(AppContext.BaseDirectory, "HerbCloud.Server.dll");

    public Box(bool start = true)
    {
        foreach (var d in new[] { Home, D, E }) Directory.CreateDirectory(d);
        Drives = $"D:={D}|E:={E}"; File.WriteAllText(Path.Combine(Home, "server.json"), $"{{\"port\":{Port}}}");
        var con = Path.Combine(Dir, "connectors"); foreach (var (id, suf) in new[] { ("tailscale", ".ts.net"), ("herblink", ".herblink.test") })
        {
            Directory.CreateDirectory(Path.Combine(con, id));
            File.WriteAllText(Path.Combine(con, id, "connector.json"), $$"""{"id":"{{id}}","name":"{{id}}","version":"1.0.0","contract":1,"assembly":"x.dll","type":"x","hostSuffixes":["{{suf}}"],"publicHeaders":["Tailscale-Funnel-Request"],"privateCidrs":["100.64.0.0/10"]}""");
        }
        if (start) Start();
    }
    public void Start()
    {
        var i = new ProcessStartInfo("dotnet") { RedirectStandardOutput = true, RedirectStandardError = true, UseShellExecute = false };
        i.ArgumentList.Add(ServerDll);
        i.Environment["HERBCLOUD_HOME"] = Home; i.Environment["HERBCLOUD_TEST_DRIVES"] = Drives; i.Environment["HERBCLOUD_CONSOLE"] = "1"; i.Environment["HERBCLOUD_CONNECTORS"] = Path.Combine(Dir, "connectors");
        _p = Process.Start(i)!; _p.OutputDataReceived += (_, e) => { lock (_log) _log.AppendLine(e.Data); }; _p.ErrorDataReceived += (_, e) => { lock (_log) _log.AppendLine(e.Data); }; _p.BeginOutputReadLine(); _p.BeginErrorReadLine();
        using var h = new HttpClient();
        for (var n = 0; n < 150; n++) { try { if (h.GetAsync($"http://localhost:{Port}/api/v1/ping").Result.IsSuccessStatusCode) return; } catch (AggregateException) { } if (_p.HasExited) break; Thread.Sleep(100); }
        throw new Exception("서버가 안 켜졌어요\n" + Log);
    }
    /// <summary>전원이 나간 것처럼 바로 끄기</summary>
    public void Kill() { if (_p is { HasExited: false }) { _p.Kill(true); _p.WaitForExit(); } _p = null; }
    public void Restart() { Kill(); Start(); }
    public Client New(string? host = null) => new(this, host);
    public async Task<Client> Setup()
    {
        var c = New(); await c.Ok(HttpMethod.Post, "setup/create", new { path = D, login = "boss", name = "사장님", password = Pw }); return c;
    }
    public async Task<Client> User(Client admin, string login, string role = "staff")
    {
        await admin.Ok(HttpMethod.Post, "users", new { login, name = login + "님", role, password = Pw, mustChange = false });
        var c = New(); await c.Login(login); return c;
    }
    public void Dispose() { Kill(); if (Environment.GetEnvironmentVariable("HC_LOG") is { } lf) File.WriteAllText(lf, Log); for (var i = 0; i < 10; i++) try { Directory.Delete(Dir, true); return; } catch (Exception) { Thread.Sleep(200); } }
}

public sealed class Client
{
    public readonly HttpClient H; readonly string _host;
    public Client(Box b, string? host)
    {
        H = new HttpClient(new SocketsHttpHandler { CookieContainer = new CookieContainer(), AllowAutoRedirect = false }) { BaseAddress = new Uri($"http://localhost:{b.Port}/api/v1/"), Timeout = TimeSpan.FromSeconds(60) };
        H.DefaultRequestHeaders.Add("X-HerbCloud", "1"); _host = host ?? ""; if (host != null) H.DefaultRequestHeaders.Host = host;
    }
    public async Task<(int code, JsonElement body)> Do(HttpMethod m, string u, object? body = null, Action<HttpRequestMessage>? f = null)
    {
        var r = new HttpRequestMessage(m, u); if (body is HttpContent hc) r.Content = hc; else if (body != null) r.Content = JsonContent.Create(body, options: Json.Opt); f?.Invoke(r);
        using var x = await H.SendAsync(r); var t = await x.Content.ReadAsStringAsync();
        try { return ((int)x.StatusCode, t.Length == 0 ? default : JsonDocument.Parse(t).RootElement.Clone()); } catch (JsonException) { return ((int)x.StatusCode, default); }
    }
    public async Task<JsonElement> Ok(HttpMethod m, string u, object? body = null) { var (c, b) = await Do(m, u, body); Assert.True(c is >= 200 and < 300, $"{m} {u} → {c} {b}"); return b; }
    public Task<JsonElement> Get(string u) => Ok(HttpMethod.Get, u);
    public Task<JsonElement> Post(string u, object? b = null) => Ok(HttpMethod.Post, u, b ?? new { });
    public async Task Fail(int code, HttpMethod m, string u, object? body = null) { var (c, b) = await Do(m, u, body); Assert.True(c == code, $"{m} {u} → {c} (바란 것 {code}) {b}"); }
    public Task Login(string login, string pw = Box.Pw) => Ok(HttpMethod.Post, "auth/login", new { login, password = pw, remember = false });
    public static string Q(string s) => Uri.EscapeDataString(s);
    public async Task<string?> Up(long space, string dir, string name, byte[] data, string conflict = "ask", int chunk = 8 << 20, string? relDir = null)
    {
        var s = await Post("uploads", new { space, dir, name, size = data.Length, conflict, mtime = 1700000000000, relDir }); var id = s.GetProperty("id").GetString();
        for (var o = 0; o < data.Length; o += chunk) await Ok(HttpMethod.Put, $"uploads/{id}?offset={o}", new ByteArrayContent(data, o, Math.Min(chunk, data.Length - o)));
        var f = await Post($"uploads/{id}/finish"); return f.GetProperty("path").GetString();
    }
    public async Task<byte[]> Down(long space, string path) { var r = await H.GetAsync($"files/download?space={space}&path={Q(path)}"); Assert.True(r.IsSuccessStatusCode, r.StatusCode + await r.Content.ReadAsStringAsync()); return await r.Content.ReadAsByteArrayAsync(); }
    public async Task<List<string>> Names(long space, string path = "") => [.. (await Get($"files?space={space}&path={Q(path)}")).GetProperty("items").EnumerateArray().Select(x => x.GetProperty("name").GetString()!).Order(StringComparer.Ordinal)];
    public async Task<JsonElement> Job(string id, string pre = "jobs")
    {
        for (var i = 0; i < 600; i++) { var (code, j) = await Do(HttpMethod.Get, $"{pre}/{id}"); if (code == 503) { await Task.Delay(50); continue; } Assert.True(code == 200, $"{code} {j}"); if (j.GetProperty("state").GetString() != "run") return j; await Task.Delay(50); }
        throw new Exception("작업이 안 끝나요");
    }
    public async Task<JsonElement> JobOk(JsonElement r, string pre = "jobs") { var j = await Job(r.GetProperty("job").GetString()!, pre); Assert.True(j.GetProperty("state").GetString() == "done", j.ToString()); return j; }
}
