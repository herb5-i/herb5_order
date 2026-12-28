using System.Diagnostics;
using System.Net;
using System.Net.Http.Json;
using System.Runtime.InteropServices;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Text;
using System.Text.Json;
using HerbCloud.Helper;
using HerbCloud.Shared;
using Microsoft.Win32;

// 관리자 권한으로 켜지는 작은 도우미. 하는 일은 아래 목록이 전부예요. 정해진 일 말고는 거절해요.
// apply <번호> [--yes] · install · pre-update · post-install · uninstall · service start|stop|restart
var log = new StringBuilder(); var home = HcPaths.Home; var app = AppContext.BaseDirectory.TrimEnd('\\'); var yes = args.Contains("--yes");
int Fail(string m) { Log("실패: " + m); if (!yes && !args.Contains("--quiet")) Ui.Box(m, "HerbCloud", 0x30); return 1; }
void Log(string m) { try { Directory.CreateDirectory(HcPaths.LogDir); File.AppendAllText(Path.Combine(HcPaths.LogDir, "helper.log"), $"{DateTime.Now:yyyy-MM-dd HH:mm:ss} {m}\r\n"); } catch (Exception) { } }
try
{
    if (!OperatingSystem.IsWindows()) return 1;
    switch (args.FirstOrDefault())
    {
        case "apply" when args.Length > 1: return Apply(args[1]);
        case "install": Sys.Install(app, Log); return 0;
        case "pre-update": try { Sys.PreUpdate(app, Log); return 0; } catch (Exception) { Sys.TryStart(); throw; } // 준비가 안 되면 쓰던 버전을 다시 켜 둬요
        case "post-install": return Sys.PostInstall(app, Log) ? 0 : 3;
        case "uninstall": Sys.Uninstall(app, Log); return 0;
        case "service" when args.Length > 1: Sys.Service(args[1]); return 0;
        default: return Fail("이 프로그램은 HerbCloud가 필요할 때 저절로 켜요.");
    }
}
catch (Exception e) { return Fail(e.Message); }

int Apply(string id)
{
    if (!id.All(char.IsAsciiLetterOrDigit)) return Fail("번호가 이상해요.");
    var cfg = MachineConfig.Load(); var key = LocalKeys.Read(HcPaths.HelperKey) ?? throw new InvalidOperationException("도우미 열쇠를 읽지 못했어요.");
    using var h = new HttpClient(new SocketsHttpHandler { UseProxy = false }) { BaseAddress = new Uri($"http://127.0.0.1:{cfg.Port}/api/v1/helper/"), Timeout = TimeSpan.FromSeconds(20) };
    h.DefaultRequestHeaders.Add("X-Agent-Key", key); h.DefaultRequestHeaders.Add("X-HerbCloud", "1");
    using var r = h.PostAsync(id + "/take", null).Result;
    if (!r.IsSuccessStatusCode) return Fail("이미 처리했거나 시간이 지난 일이에요. 화면에서 다시 눌러 주세요.");
    var op = Json.From<AdminOp>(r.Content.ReadAsStringAsync().Result)!; var results = new List<StepResult>(); var cancelled = false; string? later = null;
    var bad = op.Steps.Select(Sys.Validate).FirstOrDefault(x => x != null);
    if (bad != null) { results.Add(new("", false, bad)); Log($"하지 않았어요 ({op.Title}): {bad}"); }
    else if (!yes && Ui.Box($"{op.By} 님이 부탁한 일이에요.\n\n{string.Join("\n", op.Steps.Select(s => "• " + StepText.Describe(s)))}\n\n이대로 할까요?", "HerbCloud — " + op.Title, 0x4 | 0x20 | 0x40000 | 0x10000) != 6) cancelled = true;
    else
        foreach (var s in op.Steps)
        {
            if (s.Kind is "service.restart" or "service.stop") { later = s.Kind[8..]; results.Add(new(s.Kind, true, "")); continue; } // 결과를 먼저 알려 주고 마지막에
            try { results.Add(new(s.Kind, true, Sys.Do(s))); Log("했어요: " + StepText.Describe(s)); }
            catch (Exception e) { results.Add(new(s.Kind, false, e.Message)); Log("못 했어요: " + StepText.Describe(s) + " — " + e.Message); break; }
        }
    for (var i = 0; i < 5; i++) try { if (h.PostAsJsonAsync(id + "/done", new { results, cancelled }, Json.Opt).Result.IsSuccessStatusCode) break; } catch (AggregateException) { Thread.Sleep(1000); }
    if (later != null && results.All(x => x.Ok)) { Thread.Sleep(700); Sys.Service(later); }
    return results.All(x => x.Ok) ? 0 : 1;
}

