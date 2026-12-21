// 창 나란히 맞추기 — 크롬(사이트) | 카톡 메인 | 대화방
// 하는 일: 창 찾기 · 자리와 크기 바꾸기 · 크롬이 움직이면 따라가기 · 끝나면 원래 자리로.
// 하지 않는 일: 카톡 메시지 읽기 · 가로채기 · 로그인 정보 · 카톡 프로그램 고치기.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Windows.Forms;
using Microsoft.Win32;

namespace Herb5Kakao
{
    static class Orig
    {
        static string F => Path.Combine(Program.Dir, "orig.txt");
        public static RECT? Load() { try { if (!File.Exists(F)) return null; var p = File.ReadAllText(F).Split(','); return new RECT(int.Parse(p[0]), int.Parse(p[1]), int.Parse(p[2]), int.Parse(p[3])); } catch { return null; } }
        public static void Save(RECT r) { try { Directory.CreateDirectory(Program.Dir); File.WriteAllText(F, $"{r.L},{r.T},{r.R},{r.B}"); } catch { } }
        public static void Clear() { try { File.Delete(F); } catch { } }
    }

    public class Dock
    {
        readonly Action<object> send;
        public Settings S = Settings.Load();
        public bool On;
        IntPtr br, km, kc;                 // 크롬 · 카톡 메인 · 붙어 있는 대화방
        uint bpid;
        HashSet<uint> kpids = new HashSet<uint>();
        WINDOWPLACEMENT brPl, kmPl;
        bool kmWasMin;
        readonly Dictionary<IntPtr, RECT> chatOrig = new Dictionary<IntPtr, RECT>();
        RECT G;                            // 세 창을 합친 자리
        RECT expBr, expKm, expKc;          // 도우미가 마지막으로 놓은 자리
        bool hid;                          // 크롬이 작업 표시줄로 내려갔거나 전체 화면(F11)
        bool full;
        int sizing;                        // 도우미가 창을 옮기는 중 (그동안의 움직임은 무시)
        readonly Splitter[] sp = new Splitter[2];
        readonly List<IntPtr> hooks = new List<IntPtr>();
        readonly W.WinEventProc proc;
        readonly Timer tFollow = new Timer { Interval = 40 }, tSnap = new Timer { Interval = 350 }, tWait = new Timer { Interval = 300 };
        int waitN; string waitTitle;
        readonly Dictionary<IntPtr, int> pend = new Dictionary<IntPtr, int>();
        readonly Timer tPend = new Timer { Interval = 80 };
        DateTime snapAt = DateTime.MinValue; int snapN;
        bool brMoving, brUser;   // 사람이 크롬을 끌고 있음 · 끈 적 있음

        public Dock(Action<object> send)
        {
            this.send = send;
            proc = OnEvent;
            tFollow.Tick += (s, e) => { tFollow.Stop(); Follow(); };
            tSnap.Tick += (s, e) => { if (W.LButton()) return; tSnap.Stop(); Snap(); };
            tWait.Tick += (s, e) => WaitKakao();
            tPend.Tick += (s, e) => CheckPend();
            for (int i = 0; i < 2; i++)
            {
                var x = new Splitter(i) { Clamp = ClampSplit, Done = SplitDone, Reset = SplitReset };
                sp[i] = x; var _ = x.Handle;
            }
        }

        // ───────── 확장 프로그램에서 온 말 ─────────
        public void Handle(Dictionary<string, object> m)
        {
            string t = Str(m, "t");
            if (t == "on") Start(Str(m, "title"), m);
            else if (t == "off") Off("");
            else if (t == "toggle") { if (On || tWait.Enabled) Off(""); else Start(Str(m, "title"), m); }
            else if (t == "get") State("");
            else if (t == "reset") { S.a = 50; S.b = 23; S.Save(); Layout(); State("처음 비율(50 · 23 · 27)로 돌렸어요"); }
            else if (t == "diag") Diag();
        }

