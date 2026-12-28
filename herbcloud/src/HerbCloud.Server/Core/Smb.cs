using HerbCloud.Remote;
using HerbCloud.Shared;

namespace HerbCloud.Server.Core;

/// <summary>
/// 파일 탐색기 공유(SMB). 기본은 꺼짐. Windows 공유 · 계정은 도우미가 만들고, 폴더마다 누가 되는지는 서비스가 파일 권한(ACL)으로 바로 맞춰요.
/// HerbCloud_ 로 시작하고 우리가 만든 표시가 있는 것만 다뤄요. 원래 있던 공유는 건드리지 않아요.
/// </summary>
public sealed class Smb
{
    readonly Db db; readonly Storage st; readonly Spaces spaces; readonly Settings settings; readonly Ops ops; readonly ActivityLog act; readonly List<ConnectorManifest> cons;
    public Smb(Db db, Storage st, Spaces spaces, Settings settings, Ops ops, ActivityLog act, List<ConnectorManifest> cons)
    { (this.db, this.st, this.spaces, this.settings, this.ops, this.act, this.cons) = (db, st, spaces, settings, ops, act, cons); ops.StepDone += Apply; }

    public bool On => settings.Get("smb.on", false);
    string Cidrs => string.Join(',', cons.SelectMany(x => x.PrivateCidrs).Distinct());
    public static string AccountFor(User u)
    {
        var l = "hc_" + u.Login.ToLowerInvariant();
        return u.SmbName ?? (l.Length <= 20 && l.All(c => c is >= 'a' and <= 'z' or >= '0' and <= '9' or '_' or '-') ? l : "hc_u" + u.Id);
    }
    string ShareFor(Space s)
    {
        if (s.SmbShare != null) return s.SmbShare;
        var n = HcPaths.SmbSharePrefix + new string([.. s.Name.Where(c => char.IsLetterOrDigit(c) || c is '_' or '-').Take(50)]); var used = spaces.All().Select(x => x.SmbShare).ToHashSet(StringComparer.OrdinalIgnoreCase);
        return used.Contains(n) ? n + "_" + s.Id : n;
    }
    AdminStep Enable(bool on) => new() { Kind = "smb.enable", Args = new() { ["on"] = on ? "true" : "false", ["cidrs"] = Cidrs } };
    AdminStep Share(Space s) => new() { Kind = "smb.share", Args = new() { ["space"] = s.Id.ToString(), ["share"] = ShareFor(s), ["path"] = spaces.RootAbs(s) } };

    public AdminOp Turn(Who w, bool on, bool local) => on
        ? ops.Request(w.User.Name, "파일 탐색기 공유 켜기", local, [Enable(true)])
        : ops.Request(w.User.Name, "파일 탐색기 공유 끄기", local, [Enable(false)]);
    public AdminOp SetShare(Who w, long space, bool on, bool local)
    {
        var s = spaces.Find(space) ?? throw HcException.NotFound(); if (!On) throw HcException.Bad("먼저 파일 탐색기 공유를 켜 주세요.");
        if (!on && s.SmbShare is null) throw HcException.Bad("이미 꺼져 있어요.");
        return ops.Request(w.User.Name, on ? $"'{s.Name}' 폴더 공유하기" : $"'{s.Name}' 폴더 공유 끄기", local, [on ? Share(s) : new() { Kind = "smb.share.off", Args = new() { ["space"] = s.Id.ToString(), ["share"] = s.SmbShare! } }]);
    }
    public AdminOp SetUser(Who w, User u, bool on, string? pw, bool local)
    {
        if (!On) throw HcException.Bad("먼저 파일 탐색기 공유를 켜 주세요.");
        var name = AccountFor(u); var a = new Dictionary<string, string> { ["user"] = u.Id.ToString(), ["name"] = name };
        if (!on) return ops.Request(w.User.Name, $"{u.Name} 님 공유 계정 끄기", local, [new() { Kind = "smb.user.off", Args = a }]);
        if (pw is null || pw.Length is < 8 or > 100) throw HcException.Bad("공유 비밀번호는 8자 이상으로 정해 주세요.");
        return ops.Request(w.User.Name, $"{u.Name} 님 공유 계정 만들기", local, [new() { Kind = "smb.user", Args = a }], new() { ["0.password"] = pw });
    }

    void Apply(AdminOp op, AdminStep s, StepResult r)
    {
        if (!r.Ok || st.State != "online" || !s.Kind.StartsWith("smb.")) return;
        switch (s.Kind)
        {
            case "smb.enable" when s.Flag("on"): settings.Set("smb.on", true); settings.Set("smb.path", st.Cfg.StoragePath); break;
            case "smb.enable": db.Exec("UPDATE spaces SET smb_share=NULL"); db.Exec("UPDATE users SET smb_on=0"); settings.Set("smb.on", false); break;
            case "smb.share": db.Exec("UPDATE spaces SET smb_share=$share WHERE id=$id", new { share = s.Arg("share"), id = long.Parse(s.Arg("space")) }); settings.Set("smb.path", st.Cfg.StoragePath); break;
            case "smb.share.off": db.Exec("UPDATE spaces SET smb_share=NULL WHERE id=$id", new { id = long.Parse(s.Arg("space")) }); break;
            case "smb.user": db.Exec("UPDATE users SET smb_name=$name, smb_on=1 WHERE id=$id", new { name = s.Arg("name"), id = long.Parse(s.Arg("user")) }); break;
            case "smb.user.off": db.Exec("UPDATE users SET smb_on=0 WHERE id=$id", new { id = long.Parse(s.Arg("user")) }); break;
        }
        spaces.SyncAcl(); act.Add((long?)null, op.By, null, "smb", detail: StepText.Describe(s));
    }

    /// <summary>드라이브 글자가 바뀌었으면 Windows 공유가 옛 자리를 보고 있으니 다시 이어 달라고 부탁해요.</summary>
    public void PathCheck()
    {
        if (!On || settings.Get("smb.path", "") is not { Length: > 0 } p || p == st.Cfg.StoragePath) return;
        var l = spaces.All().Where(x => x.SmbShare != null).ToList(); if (l.Count == 0) { settings.Set("smb.path", st.Cfg.StoragePath); return; }
        if (ops.List().Any(x => x.State == "wait" && x.Title.StartsWith("공유 폴더 자리"))) return;
        ops.Request("HerbCloud", "공유 폴더 자리 다시 잇기 (저장장치 자리가 바뀌었어요)", false, [.. l.Select(Share)]);
        act.Notice("warn", "smb", "저장장치 자리(드라이브 글자)가 바뀌어서 파일 탐색기 공유를 다시 이어야 해요. 이 컴퓨터의 작업 표시줄 HerbCloud 아이콘에서 승인해 주세요.");
    }
    public AdminOp Relink(Who w, bool local) => ops.Request(w.User.Name, "공유 폴더 자리 다시 잇기", local, [Enable(true), .. spaces.All().Where(x => x.SmbShare != null).Select(Share)]);
}
