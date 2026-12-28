using System.Net;
using System.Text;
using HerbCloud.Remote;
using HerbCloud.Server.Api;
using HerbCloud.Server.Core;
using HerbCloud.Shared;
using Microsoft.Extensions.FileProviders;

Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);
if (args.Length > 0 && !args[0].StartsWith("--")) return Cli.Run(args);

_ = AppInfo.StartedAt;
var opt = new WebApplicationOptions { Args = args, ContentRootPath = AppContext.BaseDirectory, WebRootPath = Path.Combine(AppContext.BaseDirectory, "wwwroot") };
var b = WebApplication.CreateSlimBuilder(opt);
b.Configuration.Sources.Clear(); // 바깥 설정 파일 · 환경변수로 주소가 바뀌지 않게
b.Host.UseWindowsService(x => x.ServiceName = HcPaths.ServiceName);
b.Logging.ClearProviders().AddProvider(new FileLog()).AddFilter("Microsoft", LogLevel.Warning).AddFilter("Microsoft.Hosting.Lifetime", LogLevel.Information).AddFilter("Microsoft.AspNetCore.Server.Kestrel", LogLevel.Error);
if (Environment.GetEnvironmentVariable("HERBCLOUD_CONSOLE") == "1") b.Logging.AddSimpleConsole();

if (OperatingSystem.IsWindows() && !Directory.Exists(HcPaths.Home)) Directory.CreateDirectory(HcPaths.Home);
LocalKeys.ReadOrCreate(HcPaths.AgentKey); LocalKeys.ReadOrCreate(HcPaths.HelperKey);
var cfg = MachineConfig.Load(); var cons = ConnectorManifest.LoadAll();

b.WebHost.UseKestrelCore().ConfigureKestrel(k =>
{
    k.AddServerHeader = false;
    k.Limits.MaxRequestBodySize = 2 << 20; k.Limits.MaxConcurrentConnections = 400; k.Limits.MaxRequestHeadersTotalSize = 32 * 1024;
    k.Limits.RequestHeadersTimeout = TimeSpan.FromSeconds(20); k.Limits.KeepAliveTimeout = TimeSpan.FromMinutes(2);
    // 기본은 이 PC 안(loopback)에서만 들어요. 가게 안 네트워크는 관리자가 켰을 때만.
    if (cfg.Lan) k.ListenAnyIP(cfg.Port); else k.ListenLocalhost(cfg.Port);
});
var s = b.Services;
s.AddSingleton(cons).AddSingleton<Db>().AddSingleton<Storage>().AddSingleton<Settings>().AddSingleton<ActivityLog>().AddSingleton<Auth>().AddSingleton<Spaces>()
 .AddSingleton<Transfers>().AddSingleton<Jobs>().AddSingleton<Files>().AddSingleton<Uploads>().AddSingleton<Thumbs>().AddSingleton<Ops>().AddSingleton<RemoteHub>().AddSingleton<Smb>().AddSingleton<Migration>();
s.AddSingleton<Indexer>().AddHostedService(x => x.GetRequiredService<Indexer>());
s.AddSingleton<Backups>().AddHostedService(x => x.GetRequiredService<Backups>());
s.AddSingleton<PcMonitor>().AddHostedService(x => x.GetRequiredService<PcMonitor>());
s.AddHttpClient();
s.AddRoutingCore();
s.Configure<HostOptions>(o => { o.ShutdownTimeout = TimeSpan.FromSeconds(20); o.BackgroundServiceExceptionBehavior = BackgroundServiceExceptionBehavior.Ignore; });
s.ConfigureHttpJsonOptions(o => { o.SerializerOptions.Encoder = Json.Opt.Encoder; o.SerializerOptions.PropertyNamingPolicy = Json.Opt.PropertyNamingPolicy; o.SerializerOptions.PropertyNameCaseInsensitive = true; });

var app = b.Build();
Platform.LowerPriority(true); // 다른 업무 프로그램이 먼저 쓰게
app.UseRouting();
app.UseMiddleware<Gate>();
app.Use(async (c, next) => { if (c.WhoOrNull() is { SessionId: not null }) c.RequestServices.GetRequiredService<RemoteHub>().Seen(c.Request.Host.Host); await next(c); });