        static string Str(Dictionary<string, object> m, string k) => m != null && m.TryGetValue(k, out object v) && v != null ? v.ToString() : "";
        static int Int(Dictionary<string, object> m, string k) { int.TryParse(Str(m, k), out int v); return v; }

        void State(string msg, string err = "")
        {
            var d = new Dictionary<string, object> { { "t", "st" }, { "on", On }, { "chat", On && Alive(kc) }, { "wait", tWait.Enabled }, { "a", Math.Round(S.a) }, { "b", Math.Round(S.b) } };
            if (msg != "") d["msg"] = msg;
            if (err != "") d["err"] = err;
            send(d);
        }

        static bool Alive(IntPtr h) => h != IntPtr.Zero && W.IsWindow(h);

        // ───────── 카톡 찾기 ─────────
        void RefreshPids()
        {
            kpids.Clear();
            try { foreach (var p in Process.GetProcessesByName(S.proc)) { kpids.Add((uint)p.Id); p.Dispose(); } } catch { }
        }

        bool IsK(IntPtr h) => kpids.Contains(W.Pid(h)) && W.TopLevel(h) && W.Cls(h).StartsWith(S.cls, StringComparison.OrdinalIgnoreCase);
        bool IsMainT(IntPtr h) { var t = W.Title(h); return S.mainTitles.Any(x => string.Equals(t, x, StringComparison.OrdinalIgnoreCase)); }

        IntPtr FindMain(bool visibleOnly)
        {
            IntPtr hidden = IntPtr.Zero;
            foreach (var h in W.TopWindows())
            {
                if (!IsK(h) || !IsMainT(h)) continue;
                if (W.IsWindowVisible(h)) return h;
                if (hidden == IntPtr.Zero) hidden = h;
            }
            return visibleOnly ? IntPtr.Zero : hidden;
        }

        bool IsChat(IntPtr h)
        {
            if (h == km || !W.IsWindowVisible(h) || !IsK(h) || IsMainT(h)) return false;
            var r = W.Vis(h); if (r.W < 150 || r.H < 150) return false;
            return W.HasChild(h, S.chatChild);
        }

        IntPtr FindChat() { foreach (var h in W.TopWindows()) if (IsChat(h) && !W.IsIconic(h)) return h; return IntPtr.Zero; }

        string KakaoPath()
        {
            if (!string.IsNullOrEmpty(S.kakaoPath) && File.Exists(S.kakaoPath)) return S.kakaoPath;
            try { foreach (var p in Process.GetProcessesByName(S.proc)) { try { var f = p.MainModule.FileName; if (File.Exists(f)) return f; } catch { } } } catch { }
            var c = new List<string>();
            string pf86 = Environment.GetEnvironmentVariable("ProgramFiles(x86)") ?? "", pf = Environment.GetEnvironmentVariable("ProgramFiles") ?? "", la = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            foreach (var root in new[] { pf86, pf, la }) if (root != "") c.Add(Path.Combine(root, "Kakao", "KakaoTalk", "KakaoTalk.exe"));
            try
            {
                foreach (var hive in new[] { Registry.CurrentUser, Registry.LocalMachine })
                    foreach (var sub in new[] { @"Software\Microsoft\Windows\CurrentVersion\Uninstall", @"Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall" })
                        using (var k = hive.OpenSubKey(sub))
                        {
                            if (k == null) continue;
                            foreach (var n in k.GetSubKeyNames())
                                using (var e = k.OpenSubKey(n))
                                {
                                    var dn = e?.GetValue("DisplayName") as string ?? "";
                                    if (dn.IndexOf("카카오톡", StringComparison.OrdinalIgnoreCase) < 0 && dn.IndexOf("KakaoTalk", StringComparison.OrdinalIgnoreCase) < 0) continue;
                                    var loc = e.GetValue("InstallLocation") as string;
                                    if (!string.IsNullOrEmpty(loc)) c.Insert(0, Path.Combine(loc.Trim('"'), "KakaoTalk.exe"));
                                    var ic = (e.GetValue("DisplayIcon") as string ?? "").Split(',')[0].Trim('"');
                                    if (ic.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)) c.Insert(0, Path.Combine(Path.GetDirectoryName(ic) ?? "", "KakaoTalk.exe"));
                                }
                        }
            }
            catch { }
            return c.FirstOrDefault(File.Exists) ?? "";
        }

