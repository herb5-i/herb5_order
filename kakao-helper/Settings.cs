// 도우미 설정 — %LOCALAPPDATA%\Herb5Kakao\set.json (나눈 비율 · 카톡 창 알아보는 법)
// 카카오톡이 업데이트되어 창 이름이 바뀌면 이 파일만 고쳐도 돼요.
using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Web.Script.Serialization;

namespace Herb5Kakao
{
    public class Settings
    {
        public double a = 50;            // 사이트 %
        public double b = 23;            // 카톡 메인 %  (대화방 = 100 − a − b)
        public int siteMin = 480;        // 사이트 최소 폭 (100% 배율 기준 px)
        public int paneMin = 240;        // 카톡 칸 최소 폭
        public string prevChat = "close"; // 다른 방을 열면 전에 붙어 있던 방: close 닫기 · min 접기 · keep 원래 자리로
        public bool offFold = true;      // 끝낼 때 카톡을 원래 자리로 돌려놓고 작업 표시줄로 접기
        public string kakaoPath = "";    // 카카오톡 위치 (비어 있으면 찾아요)
        public string proc = "KakaoTalk";
        public string cls = "EVA_Window";            // 카톡 창 이름표(클래스) 앞부분
        public string[] mainTitles = { "카카오톡", "KakaoTalk" };
        public string chatChild = "RICHEDIT50W";     // 대화방 창 안의 글 쓰는 칸

        static string F => Path.Combine(Program.Dir, "set.json");

        public static Settings Load()
        {
            try { if (File.Exists(F)) { var s = new JavaScriptSerializer().Deserialize<Settings>(File.ReadAllText(F, Encoding.UTF8)); if (s != null) return s.Fix(); } } catch (Exception e) { Program.Log("설정 읽기 실패 " + e.Message); }
            return new Settings();
        }

        public Settings Fix()
        {
            if (double.IsNaN(a) || double.IsNaN(b)) { a = 50; b = 23; }
            a = Math.Max(10, Math.Min(88, a)); b = Math.Max(4, Math.Min(88, b));   // 처음 값으로 되돌리지 않고 범위 안으로만
            if (a + b > 96) b = 96 - a;
            if (siteMin < 300) siteMin = 480; if (paneMin < 160) paneMin = 240;
            if (mainTitles == null || mainTitles.Length == 0) mainTitles = new[] { "카카오톡", "KakaoTalk" };
            if (string.IsNullOrEmpty(cls)) cls = "EVA_Window"; if (string.IsNullOrEmpty(chatChild)) chatChild = "RICHEDIT50W";
            if (string.IsNullOrEmpty(proc)) proc = "KakaoTalk";
            return this;
        }

        public void Save()
        {
            try { Directory.CreateDirectory(Program.Dir); File.WriteAllText(F, new JavaScriptSerializer().Serialize(this), Encoding.UTF8); } catch (Exception e) { Program.Log("설정 저장 실패 " + e.Message); }
        }
    }
}
