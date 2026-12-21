// Windows 창 기능 (Win32 API) — 창을 찾고 · 옮기고 · 크기를 바꾸고 · 움직임을 알아채는 데만 써요.
// 카카오톡 프로그램 안쪽(메시지 · 로그인)은 건드리지 않아요.
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

namespace Herb5Kakao
{
    [StructLayout(LayoutKind.Sequential)]
    public struct RECT
    {
        public int L, T, R, B;
        public RECT(int l, int t, int r, int b) { L = l; T = t; R = r; B = b; }
        public int W => R - L;
        public int H => B - T;
        public static RECT XYWH(int x, int y, int w, int h) => new RECT(x, y, x + w, y + h);
        public bool Near(RECT o, int d = 3) => Math.Abs(L - o.L) <= d && Math.Abs(T - o.T) <= d && Math.Abs(R - o.R) <= d && Math.Abs(B - o.B) <= d;
        public override string ToString() => $"{L},{T} {W}x{H}";
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct POINT { public int X, Y; }

    [StructLayout(LayoutKind.Sequential)]
    public struct WINDOWPLACEMENT
    {
        public int length, flags, showCmd;
        public POINT ptMin, ptMax;
        public RECT rcNormal;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct MONITORINFO
    {
        public int cbSize;
        public RECT rcMonitor, rcWork;
        public int dwFlags;
    }

    public static class W
    {
        public const int SW_HIDE = 0, SW_SHOWNORMAL = 1, SW_SHOWMINIMIZED = 2, SW_MAXIMIZE = 3, SW_SHOWNOACTIVATE = 4, SW_SHOW = 5, SW_MINIMIZE = 6, SW_SHOWMINNOACTIVE = 7, SW_RESTORE = 9;
        public const uint SWP_NOSIZE = 0x1, SWP_NOMOVE = 0x2, SWP_NOZORDER = 0x4, SWP_NOACTIVATE = 0x10, SWP_SHOWWINDOW = 0x40, SWP_NOOWNERZORDER = 0x200, SWP_ASYNCWINDOWPOS = 0x4000;
        public const uint EVENT_SYSTEM_FOREGROUND = 0x0003, EVENT_SYSTEM_MOVESIZESTART = 0x000A, EVENT_SYSTEM_MOVESIZEEND = 0x000B,
            EVENT_SYSTEM_MINIMIZESTART = 0x0016, EVENT_SYSTEM_MINIMIZEEND = 0x0017,
            EVENT_OBJECT_DESTROY = 0x8001, EVENT_OBJECT_SHOW = 0x8002, EVENT_OBJECT_HIDE = 0x8003, EVENT_OBJECT_NAMECHANGE = 0x800C, EVENT_OBJECT_LOCATIONCHANGE = 0x800B;
        public const uint WINEVENT_OUTOFCONTEXT = 0, WINEVENT_SKIPOWNPROCESS = 2;
        public const int WM_CLOSE = 0x0010;
        public const int GA_ROOT = 2;
        public const int GW_OWNER = 4;
        public const int DWMWA_EXTENDED_FRAME_BOUNDS = 9;
        public const int MONITOR_DEFAULTTONEAREST = 2;
        public const int GWL_EXSTYLE = -20;
        public const int WS_EX_TOOLWINDOW = 0x80, WS_EX_NOACTIVATE = 0x08000000, WS_EX_TOPMOST = 0x8;
        public static readonly IntPtr HWND_TOPMOST = new IntPtr(-1), HWND_NOTOPMOST = new IntPtr(-2), HWND_TOP = IntPtr.Zero;

        public delegate bool EnumProc(IntPtr h, IntPtr l);
        public delegate void WinEventProc(IntPtr hook, uint ev, IntPtr hwnd, int idObject, int idChild, uint thread, uint time);