        // ───────── 크롬 창 찾기 ─────────
        IntPtr FindBrowser(string title, Dictionary<string, object> m)
        {
            bool isB(IntPtr h) => W.TopLevel(h) && W.IsWindowVisible(h) && W.Cls(h) == "Chrome_WidgetWin_1" && W.Title(h) != "";
            bool tOk(IntPtr h) { if (title == "") return true; var t = W.Title(h); return t.StartsWith(title, StringComparison.Ordinal) || t.StartsWith(title.Length > 20 ? title.Substring(0, 20) : title, StringComparison.Ordinal); }
            var fg = W.GetForegroundWindow();
            if (fg != IntPtr.Zero && isB(fg) && tOk(fg)) return fg;
            var all = W.TopWindows().Where(isB).ToList();
            var byT = all.FirstOrDefault(tOk);
            if (byT != IntPtr.Zero) return byT;
            // 제목으로 못 찾으면 크롬이 알려 준 창 자리로 (배율을 곱해서 비교)
            int L = Int(m, "left"), T = Int(m, "top"), Wd = Int(m, "width"), H = Int(m, "height");
            if (Wd > 0)
                foreach (var h in all)
                {
                    var r = W.Rect(h); double s = W.Scale(h);
                    if (Math.Abs(r.W - Wd * s) < 24 && Math.Abs(r.H - H * s) < 24) return h;
                }
            return fg != IntPtr.Zero && isB(fg) ? fg : IntPtr.Zero;
        }

        // ───────── 켜기 ─────────
        void Start(string title, Dictionary<string, object> m)
        {
            if (On) { State(""); return; }
            br = FindBrowser(title, m);
            if (br == IntPtr.Zero) { State("", "nobr"); return; }
            bpid = W.Pid(br);
            RefreshPids();
            km = FindMain(true);
            if (km == IntPtr.Zero)
            {
                var hiddenMain = FindMain(false);
                if (hiddenMain != IntPtr.Zero) { W.ShowWindow(hiddenMain, W.SW_SHOWNOACTIVATE); km = FindMain(true); }
            }
            if (km == IntPtr.Zero)
            {
                var path = KakaoPath();
                if (path == "") { State("", "nokakao"); return; }
                try { Process.Start(new ProcessStartInfo(path) { UseShellExecute = true, WorkingDirectory = Path.GetDirectoryName(path) }); }
                catch (Exception e) { Program.Log("카톡 켜기 실패 " + e.Message); State("", "nokakao"); return; }
                waitN = 0; waitTitle = title; tWait.Start();
                State("카톡을 켜고 있어요. 잠깐만 기다려 주세요");
                return;
            }
            Begin();
        }

        void WaitKakao()
        {
            waitN++;
            RefreshPids();
            km = FindMain(true);
            if (km != IntPtr.Zero && W.Vis(km).W > 100) { tWait.Stop(); Begin(); return; }
            if (waitN == 3) { var h = FindMain(false); if (h != IntPtr.Zero) W.ShowWindow(h, W.SW_SHOWNOACTIVATE); }
            if (waitN > 100) { tWait.Stop(); State("", "nowin"); }   // 30초
        }

