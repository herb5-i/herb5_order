using System.Text;

namespace HerbCloud.Server.Core;

/// <summary>이름 일부 · 초성 · 치는 중간 글자로 찾기 (띄어쓰기 · 대소문자 무시)</summary>
public static class Hangul
{
    static readonly string Cho = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ";
    static readonly string[] Jung = ["ㅏ","ㅐ","ㅑ","ㅒ","ㅓ","ㅔ","ㅕ","ㅖ","ㅗ","ㅗㅏ","ㅗㅐ","ㅗㅣ","ㅛ","ㅜ","ㅜㅓ","ㅜㅔ","ㅜㅣ","ㅠ","ㅡ","ㅡㅣ","ㅣ"];
    static readonly string[] Jong = ["","ㄱ","ㄲ","ㄱㅅ","ㄴ","ㄴㅈ","ㄴㅎ","ㄷ","ㄹ","ㄹㄱ","ㄹㅁ","ㄹㅂ","ㄹㅅ","ㄹㅌ","ㄹㅍ","ㄹㅎ","ㅁ","ㅂ","ㅂㅅ","ㅅ","ㅆ","ㅇ","ㅈ","ㅊ","ㅋ","ㅌ","ㅍ","ㅎ"];
    static readonly Dictionary<char, string> Compound = new() { ['ㄳ']="ㄱㅅ",['ㄵ']="ㄴㅈ",['ㄶ']="ㄴㅎ",['ㄺ']="ㄹㄱ",['ㄻ']="ㄹㅁ",['ㄼ']="ㄹㅂ",['ㄽ']="ㄹㅅ",['ㄾ']="ㄹㅌ",['ㄿ']="ㄹㅍ",['ㅀ']="ㄹㅎ",['ㅄ']="ㅂㅅ",['ㅘ']="ㅗㅏ",['ㅙ']="ㅗㅐ",['ㅚ']="ㅗㅣ",['ㅝ']="ㅜㅓ",['ㅞ']="ㅜㅔ",['ㅟ']="ㅜㅣ",['ㅢ']="ㅡㅣ" };

    public static string Norm(string s)
    {
        string n; try { n = s.Normalize(NormalizationForm.FormC); } catch (ArgumentException) { n = s; }
        var sb = new StringBuilder(n.Length);
        foreach (var c in n) if (!char.IsWhiteSpace(c)) sb.Append(char.ToLowerInvariant(c));
        return sb.ToString();
    }

    public static string Jamo(string norm)
    {
        var sb = new StringBuilder(norm.Length * 3);
        foreach (var c in norm)
        {
            if (c is >= '가' and <= '힣')
            {
                var i = c - '가';
                sb.Append(Cho[i / 588]).Append(Jung[i % 588 / 28]).Append(Jong[i % 28]);
            }
            else if (Compound.TryGetValue(c, out var x)) sb.Append(x);
            else sb.Append(c);
        }
        return sb.ToString();
    }

    public static string ChoOf(string norm)
    {
        var sb = new StringBuilder(norm.Length);
        foreach (var c in norm) sb.Append(c is >= '가' and <= '힣' ? Cho[(c - '가') / 588] : c);
        return sb.ToString();
    }

    public static bool IsCho(string norm) => norm.Length > 0 && norm.Any(c => Cho.Contains(c)) && norm.All(c => Cho.Contains(c) || c < 128);
    public static string Like(string s) => "%" + s.Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_") + "%";
}
