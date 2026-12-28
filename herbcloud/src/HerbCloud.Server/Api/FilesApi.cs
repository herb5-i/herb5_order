using System.Collections.Concurrent;
using System.IO.Compression;
using System.Text;
using HerbCloud.Server.Core;
using Microsoft.Net.Http.Headers;

namespace HerbCloud.Server.Api;

public static class FilesApi
{
    sealed record PathReq(long Space, string? Path, string? Name, string? Content, bool? On, long? ExpectMtime);
    sealed record ItemsReq(List<ItemRef> Items, long ToSpace, string? ToPath, string? Conflict);
    sealed record FinishReq(string? Conflict);
    sealed record IdsReq(List<string>? Ids, bool? All, string? Conflict);
    sealed record ShareReq(long Space, string Path, int? Days, bool? Download, List<long>? Audience);
    sealed record ZipReq(List<ItemRef> Items, string? Share);
    sealed record Ticket(long User, List<(Space s, string rel)> Items, string Name, DateTimeOffset Until);
    static readonly ConcurrentDictionary<string, Ticket> Zips = new();
    static long Now => DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();

    /// <summary>읽기 권한 확인. 공유 링크(share=)로 온 것이면 그 링크 안쪽만 허락해요.</summary>
    static Space Can(HttpContext c, long space, ref string? path, string? share, bool download, Spaces sp, Db db, Auth auth)
    {
        path = SafePath.Rel(path); var w = c.Who();
        if (string.IsNullOrEmpty(share)) return sp.Require(w, space, Need.Read);
        var s = Share(w, share, sp, db, auth);
        if (s.space != space || !SafePath.Inside(path, s.path)) throw HcException.NotFound();
        if (download && !s.dl) throw HcException.Forbidden("보기만 할 수 있는 공유예요.");
        return sp.Find(space)!;
    }
    static (long id, long space, string path, string name, bool dir, bool dl, long by, long? exp) Share(Who w, string token, Spaces sp, Db db, Auth auth)
    {
        if (w.Token != null) throw HcException.Forbidden();
        var l = db.Query("SELECT * FROM shares WHERE token=$token AND revoked=0", new { token }, r => (id: r.Long("id"), space: r.Long("space_id"), path: r.Str("path"), name: r.Str("name"), dir: r.Bool("is_dir"), dl: r.Bool("can_download"), by: r.Long("user_id"), exp: r.LongN("expires_at"), aud: r.StrN("audience")));
        if (l.Count == 0) throw HcException.NotFound("없어졌거나 취소된 공유예요.");
        var s = l[0];
        if (s.exp is { } e && e < Now) throw new HcException(410, "expired", "기간이 지난 공유예요.");
        if (s.by != w.User.Id && s.aud is { } a && !a.Split(',').Contains(w.User.Id.ToString())) throw HcException.NotFound("없어졌거나 취소된 공유예요.");
        // 만든 사람이 권한을 잃었으면 링크도 같이 멈춰요
        if (auth.Find(s.by) is not { Disabled: false } u || sp.Find(s.space) is not { } sc || !sp.Base(u, sc).R) throw HcException.NotFound("없어졌거나 취소된 공유예요.");
        return (s.id, s.space, s.path, s.name, s.dir, s.dl, s.by, s.exp);
    }

    static string Disp(string kind, string name) { var h = new ContentDispositionHeaderValue(kind); h.SetHttpFileName(name); return h.ToString(); }

    static IResult Send(HttpContext c, FileStream fs, string name, string mime, bool inline, Stream? wrapped = null)
    {
        c.Response.Headers.ContentDisposition = Disp(inline ? "inline" : "attachment", name);
        c.Response.Headers["Content-Security-Policy"] = "default-src 'none'; img-src 'self'; media-src 'self'; sandbox";
        c.Response.Headers.CacheControl = "private, no-cache";
        var fi = new FileInfo(fs.Name);
        return Results.Stream(wrapped ?? fs, mime, null, fi.LastWriteTimeUtc, new EntityTagHeaderValue($"\"{fi.LastWriteTimeUtc.Ticks:x}-{fi.Length:x}\""), true);
    }