        void Begin()
        {
            if (!Alive(br)) { State("", "nobr"); return; }
            brPl = W.GetPl(br); kmPl = W.GetPl(km);
            var saved = Orig.Load();                       // 지난번에 원래대로 못 돌려놓고 끝났으면 그때 자리를 써요
            if (saved != null) { kmPl.rcNormal = saved.Value; kmPl.showCmd = W.SW_SHOWNORMAL; }
            else Orig.Save(kmPl.rcNormal);
            kmWasMin = W.IsIconic(km);
            if (kmWasMin) W.ShowWindow(km, W.SW_SHOWNOACTIVATE);
            var mi = W.Mon(br);
            double s = W.Scale(br);
            int need = (int)((S.siteMin + S.paneMin * 2) * s);
            if (W.IsZoomed(br)) { W.ShowWindow(br, W.SW_RESTORE); G = mi.rcWork; }
            else
            {
                var r = W.Vis(br);
                if (r.W < need || r.Near(mi.rcMonitor, 2)) G = mi.rcWork; else G = r;
                if (G.R > mi.rcWork.R) G = RECT.XYWH(Math.Max(mi.rcWork.L, mi.rcWork.R - G.W), G.T, Math.Min(G.W, mi.rcWork.W), G.H);
            }
            On = true; hid = false; full = false;
            chatOrig.Clear();
            kc = IntPtr.Zero;
            var c = FindChat();
            if (c != IntPtr.Zero) { chatOrig[c] = W.Vis(c); kc = c; }
            Hook();
            Layout();
            Front(br);
            Program.Log($"켬 G={G} 배율={s} 대화방={(kc != IntPtr.Zero)}");
            State(kc != IntPtr.Zero ? "카톡과 열려 있던 대화방을 옆에 붙였어요" : "카톡을 옆에 붙였어요. 대화방을 열면 오른쪽에 붙어요");
        }

        // ───────── 끄기 ─────────
        public void Off(string why)
        {
            bool waiting = tWait.Enabled; tWait.Stop();
            if (!On) { if (waiting) State("카톡 기다리기를 그만했어요"); return; }
            On = false;
            Unhook();
            foreach (var x in sp) x.Off();
            sizing++;
            try
            {
                if (Alive(kc) && chatOrig.TryGetValue(kc, out RECT o)) { W.Place(kc, o); if (S.offFold) W.ShowWindow(kc, W.SW_SHOWMINNOACTIVE); }
                if (Alive(km)) { W.SetPl(km, kmPl); if (S.offFold || kmWasMin) W.ShowWindow(km, W.SW_SHOWMINNOACTIVE); }
                if (Alive(br)) { W.SetPl(br, brPl); W.SetForegroundWindow(br); }
            }
            finally { sizing--; }
            kc = IntPtr.Zero;
            Orig.Clear();
            Program.Log("끔 " + why);
            State(why != "" ? why : (S.offFold ? "카톡은 원래 자리 · 크기로 돌려놓고 작업 표시줄로 접었어요" : "카톡을 원래 자리 · 크기로 돌려놨어요"));
        }

        // ───────── 창 움직임 알아채기 ─────────
        void Hook()
        {
            Unhook();
            uint f = W.WINEVENT_OUTOFCONTEXT | W.WINEVENT_SKIPOWNPROCESS;
            hooks.Add(W.SetWinEventHook(W.EVENT_SYSTEM_FOREGROUND, W.EVENT_SYSTEM_FOREGROUND, IntPtr.Zero, proc, 0, 0, f));
            hooks.Add(W.SetWinEventHook(W.EVENT_SYSTEM_MOVESIZESTART, W.EVENT_SYSTEM_MOVESIZEEND, IntPtr.Zero, proc, 0, 0, f));
            hooks.Add(W.SetWinEventHook(W.EVENT_SYSTEM_MINIMIZESTART, W.EVENT_SYSTEM_MINIMIZEEND, IntPtr.Zero, proc, 0, 0, f));
            hooks.Add(W.SetWinEventHook(W.EVENT_OBJECT_DESTROY, W.EVENT_OBJECT_HIDE, IntPtr.Zero, proc, 0, 0, f));
            hooks.Add(W.SetWinEventHook(W.EVENT_OBJECT_LOCATIONCHANGE, W.EVENT_OBJECT_LOCATIONCHANGE, IntPtr.Zero, proc, bpid, 0, f));
            foreach (var p in kpids) hooks.Add(W.SetWinEventHook(W.EVENT_OBJECT_LOCATIONCHANGE, W.EVENT_OBJECT_LOCATIONCHANGE, IntPtr.Zero, proc, p, 0, f));
        }