static partial class Ui
{
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern int MessageBoxW(nint h, string t, string c, uint f);
    public static int Box(string t, string c, uint f) => MessageBoxW(0, t, c, f);
}

static class Sys
{
    static string Tool(string n) => Path.Combine(Environment.SystemDirectory, n);
    static (int code, string text) Run(string exe, params string[] a)
    {
        var i = new ProcessStartInfo(exe) { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true }; foreach (var x in a) i.ArgumentList.Add(x);
        using var p = Process.Start(i)!; var o = p.StandardOutput.ReadToEndAsync(); var e = p.StandardError.ReadToEndAsync(); if (!p.WaitForExit(60000)) { p.Kill(true); throw new TimeoutException(Path.GetFileName(exe) + "이 답하지 않아요."); }
        return (p.ExitCode, (o.Result + e.Result).Trim());
    }
    static void Must(string what, string exe, params string[] a) { var (c, t) = Run(exe, a); if (c != 0) throw new InvalidOperationException($"{what} 못 했어요. ({c}) {t}"); }
    static readonly string Sc = Tool("sc.exe"), Netsh = Tool("netsh.exe"), Power = Tool("powercfg.exe");
    const string RuleLan = "HerbCloud (가게 안 접속)", RuleSmb = "HerbCloud (파일 공유 SMB)";

