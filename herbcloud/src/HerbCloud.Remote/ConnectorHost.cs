using System.Reflection;
using System.Runtime.Loader;

namespace HerbCloud.Remote;

/// <summary>모듈 불러오기. 모듈마다 따로 담아서(ALC) 하나가 고장 나도 다른 모듈 · 프로그램은 그대로예요. 트레이만 써요.</summary>
public sealed class ConnectorHost(string? dir = null)
{
    readonly string _dir = dir ?? ConnectorManifest.DefaultDir;
    readonly Dictionary<string, (IRemoteConnector? c, string? err)> _loaded = [];

    sealed class Ctx(string main) : AssemblyLoadContext(true)
    {
        readonly AssemblyDependencyResolver _r = new(main);
        protected override Assembly? Load(AssemblyName n)
        {
            // 약속(HerbCloud.Remote)은 프로그램 것을 같이 써야 서로 알아봐요
            if (n.Name == typeof(IRemoteConnector).Assembly.GetName().Name) return null;
            return _r.ResolveAssemblyToPath(n) is { } p ? LoadFromAssemblyPath(p) : null;
        }
    }

    public List<ConnectorManifest> List() => ConnectorManifest.LoadAll(_dir);

    public IRemoteConnector? Get(string id, out string? error)
    {
        if (_loaded.TryGetValue(id, out var x)) { error = x.err; return x.c; }
        var m = List().FirstOrDefault(q => q.Id == id);
        if (m is null) { error = "연결 모듈을 찾을 수 없어요."; return null; }
        try
        {
            var name = Path.GetFileName(m.Assembly);
            var asm = new Ctx(Path.Combine(_dir, id, name)).LoadFromAssemblyPath(Path.GetFullPath(Path.Combine(_dir, id, name)));
            var c = (IRemoteConnector)Activator.CreateInstance(asm.GetType(m.Type, true)!)!;
            _loaded[id] = (c, null); error = null;
            return c;
        }
        catch (Exception e) { error = "연결 모듈을 켜지 못했어요: " + e.Message; _loaded[id] = (null, error); return null; }
    }

    public RemoteState Read(string id)
    {
        var c = Get(id, out var err);
        RemoteState s;
        try { s = c?.Read() ?? new RemoteState { Status = "error", Problems = [err ?? ""] }; }
        catch (Exception e) { s = new RemoteState { Status = "error", Problems = [e.Message] }; }
        s.Connector = id; s.At = DateTimeOffset.UtcNow;
        return s;
    }

    public ConnectorResult Do(string id, string action, int port)
    {
        var c = Get(id, out var err);
        if (c is null) return new(false, err ?? "연결 모듈이 없어요.");
        try
        {
            return action switch { "enable" => c.Enable(port), "disable" => c.Disable(port), "keepalive" => c.KeepAlive(), _ => new(false, "모르는 명령이에요.") };
        }
        catch (Exception e) { return new(false, e.Message); }
    }
}