        void Unhook() { foreach (var h in hooks) if (h != IntPtr.Zero) W.UnhookWinEvent(h); hooks.Clear(); tFollow.Stop(); tSnap.Stop(); tPend.Stop(); pend.Clear(); }

        void OnEvent(IntPtr hook, uint ev, IntPtr h, int idObject, int idChild, uint thread, uint time)
        {
            if (!On || idObject != 0 || idChild != 0 || h == IntPtr.Zero) return;
            try
            {
                switch (ev)
                {
                    case W.EVENT_SYSTEM_FOREGROUND:
                        if (h == br || h == km || h == kc) { if (!hid) Front(h); }
                        else if (kpids.Contains(W.Pid(h)) && W.TopLevel(h) && !IsMainT(h)) { Queue(h); }
                        else if (W.Pid(h) != bpid && !kpids.Contains(W.Pid(h))) foreach (var x in sp) x.Off();
                        break;
                    case W.EVENT_OBJECT_SHOW:
                        if (h != km && h != kc && kpids.Contains(W.Pid(h)) && W.TopLevel(h)) Queue(h);
                        break;
                    case W.EVENT_OBJECT_HIDE:
                    case W.EVENT_OBJECT_DESTROY:
                        if (hid && (h == km || h == kc) && ev == W.EVENT_OBJECT_HIDE) break;   // 크롬을 내려서 도우미가 카톡을 내렸을 때 카톡이 트레이로 숨는 경우 — 크롬이 돌아오면 다시 보여요
                        if (h == kc) { kc = IntPtr.Zero; Layout(); State("대화방을 닫아서 사이트를 넓혔어요"); }
                        else if (h == km) Off("카톡 창을 닫아서 나란히 보기를 끝냈어요");
                        else if (h == br) Off("크롬 창이 닫혀서 나란히 보기를 끝냈어요");
                        break;
                    case W.EVENT_SYSTEM_MINIMIZESTART:
                        if (h == br) { hid = true; foreach (var x in sp) x.Off(); sizing++; if (Alive(km)) W.ShowWindow(km, W.SW_SHOWMINNOACTIVE); if (Alive(kc)) W.ShowWindow(kc, W.SW_SHOWMINNOACTIVE); sizing--; }
                        break;
                    case W.EVENT_SYSTEM_MINIMIZEEND:
                        if (h == br) { hid = false; sizing++; if (Alive(km)) W.ShowWindow(km, W.SW_SHOWNOACTIVATE); if (Alive(kc)) W.ShowWindow(kc, W.SW_SHOWNOACTIVATE); sizing--; tFollow.Stop(); tFollow.Start(); }
                        else if ((h == km || h == kc) && !hid) { tSnap.Stop(); tSnap.Start(); }
                        break;
                    case W.EVENT_SYSTEM_MOVESIZESTART:
                        if (h == br) { brMoving = true; brUser = true; }
                        break;
                    case W.EVENT_SYSTEM_MOVESIZEEND:
                        if (h == br) { brMoving = false; tFollow.Stop(); tFollow.Start(); break; }
                        if (h == km || h == kc) { tSnap.Stop(); tSnap.Start(); }
                        break;
                    case W.EVENT_OBJECT_LOCATIONCHANGE:
                        if (sizing > 0) break;
                        if (h == br) { tFollow.Stop(); tFollow.Start(); }
                        else if (h == km || h == kc) { tSnap.Stop(); tSnap.Start(); }
                        break;
                }
            }
            catch (Exception e) { Program.Log("이벤트 오류 " + e.Message); }
        }

        // 새로 뜬 카톡 창은 글 쓰는 칸이 생길 때까지 몇 번 살펴봐요 (대화방인지 알아보려고)
        void Queue(IntPtr h) { if (h == kc) return; pend[h] = 0; if (!tPend.Enabled) tPend.Start(); }

