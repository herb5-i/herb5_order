// 허브아이 PC 카톡 도우미 — 시작점
//  · 그냥 두 번 눌러 열면: 설치 · 지우기 창
//  · 크롬이 열면(chrome-extension://… 인자): 확장 프로그램과 이야기하며 창을 나란히 맞춰요 (Native Messaging)
using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;

namespace Herb5Kakao
{
    static class Program
    {
        public const string VER = "0.2.0";
        public const string HOST = "com.herb5.kakao";
        public const string EXT_ID = "gmbaaoffklnochjhibalnkgbmkgbiljl";
        public static readonly string Dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Herb5Kakao");

        static readonly object lk = new object();
        static Stream outS;
        static Control ui;
        static Dock dock;

        [STAThread]
        static int Main(string[] args)
        {
            bool fromChrome = args.Length > 0 && (args[0].StartsWith("chrome-extension://", StringComparison.OrdinalIgnoreCase));
            if (!fromChrome)
            {
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                if (args.Length > 0 && args[0] == "--uninstall") { Setup.Uninstall(true); return 0; }
                Application.Run(new SetupForm());
                return 0;
            }
            return Host();
        }

        public static void Log(string s)
        {
            try
            {
                Directory.CreateDirectory(Dir);
                var f = Path.Combine(Dir, "log.txt");
                if (File.Exists(f) && new FileInfo(f).Length > 300_000) File.Delete(f);
                File.AppendAllText(f, DateTime.Now.ToString("MM-dd HH:mm:ss.fff ") + s + "\r\n", Encoding.UTF8);
            }
            catch { }
        }

        static int Host()
        {
            Log("시작 " + VER);
            outS = Console.OpenStandardOutput();
            var inS = Console.OpenStandardInput();
            ui = new Control(); ui.CreateControl(); var _ = ui.Handle;
            dock = new Dock(Send);
            var t = new Thread(() => Reader(inS)) { IsBackground = true };
            t.Start();
            Send(new Dictionary<string, object> { { "t", "hello" }, { "ver", VER } });
            Application.Run(new ApplicationContext());
            return 0;
        }

        static bool ReadAll(Stream s, byte[] b)
        {
            int o = 0;
            while (o < b.Length) { int n = s.Read(b, o, b.Length - o); if (n <= 0) return false; o += n; }
            return true;
        }

        static void Reader(Stream s)
        {
            var ser = new JavaScriptSerializer();
            try
            {
                var h = new byte[4];
                while (ReadAll(s, h))
                {
                    int len = BitConverter.ToInt32(h, 0);
                    if (len <= 0 || len > 1_000_000) break;
                    var b = new byte[len];
                    if (!ReadAll(s, b)) break;
                    Dictionary<string, object> m;
                    try { m = ser.Deserialize<Dictionary<string, object>>(Encoding.UTF8.GetString(b)); } catch { continue; }
                    ui.BeginInvoke((Action)(() => { try { dock.Handle(m); } catch (Exception e) { Log("오류 " + e); Send(new Dictionary<string, object> { { "t", "st" }, { "on", dock.On }, { "err", "fail" }, { "msg", "도우미에서 문제가 생겼어요: " + e.Message } }); } }));
                }
            }
            catch (Exception e) { Log("읽기 끝 " + e.Message); }
            // 크롬과 연결이 끊기면 (크롬을 닫음 · 확장 프로그램을 끔) 창을 원래대로 돌려놓고 끝내요
            try { ui.Invoke((Action)(() => { dock.Off("연결이 끊겼어요"); Application.ExitThread(); })); } catch { }
            Log("끝");
            Environment.Exit(0);
        }

        public static void Send(object o)
        {
            try
            {
                var b = Encoding.UTF8.GetBytes(new JavaScriptSerializer().Serialize(o));
                lock (lk) { outS.Write(BitConverter.GetBytes(b.Length), 0, 4); outS.Write(b, 0, b.Length); outS.Flush(); }
            }
            catch (Exception e) { Log("보내기 실패 " + e.Message); }
        }
    }
}
