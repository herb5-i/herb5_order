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
        IntPtr br, km;                     // 크롬 · 카톡 메인
        readonly List<IntPtr> kcs = new List<IntPtr>();   // 카톡 아래에 붙어 있는 대화방 (왼쪽 → 오른쪽, 오른쪽이 가장 최근)
        uint bpid;
        HashSet<uint> kpids = new HashSet<uint>();
        WINDOWPLACEMENT brPl, kmPl;
        bool kmWasMin;
        readonly Dictionary<IntPtr, RECT> chatOrig = new Dictionary<IntPtr, RECT>();
        readonly Dictionary<IntPtr, RECT> exp = new Dictionary<IntPtr, RECT>();   // 도우미가 마지막으로 놓은 자리 (카톡 창마다)
        RECT G;                            // 사이트 + 카톡 칸을 합친 자리
        RECT expBr, expKm;
        int colL;                          // 카톡 칸 왼쪽 끝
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
                var x = new Splitter(i, i == 1) { Clamp = ClampSplit, Done = SplitDone, Reset = SplitReset };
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
            else if (t == "reset") { S.a = 50; S.k = 50; S.Save(); Layout(); State("처음 비율(사이트 절반 · 카톡 절반)로 돌렸어요"); }
            else if (t == "diag") Diag();
        }

        static string Str(Dictionary<string, object> m, string k) => m != null && m.TryGetValue(k, out object v) && v != null ? v.ToString() : "";
        static int Int(Dictionary<string, object> m, string k) { int.TryParse(Str(m, k), out int v); return v; }

        void State(string msg, string err = "")
        {
            Prune();
            var d = new Dictionary<string, object> { { "t", "st" }, { "on", On }, { "chat", On && kcs.Count > 0 }, { "n", On ? kcs.Count : 0 }, { "wait", tWait.Enabled }, { "a", Math.Round(S.a) }, { "b", Math.Round(100 - S.a) } };
            if (msg != "") d["msg"] = msg;
            if (err != "") d["err"] = err;
            send(d);
        }

        static bool Alive(IntPtr h) => h != IntPtr.Zero && W.IsWindow(h);
        void Prune() { kcs.RemoveAll(h => !Alive(h)); }
        IEnumerable<IntPtr> KWins() { if (Alive(km)) yield return km; foreach (var h in kcs) if (Alive(h)) yield return h; }
        bool IsMine(IntPtr h) => h == km || kcs.Contains(h);

        // ───────── 카톡 찾기 ─────────
        void RefreshPids() { kpids = Kakao.Pids(S); }

        bool IsK(IntPtr h) => kpids.Contains(W.Pid(h)) && W.TopLevel(h) && W.Cls(h).StartsWith(S.cls, StringComparison.OrdinalIgnoreCase);
        bool IsMainT(IntPtr h) { var t = W.Title(h); return S.mainTitles.Any(x => string.Equals(t, x, StringComparison.OrdinalIgnoreCase)); }

        // 카톡 메인 창: 제목이 '카카오톡'인 카톡 창 중 가장 큰 것 (작은 숨은 창 · 알림 창은 빼요)
        IntPtr FindMain(bool visibleOnly)
        {
            IntPtr best = IntPtr.Zero, hidden = IntPtr.Zero; long area = 0;
            foreach (var h in W.TopWindows())
            {
                if (!kpids.Contains(W.Pid(h)) || !W.TopLevel(h) || !IsMainT(h)) continue;
                if (!W.IsWindowVisible(h) || W.IsIconic(h)) { if (hidden == IntPtr.Zero && W.Cls(h).StartsWith(S.cls, StringComparison.OrdinalIgnoreCase)) hidden = h; if (W.IsIconic(h) && W.IsWindowVisible(h) && best == IntPtr.Zero) best = h; continue; }
                var r = W.Vis(h); long a = (long)r.W * r.H;
                if (r.W < 200 || r.H < 250) continue;
                if (a > area) { area = a; best = h; }
            }
            if (best == IntPtr.Zero)   // 제목이 다르면: 대화방이 아닌 카톡 창 중 큰 것
                foreach (var h in W.TopWindows())
                {
                    if (!IsK(h) || !W.IsWindowVisible(h) || W.IsIconic(h) || W.HasChild(h, S.chatChild)) continue;
                    var r = W.Vis(h); long a = (long)r.W * r.H;
                    if (r.W < 280 || r.H < 400) continue;
                    if (a > area) { area = a; best = h; }
                }
            if (best != IntPtr.Zero) return best;
            return visibleOnly ? IntPtr.Zero : hidden;
        }

        bool IsChat(IntPtr h)
        {
            if (h == km || kcs.Contains(h) || !W.IsWindowVisible(h) || !IsK(h) || IsMainT(h)) return false;
            var r = W.Vis(h); if (r.W < 150 || r.H < 150) return false;
            return W.HasChild(h, S.chatChild);
        }

        // 열려 있는 대화방 (앞에 있는 것부터 S.maxChat개 · 가장 최근 방이 오른쪽)
        List<IntPtr> FindChats() { var l = W.TopWindows().Where(h => IsChat(h) && !W.IsIconic(h)).Take(S.maxChat).ToList(); l.Reverse(); return l; }

        string KakaoPath() => Kakao.Find(S);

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
            Program.Log($"켜기 요청 제목길이={title.Length} 크롬={(br != IntPtr.Zero)}");
            if (br == IntPtr.Zero) { State("", "nobr"); return; }
            bpid = W.Pid(br);
            RefreshPids();
            km = FindMain(true);
            if (km == IntPtr.Zero)
            {
                var hiddenMain = FindMain(false);
                if (hiddenMain != IntPtr.Zero) { W.ShowWindow(hiddenMain, W.SW_SHOWNOACTIVATE); km = FindMain(true); }
            }
            Program.Log($"카톡 프로그램 {kpids.Count}개 · 메인 창 {(km != IntPtr.Zero ? W.Cls(km) + " " + W.Vis(km) : "못 찾음")}");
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
            if (waitN > 100) { tWait.Stop(); Program.Log("카톡 창을 30초 동안 못 찾음"); State("", "nowin"); }   // 30초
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
            chatOrig.Clear(); exp.Clear(); kcs.Clear();
            foreach (var c in FindChats()) { chatOrig[c] = W.Vis(c); kcs.Add(c); }
            Hook();
            Layout();
            Front(br);
            Program.Log($"켬 G={G} 배율={s} 대화방={kcs.Count}");
            State(kcs.Count > 0 ? "카톡과 열려 있던 대화방을 옆에 붙였어요" : "카톡을 옆에 붙였어요. 대화방을 열면 카톡 아래에 붙어요");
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
                foreach (var c in kcs) if (Alive(c) && chatOrig.TryGetValue(c, out RECT o)) { W.Place(c, o); if (S.offFold) W.ShowWindow(c, W.SW_SHOWMINNOACTIVE); }
                if (Alive(km)) { W.SetPl(km, kmPl); if (S.offFold || kmWasMin) W.ShowWindow(km, W.SW_SHOWMINNOACTIVE); }
                if (Alive(br)) { W.SetPl(br, brPl); W.SetForegroundWindow(br); }
            }
            finally { sizing--; }
            kcs.Clear(); exp.Clear();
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

        void ShowK(int cmd) { sizing++; try { foreach (var h in KWins()) W.ShowWindow(h, cmd); } finally { sizing--; } }

        void OnEvent(IntPtr hook, uint ev, IntPtr h, int idObject, int idChild, uint thread, uint time)
        {
            if (!On || idObject != 0 || idChild != 0 || h == IntPtr.Zero) return;
            try
            {
                switch (ev)
                {
                    case W.EVENT_SYSTEM_FOREGROUND:
                        if (h == br || IsMine(h)) { if (!hid) Front(h); }
                        else if (kpids.Contains(W.Pid(h)) && W.TopLevel(h) && !IsMainT(h)) { Queue(h); }
                        else if (W.Pid(h) != bpid && !kpids.Contains(W.Pid(h))) foreach (var x in sp) x.Off();
                        break;
                    case W.EVENT_OBJECT_SHOW:
                        if (!IsMine(h) && kpids.Contains(W.Pid(h)) && W.TopLevel(h)) Queue(h);
                        break;
                    case W.EVENT_OBJECT_HIDE:
                    case W.EVENT_OBJECT_DESTROY:
                        if (hid && IsMine(h) && ev == W.EVENT_OBJECT_HIDE) break;   // 크롬을 내려서 도우미가 카톡을 내렸을 때 카톡이 트레이로 숨는 경우 — 크롬이 돌아오면 다시 보여요
                        if (kcs.Contains(h)) { kcs.Remove(h); exp.Remove(h); chatOrig.Remove(h); Layout(); State(kcs.Count > 0 ? "대화방을 닫았어요" : "대화방을 다 닫아서 카톡을 길게 폈어요"); }
                        else if (h == km) Off("카톡 창을 닫아서 나란히 보기를 끝냈어요");
                        else if (h == br) Off("크롬 창이 닫혀서 나란히 보기를 끝냈어요");
                        break;
                    case W.EVENT_SYSTEM_MINIMIZESTART:
                        if (h == br) { hid = true; foreach (var x in sp) x.Off(); ShowK(W.SW_SHOWMINNOACTIVE); }
                        break;
                    case W.EVENT_SYSTEM_MINIMIZEEND:
                        if (h == br) { hid = false; ShowK(W.SW_SHOWNOACTIVATE); tFollow.Stop(); tFollow.Start(); }
                        else if (IsMine(h) && !hid) { tSnap.Stop(); tSnap.Start(); }
                        break;
                    case W.EVENT_SYSTEM_MOVESIZESTART:
                        if (h == br) { brMoving = true; brUser = true; }
                        break;
                    case W.EVENT_SYSTEM_MOVESIZEEND:
                        if (h == br) { brMoving = false; tFollow.Stop(); tFollow.Start(); break; }
                        if (IsMine(h)) { tSnap.Stop(); tSnap.Start(); }
                        break;
                    case W.EVENT_OBJECT_LOCATIONCHANGE:
                        if (sizing > 0) break;
                        if (h == br) { tFollow.Stop(); tFollow.Start(); }
                        else if (IsMine(h)) { tSnap.Stop(); tSnap.Start(); }
                        break;
                }
            }
            catch (Exception e) { Program.Log("이벤트 오류 " + e.Message); }
        }

        // 새로 뜬 카톡 창은 글 쓰는 칸이 생길 때까지 몇 번 살펴봐요 (대화방인지 알아보려고)
        void Queue(IntPtr h) { if (IsMine(h)) return; pend[h] = 0; if (!tPend.Enabled) tPend.Start(); }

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

        // 새 대화방은 카톡 아래 오른쪽에 · 자리가 다 찼으면 가장 오래된 방은 원래 자리로 돌려놓고 닫아요
        void DockChat(IntPtr h)
        {
            if (!On || IsMine(h)) return;
            Prune();
            if (!chatOrig.ContainsKey(h)) chatOrig[h] = W.Vis(h);
            kcs.Add(h);
            bool moved = false;
            while (kcs.Count > S.maxChat)
            {
                var prev = kcs[0]; kcs.RemoveAt(0); exp.Remove(prev); moved = true;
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
            State(moved ? "가장 오래된 대화방을 닫고 새 방을 붙였어요" : "대화방을 카톡 아래에 붙였어요");
        }

        // 크롬이 움직이면 카톡이 따라가요 · 크롬을 최대화하면 화면 가득 · 전체 화면(F11)이면 카톡은 잠깐 내려가요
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
                if (!full) { full = true; hid = true; foreach (var x in sp) x.Off(); ShowK(W.SW_SHOWMINNOACTIVE); }
                return;
            }
            if (full)
            {
                full = false; hid = false; ShowK(W.SW_SHOWNOACTIVATE);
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
                int dx = r.R - expBr.R, dy = r.T - expBr.T;
                sizing++;
                try { foreach (var h in KWins()) if (exp.TryGetValue(h, out RECT e)) W.Place(h, RECT.XYWH(e.L + dx, e.T + dy, e.W, e.H)); }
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
            if (G.W > 0) S.a = Math.Max(10, Math.Min(90, (G.W - kw) * 100.0 / G.W));
            Layout();
        }

        // 카톡 창을 다른 데로 옮기거나 크기를 바꾸면 제자리로 돌려놔요
        void Snap()
        {
            if (!On || hid) return;
            bool off = KWins().Any(h => !W.IsIconic(h) && exp.TryGetValue(h, out RECT e) && !W.Vis(h).Near(e));
            if (!off) return;
            // 카톡이 스스로 크기를 또 바꾸면(최소 크기 등) 계속 맞추다 깜빡이지 않게, 3초 안에 3번 넘으면 그 자리를 받아들여요
            var now = DateTime.Now;
            if ((now - snapAt).TotalSeconds > 3) { snapAt = now; snapN = 0; }
            if (++snapN > 3) { foreach (var h in KWins()) exp[h] = W.Vis(h); expKm = exp.TryGetValue(km, out RECT m) ? m : expKm; PlaceSplit(); Program.Log("카톡 자리 받아들임"); return; }
            Layout();
        }

        // ───────── 자리 계산 ─────────
        // 왼쪽 = 사이트 · 오른쪽 칸 위 = 카톡 메인 · 오른쪽 칸 아래 = 대화방 (2개면 나란히)
        public void Layout()
        {
            if (!On || hid || !Alive(br) || !Alive(km)) return;
            Prune();
            double s = W.Scale(br);
            int siteMin = (int)(S.siteMin * s), paneMin = (int)(S.paneMin * s), hMin = (int)(180 * s);
            int n = kcs.Count;
            int colW = Math.Max(paneMin, (int)Math.Round(G.W * (100 - S.a) / 100.0));
            int mainH = n == 0 ? G.H : Math.Max(hMin, Math.Min(G.H - hMin, (int)Math.Round(G.H * S.k / 100.0)));
            sizing++;
            try
            {
                Unmax(km); foreach (var c in kcs) Unmax(c);
                // 1) 원하는 크기를 주고 실제 크기를 읽어요 (카톡 창은 더 작아지지 않는 최소 크기가 있어요)
                int x0 = G.R - colW;
                W.Place(km, RECT.XYWH(x0, G.T, colW, mainH));
                var am = W.Vis(km); colW = Math.Max(colW, am.W); if (n > 0) mainH = Math.Max(mainH, Math.Min(am.H, G.H - hMin));
                var cw = new int[n];
                int sum = 0;
                for (int i = 0; i < n; i++)
                {
                    int want = colW / n;
                    W.Place(kcs[i], RECT.XYWH(x0 + sum, G.T + mainH, want, G.H - mainH));
                    cw[i] = Math.Max(want, W.Vis(kcs[i]).W); sum += cw[i];
                }
                if (sum > colW) colW = sum;
                int siteW = G.W - colW;
                if (siteW < siteMin) siteW = siteMin;    // 화면이 좁으면 카톡이 오른쪽으로 조금 넘칠 수 있어요
                // 2) 최종 자리 (대화방 폭은 남는 만큼 고르게)
                colL = G.L + siteW;
                W.Place(br, RECT.XYWH(G.L, G.T, siteW, G.H));
                W.Place(km, RECT.XYWH(colL, G.T, colW, mainH));
                int x = colL;
                for (int i = 0; i < n; i++)
                {
                    int w = i == n - 1 ? colL + colW - x : Math.Max(cw[i], colW / n);
                    W.Place(kcs[i], RECT.XYWH(x, G.T + mainH, w, G.H - mainH));
                    x += w;
                }
                expBr = W.Vis(br); expKm = W.Vis(km);
                exp.Clear(); exp[km] = expKm; foreach (var c in kcs) exp[c] = W.Vis(c);
                Program.Log($"나란히 G={G} 크롬={expBr} 메인={expKm} 대화방={string.Join(" / ", kcs.Select(c => exp[c].ToString()))}");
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
            sp[0].Put(expBr.R - w / 2, G.T, w, G.H);
            if (kcs.Count > 0) { int l = expBr.R + w / 2 + 2; sp[1].Put(l, expKm.B - w / 2, Math.Max(40, G.R - l), w); } else sp[1].Off();
        }

        void Front(IntPtr fg)
        {
            if (!On) return;
            sizing++;
            try
            {
                foreach (var h in kcs.AsEnumerable().Reverse().Concat(new[] { km, br }))
                    if (h != fg && Alive(h) && !W.IsIconic(h)) W.SetWindowPos(h, fg, 0, 0, 0, 0, W.SWP_NOMOVE | W.SWP_NOSIZE | W.SWP_NOACTIVATE);
            }
            finally { sizing--; }
            PlaceSplit();
        }

        // ───────── 경계선 끌기 ─────────  0 = 사이트 | 카톡 (좌우),  1 = 카톡 메인 / 대화방 (위아래)
        int ClampSplit(int idx, int v)
        {
            double s = W.Scale(br);
            int siteMin = (int)(S.siteMin * s), paneMin = (int)(S.paneMin * s), hMin = (int)(180 * s);
            if (idx == 0) return Math.Max(G.L + siteMin, Math.Min(G.R - paneMin, v));
            return Math.Max(G.T + hMin, Math.Min(G.B - hMin, v));
        }

        void SplitDone(int idx, int v)
        {
            if (G.W <= 0 || G.H <= 0) return;
            if (idx == 0) S.a = (v - G.L) * 100.0 / G.W;
            else S.k = (v - G.T) * 100.0 / G.H;
            S.Fix(); S.Save();
            Layout();
            State("");
        }

        void SplitReset(int idx) { if (idx == 0) S.a = 50; else S.k = 50; S.Save(); Layout(); State(idx == 0 ? "사이트 · 카톡을 반반으로 돌렸어요" : "카톡 · 대화방을 위아래 반반으로 돌렸어요"); }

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
                    { "me", h == km ? "main" : kcs.Contains(h) ? "chat" : "" } });
                if (l.Count >= 30) break;
            }
            var fg = W.GetForegroundWindow();
            send(new Dictionary<string, object> {
                { "t", "diag" }, { "ver", Program.VER }, { "on", On }, { "kakao", KakaoPath() != "" }, { "running", kpids.Count }, { "wins", l },
                { "fgCls", fg == IntPtr.Zero ? "" : W.Cls(fg) }, { "scale", W.Scale(fg) }, { "a", S.a }, { "k", S.k }, { "G", G.ToString() } });
        }
    }
}
