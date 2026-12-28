using System.Collections.Concurrent;
using HerbCloud.Remote;
using HerbCloud.Shared;

namespace HerbCloud.Server.Core;

/// <summary>
/// 관리자 권한이 필요한 일의 '부탁함'. 웹 서버는 직접 못 하고 여기 적어만 둬요.
/// 이 PC 앞의 사람이 Windows 승인 창(UAC)에서 허락하면 도우미(HerbCloud.Helper)가 하고 결과를 알려 줘요.
/// </summary>
public sealed class Ops(ILogger<Ops> log)
{
    readonly ConcurrentDictionary<string, AdminOp> _ops = new();
    readonly ConcurrentDictionary<string, Dictionary<string, string>> _secret = new(); // 공유 비밀번호: 메모리에만, 10분
    public event Action<AdminOp, AdminStep, StepResult>? StepDone;
    public event Action<AdminOp>? Finished;
    public DateTimeOffset AgentAt { get; private set; }
    /// <summary>트레이가 켜져 있는지 (없으면 승인 창을 띄울 수 없어요)</summary>
    public bool AgentAlive => DateTimeOffset.UtcNow - AgentAt < TimeSpan.FromSeconds(15);
    public void AgentSeen() => AgentAt = DateTimeOffset.UtcNow;

    public AdminOp Request(string by, string title, bool local, List<AdminStep> steps, Dictionary<string, string>? secret = null)
    {
        Sweep();
        if (_ops.Values.Count(x => x.State is "wait" or "run") >= 20) throw HcException.Bad("승인을 기다리는 일이 너무 많아요. 먼저 처리해 주세요.");
        var op = new AdminOp { Id = Auth.NewSecret(12).Replace('-', 'a').Replace('_', 'b'), At = DateTimeOffset.UtcNow, By = by, Title = title, Steps = steps, AutoLaunch = local };
        _ops[op.Id] = op; if (secret != null) _secret[op.Id] = secret;
        return op;
    }
    void Sweep()
    {
        foreach (var o in _ops.Values)
        {
            if (o.State == "wait" && o.At < DateTimeOffset.UtcNow.AddMinutes(-10)) { o.State = "cancel"; o.Results.Add(new("", false, "10분 동안 승인하지 않아서 취소됐어요. 다시 눌러 주세요.")); Finished?.Invoke(o); }
            if (o.State == "run" && o.At < DateTimeOffset.UtcNow.AddMinutes(-20)) o.State = "fail";
            if (o.State is not ("wait" or "run")) _secret.TryRemove(o.Id, out _);
            if (o.At < DateTimeOffset.UtcNow.AddHours(-24)) _ops.TryRemove(o.Id, out _);
        }
    }
    public List<AdminOp> List() { Sweep(); return [.. _ops.Values.OrderByDescending(x => x.At)]; }
    public AdminOp? Get(string id) { Sweep(); return _ops.GetValueOrDefault(id); }
    public void Cancel(string id) { if (_ops.TryGetValue(id, out var o) && o.State == "wait") { o.State = "cancel"; _secret.TryRemove(id, out _); Finished?.Invoke(o); } }

    /// <summary>트레이가 승인 창을 한 번만 띄우게</summary>
    public List<AdminOp> ForAgent()
    {
        var l = List().Where(x => x.State == "wait").Select(x => new AdminOp { Id = x.Id, At = x.At, By = x.By, Title = x.Title, Steps = x.Steps, State = x.State, AutoLaunch = x.AutoLaunch }).ToList();
        foreach (var x in l) if (_ops.TryGetValue(x.Id, out var o)) o.AutoLaunch = false;
        return l;
    }
    /// <summary>도우미에게 넘기기 (비밀값 포함). 한 번 넘기면 다시 못 가져가요.</summary>
    public AdminOp Take(string id)
    {
        if (!_ops.TryGetValue(id, out var o)) throw HcException.NotFound("이 부탁은 없어졌어요. 다시 눌러 주세요.");
        lock (o) { if (o.State != "wait") throw HcException.Conflict("이미 처리한 일이에요."); o.State = "run"; }
        var s = _secret.TryRemove(id, out var x) ? x : [];
        return new AdminOp { Id = o.Id, At = o.At, By = o.By, Title = o.Title, State = "run", Steps = [.. o.Steps.Select((st, i) => new AdminStep { Kind = st.Kind, Args = s.Where(k => k.Key.StartsWith(i + ".")).Aggregate(new Dictionary<string, string>(st.Args), (d, k) => { d[k.Key[(k.Key.IndexOf('.') + 1)..]] = k.Value; return d; }) })] };
    }
    public void Done(string id, List<StepResult> results, bool cancelled)
    {
        if (!_ops.TryGetValue(id, out var o) || o.State != "run") return;
        o.Results = results;
        for (var i = 0; i < Math.Min(results.Count, o.Steps.Count); i++)
            try { StepDone?.Invoke(o, o.Steps[i], results[i]); } catch (Exception e) { log.LogError(e, "승인 결과 적용 실패: {K}", o.Steps[i].Kind); }
        o.State = cancelled ? "cancel" : results.Count == o.Steps.Count && results.All(x => x.Ok) ? "done" : "fail";
        Finished?.Invoke(o);
    }
}

