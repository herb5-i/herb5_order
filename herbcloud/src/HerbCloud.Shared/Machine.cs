using System.Security.Cryptography;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace HerbCloud.Shared;

/// <summary>이 컴퓨터에만 해당하는 자리들. 사용자 자료와 섞이지 않게 ProgramData에 따로 둬요.</summary>
public static class HcPaths
{
    public const string ServiceName = "HerbCloud";
    public const string DataFolderName = "HerbCloud_Data";
    public const string SmbGroup = "HerbCloud_SMB";
    public const string SmbSharePrefix = "HerbCloud_";
    public const string SmbRemark = "HerbCloud managed share";
    public const int DefaultPort = 8420;

    public static string Home =>
        Environment.GetEnvironmentVariable("HERBCLOUD_HOME")
        ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData), "HerbCloud");

    public static string ServerJson => Path.Combine(Home, "server.json");
    /// <summary>트레이가 쓰는 열쇠 (이 PC에 로그인한 사람은 읽을 수 있음 · 상태만 주고받음)</summary>
    public static string AgentKey => Path.Combine(Home, "agent.key");
    /// <summary>관리자 권한 도우미만 읽는 열쇠</summary>
    public static string HelperKey => Path.Combine(Home, "helper.key");
    public static string LogDir => Path.Combine(Home, "logs");
}

public static class Json
{
    public static readonly JsonSerializerOptions Opt = new(JsonSerializerDefaults.Web)
    {
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
        DefaultIgnoreCondition = JsonIgnoreCondition.Never,
        NumberHandling = JsonNumberHandling.AllowReadingFromString,
    };
    public static readonly JsonSerializerOptions Pretty = new(Opt) { WriteIndented = true };
    public static string To(object? o) => JsonSerializer.Serialize(o, Opt);
    public static T? From<T>(string s) => JsonSerializer.Deserialize<T>(s, Opt);
}

/// <summary>server.json — 저장소 위치와 접속 설정. 비밀번호 같은 것은 넣지 않아요.</summary>
public sealed class MachineConfig
{
    public int Port { get; set; } = HcPaths.DefaultPort;
    /// <summary>가게 안 네트워크(LAN)에서 바로 열 수 있게 할지. 기본은 꺼짐(이 PC + Tailscale만).</summary>
    public bool Lan { get; set; }
    /// <summary>HerbCloud_Data 폴더의 전체 경로</summary>
    public string? StoragePath { get; set; }
    /// <summary>저장소 표식. 드라이브 문자가 바뀌어도 이 값으로 찾아요.</summary>
    public string? StorageId { get; set; }
    public bool SetupDone { get; set; }
    public bool WizardDone { get; set; }
    /// <summary>이 PC 설치마다 다른 번호. HDD가 다른 PC로 옮겨 왔는지 알아볼 때 써요.</summary>
    public string InstallId { get; set; } = "";
    public List<string> ExtraHosts { get; set; } = [];

    public static MachineConfig Load()
    {
        foreach (var p in new[] { HcPaths.ServerJson, HcPaths.ServerJson + ".bak" })
        {
            try
            {
                if (File.Exists(p) && Json.From<MachineConfig>(File.ReadAllText(p)) is { } c) return c;
            }
            catch (Exception e) when (e is JsonException or IOException) { }
        }
        return new MachineConfig();
    }

    public void Save()
    {
        Directory.CreateDirectory(HcPaths.Home);
        var tmp = HcPaths.ServerJson + ".tmp";
        using (var fs = new FileStream(tmp, FileMode.Create, FileAccess.Write))
        {
            fs.Write(Encoding.UTF8.GetBytes(JsonSerializer.Serialize(this, Json.Pretty)));
            fs.Flush(true);
        }
        if (File.Exists(HcPaths.ServerJson)) File.Copy(HcPaths.ServerJson, HcPaths.ServerJson + ".bak", true);
        File.Move(tmp, HcPaths.ServerJson, true);
    }
}

public static class LocalKeys
{
    public static string ReadOrCreate(string path)
    {
        try { var s = File.ReadAllText(path).Trim(); if (s.Length >= 40) return s; } catch (IOException) { }
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        var key = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
        File.WriteAllText(path, key);
        return key;
    }
    public static string? Read(string path)
    {
        try { return File.ReadAllText(path).Trim(); } catch { return null; }
    }
}

