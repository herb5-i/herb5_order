// PC 카카오톡 찾기 — 켜져 있는 프로그램 · 설치 기록 · 시작 메뉴 바로 가기 · 자동 실행 · 직접 고른 위치
// (카톡 프로그램 파일은 읽거나 고치지 않아요. 위치만 찾아요)
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Text;
using Microsoft.Win32;

namespace Herb5Kakao
{
    public static class Kakao
    {
        static bool NameOk(string n, Settings S) =>
            string.Equals(n, S.proc, StringComparison.OrdinalIgnoreCase) || n.IndexOf("kakaotalk", StringComparison.OrdinalIgnoreCase) >= 0;

        /// 켜져 있는 카톡 프로그램 번호 (이름이 KakaoTalk이 아니어도 'kakaotalk'이 들어 있으면)
        public static HashSet<uint> Pids(Settings S)
        {
            var r = new HashSet<uint>();
            try { foreach (var p in Process.GetProcesses()) { try { if (NameOk(p.ProcessName, S)) r.Add((uint)p.Id); } catch { } p.Dispose(); } } catch { }
            return r;
        }

        static string ExeOf(string s)
        {
            if (string.IsNullOrWhiteSpace(s)) return "";
            s = Environment.ExpandEnvironmentVariables(s.Trim());
            if (s.StartsWith("\"")) { int e = s.IndexOf('"', 1); if (e > 1) s = s.Substring(1, e - 1); }
            else { int i = s.IndexOf(".exe", StringComparison.OrdinalIgnoreCase); if (i > 0) s = s.Substring(0, i + 4); }
            s = s.Split(',')[0].Trim('"');
            return s;
        }

        static void AddDir(List<string> c, string dir) { if (!string.IsNullOrEmpty(dir)) c.Add(Path.Combine(dir.Trim('"'), "KakaoTalk.exe")); }

        public static List<string> Candidates(Settings S)
        {
            var c = new List<string>();
            if (!string.IsNullOrEmpty(S.kakaoPath)) c.Add(S.kakaoPath);
            // 1) 켜져 있는 카톡
            try { foreach (var p in Process.GetProcesses()) { try { if (NameOk(p.ProcessName, S)) c.Add(p.MainModule.FileName); } catch { } p.Dispose(); } } catch { }
            // 2) 자동 실행 · 실행 경로 · 주소(kakaotalk:) 등록
            foreach (var hive in new[] { Registry.CurrentUser, Registry.LocalMachine })
            {
                try
                {
                    using (var k = hive.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run"))
                        if (k != null) foreach (var n in k.GetValueNames()) { var v = k.GetValue(n) as string ?? ""; if ((n + v).IndexOf("kakao", StringComparison.OrdinalIgnoreCase) >= 0) c.Add(ExeOf(v)); }
                }
                catch { }
                foreach (var ap in new[] { @"Software\Microsoft\Windows\CurrentVersion\App Paths\KakaoTalk.exe", @"Software\WOW6432Node\Microsoft\Windows\CurrentVersion\App Paths\KakaoTalk.exe" })
                    try { using (var k = hive.OpenSubKey(ap)) if (k != null) c.Add(ExeOf(k.GetValue("") as string)); } catch { }
                // 3) 설치 기록 (앱 목록)
                foreach (var sub in new[] { @"Software\Microsoft\Windows\CurrentVersion\Uninstall", @"Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall" })
                    try
                    {
                        using (var k = hive.OpenSubKey(sub))
                        {
                            if (k == null) continue;
                            foreach (var n in k.GetSubKeyNames())
                                using (var e = k.OpenSubKey(n))
                                {
                                    var dn = (e?.GetValue("DisplayName") as string ?? "") + " " + n;
                                    if (dn.IndexOf("카카오톡", StringComparison.OrdinalIgnoreCase) < 0 && dn.IndexOf("KakaoTalk", StringComparison.OrdinalIgnoreCase) < 0) continue;
                                    AddDir(c, e.GetValue("InstallLocation") as string);
                                    var ic = ExeOf(e.GetValue("DisplayIcon") as string);
                                    if (ic.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)) { c.Add(ic); AddDir(c, Path.GetDirectoryName(ic)); }
                                    var un = ExeOf(e.GetValue("UninstallString") as string);
                                    if (un != "") AddDir(c, Path.GetDirectoryName(un));
                                }
                        }
                    }
                    catch { }
            }
            foreach (var proto in new[] { @"kakaotalk\shell\open\command", @"kakaoopen\shell\open\command", @"kakaotalk.lnk\shell\open\command" })
                try { using (var k = Registry.ClassesRoot.OpenSubKey(proto)) if (k != null) c.Add(ExeOf(k.GetValue("") as string)); } catch { }
            // 4) 늘 쓰는 설치 폴더
            string pf86 = Environment.GetEnvironmentVariable("ProgramFiles(x86)") ?? "", pf = Environment.GetEnvironmentVariable("ProgramFiles") ?? "", la = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            foreach (var root in new[] { pf86, pf, la, Path.Combine(la, "Programs") }) if (root != "") c.Add(Path.Combine(root, "Kakao", "KakaoTalk", "KakaoTalk.exe"));
            // 5) 시작 메뉴 · 바탕화면 바로 가기 (.lnk 안의 경로 읽기)
            foreach (var sf in new[] { Environment.SpecialFolder.StartMenu, Environment.SpecialFolder.CommonStartMenu, Environment.SpecialFolder.DesktopDirectory, Environment.SpecialFolder.CommonDesktopDirectory })
                try
                {
                    var d = Environment.GetFolderPath(sf); if (d == "" || !Directory.Exists(d)) continue;
                    foreach (var f in Directory.EnumerateFiles(d, "*.lnk", SearchOption.AllDirectories))
                    {
                        var n = Path.GetFileNameWithoutExtension(f);
                        if (n.IndexOf("카카오톡", StringComparison.OrdinalIgnoreCase) < 0 && n.IndexOf("kakaotalk", StringComparison.OrdinalIgnoreCase) < 0) continue;
                        var t = LnkTarget(f); if (t != "") c.Add(t);
                    }
                }
                catch { }
            return c.Where(x => !string.IsNullOrWhiteSpace(x)).Select(x => { try { return Path.GetFullPath(x); } catch { return x; } }).Distinct(StringComparer.OrdinalIgnoreCase).ToList();
        }