    static bool Up(string p) => p.Length > 3 && p[1] == ':' && p[2] == '\\' && !p.Contains("..") && Path.GetFullPath(p).Equals(p, StringComparison.OrdinalIgnoreCase);
    /// <summary>웹에서 온 부탁을 그대로 믿지 않고 다시 확인해요. 문제가 있으면 이유를 돌려줘요.</summary>
    public static string? Validate(AdminStep s)
    {
        var cfg = MachineConfig.Load(); string A(string k) => s.Arg(k); var root = cfg.StoragePath is { } r ? Path.GetFullPath(r) : null;
        switch (s.Kind)
        {
            case "service.autostart" or "power.nosleep" or "service.restart" or "service.start" or "service.stop": return null;
            case "firewall.lan": return int.TryParse(A("port"), out var p) && p is >= 1024 and <= 65000 ? null : "포트가 이상해요.";
            case "smb.enable": return A("cidrs").Split(',', StringSplitOptions.RemoveEmptyEntries).All(Private) ? null : "사설 주소가 아닌 범위가 들어 있어서 하지 않았어요.";
            case "smb.user" or "smb.user.off": return A("name") is { Length: >= 4 and <= 20 } n && n.StartsWith("hc_") && n.All(c => c is >= 'a' and <= 'z' or >= '0' and <= '9' or '_' or '-') ? s.Kind == "smb.user" && A("password").Length < 8 ? "비밀번호가 없어요." : null : "계정 이름이 이상해요.";
            case "smb.share" or "smb.share.off":
                if (!A("share").StartsWith(HcPaths.SmbSharePrefix) || A("share").Length > 80 || !A("share").All(c => char.IsLetterOrDigit(c) || c is '_' or '-')) return "공유 이름이 이상해요.";
                if (s.Kind == "smb.share.off") return null;
                if (root is null || !Up(A("path"))) return "폴더가 이상해요.";
                var rel = Path.GetRelativePath(root, A("path")).Split('\\'); // 내부 폴더(DB · 설정 · 기록)는 절대 공유하지 않아요
                if (rel.Length != 2 || rel[0] is not ("Files" or "Shared" or "Private") || !Directory.Exists(A("path"))) return "공유할 수 없는 폴더예요.";
                return Win32.FinalPathOf(A("path")) is { } real && real.TrimEnd('\\').Equals(Win32.FinalPathOf(root)?.TrimEnd('\\') + "\\" + string.Join('\\', rel), StringComparison.OrdinalIgnoreCase) ? null : "바로 가기 폴더라서 공유하지 않았어요.";
            case "storage.acl":
                var d = A("path").TrimEnd('\\'); if (!Up(d)) return "폴더가 이상해요. 드라이브 맨 위가 아닌 폴더를 골라 주세요.";
                if (new DriveInfo(d[..1]).DriveType is not (DriveType.Fixed or DriveType.Removable)) return "이 PC에 꽂힌 저장장치만 쓸 수 있어요.";
                foreach (var x in new[] { Environment.GetFolderPath(Environment.SpecialFolder.Windows), Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData), Path.GetDirectoryName(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile))! })
                    if (x.Length > 0 && (d.Equals(x, StringComparison.OrdinalIgnoreCase) || d.StartsWith(x + "\\", StringComparison.OrdinalIgnoreCase))) return "Windows가 쓰는 폴더에는 권한을 바꾸지 않아요. 다른 폴더를 골라 주세요.";
                if (Directory.Exists(d) && new DirectoryInfo(d).LinkTarget != null) return "바로 가기 폴더에는 할 수 없어요.";
                // 남의 자료가 든 폴더 전체의 권한은 바꾸지 않아요: 우리 저장소이거나, 비었거나, 아직 없는 폴더만
                if (Directory.Exists(d) && Directory.EnumerateFileSystemEntries(d).Any() && !Ours(d)) return "이미 다른 파일이 든 폴더의 권한은 바꾸지 않아요. 그 안에 새 폴더를 만들어서 골라 주세요.";
                return null;
            default: return "모르는 일이라서 하지 않았어요: " + s.Kind;
        }
    }
    static bool Ours(string d) => File.Exists(Path.Combine(d, "Config", "storage.json")) || File.Exists(Path.Combine(d, "repo.json")) || File.Exists(Path.Combine(d, "HerbCloud_Backup", "repo.json"));
    static bool Private(string c)
    {
        var x = c.Split('/'); if (x.Length != 2 || !IPAddress.TryParse(x[0], out var ip) || !int.TryParse(x[1], out var n) || ip.GetAddressBytes() is not { Length: 4 } b || n > 32) return false;
        return b[0] == 10 && n >= 8 || b[0] == 172 && b[1] is >= 16 and < 32 && n >= 12 || b[0] == 192 && b[1] == 168 && n >= 16 || b[0] == 100 && b[1] is >= 64 and < 128 && n >= 10;
    }

    static string UsersGroup => ((NTAccount)new SecurityIdentifier(WellKnownSidType.BuiltinUsersSid, null).Translate(typeof(NTAccount))).Value.Split('\\')[^1];
    static string GroupSid => ((SecurityIdentifier)new NTAccount(Environment.MachineName, HcPaths.SmbGroup).Translate(typeof(SecurityIdentifier))).Value;
    const string HideKey = @"SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon\SpecialAccounts\UserList";
    static void Hide(string name, bool on) { using var k = Registry.LocalMachine.CreateSubKey(HideKey); if (on) k.SetValue(name, 0, RegistryValueKind.DWord); else k.DeleteValue(name, false); }

    public static string Do(AdminStep s)
    {
        switch (s.Kind)
        {
            case "service.autostart": Must("자동 시작 설정", Sc, "config", HcPaths.ServiceName, "start=", s.Flag("on") ? "delayed-auto" : "demand"); return "";
            case "service.start": Service("start"); return "";
            case "firewall.lan":
                var port = int.Parse(s.Arg("port")); Run(Netsh, "advfirewall", "firewall", "delete", "rule", "name=" + RuleLan);
                if (s.Flag("on")) Must("방화벽 규칙", Netsh, "advfirewall", "firewall", "add", "rule", "name=" + RuleLan, "dir=in", "action=allow", "protocol=TCP", "localport=" + port, "remoteip=localsubnet", "profile=private,domain", "program=" + Path.Combine(AppContext.BaseDirectory, "HerbCloud.Server.exe"));
                var c = MachineConfig.Load(); c.Port = port; c.Lan = s.Flag("on"); c.Save(); PortNote(port); return "";
            case "smb.enable":
                Run(Netsh, "advfirewall", "firewall", "delete", "rule", "name=" + RuleSmb);
                if (!s.Flag("on")) { SmbOff(false); return ""; }
                Net32.EnsureGroup(); var ip = string.Join(',', new[] { "localsubnet" }.Concat(s.Arg("cidrs").Split(',', StringSplitOptions.RemoveEmptyEntries)));
                Must("방화벽 규칙", Netsh, "advfirewall", "firewall", "add", "rule", "name=" + RuleSmb, "dir=in", "action=allow", "protocol=TCP", "localport=445", "remoteip=" + ip, "profile=private,domain"); return "";
            case "smb.user": Net32.SetUser(s.Arg("name"), s.Arg("password"), UsersGroup); Hide(s.Arg("name"), true); return "";
            case "smb.user.off": Net32.DisableUser(s.Arg("name")); return "";
            case "smb.share": Net32.EnsureGroup(); Net32.Share(s.Arg("share"), s.Arg("path"), GroupSid); return "";
            case "smb.share.off": Net32.Unshare(s.Arg("share")); return "";
            case "storage.acl":
                var d = s.Arg("path").TrimEnd('\\'); Directory.CreateDirectory(d); var di = new DirectoryInfo(d); var acl = di.GetAccessControl(AccessControlSections.Access);
                acl.AddAccessRule(new FileSystemAccessRule(Win32.ServiceSid(HcPaths.ServiceName), FileSystemRights.FullControl, InheritanceFlags.ContainerInherit | InheritanceFlags.ObjectInherit, PropagationFlags.None, AccessControlType.Allow)); di.SetAccessControl(acl); return "";
            case "power.nosleep":
                foreach (var k in new[] { "standby-timeout-ac", "hibernate-timeout-ac" }) Must("절전 설정", Power, "/change", k, s.Flag("on") ? "0" : k[0] == 's' ? "30" : "0"); return "";
        }
        throw new InvalidOperationException("모르는 일이에요.");
    }

    static void SmbOff(bool delete)
    {
        foreach (var s in Net32.Shares().Where(x => x.ours)) Net32.Unshare(s.name);
        foreach (var u in Net32.Members().Where(x => x.StartsWith("hc_"))) { if (delete) { Net32.DeleteUser(u); Hide(u, false); } else Net32.DisableUser(u); }
        if (delete) Net32.DeleteGroup();
    }

    static bool Exists => Run(Sc, "query", HcPaths.ServiceName).code == 0;
    static bool State(string word) => Run(Sc, "query", HcPaths.ServiceName).text.Contains(word);
    static void Wait(string state, int sec) { for (var i = 0; i < sec * 4; i++) { if (State(state)) return; Thread.Sleep(250); } throw new TimeoutException("서버가 제때 바뀌지 않았어요."); }
    public static void Service(string what)
    {
        if (what is "stop" or "restart" && !State("STOPPED")) { Run(Sc, "stop", HcPaths.ServiceName); Wait("STOPPED", 40); }
        if (what is "start" or "restart" && !State("RUNNING")) { Must("서버 시작", Sc, "start", HcPaths.ServiceName); Wait("RUNNING", 40); }
    }

    static void Recover() { Must("다시 시작 설정", Sc, "failure", HcPaths.ServiceName, "reset=", "86400", "actions=", "restart/5000/restart/15000/restart/60000"); Run(Sc, "failureflag", HcPaths.ServiceName, "1"); }
    public static void Install(string app, Action<string> log)
    {
        var exe = "\"" + Path.Combine(app, "HerbCloud.Server.exe") + "\"";
        if (!Exists) Must("서비스 등록", Sc, "create", HcPaths.ServiceName, "binPath=", exe, "start=", "delayed-auto", "obj=", "NT SERVICE\\" + HcPaths.ServiceName, "DisplayName=", "HerbCloud 서버");
        else Must("서비스 고치기", Sc, "config", HcPaths.ServiceName, "binPath=", exe); // 자동 시작을 껐던 설정은 그대로 둬요
        Run(Sc, "description", HcPaths.ServiceName, "우리 가게 파일 저장소(HerbCloud)를 켜 두는 프로그램이에요.");
        Recover();
        LockApp(app); Win32.LockHome(HcPaths.Home); PortNote(MachineConfig.Load().Port); Directory.CreateDirectory(HcPaths.LogDir); log("서비스를 등록했어요");
    }

    /// <summary>Program Files가 아닌 곳에 설치하면 일반 사용자가 프로그램을 바꿔치기할 수 있어서, 쓰기를 관리자만 되게 막아요.</summary>
    static void LockApp(string app)
    {
        if (app.StartsWith(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles) + "\\", StringComparison.OrdinalIgnoreCase) || Path.GetPathRoot(app + "\\") == app + "\\") return;
        var acl = new DirectorySecurity(); acl.SetAccessRuleProtection(true, false); const InheritanceFlags all = InheritanceFlags.ContainerInherit | InheritanceFlags.ObjectInherit;
        foreach (var (sid, right) in new[] { (WellKnownSidType.LocalSystemSid, FileSystemRights.FullControl), (WellKnownSidType.BuiltinAdministratorsSid, FileSystemRights.FullControl), (WellKnownSidType.BuiltinUsersSid, FileSystemRights.ReadAndExecute) }) acl.AddAccessRule(new FileSystemAccessRule(new SecurityIdentifier(sid, null), right, all, PropagationFlags.None, AccessControlType.Allow));
        acl.AddAccessRule(new FileSystemAccessRule(Win32.ServiceSid(HcPaths.ServiceName), FileSystemRights.ReadAndExecute, all, PropagationFlags.None, AccessControlType.Allow)); new DirectoryInfo(app).SetAccessControl(acl);
    }

    /// <summary>트레이(일반 사용자)가 읽을 수 있게 포트 번호만 적어 둬요.</summary>
    static void PortNote(int port) { using var k = Registry.LocalMachine.CreateSubKey(@"SOFTWARE\HerbCloud"); k.SetValue("Port", port, RegistryValueKind.DWord); }
    /// <summary>이 폴더에서 켜진 작업 표시줄 프로그램만 닫아요 (다른 프로그램은 건드리지 않아요).</summary>
    static void CloseTray(string app) { foreach (var p in Process.GetProcessesByName("HerbCloud")) try { if (string.Equals(p.MainModule?.FileName, Path.Combine(app, "HerbCloud.exe"), StringComparison.OrdinalIgnoreCase)) { p.Kill(); p.WaitForExit(5000); } } catch (Exception) { } }
    static string Keep => Path.Combine(HcPaths.Home, "update-backup");
    /// <summary>업데이트 전: 멈추고 · 설정과 DB와 예전 프로그램을 따로 복사해 둬요.</summary>
    public static void PreUpdate(string app, Action<string> log)
    {
        CloseTray(app); Sweep(app); if (!Exists) return; Service("stop"); if (Directory.Exists(Keep)) Directory.Delete(Keep, true); Directory.CreateDirectory(Keep);
        if (File.Exists(HcPaths.ServerJson)) File.Copy(HcPaths.ServerJson, Path.Combine(Keep, "server.json"));
        if (MachineConfig.Load().StoragePath is { } p && File.Exists(Path.Combine(p, "Database", "herbcloud.db")))
            foreach (var x in new[] { "", "-wal", "-shm" }) { var f = Path.Combine(p, "Database", "herbcloud.db" + x); if (File.Exists(f)) File.Copy(f, Path.Combine(Keep, "herbcloud.db" + x)); }
        Copy(app, Path.Combine(Keep, "app")); log("업데이트 전 백업을 만들었어요");
    }
    public static void TryStart() { try { Service("start"); } catch (Exception) { } }
    static void Copy(string a, string b) { Directory.CreateDirectory(b); foreach (var f in Directory.GetFiles(a)) if (!Path.GetFileName(f).StartsWith("unins")) Put(f, Path.Combine(b, Path.GetFileName(f))); foreach (var d in Directory.GetDirectories(a)) Copy(d, Path.Combine(b, Path.GetFileName(d))); }
    /// <summary>실행 중인 파일(이 도우미 자신도)은 덮어쓸 수 없지만 이름은 바꿀 수 있어서, 옆으로 비켜 두고 넣어요.</summary>
    static void Put(string from, string to)
    {
        if (to.EndsWith(OldExt)) return;
        try { File.Copy(from, to, true); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException && File.Exists(to)) { File.Move(to, to + "." + Guid.NewGuid().ToString("N")[..6] + OldExt); File.Copy(from, to); }
    }
    const string OldExt = ".hc-old";
    static void Sweep(string app) { try { foreach (var f in Directory.GetFiles(app, "*" + OldExt, SearchOption.AllDirectories)) try { File.Delete(f); } catch (Exception) { } } catch (Exception) { } }

    static bool Healthy(int sec)
    {
        using var h = new HttpClient(new SocketsHttpHandler { UseProxy = false }) { Timeout = TimeSpan.FromSeconds(3) }; var cfg = MachineConfig.Load(); var storage = cfg.SetupDone && cfg.StoragePath != null && Directory.Exists(cfg.StoragePath);
        for (var i = 0; i < sec; i++)
        {
            try { using var d = JsonDocument.Parse(h.GetStringAsync($"http://127.0.0.1:{cfg.Port}/api/v1/ping").Result); var s = d.RootElement.GetProperty("state").GetString(); if (d.RootElement.GetProperty("app").GetString() == "HerbCloud" && (!storage || s == "online")) return true; } catch (Exception) { }
            Thread.Sleep(1000);
        }
        return false;
    }
    /// <summary>설치 뒤 켜 보고, 업데이트였는데 안 켜지면 예전 것으로 되돌려요.</summary>
    public static bool PostInstall(string app, Action<string> log)
    {
        try { Service("start"); if (Healthy(45)) { log("서버가 잘 켜졌어요"); return true; } } catch (Exception e) { log("켜지 못했어요: " + e.Message); }
        if (!Directory.Exists(Path.Combine(Keep, "app"))) return false;
        log("예전 버전으로 되돌려요"); Run(Sc, "failure", HcPaths.ServiceName, "reset=", "0", "actions=", ""); // 바꾸는 도중에 망가진 버전이 저절로 다시 켜지지 않게
        try { Service("stop"); } catch (Exception) { }
        Copy(Path.Combine(Keep, "app"), app); if (File.Exists(Path.Combine(Keep, "server.json"))) File.Copy(Path.Combine(Keep, "server.json"), HcPaths.ServerJson, true);
        if (MachineConfig.Load().StoragePath is { } p && File.Exists(Path.Combine(Keep, "herbcloud.db")))
        {
            var db = Path.Combine(p, "Database", "herbcloud.db"); foreach (var x in new[] { "", "-wal", "-shm" }) { if (File.Exists(db + x)) File.Move(db + x, db + ".failed-update" + x, true); if (File.Exists(Path.Combine(Keep, "herbcloud.db" + x))) File.Copy(Path.Combine(Keep, "herbcloud.db" + x), db + x); }
        }
        Recover(); try { Service("start"); log(Healthy(45) ? "예전 버전으로 되돌렸어요" : "되돌렸지만 아직 안 켜졌어요"); } catch (Exception e) { log(e.Message); }
        return false;
    }

    /// <summary>프로그램만 지워요. 저장소(HerbCloud_Data)와 백업은 절대 건드리지 않아요.</summary>
    public static void Uninstall(string app, Action<string> log)
    {
        CloseTray(app); if (Exists) { try { Service("stop"); } catch (Exception e) { log(e.Message); } Must("서비스 지우기", Sc, "delete", HcPaths.ServiceName); }
        foreach (var r in new[] { RuleLan, RuleSmb }) Run(Netsh, "advfirewall", "firewall", "delete", "rule", "name=" + r);
        try { SmbOff(true); } catch (Exception e) { log("공유 정리: " + e.Message); }
        Registry.LocalMachine.DeleteSubKeyTree(@"SOFTWARE\HerbCloud", false);
        // 파일은 남기되, 서비스가 없어져도 이 PC 관리자가 폴더를 그대로 열 수 있어요 (권한에 관리자가 들어 있어요)
        log("프로그램을 지웠어요. 파일은 그대로예요: " + MachineConfig.Load().StoragePath);
    }
}
