using HerbCloud.Shared;

namespace HerbCloud.Server.Core;

public sealed record Space(long Id, string Name, string Kind, string Root, long? OwnerId, string? SmbShare, bool Hidden)
{
    public static Space Map(Row r) => new(r.Long("id"), r.Str("name"), r.Str("kind"), r.Str("root"), r.LongN("owner_id"), r.StrN("smb_share"), r.Bool("hidden"));
}
public readonly record struct Perm(bool R, bool W, bool D)
{
    public static readonly Perm All = new(true, true, true), None = default;
    public static Perm operator |(Perm a, Perm b) => new(a.R | b.R, a.W | b.W, a.D | b.D);
}
public enum Need { Read, Write, Delete }

/// <summary>
/// 공간 = 권한을 정하는 단위 (개인 폴더 · 공유 폴더 · 관리자 폴더).
/// 모든 파일 요청은 반드시 Require를 거쳐요. 화면에서 숨기는 것만으로 막지 않아요.
/// </summary>
public sealed class Spaces(Db db, Storage st, ILogger<Spaces> log)
{
    public List<Space> All() => db.Query("SELECT * FROM spaces ORDER BY CASE kind WHEN 'private' THEN 0 WHEN 'shared' THEN 1 ELSE 2 END, id", null, Space.Map);
    public Space? Find(long id) => db.One("SELECT * FROM spaces WHERE id=$id", new { id }, Space.Map);
    public string RootAbs(Space s) => Path.Combine(st.Root, s.Root.Replace('/', Path.DirectorySeparatorChar));
    public string Abs(Space s, string rel) => SafePath.Abs(RootAbs(s), rel);

    public Perm Access(Who w, Space s)
    {
        if (w.Token?.Spaces is { } only && !only.Contains(s.Id)) return Perm.None;
        var p = Base(w.User, s);
        return w.Token is { Write: false } ? new Perm(p.R, false, false) : p;
    }

    public Perm Base(User u, Space s)
    {
        if (u.Disabled || s.Hidden) return Perm.None;
        if (s.Kind == "private") return s.OwnerId == u.Id ? Perm.All : Perm.None; // 관리자도 남의 개인 폴더는 못 봐요
        if (u.IsAdmin) return Perm.All;
        if (s.Kind == "admin") return Perm.None;
        var l = db.Query("SELECT r,w,d FROM perms WHERE space_id=$sid AND subject IN($me,$grp)", new { sid = s.Id, me = "u:" + u.Id, grp = u.Role == "staff" ? "staff" : "-" }, r => new Perm(r.Bool("r"), r.Bool("w"), r.Bool("d")));
        return l.Aggregate(Perm.None, (a, b) => a | b);
    }

    public Space Require(Who w, long id, Need need)
    {
        var s = Find(id);
        var p = s is null ? Perm.None : Access(w, s);
        if (!p.R) throw HcException.NotFound(); // 없는 것과 권한 없는 것을 똑같이 답해요
        if (need == Need.Write && !p.W || need == Need.Delete && !p.D)
            throw HcException.Forbidden(need == Need.Write ? "이 폴더에는 저장할 권한이 없어요." : "이 폴더에서는 지울 권한이 없어요.");
        return s!;
    }

    public List<(Space s, Perm p)> Visible(Who w) => [.. All().Select(s => (s, Access(w, s))).Where(x => x.Item2.R)];
    /// <summary>SQL에 넣을 볼 수 있는 공간 번호들 (숫자만)</summary>
    public string VisibleIds(Who w) { var l = Visible(w).Select(x => x.s.Id); return "(" + string.Join(',', l.DefaultIfEmpty(-1)) + ")"; }

    public Space Create(string name, string kind, long? owner)
    {
        name = SafePath.NewName(name);
        var parent = kind switch { "private" => "Private", "shared" => "Shared", "admin" => "Files", _ => throw HcException.Bad("폴더 종류가 이상해요.") };
        if (kind != "private" && All().Any(x => x.Kind != "private" && !x.Hidden && x.Name.Equals(name, StringComparison.OrdinalIgnoreCase))) throw HcException.Conflict("같은 이름의 공유 폴더가 있어요.");
        st.EnsureWritable();
        var root = parent + "/" + name; var n = 2;
        while (Directory.Exists(Path.Combine(st.Root, parent, SafePath.Name(root))) || db.Scalar<long>("SELECT COUNT(*) FROM spaces WHERE root=$root COLLATE NOCASE", new { root }) > 0) root = $"{parent}/{name} ({n++})";
        Directory.CreateDirectory(Path.Combine(st.Root, parent, SafePath.Name(root)));
        var id = db.Tx((c, t) =>
        {
            Db.Run(c, t, "INSERT INTO spaces(name,kind,root,owner_id,created_at) VALUES($name,$kind,$root,$owner,$at)", new { name, kind, root, owner, at = DateTimeOffset.UtcNow });
            return Db.Val<long>(c, t, "SELECT last_insert_rowid()");
        });
        return Find(id)!;
    }

    public List<(string subject, Perm p)> Perms(long id) => db.Query("SELECT * FROM perms WHERE space_id=$id", new { id }, r => (r.Str("subject"), new Perm(r.Bool("r"), r.Bool("w"), r.Bool("d"))));

    public void SetPerms(long id, IEnumerable<(string subject, Perm p)> list) => db.Tx((c, t) =>
    {
        Db.Run(c, t, "DELETE FROM perms WHERE space_id=$id", new { id });
        foreach (var (subject, p) in list)
            if (p.R || p.W || p.D) Db.Run(c, t, "INSERT INTO perms(space_id,subject,r,w,d) VALUES($id,$subject,1,$w,$d)", new { id, subject, w = p.W || p.D, d = p.D });
    });

    /// <summary>
    /// 웹 권한을 Windows 파일 권한에 바로 맞춰요. 서비스가 폴더 주인이라 관리자 승인 없이 돼요
    /// → 웹에서 권한을 빼면 파일 탐색기(SMB) 쪽도 그 자리에서 막혀요.
    /// </summary>
    public List<string> SyncAcl(Space? only = null)
    {
        var missing = new List<string>();
        if (!Platform.Win || st.State != "online") return missing;
        var users = db.Query("SELECT * FROM users WHERE smb_on=1 AND disabled=0 AND smb_name IS NOT NULL", null, User.Map);
        foreach (var s in only is null ? All() : [only])
        {
            try
            {
                var dir = RootAbs(s);
                if (!Directory.Exists(dir) || SafePath.IsLink(dir)) continue;
                var l = users.Select(u => (u, p: s.SmbShare is null ? Perm.None : Base(u, s))).Where(x => x.p.R).Select(x => new Win32.AclEntry(x.u.SmbName!, x.p.W, x.p.D));
                missing.AddRange(Win32.ApplySpaceAcl(dir, l));
            }
            catch (Exception e) when (e is UnauthorizedAccessException or IOException or InvalidOperationException) { log.LogError("폴더 권한을 맞추지 못했어요: {S} {E}", s.Root, e.Message); missing.Add(s.Name); }
        }
        return [.. missing.Distinct()];
    }
}
