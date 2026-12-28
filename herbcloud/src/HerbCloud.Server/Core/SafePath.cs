using System.Text;
using Microsoft.Win32.SafeHandles;
using HerbCloud.Shared;

namespace HerbCloud.Server.Core;

/// <summary>
/// 사용자가 보낸 경로를 진짜 경로로 바꾸는 단 하나의 문이에요.
/// 폴더 밖으로 나가기(..), 절대 경로, 드라이브 글자, 숨은 스트림(파일:이름), 예약 이름(CON 등),
/// 바로 가기 폴더(심볼릭 링크 · 정션)를 모두 막아요.
/// </summary>
public static class SafePath
{
    static readonly HashSet<string> Reserved = new(StringComparer.OrdinalIgnoreCase)
    { "CON","PRN","AUX","NUL","CONIN$","CONOUT$","CLOCK$","COM0","COM1","COM2","COM3","COM4","COM5","COM6","COM7","COM8","COM9","COM¹","COM²","COM³",
      "LPT0","LPT1","LPT2","LPT3","LPT4","LPT5","LPT6","LPT7","LPT8","LPT9","LPT¹","LPT²","LPT³" };
    public static readonly StringComparison Cmp = OperatingSystem.IsWindows() ? StringComparison.OrdinalIgnoreCase : StringComparison.Ordinal;

    static string? Problem(string s)
    {
        if (s.Length == 0) return "이름이 비어 있어요.";
        if (s.Length > 240 || Encoding.UTF8.GetByteCount(s) > 255 && !OperatingSystem.IsWindows()) return "이름이 너무 길어요.";
        if (s is "." or "..") return "쓸 수 없는 이름이에요.";
        foreach (var c in s)
            if (c < 32 || c == 127 || "<>:\"/\\|?*".Contains(c)) return "이름에 < > : \" / \\ | ? * 는 쓸 수 없어요.";
        // 글자 방향을 뒤집어 확장자를 속이는 문자 (사진gpj.exe 같은 눈속임)
        foreach (var c in s)
            if (c is >= '\u202A' and <= '\u202E' or >= '\u2066' and <= '\u2069' or '\u200E' or '\u200F') return "이름에 보이지 않는 글자가 들어 있어요.";
        if (s.EndsWith('.') || s.EndsWith(' ')) return "이름은 마침표나 빈칸으로 끝날 수 없어요.";
        var stem = s.Split('.')[0].TrimEnd();
        if (Reserved.Contains(stem)) return "Windows가 따로 쓰는 이름이라 쓸 수 없어요.";
        for (var i = 0; i < s.Length; i++)
            if (char.IsSurrogate(s[i]) && !(char.IsHighSurrogate(s[i]) && i + 1 < s.Length && char.IsLowSurrogate(s[++i]))) return "이름에 잘못된 글자가 있어요.";
        return null;
    }

    /// <summary>새 파일 · 폴더 이름 확인. 맥에서 온 쪼개진 한글(NFD)은 붙여 줘요.</summary>
    public static string NewName(string? name)
    {
        var s = (name ?? "").Trim();
        if (Problem(s) is null) s = s.Normalize(NormalizationForm.FormC);
        return Problem(s) is { } p ? throw HcException.Bad(p, "bad_name") : s;
    }

    /// <summary>안쪽 경로 확인: "a/b/c" 모양만. 맨 위는 ""</summary>
    public static string Rel(string? rel)
    {
        if (string.IsNullOrEmpty(rel)) return "";
        if (rel.Length > 4000) throw HcException.Bad("경로가 너무 길어요.", "bad_path");
        var parts = rel.Trim('/').Split('/');
        if (parts.Length == 1 && parts[0] == "") return "";
        foreach (var s in parts)
            if (Problem(s) is not null) throw HcException.Bad("쓸 수 없는 경로예요.", "bad_path");
        return string.Join('/', parts);
    }

    public static string Join(string dir, string name) => dir == "" ? name : dir + "/" + name;
    public static string Parent(string rel) { var i = rel.LastIndexOf('/'); return i < 0 ? "" : rel[..i]; }
    public static string Name(string rel) { var i = rel.LastIndexOf('/'); return i < 0 ? rel : rel[(i + 1)..]; }
    public static bool Inside(string rel, string dir) => dir == "" || rel.Equals(dir, Cmp) || rel.StartsWith(dir + "/", Cmp);

    /// <summary>뿌리 폴더 + 안쪽 경로 → 진짜 경로. 중간에 바로 가기 폴더가 끼어 있으면 막아요.</summary>
    public static string Abs(string root, string rel)
    {
        rel = Rel(rel);
        var full = Path.GetFullPath(root);
        if (IsLink(full)) throw HcException.Forbidden("바로 가기(링크) 폴더는 열 수 없어요.");
        var cur = full;
        if (rel != "")
            foreach (var s in rel.Split('/'))
            {
                cur = Path.Combine(cur, s);
                if (IsLink(cur)) throw HcException.Forbidden("바로 가기(링크)는 열 수 없어요.");
            }
        if (!cur.Equals(full, Cmp) && !cur.StartsWith(full + Path.DirectorySeparatorChar, Cmp)) throw HcException.Forbidden();
        return cur;
    }

    public static bool IsLink(string path)
    {
        try { return (File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0; }
        catch (Exception e) when (e is FileNotFoundException or DirectoryNotFoundException) { return false; }
    }

    /// <summary>파일을 연 다음, 실제로 열린 곳이 뿌리 폴더 안인지 한 번 더 봐요 (확인과 열기 사이에 바꿔치기하는 공격 막기).</summary>
    public static FileStream OpenChecked(string root, string abs, FileMode mode, FileAccess access, FileShare share, FileOptions opt = FileOptions.Asynchronous)
    {
        FileStream fs;
        try { fs = new FileStream(abs, mode, access, share, 128 * 1024, opt); }
        catch (Exception e) when (e is FileNotFoundException or DirectoryNotFoundException) { throw HcException.NotFound(); }
        try
        {
            var real = Real(fs.SafeFileHandle);
            var baseReal = RealRoot(root);
            if (real != null && baseReal != null && !real.StartsWith(baseReal.TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar, Cmp))
                throw HcException.Forbidden();
            return fs;
        }
        catch { fs.Dispose(); throw; }
    }

    static string? Real(SafeFileHandle h) => OperatingSystem.IsWindows() ? Win32.FinalPath(h)
        : new FileInfo($"/proc/self/fd/{h.DangerousGetHandle()}").LinkTarget;

    static string? RealRoot(string root) => OperatingSystem.IsWindows() ? Win32.FinalPathOf(root) : Path.GetFullPath(root);
}