        static string LnkTarget(string lnk)
        {
            try
            {
                var t = Type.GetTypeFromProgID("WScript.Shell"); if (t == null) return "";
                dynamic sh = Activator.CreateInstance(t);
                dynamic sc = sh.CreateShortcut(lnk);
                return (string)sc.TargetPath ?? "";
            }
            catch { return ""; }
        }

        public static string Find(Settings S) => Candidates(S).FirstOrDefault(f => { try { return File.Exists(f) && f.EndsWith(".exe", StringComparison.OrdinalIgnoreCase); } catch { return false; } }) ?? "";

        /// 설치 창 [진단 복사] — 카톡 위치 찾은 곳 · 켜져 있는 'kakao' 프로그램 이름 (대화 내용 · 이름은 없어요)
        public static string Report(Settings S)
        {
            var b = new StringBuilder();
            b.AppendLine("허브아이 PC 카톡 도우미 " + Program.VER + " 진단");
            b.AppendLine("Windows " + Environment.OSVersion.Version + (Environment.Is64BitOperatingSystem ? " 64bit" : " 32bit"));
            b.AppendLine("설치: " + (Setup.Installed() ? "됨" : "안 됨"));
            b.AppendLine("찾은 카톡: " + (Find(S) is string f && f != "" ? f : "(없음)"));
            b.AppendLine("살펴본 곳:");
            foreach (var c in Candidates(S)) b.AppendLine("  " + (File.Exists(c) ? "✓ " : "✗ ") + c);
            b.AppendLine("켜져 있는 'kakao' 프로그램:");
            try { foreach (var p in Process.GetProcesses()) { try { if (p.ProcessName.IndexOf("kakao", StringComparison.OrdinalIgnoreCase) >= 0) b.AppendLine("  " + p.ProcessName + " (" + p.Id + ")"); } catch { } p.Dispose(); } } catch { }
            var pids = Pids(S);
            b.AppendLine("카톡 창 (제목은 '카카오톡'인지만 · 대화방 이름은 안 적어요):");
            int n = 0;
            foreach (var h in W.TopWindows())
            {
                if (!pids.Contains(W.Pid(h))) continue;
                var t = W.Title(h); bool vis = W.IsWindowVisible(h);
                if (!vis && t == "") continue;
                var r = W.Vis(h);
                bool mainT = S.mainTitles.Any(x => string.Equals(t, x, StringComparison.OrdinalIgnoreCase));
                b.AppendLine($"  {W.Cls(h)} · {(vis ? "보임" : "숨음")}{(W.IsIconic(h) ? " · 내림" : "")} · {r.W}x{r.H} @{r.L},{r.T} · 제목 {(mainT ? "카카오톡" : t == "" ? "(없음)" : "다른 글 " + t.Length + "자")} · {(W.TopLevel(h) ? "맨 위" : "딸림")} · {string.Join(",", W.ChildClasses(h).Take(6))}");
                if (++n >= 25) break;
            }
            b.AppendLine("크롬 창: " + W.TopWindows().Count(h => W.IsWindowVisible(h) && W.Cls(h) == "Chrome_WidgetWin_1" && W.Title(h) != "") + "개");
            try
            {
                var lf = Path.Combine(Program.Dir, "log.txt");
                if (File.Exists(lf)) { b.AppendLine("최근 기록:"); foreach (var l in File.ReadAllLines(lf).Reverse().Take(30).Reverse()) b.AppendLine("  " + l); }
            }
            catch { }
            return b.ToString();
        }
    }
}