        void CheckPend()
        {
            foreach (var h in pend.Keys.ToList())
            {
                if (!Alive(h)) { pend.Remove(h); continue; }
                if (IsChat(h)) { pend.Remove(h); DockChat(h); continue; }
                if (++pend[h] > 12) pend.Remove(h);   // 1초쯤 살펴보고 아니면 그만
            }
            if (pend.Count == 0) tPend.Stop();
        }

        void DockChat(IntPtr h)
        {
            if (!On || h == kc) return;
            if (!chatOrig.ContainsKey(h)) chatOrig[h] = W.Vis(h);
            var prev = kc;
            kc = h;
            if (Alive(prev))
            {
                sizing++;
                try
                {
                    if (chatOrig.TryGetValue(prev, out RECT o)) W.Place(prev, o);
                    if (S.prevChat == "close") W.PostMessage(prev, W.WM_CLOSE, IntPtr.Zero, IntPtr.Zero);
                    else if (S.prevChat == "min") W.ShowWindow(prev, W.SW_SHOWMINNOACTIVE);
                }
                finally { sizing--; }
                chatOrig.Remove(prev);
            }
            Layout();
            Front(h);
            State(Alive(prev) ? "다른 대화방으로 바꿨어요" : "대화방을 오른쪽에 붙였어요");
        }

        // 크롬이 움직이면 카톡이 따라가요 · 크롬을 최대화하면 세 창을 화면 가득 · 전체 화면(F11)이면 카톡은 잠깐 내려가요
        void Follow()
        {
            if (!On || !Alive(br) || W.IsIconic(br)) return;
            var mi = W.Mon(br);
            if (W.IsZoomed(br))
            {
                G = mi.rcWork; sizing++; W.ShowWindow(br, W.SW_RESTORE); sizing--;
                Layout(); return;
            }
            var r = W.Vis(br);
            if (r.Near(mi.rcMonitor, 1) && !r.Near(expBr))
            {
                if (!full) { full = true; hid = true; foreach (var x in sp) x.Off(); sizing++; if (Alive(km)) W.ShowWindow(km, W.SW_SHOWMINNOACTIVE); if (Alive(kc)) W.ShowWindow(kc, W.SW_SHOWMINNOACTIVE); sizing--; }
                return;
            }
            if (full)
            {
                full = false; hid = false; sizing++; if (Alive(km)) W.ShowWindow(km, W.SW_SHOWNOACTIVATE); if (Alive(kc)) W.ShowWindow(kc, W.SW_SHOWNOACTIVATE); sizing--;
                if (r.Near(expBr)) { Layout(); return; }
            }
            if (r.Near(expBr)) { if (!brMoving) { brUser = false; } return; }
            bool user = brMoving || W.LButton();
            // 크롬 오른쪽 끝만 끌었으면 = 경계선을 옮긴 것으로 봐요 (놓을 때까지 기다려요)
            if (brUser && Math.Abs(r.L - expBr.L) <= 2 && Math.Abs(r.T - expBr.T) <= 2 && Math.Abs(r.H - expBr.H) <= 2 && r.R != expBr.R)
            {
                if (user) { tFollow.Start(); return; }
                brUser = false; SplitDone(0, ClampSplit(0, r.R)); return;
            }
            int kw = Math.Max(0, G.W - expBr.W);         // 카톡 칸 폭(px)은 그대로 두고 크롬 쪽만 바뀐 만큼
            if (user)
            {   // 크롬을 끌고 있는 동안엔 크롬은 건드리지 않고 카톡만 따라와요 (놓으면 한 번 더 맞춰요)
                sizing++;
                try { int x = r.R; if (Alive(km)) { W.Place(km, RECT.XYWH(x, r.T, expKm.W, r.H)); x += expKm.W; } if (Alive(kc)) W.Place(kc, RECT.XYWH(x, r.T, expKc.W, r.H)); }
                finally { sizing--; }
                foreach (var sx in sp) sx.Off();
                tFollow.Start(); return;
            }
            brUser = false;
            G = RECT.XYWH(r.L, r.T, r.W + kw, r.H);
            var wk = mi.rcWork;                            // 화면 밖으로 나가지 않게
            if (G.W > wk.W) G = RECT.XYWH(G.L, G.T, wk.W, G.H);
            if (G.R > wk.R) G = RECT.XYWH(wk.R - G.W, G.T, G.W, G.H);
            if (G.L < wk.L) G = RECT.XYWH(wk.L, G.T, G.W, G.H);
           
            if (G.W > 0)
            {
                int mw = expKm.W > 0 ? expKm.W : (int)(G.W * S.b / 100);
                S.b = mw * 100.0 / G.W;
                if (Alive(kc)) S.a = r.W * 100.0 / G.W;
            }
            Layout();
        }

