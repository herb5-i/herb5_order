using System.Text.Json;

namespace HerbCloud.Remote;

/// <summary>
/// 외부 접속 모듈의 약속(버전 1). Tailscale · 나중의 HerbLink 모두 이것만 지키면 갈아 끼울 수 있어요.
/// 모듈은 '이 PC의 127.0.0.1:포트'를 안전한 바깥 주소로 이어 주는 일만 해요.
/// 로그인 · 권한 · 파일 · DB는 모듈이 모르고, HerbCloud 서버도 모듈이 무엇인지 몰라요.
/// </summary>
public interface IRemoteConnector
{
    /// <summary>지금 상태. 오래 걸리면 안 돼요(10초 안).</summary>
    RemoteState Read();
    /// <summary>http://127.0.0.1:port 를 비공개 HTTPS 주소로 이어요. 다른 모듈의 연결은 건드리지 않아요.</summary>
    ConnectorResult Enable(int port);
    /// <summary>이 모듈이 만든 연결만 꺼요.</summary>
    ConnectorResult Disable(int port);
    /// <summary>Windows에서 로그아웃하거나 다시 켜도 이어지게 해요.</summary>
    ConnectorResult KeepAlive();
}

public sealed record ConnectorResult(bool Ok, string Message, string? ActionUrl = null);

public sealed class RemoteState
{
    public string Connector { get; set; } = "";
    /// <summary>필요한 프로그램이 이 PC에 깔려 있는지</summary>
    public bool Installed { get; set; }
    public string? Version { get; set; }
    /// <summary>none(없음) · login(로그인 필요) · stopped(꺼짐) · connected(연결됨) · error</summary>
    public string Status { get; set; } = "none";
    public string? Ip { get; set; }
    public string? HostName { get; set; }
    /// <summary>바깥에서 여는 주소. 켜져 있을 때만</summary>
    public string? Url { get; set; }
    /// <summary>HerbCloud로 이어지는 HTTPS가 켜져 있는지</summary>
    public bool Serving { get; set; }
    /// <summary>true면 공용 인터넷에 열려 있다는 뜻 → HerbCloud가 경고해요</summary>
    public bool PublicExposed { get; set; }
    public bool? KeepAlive { get; set; }
    public List<string> Problems { get; set; } = [];
    public DateTimeOffset At { get; set; } = DateTimeOffset.UtcNow;
}

/// <summary>connectors/이름/connector.json. 서버는 모듈 코드를 읽지 않고 이 설명서만 읽어요.</summary>
public sealed class ConnectorManifest
{
    public const int ContractVersion = 1;
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public string Version { get; set; } = "";
    /// <summary>모듈이 맞춘 약속 버전. 다르면 불러오지 않아요.</summary>
    public int Contract { get; set; }
    public string Assembly { get; set; } = "";
    public string Type { get; set; } = "";
    public string? InstallUrl { get; set; }
    public string? HelpText { get; set; }
    /// <summary>이 모듈로 들어올 때 주소 끝 (예: .ts.net). 다른 이름으로 온 요청은 서버가 막아요.</summary>
    public List<string> HostSuffixes { get; set; } = [];
    /// <summary>이 머리글이 붙은 요청은 공용 인터넷에서 온 것이라 서버가 막아요.</summary>
    public List<string> PublicHeaders { get; set; } = [];
    /// <summary>파일 탐색기 공유(SMB)를 허용할 이 모듈의 사설 주소 범위</summary>
    public List<string> PrivateCidrs { get; set; } = [];
    /// <summary>트레이가 꺼져 있을 때 네트워크 카드 이름으로 연결 여부를 보기 위한 낱말</summary>
    public List<string> AdapterNames { get; set; } = [];
    /// <summary>아직 시험 중인 모듈인지 (화면에 '시험 중'으로 보여요)</summary>
    public bool Preview { get; set; }

    static readonly JsonSerializerOptions Opt = new(JsonSerializerDefaults.Web) { ReadCommentHandling = JsonCommentHandling.Skip };

    public static string DefaultDir => Environment.GetEnvironmentVariable("HERBCLOUD_CONNECTORS") ?? Path.Combine(AppContext.BaseDirectory, "connectors");

    public static List<ConnectorManifest> LoadAll(string? dir = null)
    {
        dir ??= DefaultDir;
        var l = new List<ConnectorManifest>();
        if (!Directory.Exists(dir)) return l;
        foreach (var d in Directory.GetDirectories(dir))
        {
            try
            {
                var f = Path.Combine(d, "connector.json");
                if (!File.Exists(f)) continue;
                var m = JsonSerializer.Deserialize<ConnectorManifest>(File.ReadAllText(f), Opt);
                if (m is null || m.Contract != ContractVersion || m.Id != Path.GetFileName(d) || !m.Id.All(c => char.IsAsciiLetterOrDigit(c) || c == '-')) continue;
                l.Add(m);
            }
            catch (Exception e) when (e is JsonException or IOException or UnauthorizedAccessException) { }
        }
        return [.. l.OrderBy(x => x.Id == "tailscale" ? 0 : 1).ThenBy(x => x.Id)];
    }
}
