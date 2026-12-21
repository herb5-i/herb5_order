// 설치 · 지우기 — 이 사용자 칸(관리자 권한 없이)에만 넣어요.
//  · 프로그램: %LOCALAPPDATA%\Herb5Kakao\Herb5Kakao.exe
//  · 크롬 · 엣지에 '이 프로그램과 이야기해도 돼요' 등록 (HKCU\Software\Google\Chrome\NativeMessagingHosts\com.herb5.kakao)
//  · 설정 → 앱 목록에 '허브아이 PC 카톡 도우미' (거기서 지울 수도 있어요)
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Text;
using System.Windows.Forms;
using Microsoft.Win32;

namespace Herb5Kakao
{
    public static class Setup
    {
        public static string Exe => Path.Combine(Program.Dir, "Herb5Kakao.exe");
        static string Json => Path.Combine(Program.Dir, Program.HOST + ".json");
        static readonly string[] Keys = {
            @"Software\Google\Chrome\NativeMessagingHosts\" + Program.HOST,
            @"Software\Microsoft\Edge\NativeMessagingHosts\" + Program.HOST,
            @"Software\Chromium\NativeMessagingHosts\" + Program.HOST,
        };
        const string UN = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\Herb5Kakao";

        public static bool Installed()
        {
            try { using (var k = Registry.CurrentUser.OpenSubKey(Keys[0])) return k != null && File.Exists(Exe) && File.Exists(Json); } catch { return false; }
        }

        public static string Install()
        {
            Directory.CreateDirectory(Program.Dir);
            var me = Application.ExecutablePath;
            if (!string.Equals(Path.GetFullPath(me), Path.GetFullPath(Exe), StringComparison.OrdinalIgnoreCase))
            {
                try { File.Copy(me, Exe, true); }
                catch (Exception e) when (e is IOException || e is UnauthorizedAccessException) { return "지금 PC 카톡 나란히 보기가 켜져 있어서 바꿀 수 없어요. 사이트에서 [PC 카톡]을 끄고 다시 눌러 주세요."; }
            }
            var js = "{\r\n  \"name\": \"" + Program.HOST + "\",\r\n  \"description\": \"허브아이 PC 카톡 도우미\",\r\n  \"path\": \"Herb5Kakao.exe\",\r\n  \"type\": \"stdio\",\r\n  \"allowed_origins\": [\"chrome-extension://" + Program.EXT_ID + "/\"]\r\n}\r\n";
            File.WriteAllText(Json, js, new UTF8Encoding(false));
            foreach (var k in Keys) using (var r = Registry.CurrentUser.CreateSubKey(k)) r.SetValue("", Json);
            using (var u = Registry.CurrentUser.CreateSubKey(UN))
            {
                u.SetValue("DisplayName", "허브아이 PC 카톡 도우미");
                u.SetValue("DisplayVersion", Program.VER);
                u.SetValue("Publisher", "허브아이");
                u.SetValue("DisplayIcon", Exe);
                u.SetValue("InstallLocation", Program.Dir);
                u.SetValue("UninstallString", "\"" + Exe + "\" --uninstall");
                u.SetValue("NoModify", 1, RegistryValueKind.DWord);
                u.SetValue("NoRepair", 1, RegistryValueKind.DWord);
            }
            Program.Log("설치 " + Program.VER);
            return "";
        }

        public static void Uninstall(bool ask)
        {
            if (ask && MessageBox.Show("허브아이 PC 카톡 도우미를 지울까요?\n카카오톡은 그대로 있어요.", "허브아이 PC 카톡 도우미", MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes) return;
            foreach (var k in Keys) try { Registry.CurrentUser.DeleteSubKeyTree(k, false); } catch { }
            try { Registry.CurrentUser.DeleteSubKeyTree(UN, false); } catch { }
            if (ask) MessageBox.Show("지웠어요. 크롬 확장 프로그램 '허브아이 PC 카톡 도우미'는 chrome://extensions 에서 따로 지워 주세요.", "허브아이 PC 카톡 도우미");
            // 실행 중인 자기 자신은 바로 못 지워서, 이 프로그램이 끝나기를 기다렸다가 폴더를 지워요
            try
            {
                int pid = Process.GetCurrentProcess().Id;
                var cmd = "/c (for /l %i in (1,1,20) do @(tasklist /fi \"PID eq " + pid + "\" | find \"" + pid + "\" >nul && ping 127.0.0.1 -n 2 >nul)) & rmdir /s /q \"" + Program.Dir + "\"";
                Process.Start(new ProcessStartInfo("cmd.exe", cmd) { CreateNoWindow = true, UseShellExecute = false, WindowStyle = ProcessWindowStyle.Hidden, WorkingDirectory = Path.GetTempPath() });
            }
            catch { }
        }
    }

    public class SetupForm : Form
    {
        readonly Label st = new Label();
        readonly Button bIn = new Button(), bUn = new Button(), bX = new Button(), bExt = new Button(), bPick = new Button(), bDiag = new Button();

        public SetupForm()
        {
            Text = "허브아이 PC 카톡 도우미 " + Program.VER;
            Font = new Font("맑은 고딕", 10f);
            AutoScaleMode = AutoScaleMode.Dpi;
            FormBorderStyle = FormBorderStyle.FixedDialog; MaximizeBox = false; MinimizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            AutoSize = true; AutoSizeMode = AutoSizeMode.GrowAndShrink;
            BackColor = Color.White;
            try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }

