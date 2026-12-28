namespace HerbCloud.Server.Core;

/// <summary>사용자에게 그대로 보여 줘도 되는 오류. code는 화면이 구분할 때 써요.</summary>
public class HcException(int status, string code, string message, object? data = null) : Exception(message)
{
    public int Status => status;
    public string Code => code;
    public object? Payload => data;

    public static HcException Bad(string m, string code = "bad_request") => new(400, code, m);
    public static HcException Forbidden(string m = "이 자료를 볼 권한이 없어요.") => new(403, "forbidden", m);
    public static HcException NotFound(string m = "찾을 수 없어요. 이미 옮겼거나 지웠을 수 있어요.") => new(404, "not_found", m);
    public static HcException Conflict(string m, object? data = null) => new(409, "conflict", m, data);
    public static HcException Offline(string m = "저장장치가 연결돼 있지 않아요. 연결을 확인해 주세요.") => new(503, "storage_offline", m);
    public static HcException Full(string m = "저장 공간이 부족해요.") => new(507, "no_space", m);
}