    public static void Map(RouteGroupBuilder g)
    {
        g.MapGet("/spaces", (HttpContext c, Spaces sp, Indexer ix) => sp.Visible(c.Who()).Select(x => new { x.s.Id, x.s.Name, x.s.Kind, x.s.SmbShare, w = x.p.W, d = x.p.D }));

        g.MapGet("/files", (long space, string? path, string? share, HttpContext c, Files f, Spaces sp, Db db, Auth auth) =>
        {
            var s = Can(c, space, ref path, share, false, sp, db, auth); var w = c.Who(); var p = share is null ? sp.Access(w, s) : new Perm(true, false, false);
            return new { space = new { s.Id, s.Name, s.Kind }, path, w = p.W, d = p.D, items = f.List(s, path!, share is null ? w.User.Id : null) };
        });
        g.MapGet("/files/info", (long space, string? path, string? share, HttpContext c, Files f, Spaces sp, Db db, Auth auth) =>
        {
            var s = Can(c, space, ref path, share, false, sp, db, auth); var e = f.Info(s, path!); var w = c.Who();
            var x = db.Query("SELECT f.added_at, u.name FROM files f LEFT JOIN users u ON u.id=f.added_by WHERE space_id=$space AND path=$path", new { space, path }, r => (at: r.Long("added_at"), by: r.StrN("name"))).FirstOrDefault();
            var sum = e.Dir ? db.Query("SELECT COALESCE(SUM(size),0) s, COALESCE(SUM(1-is_dir),0) n, COALESCE(SUM(is_dir),0) d FROM files WHERE space_id=$space AND ($path='' OR (path>$path||'/' AND path<$path||'0'))", new { space, path }, r => new { size = r.Long("s"), files = r.Long("n"), dirs = r.Long("d") })[0] : null;
            return new { item = e with { Fav = db.Scalar<long>("SELECT COUNT(*) FROM favorites WHERE user_id=$Id AND space_id=$space AND path=$path", new { w.User.Id, space, path }) > 0 }, spaceName = s.Name, addedAt = x.at, addedBy = x.by, sum,
                shares = share is null ? db.Scalar<long>("SELECT COUNT(*) FROM shares WHERE space_id=$space AND path=$path AND revoked=0 AND (expires_at IS NULL OR expires_at>$Now)", new { space, path, Now }) : 0 };
        });

        g.MapPost("/files/mkdir", (PathReq q, HttpContext c, Files f) => f.Mkdir(c.Who(), q.Space, q.Path ?? "", q.Name ?? ""));
        g.MapPost("/files/rename", (PathReq q, HttpContext c, Files f) => f.Rename(c.Who(), q.Space, q.Path ?? "", q.Name ?? ""));
        g.MapPost("/files/move", async (ItemsReq q, HttpContext c, Files f) => new { items = await f.Move(c.Who(), q.Items, q.ToSpace, q.ToPath ?? "", q.Conflict ?? "ask") });
        g.MapPost("/files/copy", (ItemsReq q, HttpContext c, Files f) => new { job = f.Copy(c.Who(), q.Items, q.ToSpace, q.ToPath ?? "", q.Conflict ?? "ask").Id });
        g.MapPost("/files/delete", async (ItemsReq q, HttpContext c, Files f) => new { n = await f.Delete(c.Who(), q.Items) });

        // 글 파일 새로 만들기 · 고치기 (1MB까지)
        g.MapPost("/files/text", async (PathReq q, HttpContext c, Files f, Spaces sp, Storage st, ActivityLog act) =>
        {
            var w = c.Who(); var s = sp.Require(w, q.Space, Need.Write); var bytes = Encoding.UTF8.GetBytes(q.Content ?? "");
            if (bytes.Length > 1 << 20) throw HcException.Bad("글 파일은 1MB까지 저장할 수 있어요.");
            string dir, name; var isNew = q.Name != null;
            if (isNew) { dir = SafePath.Rel(q.Path); name = SafePath.NewName(q.Name); if (Path.GetExtension(name) == "") name += ".txt"; }
            else { var r = SafePath.Rel(q.Path); if (r == "") throw HcException.NotFound(); f.Info(s, r); dir = SafePath.Parent(r); name = SafePath.Name(r); }
            if (FileKinds.InlineMime(name) != "text/plain") throw HcException.Bad("글 파일(txt · md · csv 등)만 여기서 고칠 수 있어요.");
            st.EnsureSpace(bytes.Length); f.CheckQuota(s, bytes.Length);
            var tmp = Path.Combine(st.Dir("Temp"), "txt-" + Guid.NewGuid().ToString("N"));
            await File.WriteAllBytesAsync(tmp, bytes);
            try { var rel = await f.Place(w, s, dir, name, tmp, isNew ? "ask" : "overwrite", q.ExpectMtime); act.Add(w, isNew ? "upload" : "edit", s.Id, rel); return f.Info(s, rel!); }
            finally { if (File.Exists(tmp)) File.Delete(tmp); }
        });
        g.MapGet("/files/text", async (long space, string? path, string? share, HttpContext c, Files f, Spaces sp, Db db, Auth auth) =>
        {
            var s = Can(c, space, ref path, share, false, sp, db, auth);
            await using var fs = SafePath.OpenChecked(sp.RootAbs(s), sp.Abs(s, path!), FileMode.Open, FileAccess.Read, FileShare.ReadWrite);
            if (FileKinds.InlineMime(fs.Name) != "text/plain") throw HcException.Bad("글 파일이 아니에요.");
            var buf = new byte[Math.Min(fs.Length, 1 << 20)]; var n = await fs.ReadAtLeastAsync(buf, buf.Length, false);
            return new { text = Decode(buf.AsSpan(0, n), out var enc), enc, cut = fs.Length > n, mtime = f.Info(s, path!).Mtime };
        });

        // ── 보기 · 받기 ──
        g.MapGet("/files/view", (long space, string? path, string? share, HttpContext c, Spaces sp, Db db, Auth auth, Transfers tr) =>
        {
            var s = Can(c, space, ref path, share, false, sp, db, auth); var name = SafePath.Name(path!);
            var mime = FileKinds.InlineMime(name) ?? throw new HcException(415, "no_preview", "미리 볼 수 없는 파일이에요. 내려받아서 열어 주세요.");
            var fs = SafePath.OpenChecked(sp.RootAbs(s), sp.Abs(s, path!), FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
            if (share is null) Recent(db, c.Who(), s.Id, path!);
            return Send(c, fs, name, mime == "text/plain" ? "text/plain; charset=utf-8" : mime, true, new MeterStream(fs, tr, null, null));
        });
        g.MapGet("/files/download", async (long space, string? path, string? share, HttpContext c, Spaces sp, Db db, Auth auth, Transfers tr, ActivityLog act) =>
        {
            var s = Can(c, space, ref path, share, true, sp, db, auth); var name = SafePath.Name(path!); var w = c.Who();
            var abs = sp.Abs(s, path!); if (Directory.Exists(abs)) throw HcException.Bad("폴더는 ZIP으로 받아 주세요.");
            var slot = await tr.Slot(c.RequestAborted);
            FileStream fs;
            try { fs = SafePath.OpenChecked(sp.RootAbs(s), abs, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete, FileOptions.Asynchronous | FileOptions.SequentialScan); } catch { slot.Dispose(); throw; }
            if (!c.Request.Headers.ContainsKey("Range")) { act.Add(w, "download", s.Id, path, share is null ? null : "공유 링크"); if (share is null) Recent(db, w, s.Id, path!); }
            return Send(c, fs, name, "application/octet-stream", false, new MeterStream(fs, tr, tr.Begin("down", name, w.User, fs.Length), slot));
        });
        g.MapGet("/files/thumb", async (long space, string? path, int? size, string? share, HttpContext c, Spaces sp, Db db, Auth auth, Thumbs th) =>
        {
            var s = Can(c, space, ref path, share, false, sp, db, auth); if (!FileKinds.CanThumb(path!)) throw HcException.NotFound();
            var f = await th.Get(sp.RootAbs(s), sp.Abs(s, path!), size ?? 320, c.RequestAborted) ?? throw new HcException(415, "no_thumb", "작은 그림을 만들 수 없어요.");
            c.Response.Headers.CacheControl = "private, max-age=86400";
            return Results.File(f, "image/webp");
        });
        g.MapPost("/files/zip", (ZipReq q, HttpContext c, Spaces sp, Db db, Auth auth, Files f) =>
        {
            var w = c.Who(); if (q.Items is not { Count: > 0 and <= 5000 }) throw HcException.Bad("고른 것이 없어요.");
            var l = new List<(Space, string)>();
            foreach (var i in q.Items) { var p = i.Path; var s = Can(c, i.Space, ref p, q.Share, true, sp, db, auth); f.Info(s, p!); l.Add((s, p!)); }
            foreach (var x in Zips.Where(x => x.Value.Until < DateTimeOffset.UtcNow)) Zips.TryRemove(x.Key, out _);
            var id = Auth.NewSecret(18); var one = l.Count == 1 ? l[0].Item2 == "" ? l[0].Item1.Name : SafePath.Name(l[0].Item2) : $"HerbCloud_{DateTime.Now:yyMMdd_HHmm}";
            Zips[id] = new(w.User.Id, l, one + ".zip", DateTimeOffset.UtcNow.AddMinutes(10));
            return new { id };
        });
        g.MapGet("/files/zip/{id}", async (string id, HttpContext c, Spaces sp, Transfers tr, ActivityLog act) =>
        {
            var w = c.Who(); if (!Zips.TryGetValue(id, out var t) || t.User != w.User.Id || t.Until < DateTimeOffset.UtcNow) throw HcException.NotFound("받기 시간이 지났어요. 다시 눌러 주세요.");
            using var slot = await tr.Slot(c.RequestAborted); var tf = tr.Begin("down", t.Name, w.User, 0);
            try
            {
                // 압축 끝맺음 몇 글자를 바로 쓰는 부분이 있어서 이 요청만 허락해요 (내용은 계속 조금씩 보내요)
                c.Features.Get<Microsoft.AspNetCore.Http.Features.IHttpBodyControlFeature>()!.AllowSynchronousIO = true;
                c.Response.ContentType = "application/zip"; c.Response.Headers.ContentDisposition = Disp("attachment", t.Name);
                await using var z = await ZipArchive.CreateAsync(c.Response.Body, ZipArchiveMode.Create, true, Encoding.UTF8, c.RequestAborted);
                var used = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                foreach (var (s, rel) in t.Items)
                {
                    var n = rel == "" ? s.Name : SafePath.Name(rel); var b = n;
                    for (var i = 2; !used.Add(n); i++) n = Path.GetFileNameWithoutExtension(b) + $" ({i})" + Path.GetExtension(b);
                    await Zip(z, sp.RootAbs(s), sp.Abs(s, rel), n, tr, tf, c.RequestAborted);
                }
                act.Add(w, "download", t.Items[0].s.Id, t.Items[0].rel, $"ZIP · {t.Items.Count}개");
            }
            finally { tr.End(tf); }
        });

        // ── 나눠 올리기 ──
        g.MapPost("/uploads", async (UploadStart q, HttpContext c, Uploads up) => { var (id, offset) = await up.Start(c.Who(), q); return new { id, offset, chunk = Uploads.Chunk }; });
        g.MapGet("/uploads", (HttpContext c, Uploads up) => up.Mine(c.Who()).Select(x => new { x.u.Id, x.u.Space, x.u.Dir, x.u.Name, x.u.Size, x.u.Mtime, x.offset, at = x.u.CreatedAt }));
        g.MapGet("/uploads/{id}", (string id, HttpContext c, Uploads up) => { var u = up.Get(c.Who(), id); return new { u.Id, u.Size, offset = up.Offset(id), chunk = Uploads.Chunk }; });
        g.MapPut("/uploads/{id}", async (string id, long offset, HttpContext c, Uploads up) => new { offset = await up.Append(c.Who(), id, offset, c.Request.Body, c.RequestAborted) }).WithMetadata(new Microsoft.AspNetCore.Mvc.RequestSizeLimitAttribute(Uploads.Chunk + 4096));
        g.MapPost("/uploads/{id}/finish", async (string id, FinishReq? q, HttpContext c, Uploads up) => { var rel = await up.Finish(c.Who(), id, q?.Conflict); return new { path = rel, skipped = rel is null }; });
        g.MapDelete("/uploads/{id}", async (string id, HttpContext c, Uploads up) => { await up.Cancel(c.Who(), id); return new { ok = true }; });

        // ── 찾기 · 모아 보기 ──
        g.MapGet("/search", (string? q, string? kind, long? space, HttpContext c, Db db, Spaces sp) =>
        {
            var n = Hangul.Norm(q ?? ""); if (n.Length == 0) return [];
            var cho = Hangul.IsCho(n); var ids = sp.VisibleIds(c.Who());
            return Rows(db, $"""
                SELECT f.*, 0 fav FROM files f WHERE space_id IN {ids} AND ($space IS NULL OR space_id=$space) AND ($kind IS NULL OR kind=$kind)
                AND ({(cho ? "cho LIKE $a ESCAPE '\\'" : "jamo LIKE $a ESCAPE '\\'")})
                ORDER BY CASE WHEN norm=$n THEN 0 WHEN norm LIKE $h ESCAPE '\' THEN 1 WHEN jamo LIKE $j ESCAPE '\' OR cho LIKE $j ESCAPE '\' THEN 2 ELSE 3 END, is_dir DESC, mtime DESC LIMIT 300
                """, new { space, kind = kind is null or "" ? null : kind, n, a = Hangul.Like(cho ? n : Hangul.Jamo(n)), h = Hangul.Like(n)[1..], j = Hangul.Like(cho ? n : Hangul.Jamo(n))[1..] });
        });
        g.MapGet("/recent", (string? by, int? n, HttpContext c, Db db, Spaces sp) =>
        {
            var w = c.Who(); var ids = sp.VisibleIds(w); var lim = Math.Clamp(n ?? 100, 1, 300);
            return by == "opened"
                ? Rows(db, $"SELECT f.*, 0 fav FROM recents r JOIN files f ON f.space_id=r.space_id AND f.path=r.path WHERE r.user_id=$Id AND f.space_id IN {ids} ORDER BY r.at DESC LIMIT $lim", new { w.User.Id, lim })
                : Rows(db, $"SELECT f.*, 0 fav FROM files f WHERE is_dir=0 AND space_id IN {ids} ORDER BY {(by == "modified" ? "mtime" : "added_at")} DESC LIMIT $lim", new { lim });
        });
        g.MapGet("/media", (string kind, int? skip, int? n, HttpContext c, Db db, Spaces sp) =>
        {
            if (kind is not ("photo" or "video" or "audio" or "doc")) throw HcException.Bad("종류가 이상해요.");
            var ids = sp.VisibleIds(c.Who());
            return new { total = db.Scalar<long>($"SELECT COUNT(*) FROM files WHERE kind=$kind AND space_id IN {ids}", new { kind }), items = Rows(db, $"SELECT f.*, 0 fav FROM files f WHERE kind=$kind AND space_id IN {ids} ORDER BY mtime DESC, path LIMIT $n OFFSET $skip", new { kind, n = Math.Clamp(n ?? 200, 1, 500), skip = Math.Max(0, skip ?? 0) }) };
        });
        g.MapGet("/favorites", (HttpContext c, Db db, Spaces sp) => { var w = c.Who(); return Rows(db, $"SELECT f.*, 1 fav FROM favorites v JOIN files f ON f.space_id=v.space_id AND f.path=v.path WHERE v.user_id=$Id AND f.space_id IN {sp.VisibleIds(w)} ORDER BY f.is_dir DESC, v.at DESC", new { w.User.Id }); });
        g.MapPost("/favorites", (PathReq q, HttpContext c, Db db, Spaces sp, Files f) =>
        {
            var w = c.Who(); if (w.Token != null) throw HcException.Forbidden(); var s = sp.Require(w, q.Space, Need.Read); var path = SafePath.Rel(q.Path); if (path == "") throw HcException.Bad("맨 위 폴더는 즐겨찾기에 넣을 수 없어요.");
            if (q.On == false) db.Exec("DELETE FROM favorites WHERE user_id=$Id AND space_id=$Space AND path=$path", new { w.User.Id, q.Space, path });
            else { f.Info(s, path); db.Exec("INSERT OR REPLACE INTO favorites VALUES($Id,$Space,$path,$Now)", new { w.User.Id, q.Space, path, Now }); }
            return new { ok = true };
        });

        // ── 내용이 똑같은 파일 찾기 ──
        g.MapPost("/duplicates", (HttpContext c, Db db, Spaces sp, Jobs jobs) =>
        {
            var w = c.Who(); var vis = sp.Visible(w).ToDictionary(x => x.s.Id, x => x.s); var ids = sp.VisibleIds(w);
            if (jobs.All.FirstOrDefault(x => x.Kind == "dup" && x.State == "run" && x.UserId == w.User.Id) is { } run) return new { job = run.Id };
            return new { job = jobs.Start(w, "dup", "똑같은 파일 찾기", async (j, ct) =>
            {
                var l = Rows(db, $"SELECT f.*, 0 fav FROM files f WHERE is_dir=0 AND size>0 AND space_id IN {ids} AND size IN (SELECT size FROM files WHERE is_dir=0 AND size>0 AND space_id IN {ids} GROUP BY size HAVING COUNT(*)>1) ORDER BY size DESC LIMIT 20000", null);
                j.Total = l.Count; j.TotalBytes = l.Sum(x => x.Size); var h = new Dictionary<string, List<Entry>>(); var buf = new byte[256 * 1024];
                foreach (var e in l)
                {
                    ct.ThrowIfCancellationRequested(); j.Now = e.Name;
                    try
                    {
                        await using var fs = SafePath.OpenChecked(sp.RootAbs(vis[e.Space]), sp.Abs(vis[e.Space], e.Path), FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete, FileOptions.Asynchronous | FileOptions.SequentialScan);
                        using var sha = System.Security.Cryptography.IncrementalHash.CreateHash(System.Security.Cryptography.HashAlgorithmName.SHA256); int n;
                        while ((n = await fs.ReadAsync(buf, ct)) > 0) { sha.AppendData(buf, 0, n); j.Bytes += n; }
                        var k = e.Size + ":" + Convert.ToHexString(sha.GetHashAndReset()); if (!h.TryGetValue(k, out var g2)) h[k] = g2 = []; g2.Add(e);
                    }
                    catch (Exception x) when (x is IOException or HcException or UnauthorizedAccessException) { }
                    j.Done++;
                }
                j.Result = h.Values.Where(x => x.Count > 1).OrderByDescending(x => x[0].Size * (x.Count - 1)).Take(500).ToList();
            }).Id };
        });

        // ── 휴지통 ──
        g.MapGet("/trash", (HttpContext c, Db db, Spaces sp) =>
        {
            var w = c.Who(); var vis = sp.Visible(w).Where(x => x.p.W || x.p.D).ToDictionary(x => x.s.Id);
            return db.Query($"SELECT t.*, u.name uname FROM trash t LEFT JOIN users u ON u.id=t.user_id WHERE t.space_id IN ({string.Join(',', vis.Keys.DefaultIfEmpty(-1))}) ORDER BY t.at DESC LIMIT 2000", null,
                r => new { id = r.Str("id"), space = r.Long("space_id"), spaceName = vis[r.Long("space_id")].s.Name, path = r.Str("path"), name = r.Str("name"), dir = r.Bool("is_dir"), size = r.Long("size"), count = r.Long("count"), by = r.StrN("uname"), at = r.Long("at"), reason = r.StrN("reason"), kind = r.Bool("is_dir") ? "dir" : FileKinds.Kind(r.Str("name")), ext = r.Bool("is_dir") ? "" : FileKinds.Ext(r.Str("name")), d = vis[r.Long("space_id")].p.D });
        });
        g.MapPost("/trash/restore", async (IdsReq q, HttpContext c, Files f) => { var l = new List<ItemRef>(); foreach (var id in q.Ids ?? []) l.Add(await f.Restore(c.Who(), id, q.Conflict ?? "rename")); return new { items = l }; });
        g.MapPost("/trash/purge", (IdsReq q, HttpContext c, Files f, Db db, Spaces sp) =>
        {
            var w = c.Who(); if (w.Token != null) throw HcException.Forbidden("연동 열쇠로는 완전히 지울 수 없어요."); var ids = q.All == true ? db.Query($"SELECT id FROM trash WHERE space_id IN ({string.Join(',', sp.Visible(w).Where(x => x.p.D).Select(x => x.s.Id).DefaultIfEmpty(-1))})", null, r => r.Str("id")) : q.Ids ?? [];
            foreach (var id in ids) f.Purge(w, id);
            return new { n = ids.Count };
        });

        // ── 공유 링크 (로그인한 우리 사용자끼리만) ──
        g.MapGet("/shares", (HttpContext c, Db db, Auth auth) =>
        {
            var w = c.Who(); var names = auth.All().ToDictionary(x => x.Id, x => x.Name);
            var l = db.Query("SELECT * FROM shares WHERE revoked=0 AND (expires_at IS NULL OR expires_at>$Now) ORDER BY created_at DESC LIMIT 1000", new { Now }, r => new { id = r.Long("id"), token = r.Str("token"), name = r.Str("name"), dir = r.Bool("is_dir"), space = r.Long("space_id"), path = r.Str("path"), by = r.Long("user_id"), byName = names.GetValueOrDefault(r.Long("user_id")), at = r.Long("created_at"), expires = r.LongN("expires_at"), download = r.Bool("can_download"), opens = r.Long("opens"), to = r.StrN("audience")?.Split(',').Select(x => names.GetValueOrDefault(long.Parse(x)) ?? "?").ToList(), aud = r.StrN("audience") });
            return new { mine = l.Where(x => x.by == w.User.Id), got = l.Where(x => x.by != w.User.Id && x.aud != null && x.aud.Split(',').Contains(w.User.Id.ToString())).Select(x => new { x.token, x.name, x.dir, x.byName, x.at, x.expires, x.download }) };
        });
        g.MapPost("/shares", (ShareReq q, HttpContext c, Db db, Spaces sp, Files f, Auth auth, ActivityLog act) =>
        {
            var w = c.Who(); if (w.Token != null) throw HcException.Forbidden(); var s = sp.Require(w, q.Space, Need.Read); var path = SafePath.Rel(q.Path); if (path == "") throw HcException.Bad("맨 위 폴더는 공유 링크 대신 권한으로 나눠 주세요.");
            var e = f.Info(s, path); var token = Auth.NewSecret(18); var known = auth.All().Where(x => !x.Disabled).Select(x => x.Id).ToHashSet();
            if (q.Audience is { } au && au.Any(x => !known.Contains(x))) throw HcException.Bad("없는 사용자가 들어 있어요.");
            db.Exec("INSERT INTO shares(token,space_id,path,name,is_dir,user_id,created_at,expires_at,can_download,audience) VALUES($token,$Space,$path,$Name,$Dir,$u,$Now,$exp,$dl,$aud)",
                new { token, q.Space, path, e.Name, e.Dir, u = w.User.Id, Now, exp = q.Days is > 0 ? Now + Math.Min(q.Days.Value, 3650) * 86400000L : (long?)null, dl = q.Download ?? true, aud = q.Audience is { Count: > 0 } ? string.Join(',', q.Audience.Distinct()) : null });
            act.Add(w, "share", s.Id, path);
            return new { token };
        });
        g.MapDelete("/shares/{token}", (string token, HttpContext c, Db db, ActivityLog act) =>
        {
            var w = c.Who(); if (db.Exec("UPDATE shares SET revoked=1 WHERE token=$token AND (user_id=$Id OR $adm)", new { token, w.User.Id, adm = w.User.IsAdmin && w.Token is null }) == 0) throw HcException.NotFound();
            act.Add(w, "share.off"); return new { ok = true };
        });
        g.MapGet("/shares/{token}", (string token, HttpContext c, Db db, Spaces sp, Files f, Auth auth) =>
        {
            var s = Share(c.Who(), token, sp, db, auth); db.Exec("UPDATE shares SET opens=opens+1 WHERE id=$id", new { s.id });
            return new { item = f.Info(sp.Find(s.space)!, s.path), download = s.dl, by = auth.Find(s.by)?.Name, expires = s.exp };
        });
    }

    static List<Entry> Rows(Db db, string sql, object? a) => db.Query(sql, a, r => new Entry(r.Long("space_id"), r.Str("path"), r.Str("name"), r.Bool("is_dir"), r.Long("size"), r.Long("mtime"), r.Str("ext"), r.Str("kind"), r.Bool("fav")));

    static void Recent(Db db, Who w, long space, string path)
    {
        if (w.Token != null) return;
        db.Exec("INSERT OR REPLACE INTO recents VALUES($Id,$space,$path,$Now); DELETE FROM recents WHERE user_id=$Id AND at<(SELECT COALESCE(MIN(at),0) FROM (SELECT at FROM recents WHERE user_id=$Id ORDER BY at DESC LIMIT 200))", new { w.User.Id, space, path, Now });
    }

    static async Task Zip(ZipArchive z, string root, string abs, string name, Transfers tr, Transfer t, CancellationToken ct)
    {
        if (Directory.Exists(abs))
        {
            var l = Indexer.Entries(abs).ToList();
            if (l.Count == 0) z.CreateEntry(name + "/");
            foreach (var e in l) await Zip(z, root, e.FullName, name + "/" + e.Name, tr, t, ct);
            return;
        }
        if (!File.Exists(abs)) return;
        var kind = FileKinds.Kind(abs);
        var en = z.CreateEntry(name, kind is "photo" or "video" or "audio" or "zip" ? CompressionLevel.NoCompression : CompressionLevel.Fastest);
        var m = File.GetLastWriteTime(abs); if (m.Year is >= 1980 and < 2107) en.LastWriteTime = m;
        await using var o = await en.OpenAsync(ct);
        await using var i = new MeterStream(SafePath.OpenChecked(root, abs, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete, FileOptions.Asynchronous | FileOptions.SequentialScan), tr, null, null);
        var buf = new byte[128 * 1024]; int n;
        while ((n = await i.ReadAsync(buf, ct)) > 0) { await o.WriteAsync(buf.AsMemory(0, n), ct); t.Add(n); }
    }

    /// <summary>글자 읽기: UTF-8이 아니면 예전 한글(CP949)로 봐요.</summary>
    static string Decode(ReadOnlySpan<byte> b, out string enc)
    {
        if (b.Length >= 3 && b[0] == 0xEF && b[1] == 0xBB && b[2] == 0xBF) { enc = "utf-8"; return Encoding.UTF8.GetString(b[3..]); }
        if (b.Length >= 2 && b[0] == 0xFF && b[1] == 0xFE) { enc = "utf-16"; return Encoding.Unicode.GetString(b[2..]); }
        for (var cut = 0; cut < 4 && cut <= b.Length; cut++) // 1MB에서 글자 중간이 잘렸을 수 있어요
            try { enc = "utf-8"; return new UTF8Encoding(false, true).GetString(b[..^cut]); } catch (DecoderFallbackException) { if (b.Length < 1 << 20) break; }
        enc = "cp949"; return Encoding.GetEncoding(949).GetString(b);
    }
}