        // 카톡 창을 다른 데로 옮기거나 크기를 바꾸면 제자리로 돌려놔요
        void Snap()
        {
            if (!On || hid) return;
            bool off = (Alive(km) && !W.IsIconic(km) && !W.Vis(km).Near(expKm)) || (Alive(kc) && !W.IsIconic(kc) && !W.Vis(kc).Near(expKc));
            if (!off) return;
            // 카톡이 스스로 크기를 또 바꾸면(최소 폭 등) 계속 맞추다 깜빡이지 않게, 3초 안에 3번 넘으면 그 자리를 받아들여요
            var now = DateTime.Now;
            if ((now - snapAt).TotalSeconds > 3) { snapAt = now; snapN = 0; }
            if (++snapN > 3) { if (Alive(km)) expKm = W.Vis(km); if (Alive(kc)) expKc = W.Vis(kc); PlaceSplit(); Program.Log("카톡 자리 받아들임"); return; }
            Layout();
        }

        // ───────── 자리 계산 ─────────
        public void Layout()
        {
            if (!On || hid || !Alive(br) || !Alive(km)) return;
            double s = W.Scale(br);
            int Wd = G.W, siteMin = (int)(S.siteMin * s), paneMin = (int)(S.paneMin * s);
            bool chat = Alive(kc);
            int mainW = (int)Math.Round(Wd * S.b / 100.0);
            int chatW = chat ? (int)Math.Round(Wd * (100 - S.a - S.b) / 100.0) : 0;
            mainW = Math.Max(mainW, paneMin); if (chat) chatW = Math.Max(chatW, paneMin);
            sizing++;
            try
            {
                Unmax(km); if (chat) Unmax(kc);
                // 1) 카톡 창에 원하는 폭을 주고 실제 폭을 읽어요 (카톡은 더 좁아지지 않는 최소 폭이 있어요)
                W.Place(km, RECT.XYWH(G.R - mainW - chatW, G.T, mainW, G.H));
                int am = W.Vis(km).W; if (am < mainW - 2 || am > mainW + 2) mainW = am;
                if (chat) { W.Place(kc, RECT.XYWH(G.R - chatW, G.T, chatW, G.H)); int ac = W.Vis(kc).W; if (ac < chatW - 2 || ac > chatW + 2) chatW = ac; }
                int siteW = Wd - mainW - chatW;
                if (siteW < siteMin) siteW = siteMin;    // 화면이 좁으면 카톡이 오른쪽으로 조금 넘칠 수 있어요
                // 2) 최종 자리
                W.Place(br, RECT.XYWH(G.L, G.T, siteW, G.H));
                W.Place(km, RECT.XYWH(G.L + siteW, G.T, mainW, G.H));
                if (chat) W.Place(kc, RECT.XYWH(G.L + siteW + mainW, G.T, chatW, G.H));
                expBr = W.Vis(br); expKm = W.Vis(km); expKc = chat ? W.Vis(kc) : default(RECT);
            }
            finally { sizing--; }
            PlaceSplit();
        }

        // 최소화 · 최대화된 카톡 창은 보통 크기로 (앞으로 가져오지 않고)
        static void Unmax(IntPtr h)
        {
            if (!Alive(h)) return;
            if (W.IsZoomed(h) || W.IsIconic(h)) { var p = W.GetPl(h); p.showCmd = W.SW_SHOWNOACTIVATE; W.SetPl(h, p); }
        }

