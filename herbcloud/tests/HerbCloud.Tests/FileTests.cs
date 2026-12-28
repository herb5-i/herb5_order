using System.IO.Compression;
using System.Net;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using Xunit;

namespace HerbCloud.Tests;

public class FileTests
{
    static byte[] Rand(int n) => RandomNumberGenerator.GetBytes(n);
    static readonly byte[] Hi = "안녕"u8.ToArray();

    [Fact]
    public async Task 올리고_받으면_똑같아요()
    {
        using var b = new Box(); var c = await b.Setup(); var d = Rand(20_000_123);
        Assert.Equal("발주서 12월.xlsx", await c.Up(1, "", "발주서 12월.xlsx", d)); Assert.Equal(d, await c.Down(1, "발주서 12월.xlsx"));
        Assert.Equal(d, File.ReadAllBytes(Path.Combine(b.Data, "Private", "boss", "발주서 12월.xlsx"))); // HDD에 보통 파일로 있어요
        Assert.Empty(Directory.GetFiles(Path.Combine(b.Data, "Temp")));
        var i = await c.Get("files/info?space=1&path=" + Client.Q("발주서 12월.xlsx")); Assert.Equal(1700000000000, i.GetProperty("item").GetProperty("mtime").GetInt64());
        await c.Up(1, "", "빈 파일.txt", []); Assert.Empty(await c.Down(1, "빈 파일.txt"));
    }

    [Fact]
    public async Task 끊겨도_이어서_올려요()
    {
        using var b = new Box(); var c = await b.Setup(); var d = Rand(3_000_000);
        var id = (await c.Post("uploads", new { space = 1, dir = "", name = "a.bin", size = d.Length })).GetProperty("id").GetString();
        await c.Ok(HttpMethod.Put, $"uploads/{id}?offset=0", new ByteArrayContent(d, 0, 1_000_000)); Assert.DoesNotContain("a.bin", await c.Names(1)); // 반쪽은 안 보여요
        await c.Fail(409, HttpMethod.Post, $"uploads/{id}/finish", new { });
        b.Restart(); // 전원이 나갔다 켜졌어요
        var o = (await c.Get($"uploads/{id}")).GetProperty("offset").GetInt32(); Assert.Equal(1_000_000, o);
        await c.Fail(409, HttpMethod.Put, $"uploads/{id}?offset=5", new ByteArrayContent(d, 5, 10));
        await c.Fail(400, HttpMethod.Put, $"uploads/{id}?offset={o}", new ByteArrayContent(new byte[3_000_000]));
        o = (await c.Get($"uploads/{id}")).GetProperty("offset").GetInt32(); await c.Ok(HttpMethod.Delete, $"uploads/{id}"); await c.Fail(404, HttpMethod.Get, $"uploads/{id}");
        id = (await c.Post("uploads", new { space = 1, dir = "", name = "a.bin", size = d.Length })).GetProperty("id").GetString();
        await c.Ok(HttpMethod.Put, $"uploads/{id}?offset=0", new ByteArrayContent(d, 0, 1_500_000)); await c.Ok(HttpMethod.Put, $"uploads/{id}?offset=1500000", new ByteArrayContent(d, 1_500_000, 1_500_000)); await c.Post($"uploads/{id}/finish"); Assert.Equal(d, await c.Down(1, "a.bin"));
    }

    [Fact]
    public async Task 같은_이름이면_묻고_덮어쓰면_휴지통에_남아요()
    {
        using var b = new Box(); var c = await b.Setup(); await c.Up(1, "", "a.txt", Hi);
        await c.Fail(409, HttpMethod.Post, "uploads", new { space = 1, dir = "", name = "A.txt".ToLower(), size = 2 });
        Assert.Equal("a (2).txt", await c.Up(1, "", "a.txt", Hi, "rename")); Assert.Null(await c.Up(1, "", "a.txt", "새것"u8.ToArray(), "skip")); Assert.Equal(Hi, await c.Down(1, "a.txt"));
        await c.Up(1, "", "a.txt", "새것"u8.ToArray(), "overwrite"); Assert.Equal("새것"u8.ToArray(), await c.Down(1, "a.txt"));
        var t = await c.Get("trash"); Assert.Equal(1, t.GetArrayLength()); await c.Post("trash/restore", new { ids = new[] { t[0].GetProperty("id").GetString() } }); Assert.Equal(3, (await c.Names(1)).Count);
    }