            var p = new FlowLayoutPanel { FlowDirection = FlowDirection.TopDown, AutoSize = true, Padding = new Padding(22, 18, 22, 18), WrapContents = false };
            var h = new Label { Text = "PC 카톡을 사이트 옆에 붙여요", Font = new Font("맑은 고딕", 14f, FontStyle.Bold), AutoSize = true, Margin = new Padding(0, 0, 0, 8) };
            var d = new Label
            {
                AutoSize = true, MaximumSize = new Size(460, 0), Margin = new Padding(0, 0, 0, 12), ForeColor = Color.FromArgb(70, 70, 70),
                Text = "허브아이 사이트의 노란 [PC 카톡] 버튼을 누르면, 이 컴퓨터에 깔린 진짜 카카오톡 창을 크롬 옆에 나란히 붙여요.\n\n" +
                       "· 카카오톡 프로그램은 고치지 않아요. 창 자리 · 크기만 바꿔요.\n" +
                       "· 메시지를 읽거나 가로채지 않고, 로그인 정보도 안 봐요.\n" +
                       "· 관리자 권한 없이 이 사용자 칸에만 설치돼요.\n\n" +
                       "순서: ① 아래 [설치하기] → ② 크롬 확장 프로그램 '허브아이 PC 카톡 도우미' 넣기 → ③ 사이트에서 [PC 카톡]"
            };
            st.AutoSize = true; st.MaximumSize = new Size(460, 0); st.Margin = new Padding(0, 0, 0, 12); st.Font = new Font("맑은 고딕", 10f, FontStyle.Bold);
            var row = new FlowLayoutPanel { AutoSize = true, FlowDirection = FlowDirection.LeftToRight, WrapContents = true, Margin = new Padding(0) };
            foreach (var (b, t) in new[] { (bIn, "설치하기"), (bExt, "확장 프로그램 받기"), (bUn, "지우기"), (bX, "닫기") })
            { b.Text = t; b.AutoSize = true; b.Padding = new Padding(10, 4, 10, 4); b.Margin = new Padding(0, 0, 8, 0); b.FlatStyle = FlatStyle.System; row.Controls.Add(b); }
            var row2 = new FlowLayoutPanel { AutoSize = true, FlowDirection = FlowDirection.LeftToRight, WrapContents = true, Margin = new Padding(0, 8, 0, 0) };
            foreach (var (b, t) in new[] { (bPick, "카카오톡 위치 직접 고르기"), (bDiag, "진단 복사") })
            { b.Text = t; b.AutoSize = true; b.Padding = new Padding(10, 4, 10, 4); b.Margin = new Padding(0, 0, 8, 0); b.FlatStyle = FlatStyle.System; row2.Controls.Add(b); }
            p.Controls.AddRange(new Control[] { h, d, st, row, row2 });
            Controls.Add(p);
            AcceptButton = bIn; CancelButton = bX;
            bIn.Click += (s, e) => { var r = Setup.Install(); if (r != "") MessageBox.Show(r, Text); Refresh2(r == "" ? "설치했어요 ✓ 이제 크롬 확장 프로그램을 넣고 사이트에서 [PC 카톡]을 눌러 보세요." : ""); };
            bUn.Click += (s, e) => { if (Setup.Installed()) { Setup.Uninstall(true); if (!Setup.Installed()) Close(); } };
            bX.Click += (s, e) => Close();
            bPick.Click += (s, e) =>
            {   // 못 찾으면 사장님이 KakaoTalk.exe를 직접 골라요 → set.json에 기억
                using (var f = new OpenFileDialog { Title = "카카오톡 프로그램(KakaoTalk.exe)을 골라 주세요", Filter = "카카오톡 (KakaoTalk.exe)|KakaoTalk.exe|프로그램 (*.exe)|*.exe", CheckFileExists = true })
                {
                    try { var pf = Environment.GetEnvironmentVariable("ProgramFiles(x86)"); if (!string.IsNullOrEmpty(pf) && Directory.Exists(pf)) f.InitialDirectory = pf; } catch { }
                    if (f.ShowDialog(this) != DialogResult.OK) return;
                    var S = Settings.Load(); S.kakaoPath = f.FileName; S.Save();
                    Refresh2("카카오톡 위치를 기억했어요 ✓");
                }
            };
            bDiag.Click += (s, e) =>
            {
                var t = Kakao.Report(Settings.Load());
                try { Clipboard.SetText(t); MessageBox.Show("진단 글을 복사했어요. 대화 창에 붙여 넣어(Ctrl+V) 보내 주세요.\n(대화 내용 · 친구 이름은 들어가지 않아요)\n\n" + t, Text); }
                catch { MessageBox.Show(t, Text); }
            };
            bExt.Click += (s, e) => { try { Process.Start("https://herb5-i.github.io/herb5_order/ext/herb5-kakao.zip"); } catch { } };
            Refresh2("");
        }

        void Refresh2(string msg)
        {
            bool ins = Setup.Installed();
            string kakao = FindKakaoText();
            st.ForeColor = ins ? Color.FromArgb(20, 120, 60) : Color.FromArgb(170, 90, 0);
            st.Text = (msg != "" ? msg + "\n" : "") + (ins ? "● 설치되어 있어요 (" + Program.Dir + ")" : "● 아직 설치 안 했어요") + "\n" + kakao;
            bIn.Text = ins ? "다시 설치하기" : "설치하기";
            bUn.Enabled = ins;
        }

        static string FindKakaoText()
        {
            var S = Settings.Load();
            bool run = Kakao.Pids(S).Count > 0;
            var f = Kakao.Find(S);
            if (run) return "● 카카오톡이 켜져 있어요" + (f != "" ? "" : " (위치는 못 읽었어요)");
            if (f != "") return "● 카카오톡을 찾았어요 (꺼져 있으면 [PC 카톡]을 누를 때 켜요)\n   " + f;
            return "● 카카오톡을 아직 못 찾았어요. 카카오톡을 한 번 켜 두거나 [카카오톡 위치 직접 고르기]를 눌러 주세요.";
        }
    }
}