/// <summary>
/// 외부 접속 모듈 관리. 서버는 모듈이 Tailscale인지 HerbLink인지 몰라요 (설명서와 상태만 봐요).
/// 갈아탈 때는 새 모듈을 '후보'로 같이 켜 두고, 새 주소로 실제 들어와 본 다음에만 바꿔요. 실패하면 원래 것은 그대로예요.
/// </summary>
public sealed class RemoteHub(Settings settings, ActivityLog act, List<ConnectorManifest> manifests)
{
    readonly ConcurrentDictionary<string, RemoteState> _s = new();
    readonly ConcurrentDictionary<string, DateTimeOffset> _seen = new();
    readonly object _g = new(); RemoteCommand? _cmd; DateTimeOffset _cmdAt;
    readonly ConcurrentDictionary<string, ConnectorResult> _res = new();
    public List<ConnectorManifest> Manifests => manifests;
    public string? Active => settings.Get<string>("remote.active", "") is { Length: > 0 } s ? s : null;
    public string? Candidate => settings.Get<string>("remote.candidate", "") is { Length: > 0 } s ? s : null;
    public RemoteState? State(string id) => _s.GetValueOrDefault(id);
    public string? Url => Active is { } a && State(a) is { Serving: true, Url: { } u } ? u : null;
    public bool Fresh(string id) => State(id) is { } s && DateTimeOffset.UtcNow - s.At < TimeSpan.FromMinutes(2);

    public void Report(RemoteState s)
    {
        if (manifests.All(m => m.Id != s.Connector)) return;
        var was = State(s.Connector); s.At = DateTimeOffset.UtcNow; s.Problems = [.. s.Problems.Take(10).Select(x => x.Length > 300 ? x[..300] : x)];
        if (s.Url != null && !(Uri.TryCreate(s.Url, UriKind.Absolute, out var u) && u.Scheme == "https")) s.Url = null;
        _s[s.Connector] = s;
        if (s.PublicExposed && was?.PublicExposed != true) act.Notice("bad", "remote", "외부 접속 프로그램이 공용 인터넷에 열려 있어요(Funnel). HerbCloud는 그 길로 온 요청을 막고 있지만, 바로 꺼 주세요.");
    }
    /// <summary>이 모듈 주소로 실제 로그인한 사람이 들어온 때</summary>
    public void Seen(string host) { foreach (var m in manifests) if (m.HostSuffixes.Any(x => host.EndsWith(x, StringComparison.OrdinalIgnoreCase))) _seen[m.Id] = DateTimeOffset.UtcNow; }
    public DateTimeOffset? SeenAt(string id) => _seen.TryGetValue(id, out var t) ? t : null;

    public string Send(string id, string action)
    {
        if (manifests.All(m => m.Id != id)) throw HcException.NotFound("이 연결 모듈은 설치돼 있지 않아요.");
        if (action is not ("enable" or "disable" or "keepalive")) throw HcException.Bad("모르는 명령이에요.");
        lock (_g)
        {
            if (_cmd != null && DateTimeOffset.UtcNow - _cmdAt < TimeSpan.FromSeconds(45)) throw HcException.Conflict("앞에 누른 일을 하는 중이에요. 잠시만요.");
            _cmd = new(Guid.NewGuid().ToString("N"), id, action); _cmdAt = DateTimeOffset.UtcNow; return _cmd.Id;
        }
    }
    public RemoteCommand? Pending { get { lock (_g) return _cmd; } }
    public void CommandDone(string cmdId, ConnectorResult r)
    {
        RemoteCommand? c; lock (_g) { c = _cmd; if (c?.Id != cmdId) return; _cmd = null; }
        _res[cmdId] = r; if (_res.Count > 50) _res.Clear(); _res[cmdId] = r;
        if (r.Ok && c.Action == "enable" && Active is null) settings.Set("remote.active", c.Connector);
        if (r.Ok && c.Action == "disable" && Active == c.Connector && Candidate is null) settings.Remove("remote.active");
        act.Add((long?)null, "이 컴퓨터", null, "remote", detail: $"{c.Connector} {c.Action}: {(r.Ok ? "됐어요" : r.Message)}", ok: r.Ok);
    }
    public ConnectorResult? Result(string cmdId) => _res.GetValueOrDefault(cmdId);

    public string SwitchTo(string id)
    {
        if (Active is null) { return Send(id, "enable"); }
        if (id == Active) throw HcException.Bad("지금 쓰는 연결이에요.");
        var c = Send(id, "enable"); settings.Set("remote.candidate", id); _seen.TryRemove(id, out _); return c;
    }
    public (bool ok, string why) Ready()
    {
        if (Candidate is not { } c) return (false, "바꾸는 중인 연결이 없어요.");
        if (!Fresh(c) || State(c) is not { Status: "connected", Serving: true } s) return (false, "새 연결이 아직 켜지지 않았어요.");
        if (s.PublicExposed) return (false, "새 연결이 공용 인터넷에 열려 있어서 바꿀 수 없어요.");
        if (SeenAt(c) is null) return (false, "휴대폰에서 새 주소로 한 번 들어와서 로그인해 보세요. 그다음에 바꿀 수 있어요.");
        return (true, "새 연결을 확인했어요.");
    }
    /// <summary>확인이 끝난 뒤에만 새 연결을 기본으로. 예전 연결은 꺼지지 않고 그대로 있어요(따로 끄기).</summary>
    public string Commit()
    {
        var (ok, why) = Ready(); if (!ok) throw HcException.Conflict(why);
        var old = Active!; settings.Set("remote.previous", old); settings.Set("remote.active", Candidate); settings.Remove("remote.candidate"); return old;
    }
    /// <summary>되돌리기: 후보면 후보만 끄고, 이미 바꿨으면 예전 연결을 다시 기본으로.</summary>
    public string? Rollback()
    {
        if (Candidate is { } c) { settings.Remove("remote.candidate"); return Send(c, "disable"); }
        var p = settings.Get<string>("remote.previous", ""); if (p == "" || manifests.All(m => m.Id != p)) throw HcException.Bad("되돌릴 예전 연결이 없어요.");
        settings.Set("remote.active", p); settings.Remove("remote.previous"); return Send(p, "enable");
    }
}