    [Fact]
    public async Task 폴더_이름바꾸기_옮기기_복사_지우기_되살리기()
    {
        using var b = new Box(); var c = await b.Setup(); await c.Post("files/mkdir", new { space = 1, path = "", name = "거래처" }); await c.Up(1, "거래처", "a.pdf", Hi, relDir: "봄/3월");
        Assert.Equal(["a.pdf"], await c.Names(1, "거래처/봄/3월")); await c.Post("files/rename", new { space = 1, path = "거래처", name = "거래처 모음" });
        await c.Post("favorites", new { space = 1, path = "거래처 모음/봄/3월/a.pdf" }); await c.Post("files/move", new { items = new[] { new { space = 1, path = "거래처 모음/봄" } }, toSpace = 2, toPath = "" });
        Assert.Contains("봄", await c.Names(2)); var fav = await c.Get("favorites"); Assert.Equal("봄/3월/a.pdf", fav[0].GetProperty("path").GetString()); Assert.Equal(2, fav[0].GetProperty("space").GetInt64());
        await c.Fail(400, HttpMethod.Post, "files/move", new { items = new[] { new { space = 2, path = "봄" } }, toSpace = 2, toPath = "봄/3월" });
        await c.JobOk(await c.Post("files/copy", new { items = new[] { new { space = 2, path = "봄" } }, toSpace = 1, toPath = "" })); Assert.Equal(Hi, await c.Down(1, "봄/3월/a.pdf"));
        await c.Post("files/delete", new { items = new[] { new { space = 1, path = "봄" } } }); Assert.DoesNotContain("봄", await c.Names(1)); var t = await c.Get("trash"); Assert.True(t[0].GetProperty("dir").GetBoolean());
        await c.Post("trash/restore", new { ids = new[] { t[0].GetProperty("id").GetString() } }); Assert.Equal(Hi, await c.Down(1, "봄/3월/a.pdf"));
        await c.Post("files/delete", new { items = new[] { new { space = 1, path = "봄" } } }); await c.Post("trash/purge", new { all = true }); Assert.Equal(0, (await c.Get("trash")).GetArrayLength()); Assert.Empty(Directory.GetDirectories(Path.Combine(b.Data, "Trash")));
    }

    [Fact]
    public async Task 이상한_이름과_경로는_막아요()
    {
        using var b = new Box(); var c = await b.Setup(); File.WriteAllText(Path.Combine(b.Dir, "secret.txt"), "비밀");
        foreach (var p in new[] { "../boss2", "..\\x", "a/../../Config/storage.json", "/etc/passwd", "C:\\Windows\\win.ini", "\\\\server\\x", "a\0b", "..", "Private/../..", "x:y" }) { var (code, _) = await c.Do(HttpMethod.Get, "files/download?space=1&path=" + Client.Q(p)); Assert.True(code is 400 or 404, p + " → " + code); }
        foreach (var n in new[] { "..", ".", "a/b", "a\\b", "CON", "nul.txt", "a:b", "a?.txt", "a*", "", " ", "x\u0001y", "COM1", "끝점.", "a<b", new string('가', 300) }) await c.Fail(400, HttpMethod.Post, "files/mkdir", new { space = 1, path = "", name = n });
        await c.Fail(400, HttpMethod.Post, "uploads", new { space = 1, dir = "", name = "a.txt", size = -5 }); await c.Fail(400, HttpMethod.Post, "uploads", new { space = 1, dir = "", name = "a.txt", size = 5, relDir = "../../x" });
        // 바로 가기 폴더(심볼릭 링크 · 정션)로 바깥을 보는 것
        try { Directory.CreateSymbolicLink(Path.Combine(b.Data, "Private", "boss", "link"), b.Dir); File.CreateSymbolicLink(Path.Combine(b.Data, "Private", "boss", "s.txt"), Path.Combine(b.Dir, "secret.txt")); } catch (IOException) { return; }
        foreach (var u in new[] { "files/download?space=1&path=link/secret.txt", "files/download?space=1&path=s.txt", "files?space=1&path=link", "files/view?space=1&path=s.txt" }) { var (code, body) = await c.Do(HttpMethod.Get, u); Assert.True(code is 400 or 403 or 404, u + code); Assert.DoesNotContain("비밀", body.ToString()); }
        Assert.DoesNotContain("link", await c.Names(1)); await c.Fail(403, HttpMethod.Post, "files/mkdir", new { space = 1, path = "link", name = "x" }); Assert.False(Directory.Exists(Path.Combine(b.Dir, "x")));
    }

