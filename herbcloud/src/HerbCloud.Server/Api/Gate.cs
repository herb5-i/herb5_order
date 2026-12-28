using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Text.Json;
using HerbCloud.Remote;
using HerbCloud.Server.Core;
using HerbCloud.Shared;

namespace HerbCloud.Server.Api;

/// <summary>모든 요청이 지나가는 문지기: 주소 확인 → 공용 인터넷 차단 → 로그인 확인 → 위조 요청 막기</summary>
public sealed class Gate(RequestDelegate next, Storage st, Auth auth, Settings settings, List<ConnectorManifest> connectors, ILogger<Gate> log)
{
    public const string Cookie = "hc_session";
    HashSet<string> _hosts = []; long _hostsAt;

    bool HostOk(HttpContext c)
    {
        var h = c.Request.Host.Host.Trim('[', ']').ToLowerInvariant();
        if (h is "localhost" or "127.0.0.1" or "::1") return true;
        if (connectors.SelectMany(x => x.HostSuffixes).Any(s => s.Length > 3 && h.EndsWith(s, StringComparison.OrdinalIgnoreCase))) return true;
        if (st.Cfg.ExtraHosts.Contains(h)) return true;
        if (!st.Cfg.Lan) return false;
        if (Environment.TickCount64 - _hostsAt > 30000 || _hosts.Count == 0) { _hosts = [.. LanAddresses().Select(x => x.ToString()), Environment.MachineName.ToLowerInvariant(), Environment.MachineName.ToLowerInvariant() + ".local"]; _hostsAt = Environment.TickCount64; }
        return _hosts.Contains(h);
    }

    public static IEnumerable<IPAddress> LanAddresses()
    {
        try
        {
            return [.. NetworkInterface.GetAllNetworkInterfaces().Where(n => n.OperationalStatus == OperationalStatus.Up && n.NetworkInterfaceType != NetworkInterfaceType.Loopback)
                .OrderByDescending(n => n.GetIPProperties().GatewayAddresses.Count)
                .SelectMany(n => n.GetIPProperties().UnicastAddresses).Select(a => a.Address).Where(a => a.AddressFamily == AddressFamily.InterNetwork && !a.ToString().StartsWith("169.254."))];
        }
        catch (NetworkInformationException) { return []; }
    }

    static bool Loop(HttpContext c) => c.Connection.RemoteIpAddress is { } a && IPAddress.IsLoopback(a.IsIPv4MappedToIPv6 ? a.MapToIPv4() : a);
    static bool Proxied(HttpContext c) => c.Request.Headers.ContainsKey("X-Forwarded-For") || c.Request.Headers.ContainsKey("X-Forwarded-Host") || c.Request.Headers.ContainsKey("Forwarded");
    /// <summary>이 컴퓨터 앞에서 직접 연 요청인지 (외부 접속 모듈을 거쳐 온 것은 아니에요)</summary>
    public static bool IsLocal(HttpContext c) => Loop(c) && !Proxied(c) && c.Request.Host.Host is "localhost" or "127.0.0.1";
    public static bool IsHttps(HttpContext c) => c.Request.IsHttps || Loop(c) && c.Request.Headers["X-Forwarded-Proto"] == "https";
    public static string Ip(HttpContext c)
    {
        // 이 PC 안(연결 모듈)에서 넘겨준 것만 믿어요
        if (Loop(c) && c.Request.Headers["X-Forwarded-For"].ToString() is { Length: > 0 } f && IPAddress.TryParse(f.Split(',')[^1].Trim(), out var ip)) return ip.ToString();
        var a = c.Connection.RemoteIpAddress; return a is null ? "" : (a.IsIPv4MappedToIPv6 ? a.MapToIPv4() : a).ToString();
    }

