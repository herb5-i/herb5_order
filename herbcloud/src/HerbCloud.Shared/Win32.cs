using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Runtime.Versioning;
using System.Security.AccessControl;
using System.Security.Cryptography;
using System.Security.Principal;
using System.Text;
using Microsoft.Win32.SafeHandles;

namespace HerbCloud.Shared;

/// <summary>Windows 기능 부르기. 여기 있는 조회는 모두 관리자 권한 없이 돼요.</summary>
[SupportedOSPlatform("windows")]
public static unsafe class Win32
{
    [DllImport("kernel32", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern SafeFileHandle CreateFileW(string name, uint access, uint share, nint sa, uint disp, uint flags, nint tmpl);
    [DllImport("kernel32", SetLastError = true)]
    static extern bool DeviceIoControl(SafeFileHandle h, uint code, void* inBuf, int inLen, void* outBuf, int outLen, out int ret, nint ov);
    [DllImport("kernel32", SetLastError = true)]
    static extern bool GetSystemTimes(out long idle, out long kernel, out long user);
    [DllImport("kernel32", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern int GetFinalPathNameByHandleW(SafeFileHandle h, char* buf, int len, int flags);
    [DllImport("kernel32", SetLastError = true)]
    static extern bool GlobalMemoryStatusEx(ref MEMORYSTATUSEX m);
    [DllImport("powrprof")]
    static extern uint PowerGetActiveScheme(nint root, out Guid* scheme);
    [DllImport("powrprof")]
    static extern uint PowerReadACValueIndex(nint root, Guid* scheme, Guid* sub, Guid* setting, out uint value);
    [DllImport("kernel32")]
    static extern nint LocalFree(void* p);

    [StructLayout(LayoutKind.Sequential)]
    struct MEMORYSTATUSEX { public uint Len, Load; public ulong Total, Avail, TP, AP, TV, AV, AEV; }

    public static (long idle, long total) CpuTimes()
    {
        GetSystemTimes(out var i, out var k, out var u);
        return (i, k + u); // kernel에 idle이 들어 있어요
    }

    public static (ulong total, ulong avail) Memory()
    {
        var m = new MEMORYSTATUSEX { Len = (uint)sizeof(MEMORYSTATUSEX) };
        return GlobalMemoryStatusEx(ref m) ? (m.Total, m.Avail) : (0, 0);
    }

    public static string? FinalPath(SafeFileHandle h)
    {
        var buf = stackalloc char[1024];
        var n = GetFinalPathNameByHandleW(h, buf, 1024, 0);
        if (n <= 0) return null;
        string s;
        if (n < 1024) s = new string(buf, 0, n);
        else
        {
            var big = new char[n + 1];
            fixed (char* p = big) { n = GetFinalPathNameByHandleW(h, p, big.Length, 0); s = new string(p, 0, n); }
        }
        if (s.StartsWith(@"\\?\UNC\")) return @"\\" + s[8..];
        return s.StartsWith(@"\\?\") ? s[4..] : s;
    }

    /// <summary>폴더 자체의 진짜 위치 (SUBST · 마운트 · 짧은 이름을 풀어요)</summary>
    public static string? FinalPathOf(string path)
    {
        using var h = CreateFileW(path, 0, 7, 0, 3, 0x02000000 /*BACKUP_SEMANTICS*/, 0);
        return h.IsInvalid ? null : FinalPath(h);
    }

    static SafeFileHandle OpenVolume(char letter) => CreateFileW($@"\\.\{letter}:", 0, 3, 0, 3, 0, 0);

    static byte[]? Query(SafeFileHandle h, int prop, int size = 1024)
    {
        var q = stackalloc int[3]; q[0] = prop; q[1] = 0; q[2] = 0;
        var o = new byte[size];
        fixed (byte* p = o)
            return DeviceIoControl(h, 0x2D1400, q, 12, p, size, out var n, 0) && n > 8 ? o : null;
    }

    public sealed record DiskFacts(int? DiskNumber, bool? IsHdd, string? Model, string? Bus, bool? PredictFail, int? Temperature);

    public static DiskFacts Facts(char letter)
    {
        using var h = OpenVolume(letter);
        if (h.IsInvalid) return new(null, null, null, null, null, null);
        int? num = null, temp = null; bool? hdd = null, fail = null; string? model = null, bus = null;
        var dn = stackalloc int[3];
        if (DeviceIoControl(h, 0x2D1080, null, 0, dn, 12, out _, 0)) num = dn[1];
        if (Query(h, 7) is { } sp) hdd = sp[8] != 0;
        if (Query(h, 0, 4096) is { } d)
        {
            string S(int at)
            {
                var off = BitConverter.ToInt32(d, at);
                if (off <= 0 || off >= d.Length) return "";
                var end = Array.IndexOf(d, (byte)0, off);
                return Encoding.ASCII.GetString(d, off, Math.Max(0, end - off)).Trim();
            }
            model = (S(12) + " " + S(16)).Trim();
            if (model.Length == 0) model = null;
            bus = BitConverter.ToInt32(d, 28) switch
            {
                3 => "ATA", 7 => "USB", 8 => "RAID", 10 => "SAS", 11 => "SATA", 12 => "SD", 14 => "가상", 15 => "가상", 16 => "저장소 공간", 17 => "NVMe", _ => null
            };
            if (bus == "NVMe") hdd = false;
        }
        var pf = new byte[516];
        fixed (byte* p = pf)
            if (DeviceIoControl(h, 0x2D1100, null, 0, p, 516, out var n, 0) && n >= 4) fail = BitConverter.ToInt32(pf, 0) != 0;
        if (Query(h, 52) is { } t && BitConverter.ToUInt16(t, 12) > 0)
        {
            var v = BitConverter.ToInt16(t, 26);
            if (v is > 0 and < 120) temp = v;
        }
        return new(num, hdd, model, bus, fail, temp);
    }

    public static (long read, long written)? DiskIo(char letter)
    {
        using var h = OpenVolume(letter);
        if (h.IsInvalid) return null;
        var o = stackalloc long[16];
        return DeviceIoControl(h, 0x70020, null, 0, o, 128, out _, 0) ? (o[0], o[1]) : null;
    }

    /// <summary>전원 연결 상태에서 몇 초 뒤 잠드는지. 0 = 안 잠들어요. null = 모름</summary>
    public static uint? SleepSecondsOnAc()
    {
        if (PowerGetActiveScheme(0, out var scheme) != 0) return null;
        try
        {
            Guid sub = new("238C9FA8-0AAD-41ED-83F4-97BE242C8F20"), set = new("29F6C1DB-86DA-48C5-9FDB-F2B67B1F44DA");
            return PowerReadACValueIndex(0, scheme, &sub, &set, out var v) == 0 ? v : null;
        }
        finally { LocalFree(scheme); }
    }

    /// <summary>서비스 계정(NT SERVICE\HerbCloud)의 번호. 이름으로 계산되는 값이라 어느 PC에서나 같아요 → HDD를 옮겨도 권한이 맞아요.</summary>
    public static SecurityIdentifier ServiceSid(string service)
    {
        var h = SHA1.HashData(Encoding.Unicode.GetBytes(service.ToUpperInvariant()));
        var sb = new StringBuilder("S-1-5-80");
        for (var i = 0; i < 5; i++) sb.Append('-').Append(BitConverter.ToUInt32(h, i * 4));
        return new SecurityIdentifier(sb.ToString());
    }

    static readonly SecurityIdentifier System_ = new(WellKnownSidType.LocalSystemSid, null);
    static readonly SecurityIdentifier Admins = new(WellKnownSidType.BuiltinAdministratorsSid, null);
    const InheritanceFlags Inh = InheritanceFlags.ContainerInherit | InheritanceFlags.ObjectInherit;

    static DirectorySecurity BaseAcl()
    {
        var s = new DirectorySecurity();
        s.SetAccessRuleProtection(true, false);
        foreach (var id in new[] { System_, Admins, ServiceSid(HcPaths.ServiceName) })
            s.AddAccessRule(new FileSystemAccessRule(id, FileSystemRights.FullControl, Inh, PropagationFlags.None, AccessControlType.Allow));
        var me = WindowsIdentity.GetCurrent().User;
        if (me != null && me != System_ && me != ServiceSid(HcPaths.ServiceName))
            s.AddAccessRule(new FileSystemAccessRule(me, FileSystemRights.FullControl, Inh, PropagationFlags.None, AccessControlType.Allow));
        return s;
    }

    /// <summary>폴더를 SYSTEM · 관리자 · HerbCloud 서비스만 쓰게 해요 (이 폴더 아래만).</summary>
    public static void LockDown(string dir) => new DirectoryInfo(dir).SetAccessControl(BaseAcl());

    public sealed record AclEntry(string Account, bool Write, bool Delete);

    /// <summary>공유 폴더 권한: 기본 + 공유 전용 계정들. 이름을 못 찾는 계정은 건너뛰고 돌려줘요.</summary>
    public static List<string> ApplySpaceAcl(string dir, IEnumerable<AclEntry> entries)
    {
        var missing = new List<string>();
        var s = BaseAcl();
        foreach (var e in entries)
        {
            try
            {
                var sid = (SecurityIdentifier)new NTAccount(Environment.MachineName, e.Account).Translate(typeof(SecurityIdentifier));
                var r = FileSystemRights.ReadAndExecute;
                if (e.Write) r |= FileSystemRights.Write;
                if (e.Write && e.Delete) r = FileSystemRights.Modify;
                s.AddAccessRule(new FileSystemAccessRule(sid, r, Inh, PropagationFlags.None, AccessControlType.Allow));
            }
            catch (IdentityNotMappedException) { missing.Add(e.Account); }
        }
        new DirectoryInfo(dir).SetAccessControl(s);
        return missing;
    }

    /// <summary>옮겨 온 파일이 예전 폴더 권한을 끌고 오지 않게, 지금 폴더 권한을 다시 물려받게 해요.</summary>
    public static void ReInherit(string path)
    {
        if (Directory.Exists(path))
        {
            var s = new DirectorySecurity(); s.SetAccessRuleProtection(false, false);
            new DirectoryInfo(path).SetAccessControl(s);
        }
        else
        {
            var s = new FileSecurity(); s.SetAccessRuleProtection(false, false);
            new FileInfo(path).SetAccessControl(s);
        }
    }

    /// <summary>ProgramData\HerbCloud 권한: 설정은 서비스 · 관리자만, 트레이 열쇠만 로그인한 사람이 읽기</summary>
    public static void LockHome(string home)
    {
        Directory.CreateDirectory(home);
        LockDown(home);
        var users = new SecurityIdentifier(WellKnownSidType.InteractiveSid, null);
        var key = Path.Combine(home, "agent.key");
        LocalKeys.ReadOrCreate(key);
        LocalKeys.ReadOrCreate(Path.Combine(home, "helper.key"));
        var fs = new FileInfo(key).GetAccessControl();
        fs.AddAccessRule(new FileSystemAccessRule(users, FileSystemRights.Read, AccessControlType.Allow));
        new FileInfo(key).SetAccessControl(fs);
        // 폴더 이름을 거쳐 들어갈 수만 있게 (목록 보기는 안 됨)
        var ds = new DirectoryInfo(home).GetAccessControl();
        ds.AddAccessRule(new FileSystemAccessRule(users, FileSystemRights.Traverse | FileSystemRights.ReadAttributes, InheritanceFlags.None, PropagationFlags.None, AccessControlType.Allow));
        new DirectoryInfo(home).SetAccessControl(ds);
    }

    public static bool CanWrite(string dir)
    {
        var p = Path.Combine(dir, ".hc-" + Guid.NewGuid().ToString("N"));
        try { using (File.Create(p, 1, FileOptions.DeleteOnClose)) { } return true; }
        catch (Exception e) when (e is UnauthorizedAccessException or IOException or Win32Exception) { return false; }
    }
}