    [Fact]
    public async Task 미리보기와_이어_받기()
    {
        using var b = new Box(); var c = await b.Setup(); var d = Rand(500_000); await c.Up(1, "", "v.mp4", d); await c.Up(1, "", "x.html", "<script>1</script>"u8.ToArray()); await c.Up(1, "", "x.svg", "<svg/>"u8.ToArray());
        var r = new HttpRequestMessage(HttpMethod.Get, "files/view?space=1&path=v.mp4"); r.Headers.Range = new RangeHeaderValue(1000, 1999); var x = await c.H.SendAsync(r); Assert.Equal(HttpStatusCode.PartialContent, x.StatusCode); Assert.Equal(d[1000..2000], await x.Content.ReadAsByteArrayAsync()); Assert.Equal("video/mp4", x.Content.Headers.ContentType!.MediaType);
        await c.Fail(415, HttpMethod.Get, "files/view?space=1&path=x.html"); await c.Fail(415, HttpMethod.Get, "files/view?space=1&path=x.svg"); // 웹페이지 코드는 절대 안 열어요
        x = await c.H.GetAsync("files/download?space=1&path=x.html"); Assert.Equal("attachment", x.Content.Headers.ContentDisposition!.DispositionType); Assert.Equal("application/octet-stream", x.Content.Headers.ContentType!.MediaType); Assert.Contains("nosniff", x.Headers.GetValues("X-Content-Type-Options"));
        await c.Up(1, "", "옛글.txt", CodePagesEncodingProvider.Instance.GetEncoding(949)!.GetBytes("로즈마리 100g")); Assert.Equal("로즈마리 100g", (await c.Get("files/text?space=1&path=" + Client.Q("옛글.txt"))).GetProperty("text").GetString());
        var e = await c.Post("files/text", new { space = 1, path = "", name = "메모", content = "첫 줄" }); var m = e.GetProperty("mtime").GetInt64(); await c.Post("files/text", new { space = 1, path = "메모.txt", content = "둘째", expectMtime = m });
        await Task.Delay(20); await c.Fail(409, HttpMethod.Post, "files/text", new { space = 1, path = "메모.txt", content = "셋째", expectMtime = m }); // 다른 사람이 먼저 고쳤을 때
    }

    [Fact]
    public async Task 작은_사진_만들기()
    {
        using var b = new Box(); var c = await b.Setup(); using var bmp = new SkiaSharp.SKBitmap(2000, 1000); bmp.Erase(SkiaSharp.SKColors.Green); using var im = SkiaSharp.SKImage.FromBitmap(bmp); await c.Up(1, "", "p.jpg", im.Encode(SkiaSharp.SKEncodedImageFormat.Jpeg, 90).ToArray());
        var r = await c.H.GetAsync("files/thumb?space=1&path=p.jpg&size=320"); Assert.Equal("image/webp", r.Content.Headers.ContentType!.MediaType); using var t = SkiaSharp.SKBitmap.Decode(await r.Content.ReadAsByteArrayAsync()); Assert.Equal((320, 160), (t.Width, t.Height));
        await c.Up(1, "", "bad.jpg", Rand(5000)); await c.Fail(415, HttpMethod.Get, "files/thumb?space=1&path=bad.jpg");
        var m = await c.Get("media?kind=photo"); Assert.Equal(2, m.GetProperty("total").GetInt32());
    }