    public async Task Invoke(HttpContext c)
    {
        var h = c.Response.Headers;
        h["X-Content-Type-Options"] = "nosniff"; h["X-Frame-Options"] = "DENY"; h["Referrer-Policy"] = "no-referrer";
        h["Cross-Origin-Opener-Policy"] = "same-origin"; h["Cross-Origin-Resource-Policy"] = "same-origin";
        h["Permissions-Policy"] = "geolocation=(), microphone=(), payment=(), usb=()";
        h["Content-Security-Policy"] = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self'; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; frame-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";
        try
        {
            if (!HostOk(c)) { log.LogWarning("모르는 주소로 온 요청을 막았어요: {H}", Safe(c.Request.Host.Host)); throw new HcException(421, "host", "이 주소로는 HerbCloud를 열 수 없어요."); }
            if (connectors.SelectMany(x => x.PublicHeaders).Any(x => c.Request.Headers.ContainsKey(x))) throw new HcException(403, "public", "공용 인터넷에서는 HerbCloud를 열 수 없어요.");
            if (!c.Request.Path.StartsWithSegments("/api")) { await next(c); return; }

            h.CacheControl = "no-store";
            var origin = c.Request.Headers.Origin.ToString();
            var bearer = c.Request.Headers.Authorization.ToString() is { } a && a.StartsWith("Bearer hc_") ? a[7..] : null;
            // 다른 웹사이트(예: 주문관리 사이트)에서 API 열쇠로 부르기: 관리자가 허락한 주소만, 쿠키는 안 받아요
            if (origin.Length > 0 && !SameOrigin(c, origin))
            {
                if (st.State == "online" && settings.Get<List<string>>("api.origins", []).Contains(origin) && (bearer != null || HttpMethods.IsOptions(c.Request.Method)))
                {
                    h["Access-Control-Allow-Origin"] = origin; h.Vary = "Origin"; h["Cross-Origin-Resource-Policy"] = "cross-origin";
                    if (HttpMethods.IsOptions(c.Request.Method))
                    {
                        h["Access-Control-Allow-Headers"] = "Authorization, Content-Type"; h["Access-Control-Allow-Methods"] = "GET, POST, PUT, PATCH, DELETE"; h["Access-Control-Max-Age"] = "600";
                        c.Response.StatusCode = 204; return;
                    }
                }
                else throw new HcException(403, "origin", "다른 사이트에서 온 요청이라 막았어요.");
            }

            var ep = c.GetEndpoint();
            var open = ep?.Metadata.GetMetadata<OpenAttribute>() != null;
            if (st.State == "online")
            {
                var ip = Ip(c);
                if (bearer != null) c.Items["who"] = auth.FromToken(bearer, ip);
                else if (c.Request.Cookies[Cookie] is { Length: > 20 and < 100 } t) c.Items["who"] = auth.FromSession(t, ip);
            }
            var who = c.Items["who"] as Who;
            // 위조 요청 막기: 바꾸는 요청에는 우리 화면만 붙일 수 있는 머리글이 있어야 해요
            if (bearer is null && !HttpMethods.IsGet(c.Request.Method) && !HttpMethods.IsHead(c.Request.Method) && c.Request.Headers["X-HerbCloud"] != "1")
                throw new HcException(403, "csrf", "잘못된 요청이에요. 화면을 새로 고친 뒤 다시 해 주세요.");
            if (!open)
            {
                if (st.State != "online") throw st.State == "none" ? new HcException(503, "setup", "아직 처음 설정을 하지 않았어요.") : HcException.Offline(st.Problem ?? "저장장치가 연결돼 있지 않아요.");
                if (who is null) throw new HcException(401, "auth", "로그인해 주세요.");
                if (who.User.MustChange && ep?.Metadata.GetMetadata<EvenIfMustChangeAttribute>() is null) throw new HcException(403, "must_change", "먼저 새 비밀번호를 정해 주세요.");
                var role = ep?.Metadata.GetMetadata<RoleAttribute>()?.Role;
                if (role == "admin" && !who.User.IsAdmin || role == "owner" && !who.User.IsOwner) throw HcException.Forbidden(role == "owner" ? "서버관리자만 할 수 있어요." : "관리자만 할 수 있어요.");
                if (role != null && who.Token != null) throw HcException.Forbidden("연동 열쇠로는 관리 기능을 쓸 수 없어요.");
            }
            await next(c);
        }
        catch (OperationCanceledException) when (c.RequestAborted.IsCancellationRequested) { }
        catch (Exception e) when (!c.Response.HasStarted)
        {
            var (status, code, msg, data) = e switch
            {
                HcException x => (x.Status, x.Code, x.Message, x.Payload),
                BadHttpRequestException b => (b.StatusCode, "bad_request", b.StatusCode == 413 ? "한 번에 보내기에는 너무 커요." : "요청을 읽지 못했어요.", null),
                JsonException => (400, "bad_request", "요청을 읽지 못했어요.", (object?)null),
                _ => (Problems.Kind(e).status, Problems.Kind(e).code, Problems.Friendly(e), null)
            };
            if (e is not (HcException or BadHttpRequestException or JsonException))
            {
                log.LogError(e, "처리 오류: {M} {P}", c.Request.Method, Safe(c.Request.Path));
                if (e is IOException or Microsoft.Data.Sqlite.SqliteException) st.Check(); // 저장장치가 빠진 건 아닌지 바로 봐요
                if (st.State == "offline") (status, code, msg) = (503, "storage_offline", st.Problem ?? msg);
            }
            c.Response.Clear();
            h["X-Content-Type-Options"] = "nosniff"; h.CacheControl = "no-store"; h["Content-Security-Policy"] = "default-src 'none'";
            if (status == 503) h.RetryAfter = "5";
            c.Response.StatusCode = status;
            await c.Response.WriteAsJsonAsync(new { error = new { code, message = msg, data } }, Json.Opt);
        }
    }

    static bool SameOrigin(HttpContext c, string origin) => Uri.TryCreate(origin, UriKind.Absolute, out var u) && u.Authority.Equals(c.Request.Host.Value, StringComparison.OrdinalIgnoreCase)
        || Uri.TryCreate(origin, UriKind.Absolute, out var v) && v.Host.Equals(c.Request.Host.Host, StringComparison.OrdinalIgnoreCase) && v.IsDefaultPort;
    static string Safe(string s) => new([.. s.Where(x => !char.IsControl(x)).Take(200)]);
}

[AttributeUsage(AttributeTargets.All)] public sealed class OpenAttribute : Attribute;
[AttributeUsage(AttributeTargets.All)] public sealed class EvenIfMustChangeAttribute : Attribute;
[AttributeUsage(AttributeTargets.All)] public sealed class RoleAttribute(string role) : Attribute { public string Role => role; }

public static class HttpX
{
    public static Who Who(this HttpContext c) => c.Items["who"] as Who ?? throw new HcException(401, "auth", "로그인해 주세요.");
    public static Who? WhoOrNull(this HttpContext c) => c.Items["who"] as Who;
    public static T Open<T>(this T b) where T : IEndpointConventionBuilder => b.WithMetadata(new OpenAttribute());
    public static T Admin<T>(this T b) where T : IEndpointConventionBuilder => b.WithMetadata(new RoleAttribute("admin"));
    public static T Owner<T>(this T b) where T : IEndpointConventionBuilder => b.WithMetadata(new RoleAttribute("owner"));
}