        [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
        [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr parent, EnumProc cb, IntPtr l);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassNameW(IntPtr h, StringBuilder s, int n);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowTextW(IntPtr h, StringBuilder s, int n);
        [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
        [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr h);
        [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
        [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr h);
        [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
        [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
        [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
        [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint f);
        [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
        [DllImport("user32.dll")] public static extern bool GetWindowPlacement(IntPtr h, ref WINDOWPLACEMENT p);
        [DllImport("user32.dll")] public static extern bool SetWindowPlacement(IntPtr h, ref WINDOWPLACEMENT p);
        [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr h, int flags);
        [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr mon, ref MONITORINFO mi);
        [DllImport("user32.dll")] public static extern IntPtr SetWinEventHook(uint min, uint max, IntPtr mod, WinEventProc cb, uint pid, uint tid, uint flags);
        [DllImport("user32.dll")] public static extern bool UnhookWinEvent(IntPtr hook);
        [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, int msg, IntPtr w, IntPtr l);
        [DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr h, int flags);
        [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr h, int cmd);
        [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr h, int idx);
        [DllImport("user32.dll")] public static extern short GetAsyncKeyState(int vk);
        [DllImport("user32.dll")] static extern uint GetDpiForWindow(IntPtr h);
        [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int attr, out RECT r, int size);

        public static string Cls(IntPtr h) { var s = new StringBuilder(256); GetClassNameW(h, s, 256); return s.ToString(); }
        public static string Title(IntPtr h) { var s = new StringBuilder(512); GetWindowTextW(h, s, 512); return s.ToString(); }
        public static uint Pid(IntPtr h) { GetWindowThreadProcessId(h, out uint p); return p; }
        public static bool TopLevel(IntPtr h) => GetAncestor(h, GA_ROOT) == h;

        public static RECT Rect(IntPtr h) { GetWindowRect(h, out RECT r); return r; }

        /// 눈에 보이는 창 테두리 (Windows 10 · 11은 창 둘레에 안 보이는 테두리가 몇 픽셀 있어요)
        public static RECT Vis(IntPtr h)
        {
            try { if (DwmGetWindowAttribute(h, DWMWA_EXTENDED_FRAME_BOUNDS, out RECT r, Marshal.SizeOf(typeof(RECT))) == 0 && r.W > 0) return r; } catch { }
            return Rect(h);
        }

        /// 눈에 보이는 테두리가 v가 되게 창을 옮겨요 (창을 앞으로 가져오지 않아요)
        public static void Place(IntPtr h, RECT v)
        {
            var o = Rect(h); var i = Vis(h);
            int dl = i.L - o.L, dt = i.T - o.T, dr = o.R - i.R, db = o.B - i.B;
            if (dl < 0 || dl > 20) dl = 0; if (dt < 0 || dt > 20) dt = 0; if (dr < 0 || dr > 20) dr = 0; if (db < 0 || db > 20) db = 0;
            SetWindowPos(h, IntPtr.Zero, v.L - dl, v.T - dt, v.W + dl + dr, v.H + dt + db, SWP_NOZORDER | SWP_NOACTIVATE | SWP_NOOWNERZORDER);
        }

        public static WINDOWPLACEMENT GetPl(IntPtr h) { var p = new WINDOWPLACEMENT(); p.length = Marshal.SizeOf(typeof(WINDOWPLACEMENT)); GetWindowPlacement(h, ref p); return p; }
        public static void SetPl(IntPtr h, WINDOWPLACEMENT p) { p.length = Marshal.SizeOf(typeof(WINDOWPLACEMENT)); p.flags = 0; SetWindowPlacement(h, ref p); }

        public static MONITORINFO Mon(IntPtr h)
        {
            var mi = new MONITORINFO(); mi.cbSize = Marshal.SizeOf(typeof(MONITORINFO));
            GetMonitorInfo(MonitorFromWindow(h, MONITOR_DEFAULTTONEAREST), ref mi); return mi;
        }

        public static double Scale(IntPtr h) { try { uint d = GetDpiForWindow(h); if (d >= 72) return d / 96.0; } catch { } return 1.0; }

        public static List<IntPtr> TopWindows()
        {
            var l = new List<IntPtr>();
            EnumWindows((h, _) => { l.Add(h); return true; }, IntPtr.Zero);
            return l;   // 화면 맨 앞 창부터
        }

        public static bool HasChild(IntPtr h, string cls)
        {
            bool f = false;
            EnumChildWindows(h, (c, _) => { if (Cls(c).Equals(cls, StringComparison.OrdinalIgnoreCase)) { f = true; return false; } return true; }, IntPtr.Zero);
            return f;
        }

        public static List<string> ChildClasses(IntPtr h)
        {
            var s = new List<string>();
            EnumChildWindows(h, (c, _) => { var n = Cls(c); if (!s.Contains(n)) s.Add(n); return s.Count < 12; }, IntPtr.Zero);
            return s;
        }

        [DllImport("user32.dll")] static extern int GetSystemMetrics(int i);
        // 왼손잡이 설정(단추 바꿈)이면 실제 '주 단추'는 오른쪽이에요
        public static bool LButton() => (GetAsyncKeyState(GetSystemMetrics(23) != 0 ? 0x02 : 0x01) & 0x8000) != 0;
    }
}
