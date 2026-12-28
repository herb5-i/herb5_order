using System.Diagnostics;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using HerbCloud.Remote;

namespace HerbCloud.Connector.Tailscale;

/// <summary>
/// 공식 Tailscale 프로그램(tailscale.exe)을 불러요. Windows의 Tailscale은 '지금 로그인한 사람'에게 답하기 때문에
/// 서비스가 아니라 트레이(로그인한 사람)가 이 모듈을 불러요. Funnel(공용 인터넷 공개)은 절대 켜지 않아요.
/// </summary>
public sealed partial class TailscaleConnector : IRemoteConnector
{
    public static string? FindExe()
    {
        var env = Environment.GetEnvironmentVariable("HERBCLOUD_TAILSCALE");
        if (env != null) return File.Exists(env) ? env : null;
        if (!OperatingSystem.IsWindows()) return null;
        var p = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Tailscale", "tailscale.exe");
        return File.Exists(p) ? p : null;
    }

    static (int code, string output) Run(string exe, int timeoutMs, params string[] args)
    {
        var psi = new ProcessStartInfo(exe) { RedirectStandardOutput = true, RedirectStandardError = true, UseShellExecute = false, CreateNoWindow = true, StandardOutputEncoding = Encoding.UTF8, StandardErrorEncoding = Encoding.UTF8 };
        foreach (var a in args) psi.ArgumentList.Add(a);
        var sb = new StringBuilder();
        using var p = new Process { StartInfo = psi };
        p.OutputDataReceived += (_, e) => { if (e.Data != null) lock (sb) sb.AppendLine(e.Data); };
        p.ErrorDataReceived += (_, e) => { if (e.Data != null) lock (sb) sb.AppendLine(e.Data); };
        p.Start(); p.BeginOutputReadLine(); p.BeginErrorReadLine();
        if (!p.WaitForExit(timeoutMs)) { try { p.Kill(true); } catch { } lock (sb) return (-1, sb.ToString()); }
        p.WaitForExit();
        lock (sb) return (p.ExitCode, sb.ToString());
    }

    public RemoteState Read()
    {
        var st = new RemoteState();
        var exe = FindExe();
        st.Installed = exe != null;
        if (exe == null) return st;
        var (_, o) = Run(exe, 4000, "status", "--json");
        ParseStatus(o, st);
        if (st.Status == "connected")
        {
            var (sc, so) = Run(exe, 3000, "serve", "status", "--json");
            if (sc == 0) ParseServe(so, st);
            if (st.Serving && st.HostName != null) st.Url = "https://" + st.HostName;
        }
        var (pc, po) = Run(exe, 3000, "debug", "prefs");
        if (pc == 0)
            try { using var d = JsonDocument.Parse(po); if (d.RootElement.TryGetProperty("ForceDaemon", out var f)) st.KeepAlive = f.ValueKind == JsonValueKind.True; }
            catch (JsonException) { }
        return st;
    }

    public static void ParseStatus(string o, RemoteState st)
    {
        int a = o.IndexOf('{'), b = o.LastIndexOf('}');
        if (a < 0 || b < a) { st.Status = "error"; if (o.Trim().Length > 0) st.Problems.Add(o.Trim()); return; }
        try
        {
            using var d = JsonDocument.Parse(o[a..(b + 1)]);
            var r = d.RootElement;
            st.Status = (r.TryGetProperty("BackendState", out var bs) ? bs.GetString() : null) switch
            { "Running" => "connected", "NeedsLogin" or "NeedsMachineAuth" or "NoState" => "login", "Stopped" => "stopped", "Starting" => "stopped", _ => "error" };
            st.Version = r.TryGetProperty("Version", out var v) ? v.GetString() : null;
            if (r.TryGetProperty("Self", out var self) && self.ValueKind == JsonValueKind.Object)
            {
                if (self.TryGetProperty("DNSName", out var n) && n.GetString() is { Length: > 0 } dn) st.HostName = dn.TrimEnd('.');
                if (self.TryGetProperty("TailscaleIPs", out var ips) && ips.ValueKind == JsonValueKind.Array)
                    st.Ip = ips.EnumerateArray().Select(x => x.GetString()).FirstOrDefault(x => x != null && x.Contains('.'));
            }
            if (r.TryGetProperty("Health", out var h) && h.ValueKind == JsonValueKind.Array)
                st.Problems.AddRange(h.EnumerateArray().Select(x => x.GetString() ?? "").Where(x => x.Length > 0));
        }
        catch (JsonException e) { st.Status = "error"; st.Problems.Add(e.Message); }
    }

    public static void ParseServe(string o, RemoteState st)
    {
        try
        {
            using var d = JsonDocument.Parse(o);
            if (d.RootElement.TryGetProperty("Web", out var w) && w.ValueKind == JsonValueKind.Object)
                st.Serving = w.GetRawText().Contains("://127.0.0.1:") || w.GetRawText().Contains("://localhost:");
            if (d.RootElement.TryGetProperty("AllowFunnel", out var f) && f.ValueKind == JsonValueKind.Object)
                st.PublicExposed = f.EnumerateObject().Any(x => x.Value.ValueKind == JsonValueKind.True);
        }
        catch (JsonException) { }
    }

    static readonly ConnectorResult None = new(false, "Tailscale이 설치돼 있지 않아요. 먼저 공식 사이트에서 설치해 주세요.", "https://tailscale.com/download/windows");

    public ConnectorResult Enable(int port)
    {
        var exe = FindExe();
        if (exe == null) return None;
        var (c, o) = Run(exe, 25000, "serve", "--bg", "--https=443", $"http://127.0.0.1:{port}");
        if (c == 0) return new(true, "비공개 HTTPS 주소를 켰어요.");
        var url = LoginUrl().Match(o) is { Success: true } m ? m.Value : null;
        return new(false, url != null ? "Tailscale 관리 화면에서 HTTPS(Serve)를 한 번 허락한 뒤 다시 눌러 주세요." : Short(o), url);
    }

    public ConnectorResult Disable(int port)
    {
        var exe = FindExe();
        if (exe == null) return None;
        var (c, o) = Run(exe, 15000, "serve", "--https=443", "off");
        return new(c == 0, c == 0 ? "비공개 HTTPS 주소를 껐어요." : Short(o));
    }

    public ConnectorResult KeepAlive()
    {
        var exe = FindExe();
        if (exe == null) return None;
        var (c, o) = Run(exe, 15000, "set", "--unattended=true");
        return new(c == 0, c == 0 ? "로그아웃하거나 컴퓨터를 다시 켜도 연결이 이어지게 했어요." : Short(o));
    }

    static string Short(string o) { o = o.Trim(); return o.Length == 0 ? "Tailscale이 답하지 않았어요." : o.Length > 400 ? o[..400] + "…" : o; }

    [GeneratedRegex(@"https://login\.tailscale\.com/[^\s]+")]
    private static partial Regex LoginUrl();
}