/// <summary>관리자 권한이 필요한 일 한 가지. 웹은 '부탁'만 하고, 실제 실행은 이 PC 앞에서 승인한 뒤 도우미가 해요.</summary>
public sealed class AdminStep
{
    public string Kind { get; set; } = "";
    public Dictionary<string, string> Args { get; set; } = [];
    public string Arg(string k) => Args.TryGetValue(k, out var v) ? v : "";
    public bool Flag(string k) => Arg(k) == "true";
}

public sealed class AdminOp
{
    public string Id { get; set; } = "";
    public DateTimeOffset At { get; set; }
    public string By { get; set; } = "";
    public string Title { get; set; } = "";
    public List<AdminStep> Steps { get; set; } = [];
    /// <summary>wait(승인 기다림) · run · done · fail · cancel</summary>
    public string State { get; set; } = "wait";
    public bool AutoLaunch { get; set; }
    public List<StepResult> Results { get; set; } = [];
}

public sealed record StepResult(string Kind, bool Ok, string Message);

public sealed class AgentPoll
{
    public List<AdminOp> Ops { get; set; } = [];
    /// <summary>외부 접속 모듈에 시킬 일 (어떤 모듈인지 · 무엇을)</summary>
    public RemoteCommand? Command { get; set; }
    /// <summary>상태를 알려 줘야 하는 모듈들</summary>
    public List<string> Watch { get; set; } = [];
    public int Port { get; set; }
    public string Url { get; set; } = "";
    public string Storage { get; set; } = "";
    public bool SetupDone { get; set; }
    public string Version { get; set; } = "";
    public string? ExternalUrl { get; set; }
}

public sealed record RemoteCommand(string Id, string Connector, string Action);

public static class StepText
{
    /// <summary>승인 창과 웹에 똑같이 보여 주는 쉬운 설명</summary>
    public static string Describe(AdminStep s) => s.Kind switch
    {
        "service.autostart" => s.Flag("on") ? "컴퓨터를 켜면 HerbCloud가 저절로 시작되게 하기" : "HerbCloud 자동 시작 끄기 (필요할 때 직접 켜기)",
        "firewall.lan" => s.Flag("on") ? $"가게 안 네트워크에서만 {s.Arg("port")}번 문으로 접속 허용하기 (방화벽 규칙 1개 추가 · 인터넷에는 안 열려요)" : "가게 안 네트워크 접속용 방화벽 규칙 지우기",
        "smb.enable" => s.Flag("on") ? $"Windows 공유용 그룹({HcPaths.SmbGroup}) 만들기 + 가게 안 · 사설 연결에서만 공유 접속 허용하기 (방화벽 규칙 1개 추가)" : "HerbCloud가 만든 Windows 공유 · 공유 계정 끄기 (파일은 그대로)",
        "smb.user" => $"공유 전용 Windows 계정 '{s.Arg("name")}' 만들기 또는 비밀번호 바꾸기 (컴퓨터 로그인은 안 되는 계정이에요)",
        "smb.user.off" => $"공유 전용 Windows 계정 '{s.Arg("name")}' 끄기",
        "smb.share" => $"폴더 공유하기: \\\\이컴퓨터\\{s.Arg("share")}  →  {s.Arg("path")}",
        "smb.share.off" => $"폴더 공유 끄기: {s.Arg("share")} (파일은 그대로)",
        "storage.acl" => $"HerbCloud가 이 폴더를 쓸 수 있게 권한 주기: {s.Arg("path")} (이 폴더만 · 다른 폴더는 안 건드려요)",
        "power.nosleep" => s.Flag("on") ? "전원이 연결돼 있을 때 컴퓨터가 저절로 잠들지 않게 하기 (절전 · 최대 절전)" : "절전 시간을 30분으로 되돌리기",
        "service.restart" => "HerbCloud 서버 다시 시작하기",
        "service.start" => "HerbCloud 서버 시작하기",
        "service.stop" => "HerbCloud 서버 멈추기",
        _ => "알 수 없는 작업: " + s.Kind,
    };
}