    [Fact]
    public async Task 찾기_초성_치는중간_띄어쓰기()
    {
        using var b = new Box(); var c = await b.Setup(); foreach (var n in new[] { "로즈마리 발주서.xlsx", "타임 사진.jpg", "100%할인_표.pdf" }) await c.Up(1, "", n, Hi);
        async Task<int> N(string q) => (await c.Get("search?q=" + Client.Q(q))).GetArrayLength();
        foreach (var q in new[] { "로즈마리", "즈마", "ㄹㅈㅁㄹ", "로즈말", "로즈마리발주", "타이", "탕" is var _ ? "타" : "", "xlsx", "100%", "할인_" }) Assert.Equal(1, await N(q)); Assert.Equal(0, await N("없는것")); Assert.Equal(0, await N("%")  - 1); Assert.Equal(0, await N("' OR 1=1 --"));
    }

    [Fact]
    public async Task ZIP으로_여러개_받기()
    {
        using var b = new Box(); var c = await b.Setup(); await c.Up(1, "", "a.txt", Hi, relDir: "폴더/안쪽"); await c.Up(1, "", "b.txt", Hi); await c.Post("files/mkdir", new { space = 1, path = "폴더", name = "빈 폴더" });
        var id = (await c.Post("files/zip", new { items = new[] { new { space = 1, path = "폴더" }, new { space = 1, path = "b.txt" } } })).GetProperty("id").GetString(); using var z = new ZipArchive(new MemoryStream(await c.H.GetByteArrayAsync("files/zip/" + id)));
        Assert.Equal(["b.txt", "폴더/빈 폴더/", "폴더/안쪽/a.txt"], z.Entries.Select(x => x.FullName).Order(StringComparer.Ordinal)); using var s = z.GetEntry("폴더/안쪽/a.txt")!.Open(); using var ms = new MemoryStream(); s.CopyTo(ms); Assert.Equal(Hi, ms.ToArray());
        var o = await b.User(c, "kim"); await o.Fail(404, HttpMethod.Get, "files/zip/" + id);
    }

    [Fact]
    public async Task 탐색기에서_바꾼_것도_알아채요_똑같은_파일_찾기()
    {
        using var b = new Box(); var c = await b.Setup(); var dir = Path.Combine(b.Data, "Shared", "직원 공용"); File.WriteAllText(Path.Combine(dir, "밖에서 넣음.txt"), "같은 내용"); File.WriteAllText(Path.Combine(dir, "사본.txt"), "같은 내용"); await c.Post("admin/reindex");
        for (var i = 0; i < 60 && (await c.Get("search?q=" + Client.Q("밖에서"))).GetArrayLength() == 0; i++) await Task.Delay(100); Assert.Equal(1, (await c.Get("search?q=" + Client.Q("밖에서"))).GetArrayLength());
        var j = await c.JobOk(await c.Post("duplicates")); Assert.Equal(2, j.GetProperty("result")[0].GetArrayLength());
        File.Delete(Path.Combine(dir, "사본.txt")); for (var i = 0; i < 60 && (await c.Get("search?q=" + Client.Q("사본"))).GetArrayLength() == 1; i++) await Task.Delay(100); Assert.Equal(0, (await c.Get("search?q=" + Client.Q("사본"))).GetArrayLength());
    }

    [Fact]
    public async Task 용량_제한과_동시_올리기()
    {
        using var b = new Box(); var c = await b.Setup(); await c.Post("users", new { login = "kim", name = "김", role = "staff", password = Box.Pw, mustChange = false, quotaGb = 1 }); var k = b.New(); await k.Login("kim");
        var mine = (await k.Get("spaces"))[0].GetProperty("id").GetInt64(); await k.Fail(507, HttpMethod.Post, "uploads", new { space = mine, dir = "", name = "큰것.bin", size = 2L << 30 }); await k.Fail(507, HttpMethod.Post, "uploads", new { space = 2, dir = "", name = "너무큰것.bin", size = 1L << 50 });
        var r = await Task.WhenAll(Enumerable.Range(0, 12).Select(i => k.Up(2, "", "같은이름.txt", Encoding.UTF8.GetBytes("n" + i), "rename"))); Assert.Equal(12, r.Distinct().Count()); Assert.Equal(12, (await k.Names(2)).Count);
    }
}