var api = app.MapGroup("/api/v1");
AuthApi.Map(api); FilesApi.Map(api); AdminApi.Map(api); SetupApi.Map(api);
app.Map("/api/{**x}", (HttpContext c) => throw HcException.NotFound("없는 주소예요.")).Open();

var web = Path.Combine(AppContext.BaseDirectory, "wwwroot");
if (Directory.Exists(web))
{
    var fp = new PhysicalFileProvider(web); var types = new Microsoft.AspNetCore.StaticFiles.FileExtensionContentTypeProvider(); types.Mappings[".webmanifest"] = "application/manifest+json"; types.Mappings[".mjs"] = "text/javascript"; types.Mappings[".bcmap"] = "application/octet-stream"; types.Mappings[".ftl"] = "text/plain";
    void Cache(HttpContext c, string p) => c.Response.Headers.CacheControl = p.StartsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache";
    app.UseStaticFiles(new StaticFileOptions { FileProvider = fp, ContentTypeProvider = types, OnPrepareResponse = x => Cache(x.Context, x.Context.Request.Path) });
    app.MapFallback(async c =>
    {
        if (!HttpMethods.IsGet(c.Request.Method) && !HttpMethods.IsHead(c.Request.Method) || Path.HasExtension(c.Request.Path)) { c.Response.StatusCode = 404; return; }
        c.Response.ContentType = "text/html; charset=utf-8"; c.Response.Headers.CacheControl = "no-cache"; await c.Response.SendFileAsync(Path.Combine(web, "index.html"));
    });
}
try { app.Run(); return 0; }
catch (IOException e) { app.Logger.LogCritical(e, "서버를 켜지 못했어요. {Port}번 포트를 다른 프로그램이 쓰고 있을 수 있어요.", cfg.Port); return 2; }

public partial class Program;

/// <summary>비상용 명령 (관리자 권한 명령 창에서)</summary>
static class Cli
{
    public static int Run(string[] a)
    {
        Console.OutputEncoding = Encoding.UTF8;
        try
        {
            switch (a[0])
            {
                case "version": Console.WriteLine(AppInfo.Version); return 0;
                case "reset-admin": return Reset(a);
                case "check-db": { var c = MachineConfig.Load(); if (c.StoragePath is null) { Console.WriteLine("저장소를 아직 정하지 않았어요."); return 0; } var (ok, v, d) = Db.Inspect(Path.Combine(c.StoragePath, "Database", "herbcloud.db")); Console.WriteLine($"{(ok ? "정상" : "문제")} · 자료 버전 {v} · {d}"); return ok ? 0 : 1; }
                case "backup-db": { var c = MachineConfig.Load(); if (c.StoragePath is null || Storage.ReadMarker(c.StoragePath)?.Id != c.StorageId) return 0; var db = new Db(); db.AttachRaw(Path.Combine(c.StoragePath, "Database", "herbcloud.db")); db.BackupTo(a[1]); db.Detach(); Console.WriteLine(a[1]); return 0; }
                default: Console.WriteLine("쓸 수 있는 명령: version · check-db · backup-db <파일> · reset-admin <새 비밀번호>"); return 1;
            }
        }
        catch (Exception e) { Console.WriteLine("하지 못했어요: " + (e is HcException ? e.Message : e.ToString())); return 1; }
    }
    static int Reset(string[] a)
    {
        var c = MachineConfig.Load(); if (c.StoragePath is null) { Console.WriteLine("저장소를 아직 정하지 않았어요."); return 1; }
        var db = new Db(); db.AttachRaw(Path.Combine(c.StoragePath, "Database", "herbcloud.db"));
        var u = db.One("SELECT * FROM users WHERE role='owner' ORDER BY disabled, id", null, User.Map)!; string pw;
        if (a.Length > 1) pw = a[1]; else { Console.Write($"서버관리자 '{u.Login}'의 새 비밀번호(8자 이상): "); pw = Console.ReadLine() ?? ""; }
        Passwords.Check(pw, u.Login);
        db.Exec("UPDATE users SET pw=$h, must_change=1, disabled=0 WHERE id=$Id", new { h = Passwords.Hash(pw), u.Id }); db.Exec("DELETE FROM sessions WHERE user_id=$Id", new { u.Id }); db.Exec("DELETE FROM login_fails"); db.Detach();
        Console.WriteLine($"'{u.Login}' 비밀번호를 바꿨어요. 로그인하면 새 비밀번호를 한 번 더 정해요."); return 0;
    }
}