        void PlaceSplit()
        {
            if (!On || hid) { foreach (var x in sp) x.Off(); return; }
            double s = W.Scale(br);
            int w = Math.Max(6, (int)Math.Round(6 * s));
            var fg = W.GetForegroundWindow(); uint fp = fg == IntPtr.Zero ? 0 : W.Pid(fg);
            bool show = fp == bpid || kpids.Contains(fp) || fp == (uint)Process.GetCurrentProcess().Id;
            if (!show) { foreach (var x in sp) x.Off(); return; }
            sp[0].Put(expBr.R, G.T, G.H, w);
            if (Alive(kc)) sp[1].Put(expKm.R, G.T, G.H, w); else sp[1].Off();
        }

        void Front(IntPtr fg)
        {
            if (!On) return;
            sizing++;
            try
            {
                foreach (var h in new[] { kc, km, br })
                    if (h != fg && Alive(h) && !W.IsIconic(h)) W.SetWindowPos(h, fg, 0, 0, 0, 0, W.SWP_NOMOVE | W.SWP_NOSIZE | W.SWP_NOACTIVATE);
            }
            finally { sizing--; }
            PlaceSplit();
        }

        // ───────── 경계선 끌기 ─────────
        int ClampSplit(int idx, int x)
        {
            double s = W.Scale(br);
            int siteMin = (int)(S.siteMin * s), paneMin = (int)(S.paneMin * s);
            if (idx == 0) { int max = (Alive(kc) ? expKm.R : G.R) - paneMin; return Math.Max(G.L + siteMin, Math.Min(max, x)); }
            return Math.Max(expBr.R + paneMin, Math.Min(G.R - paneMin, x));
        }

        void SplitDone(int idx, int x)
        {
            if (G.W <= 0) return;
            double P(int px) => px * 100.0 / G.W;
            if (idx == 0)
            {
                if (Alive(kc)) { S.a = P(x - G.L); S.b = P(expKm.R - x); }
                else { double c = Math.Max(10, 100 - S.a - S.b); S.b = P(G.R - x); S.a = 100 - S.b - c; if (S.a < 10) S.a = Math.Max(10, 100 - S.b - 10); }
            }
            else { S.a = P(expBr.R - G.L); S.b = P(x - expBr.R); }
            S.Fix(); S.Save();
            Layout();
            State("");
        }

        void SplitReset(int idx) { S.a = 50; S.b = 23; S.Save(); Layout(); State("처음 비율(50 · 23 · 27)로 돌렸어요"); }

        // ───────── 진단 (확장 프로그램 작은 창 [진단]) — 대화방 이름 · 내용은 보내지 않아요 ─────────
        void Diag()
        {
            RefreshPids();
            var l = new List<object>();
            foreach (var h in W.TopWindows())
            {
                if (!kpids.Contains(W.Pid(h))) continue;
                var r = W.Vis(h);
                l.Add(new Dictionary<string, object> {
                    { "cls", W.Cls(h) }, { "vis", W.IsWindowVisible(h) }, { "min", W.IsIconic(h) }, { "w", r.W }, { "h", r.H },
                    { "main", IsMainT(h) }, { "chat", W.IsWindowVisible(h) && W.HasChild(h, S.chatChild) }, { "kids", string.Join(",", W.ChildClasses(h)) },
                    { "me", h == km ? "main" : h == kc ? "chat" : "" } });
                if (l.Count >= 30) break;
            }
            var fg = W.GetForegroundWindow();
            send(new Dictionary<string, object> {
                { "t", "diag" }, { "ver", Program.VER }, { "on", On }, { "kakao", KakaoPath() != "" }, { "running", kpids.Count }, { "wins", l },
                { "fgCls", fg == IntPtr.Zero ? "" : W.Cls(fg) }, { "scale", W.Scale(fg) }, { "a", S.a }, { "b", S.b }, { "G", G.ToString() } });
        }
    }
}
