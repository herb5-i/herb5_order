using System.ComponentModel;
using System.Diagnostics;
using System.Net.Http.Json;
using System.Runtime.InteropServices;
using HerbCloud.Remote;
using HerbCloud.Shared;

namespace HerbCloud.Tray;

/// <summary>작업 표시줄 아이콘. 서버와는 따로라서 이걸 꺼도 파일 서버는 계속 돌아가요.</summary>
static unsafe class Program
{
    const uint WM_TRAY = 0x8001, WM_TASK = 0x8002;
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct NID { public uint size; public nint wnd; public uint id, flags, msg; public nint icon; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string tip; public uint state, mask; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 256)] public string info; public uint version; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 64)] public string title; public uint infoFlags; public Guid guid; public nint balloon; }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct WNDCLASS { public uint style; public nint proc; public int a, b; public nint inst, icon, cursor, brush; public string? menu; public string cls; }
    [StructLayout(LayoutKind.Sequential)] struct MSG { public nint wnd; public uint msg; public nint w, l; public uint time; public int x, y; }
    [StructLayout(LayoutKind.Sequential)] struct POINT { public int x, y; }
    delegate nint Proc(nint h, uint m, nint w, nint l);
    [DllImport("shell32", CharSet = CharSet.Unicode)] static extern bool Shell_NotifyIconW(uint m, ref NID d);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern ushort RegisterClassW(ref WNDCLASS c);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern nint CreateWindowExW(uint ex, string cls, string name, uint st, int x, int y, int w, int h, nint p, nint menu, nint inst, nint param);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern nint DefWindowProcW(nint h, uint m, nint w, nint l);
    [DllImport("user32")] static extern int GetMessageW(out MSG m, nint h, uint a, uint b);
    [DllImport("user32")] static extern nint DispatchMessageW(ref MSG m);
    [DllImport("user32")] static extern bool TranslateMessage(ref MSG m);
    [DllImport("user32")] static extern bool PostMessageW(nint h, uint m, nint w, nint l);
    [DllImport("user32")] static extern void PostQuitMessage(int c);
    [DllImport("user32")] static extern nint CreatePopupMenu();
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern bool AppendMenuW(nint m, uint f, nuint id, string? s);
    [DllImport("user32")] static extern uint TrackPopupMenu(nint m, uint f, int x, int y, int r, nint h, nint rc);
    [DllImport("user32")] static extern bool DestroyMenu(nint m);
    [DllImport("user32")] static extern bool GetCursorPos(out POINT p);
    [DllImport("user32")] static extern bool SetForegroundWindow(nint h);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern uint RegisterWindowMessageW(string s);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern nint LoadImageW(nint i, nint name, uint t, int x, int y, uint f);
    [DllImport("user32")] static extern int GetSystemMetrics(int i);
    [DllImport("kernel32", CharSet = CharSet.Unicode)] static extern nint GetModuleHandleW(string? n);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern int MessageBoxW(nint h, string t, string c, uint f);
    [DllImport("user32")] static extern bool OpenClipboard(nint h); [DllImport("user32")] static extern bool EmptyClipboard(); [DllImport("user32")] static extern nint SetClipboardData(uint f, nint h); [DllImport("user32")] static extern bool CloseClipboard();

    static nint _wnd; static Proc? _proc; static uint _restart; static NID _nid; static volatile AgentPoll? _s; static volatile string _state = "확인하는 중"; static readonly Queue<(string t, string m)> Balloons = new();
    static readonly HttpClient H = new(new SocketsHttpHandler { UseProxy = false }) { Timeout = TimeSpan.FromSeconds(6) };
    static readonly ConnectorHost Con = new();
    static string Base => $"http://127.0.0.1:{_port}/api/v1/"; static int _port = HcPaths.DefaultPort;
    static string Url => $"http://localhost:{_port}/";

    [STAThread] static int Main(string[] args)
    {
        _port = PortHint();
        if (args.Contains("--selftest")) { Tick(true); Console.WriteLine(_state); return _s is null ? 1 : 0; }
        using var one = new Mutex(true, @"Local\HerbCloud.Tray", out var first);
        if (args.Contains("--open") || !first && args.Length == 0) Open("");
        if (!first) return 0;
        _restart = RegisterWindowMessageW("TaskbarCreated"); _proc = Wnd; var inst = GetModuleHandleW(null);
        var c = new WNDCLASS { proc = Marshal.GetFunctionPointerForDelegate(_proc), inst = inst, cls = "HerbCloudTray" }; RegisterClassW(ref c); _wnd = CreateWindowExW(0, "HerbCloudTray", "HerbCloud", 0, 0, 0, 0, 0, 0, 0, inst, 0);
        _nid = new NID { size = (uint)Marshal.SizeOf<NID>(), wnd = _wnd, id = 1, flags = 7, msg = WM_TRAY, icon = LoadImageW(inst, 32512, 1, GetSystemMetrics(49), GetSystemMetrics(50), 0), tip = "HerbCloud", info = "", title = "" }; Shell_NotifyIconW(0, ref _nid);
        new Thread(() => { while (true) { try { Tick(false); } catch (Exception) { } PostMessageW(_wnd, WM_TASK, 0, 0); Thread.Sleep(3000); } }) { IsBackground = true }.Start();
        while (GetMessageW(out var m, 0, 0, 0) > 0) { TranslateMessage(ref m); DispatchMessageW(ref m); }
        Shell_NotifyIconW(2, ref _nid); return 0;
    }

    /// <summary>포트: 설정 파일은 서비스만 읽을 수 있어서, 설치할 때 적어 둔 값과 agent.key로 알아봐요.</summary>
    static int PortHint()
    {
        try { var k = Microsoft.Win32.Registry.GetValue(@"HKEY_LOCAL_MACHINE\SOFTWARE\HerbCloud", "Port", null); if (k is int p and > 0) return p; } catch (Exception) { }
        return HcPaths.DefaultPort;
    }

    static nint Wnd(nint h, uint m, nint w, nint l)
    {
        if (m == WM_TRAY) { var e = (uint)(l & 0xFFFF); if (e is 0x202 or 0x203) Open(""); else if (e == 0x205) Menu(); return 0; }
        if (m == _restart && _restart != 0) { Shell_NotifyIconW(0, ref _nid); return 0; } // 탐색기가 다시 켜지면 아이콘도 다시
        if (m == WM_TASK)
        {
            _nid.tip = ("HerbCloud — " + _state) is { Length: > 120 } x ? x[..120] : "HerbCloud — " + _state; _nid.flags = 7; _nid.info = "";
            lock (Balloons) if (Balloons.TryDequeue(out var b)) { _nid.flags = 7 | 0x10; _nid.title = b.t; _nid.info = b.m.Length > 250 ? b.m[..250] : b.m; _nid.infoFlags = 4; _nid.balloon = 0; }
            Shell_NotifyIconW(1, ref _nid); return 0;
        }
        if (m == 0x2) { PostQuitMessage(0); return 0; } // 설치 · 삭제 프로그램이 닫으라고 할 때
        return DefWindowProcW(h, m, w, l);
    }

    static void Menu()
    {
        var m = CreatePopupMenu(); var s = _s; void Add(uint id, string t, bool on = true) => AppendMenuW(m, on ? 0u : 1u, id, t.Replace("&", "&&")); void Line() => AppendMenuW(m, 0x800, 0, null);
        Add(0, _state, false); Line(); Add(1, "HerbCloud 열기");
        var wait = s?.Ops ?? []; for (var i = 0; i < Math.Min(wait.Count, 10); i++) Add((uint)(100 + i), "승인하기: " + wait[i].Title);
        Line(); if (s?.ExternalUrl != null) Add(2, "외부 주소 복사"); Add(3, "이 컴퓨터 주소 복사"); Add(4, "접속 상태 확인"); Add(5, "환경설정"); Line();
        if (s is null) Add(6, "서버 켜기"); else { Add(7, "서버 끄기"); Add(8, "서버 다시 시작"); } Line(); Add(9, "아이콘 닫기 (서버는 계속 돌아가요)");
        GetCursorPos(out var p); SetForegroundWindow(_wnd); var id = TrackPopupMenu(m, 0x100 | 0x2 | 0x20, p.x, p.y, 0, _wnd, 0); PostMessageW(_wnd, 0, 0, 0); DestroyMenu(m);
        switch (id)
        {
            case 1: Open(""); break; case 2: Copy(s!.ExternalUrl!); break; case 3: Copy(Url); break; case 4: Task.Run(() => { Tick(true); MessageBoxW(0, Report(), "HerbCloud 접속 상태", 0x40 | 0x10000); }); break; case 5: Open("settings"); break;
            case 6: Helper("service start"); break; case 7: if (MessageBoxW(0, "서버를 끄면 휴대폰과 다른 컴퓨터에서 파일을 볼 수 없어요. 끌까요?", "HerbCloud", 0x24 | 0x10000) == 6) Helper("service stop"); break; case 8: Helper("service restart"); break; case 9: PostQuitMessage(0); break;
            case >= 100 and < 110: Apply(wait[(int)id - 100].Id); break;
        }
    }
    static string Report()
    {
        var s = _s; if (s is null) return "서버: 꺼져 있어요\n\n아이콘을 오른쪽으로 눌러 '서버 켜기'를 해 주세요.";
        return $"서버: 켜져 있어요 (버전 {s.Version})\n저장장치: {s.Storage switch { "online" => "연결됨", "none" => "아직 처음 설정 전이에요", _ => "연결 안 됨 — HDD를 확인해 주세요" }}\n이 컴퓨터 주소: {Url}\n외부 주소: {s.ExternalUrl ?? "켜지 않았어요"}\n" + string.Join("\n", Con.List().Select(m => { var r = Con.Read(m.Id); return $"{m.Name}: {(!r.Installed ? "설치 안 됨" : r.Status switch { "connected" => r.Serving ? "연결됨 · HTTPS 켜짐" : "연결됨 · HTTPS 꺼짐", "login" => "로그인이 필요해요", "stopped" => "꺼져 있어요", _ => "문제가 있어요 " + string.Join(" ", r.Problems.Take(1)) })}"; }));
    }

    static void Open(string path) { try { Process.Start(new ProcessStartInfo(Url + path) { UseShellExecute = true }); } catch (Win32Exception) { MessageBoxW(0, "인터넷 창을 열지 못했어요. 주소: " + Url, "HerbCloud", 0x30); } }
    static void Copy(string s)
    {
        if (!OpenClipboard(_wnd)) return; EmptyClipboard(); SetClipboardData(13, Marshal.StringToHGlobalUni(s)); CloseClipboard(); lock (Balloons) Balloons.Enqueue(("주소를 복사했어요", s)); PostMessageW(_wnd, WM_TASK, 0, 0);
    }

    /// <summary>관리자 승인 창(UAC)을 거쳐 도우미를 켜요. 거절하면 false</summary>
    static bool Helper(string args)
    {
        try { Process.Start(new ProcessStartInfo(Path.Combine(AppContext.BaseDirectory, "HerbCloud.Helper.exe"), args) { UseShellExecute = true, Verb = "runas" }); return true; }
        catch (Win32Exception) { return false; }
    }
    static void Apply(string id) => Task.Run(() => { if (!Helper("apply " + id)) try { H.Send(Msg(HttpMethod.Post, $"agent/ops/{id}/cancel")); } catch (Exception) { } });

    static HttpRequestMessage Msg(HttpMethod m, string u, object? body = null)
    {
        var r = new HttpRequestMessage(m, Base + u); r.Headers.Add("X-Agent-Key", LocalKeys.Read(HcPaths.AgentKey) ?? ""); r.Headers.Add("X-HerbCloud", "1"); if (body != null) r.Content = JsonContent.Create(body, options: Json.Opt); return r;
    }
    static readonly Dictionary<string, long> Read = []; static readonly HashSet<string> Told = [];
    static void Tick(bool now)
    {
        AgentPoll? s = null; try { using var r = H.Send(Msg(HttpMethod.Get, "agent/poll")); if (r.IsSuccessStatusCode) s = Json.From<AgentPoll>(r.Content.ReadAsStringAsync().Result); } catch (Exception e) when (e is HttpRequestException or TaskCanceledException or AggregateException) { }
        var was = _s; _s = s; _state = s is null ? "서버가 꺼져 있어요" : s.Storage switch { "online" => "정상", "none" => "처음 설정을 해 주세요", _ => "저장장치 연결 안 됨" }; if (s is null) return;
        if (was?.Storage == "online" && s.Storage == "offline") lock (Balloons) Balloons.Enqueue(("저장장치 연결이 끊겼어요", "HDD 연결을 확인해 주세요. 다시 꽂으면 저절로 이어져요."));
        foreach (var o in s.Ops) if (o.AutoLaunch) Apply(o.Id); else if (Told.Add(o.Id)) lock (Balloons) Balloons.Enqueue(("승인이 필요해요", o.Title + " — 이 아이콘을 오른쪽으로 눌러 승인해 주세요."));
        if (s.Command is { } c) { var r = Con.Do(c.Connector, c.Action, s.Port); H.Send(Msg(HttpMethod.Post, "agent/command", new { id = c.Id, ok = r.Ok, message = r.Message, actionUrl = r.ActionUrl })); now = true; }
        foreach (var id in s.Watch) if (now || !Read.TryGetValue(id, out var t) || Environment.TickCount64 - t > 20000) { Read[id] = Environment.TickCount64; H.Send(Msg(HttpMethod.Post, "agent/remote", Con.Read(id))); }
    }
}
