using System.ComponentModel;
using System.Runtime.InteropServices;
using HerbCloud.Shared;

namespace HerbCloud.Helper;

/// <summary>Windows 계정 · 그룹 · 공유 (netapi32). 명령 글자를 이어 붙이지 않고 API로 바로 불러서 이상한 이름이 섞여도 안전해요.</summary>
static class Net32
{
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct USER_INFO_1 { public string name; public string? password; public uint age; public uint priv; public string? home; public string? comment; public uint flags; public string? script; }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct USER_INFO_1003 { public string password; }
    [StructLayout(LayoutKind.Sequential)] struct USER_INFO_1008 { public uint flags; }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct LOCALGROUP_INFO_1 { public string name; public string? comment; }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct MEMBER_3 { public string name; }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct SHARE_INFO_502 { public string name; public uint type; public string? remark; public uint perms; public uint maxUses; public uint curUses; public string path; public string? passwd; public uint reserved; public nint sd; }
    [DllImport("netapi32", CharSet = CharSet.Unicode)] static extern uint NetUserAdd(string? s, uint l, ref USER_INFO_1 b, out uint e);
    [DllImport("netapi32", CharSet = CharSet.Unicode)] static extern uint NetUserSetInfo(string? s, string n, uint l, ref USER_INFO_1003 b, out uint e);
    [DllImport("netapi32", CharSet = CharSet.Unicode)] static extern uint NetUserSetInfo(string? s, string n, uint l, ref USER_INFO_1008 b, out uint e);
    [DllImport("netapi32", CharSet = CharSet.Unicode)] static extern uint NetUserGetInfo(string? s, string n, uint l, out nint b);
    [DllImport("netapi32", CharSet = CharSet.Unicode)] static extern uint NetUserDel(string? s, string n);
    [DllImport("netapi32", CharSet = CharSet.Unicode)] static extern uint NetLocalGroupAdd(string? s, uint l, ref LOCALGROUP_INFO_1 b, out uint e);
    [DllImport("netapi32", CharSet = CharSet.Unicode)] static extern uint NetLocalGroupDel(string? s, string n);
    [DllImport("netapi32", CharSet = CharSet.Unicode)] static extern uint NetLocalGroupAddMembers(string? s, string g, uint l, ref MEMBER_3 m, uint n);
    [DllImport("netapi32", CharSet = CharSet.Unicode)] static extern uint NetLocalGroupDelMembers(string? s, string g, uint l, ref MEMBER_3 m, uint n);
    [DllImport("netapi32", CharSet = CharSet.Unicode)] static extern uint NetLocalGroupGetMembers(string? s, string g, uint l, out nint b, uint max, out uint read, out uint total, nint r);
    [DllImport("netapi32", CharSet = CharSet.Unicode)] static extern uint NetShareAdd(string? s, uint l, ref SHARE_INFO_502 b, out uint e);
    [DllImport("netapi32", CharSet = CharSet.Unicode)] static extern uint NetShareDel(string? s, string n, uint r);
    [DllImport("netapi32", CharSet = CharSet.Unicode)] static extern uint NetShareEnum(string? s, uint l, out nint b, uint max, out uint read, out uint total, nint r);
    [DllImport("netapi32")] static extern uint NetApiBufferFree(nint b);
    [DllImport("advapi32", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool ConvertStringSecurityDescriptorToSecurityDescriptorW(string s, uint rev, out nint sd, out uint size);
    [DllImport("kernel32")] static extern nint LocalFree(nint p);

    const string Comment = "HerbCloud 파일 공유 전용 계정";
    static void Check(uint r, string what) { if (r != 0) throw new InvalidOperationException($"{what}: {new Win32Exception((int)r).Message} ({r})"); }

    /// <summary>있으면 우리 계정인지. null = 없음</summary>
    public static bool? OurUser(string name)
    {
        if (NetUserGetInfo(null, name, 1, out var p) != 0) return null;
        try { return Marshal.PtrToStructure<USER_INFO_1>(p).comment == Comment; } finally { _ = NetApiBufferFree(p); }
    }
    static uint Flags(string name) { Check(NetUserGetInfo(null, name, 1, out var p), "계정 읽기"); try { return Marshal.PtrToStructure<USER_INFO_1>(p).flags; } finally { _ = NetApiBufferFree(p); } }

    public static void EnsureGroup() { var g = new LOCALGROUP_INFO_1 { name = HcPaths.SmbGroup, comment = "HerbCloud 파일 공유를 쓰는 계정들" }; var r = NetLocalGroupAdd(null, 1, ref g, out _); if (r is not (1379 or 2223)) Check(r, "그룹 만들기"); }

    public static void SetUser(string name, string pw, string usersGroup)
    {
        var ours = OurUser(name);
        if (ours == false) throw new InvalidOperationException($"'{name}' 이라는 Windows 계정이 이미 있는데 HerbCloud가 만든 게 아니라서 건드리지 않았어요.");
        if (ours is null)
        {
            var u = new USER_INFO_1 { name = name, password = pw, priv = 1, comment = Comment, flags = 0x1 | 0x40 | 0x200 | 0x10000 }; // 비밀번호 못 바꿈 · 만료 없음
            Check(NetUserAdd(null, 1, ref u, out _), "계정 만들기");
        }
        else
        {
            var x = new USER_INFO_1003 { password = pw }; Check(NetUserSetInfo(null, name, 1003, ref x, out _), "비밀번호 바꾸기");
            var f = new USER_INFO_1008 { flags = Flags(name) & ~0x2u }; Check(NetUserSetInfo(null, name, 1008, ref f, out _), "계정 켜기");
        }
        // 컴퓨터 로그인용이 아니에요: Users 그룹에서 빼고 우리 그룹에만
        var m = new MEMBER_3 { name = Environment.MachineName + "\\" + name }; _ = NetLocalGroupDelMembers(null, usersGroup, 3, ref m, 1);
        EnsureGroup(); var r = NetLocalGroupAddMembers(null, HcPaths.SmbGroup, 3, ref m, 1); if (r != 1378) Check(r, "그룹에 넣기");
    }
    public static void DisableUser(string name) { if (OurUser(name) != true) return; var f = new USER_INFO_1008 { flags = Flags(name) | 0x2 }; Check(NetUserSetInfo(null, name, 1008, ref f, out _), "계정 끄기"); }
    public static void DeleteUser(string name) { if (OurUser(name) == true) Check(NetUserDel(null, name), "계정 지우기"); }
    public static List<string> Members()
    {
        var l = new List<string>(); if (NetLocalGroupGetMembers(null, HcPaths.SmbGroup, 3, out var b, uint.MaxValue, out var n, out _, 0) != 0) return l;
        for (var i = 0; i < n; i++) l.Add(Marshal.PtrToStructure<MEMBER_3>(b + i * Marshal.SizeOf<MEMBER_3>()).name.Split('\\')[^1]); _ = NetApiBufferFree(b); return l;
    }
    public static void DeleteGroup() { var r = NetLocalGroupDel(null, HcPaths.SmbGroup); if (r is not (0 or 1376 or 2220)) Check(r, "그룹 지우기"); }

    public static List<(string name, string path, bool ours)> Shares()
    {
        var l = new List<(string, string, bool)>(); Check(NetShareEnum(null, 502, out var b, uint.MaxValue, out var n, out _, 0), "공유 목록");
        for (var i = 0; i < n; i++) { var s = Marshal.PtrToStructure<SHARE_INFO_502>(b + i * Marshal.SizeOf<SHARE_INFO_502>()); l.Add((s.name, s.path, s.name.StartsWith(HcPaths.SmbSharePrefix, StringComparison.OrdinalIgnoreCase) && s.remark == HcPaths.SmbRemark)); }
        _ = NetApiBufferFree(b); return l;
    }
    public static void Share(string name, string path, string groupSid)
    {
        if (Shares().FirstOrDefault(x => x.name.Equals(name, StringComparison.OrdinalIgnoreCase)) is { name: not null } old)
        {
            if (!old.ours) throw new InvalidOperationException($"'{name}' 공유가 이미 있는데 HerbCloud가 만든 게 아니라서 건드리지 않았어요.");
            Unshare(name);
        }
        // 공유 권한은 우리 그룹만(바꾸기). 폴더마다 누가 읽고 쓰는지는 파일 권한으로 다시 나눠요. Everyone은 넣지 않아요.
        if (!ConvertStringSecurityDescriptorToSecurityDescriptorW($"D:(A;;0x1301bf;;;{groupSid})(A;;FA;;;BA)", 1, out var sd, out _)) throw new Win32Exception();
        try { var s = new SHARE_INFO_502 { name = name, type = 0, remark = HcPaths.SmbRemark, maxUses = uint.MaxValue, path = path, sd = sd }; Check(NetShareAdd(null, 502, ref s, out _), "공유 만들기"); } finally { LocalFree(sd); }
    }
    public static void Unshare(string name) { if (Shares().Any(x => x.ours && x.name.Equals(name, StringComparison.OrdinalIgnoreCase))) Check(NetShareDel(null, name, 0), "공유 끄기"); }
}
