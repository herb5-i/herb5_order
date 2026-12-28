using System.Security.Cryptography;
using System.Text;
using SkiaSharp;

namespace HerbCloud.Server.Core;

/// <summary>사진 작은 그림. 원본은 건드리지 않고 Thumbnails 폴더에 따로 만들어 둬요.</summary>
public sealed class Thumbs(Storage st, ILogger<Thumbs> log)
{
    static readonly SemaphoreSlim Work = new(2, 2); // 한 번에 두 장씩만 → PC가 버벅이지 않게
    public async Task<string?> Get(string root, string abs, int size, CancellationToken ct)
    {
        size = size <= 320 ? 320 : 1600;
        var fi = new FileInfo(abs);
        if (!fi.Exists) throw HcException.NotFound();
        if (fi.Length > 200L << 20) return null;
        var key = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes($"{Path.GetRelativePath(st.Root, abs)}|{fi.Length}|{fi.LastWriteTimeUtc.Ticks}|{size}")));
        var dst = Path.Combine(st.Dir("Thumbnails"), key[..2], key + ".webp");
        if (File.Exists(dst)) return dst;
        await Work.WaitAsync(ct);
        try
        {
            if (File.Exists(dst)) return dst;
            return await Task.Run(() => Make(root, abs, dst, size), ct);
        }
        finally { Work.Release(); }
    }

    string? Make(string root, string abs, string dst, int size)
    {
        try
        {
            using var fs = SafePath.OpenChecked(root, abs, FileMode.Open, FileAccess.Read, FileShare.ReadWrite, FileOptions.None);
            using var codec = SKCodec.Create(fs);
            if (codec is null) return null;
            var info = codec.Info;
            if ((long)info.Width * info.Height > 150_000_000) return null; // 지나치게 큰 그림(압축 폭탄)은 열지 않아요
            // 디코더는 1/8 단위로만 줄여요 → 바라는 크기보다 작아지지 않는 가장 작은 것
            var dim = Enumerable.Range(1, 8).Select(i => codec.GetScaledDimensions(i / 8f)).FirstOrDefault(d => Math.Max(d.Width, d.Height) >= Math.Min(size, Math.Max(info.Width, info.Height)) && d.Width > 0, new SKSizeI(info.Width, info.Height));
            using var bmp = new SKBitmap(new SKImageInfo(dim.Width, dim.Height, SKColorType.Rgba8888, SKAlphaType.Premul));
            if (codec.GetPixels(bmp.Info, bmp.GetPixels()) is not (SKCodecResult.Success or SKCodecResult.IncompleteInput)) return null;
            var o = codec.EncodedOrigin; var swap = (int)o >= 5;
            float w = bmp.Width, h = bmp.Height; var k = Math.Min(1f, size / Math.Max(w, h));
            int ow = Math.Max(1, (int)Math.Round((swap ? h : w) * k)), oh = Math.Max(1, (int)Math.Round((swap ? w : h) * k));
            using var sf = SKSurface.Create(new SKImageInfo(ow, oh, SKColorType.Rgba8888, SKAlphaType.Premul));
            var c = sf.Canvas; c.Clear(SKColors.Transparent); c.Scale(k);
            // 휴대폰으로 세로로 찍은 사진 바로 세우기
            switch (o)
            {
                case SKEncodedOrigin.TopRight: c.Translate(w, 0); c.Scale(-1, 1); break;
                case SKEncodedOrigin.BottomRight: c.Translate(w, h); c.RotateDegrees(180); break;
                case SKEncodedOrigin.BottomLeft: c.Translate(0, h); c.Scale(1, -1); break;
                case SKEncodedOrigin.LeftTop: c.RotateDegrees(90); c.Scale(1, -1); break;
                case SKEncodedOrigin.RightTop: c.Translate(h, 0); c.RotateDegrees(90); break;
                case SKEncodedOrigin.RightBottom: c.Translate(h, w); c.RotateDegrees(90); c.Scale(-1, 1); break;
                case SKEncodedOrigin.LeftBottom: c.Translate(0, w); c.RotateDegrees(-90); break;
            }
            using var img = SKImage.FromBitmap(bmp);
            using var paint = new SKPaint { IsAntialias = true };
            c.DrawImage(img, new SKRect(0, 0, w, h), new SKSamplingOptions(SKFilterMode.Linear, SKMipmapMode.Linear), paint);
            using var snap = sf.Snapshot(); using var data = snap.Encode(SKEncodedImageFormat.Webp, size <= 320 ? 78 : 85);
            Directory.CreateDirectory(Path.GetDirectoryName(dst)!);
            var tmp = dst + "." + Guid.NewGuid().ToString("N")[..6];
            using (var os = File.Create(tmp)) data.SaveTo(os);
            File.Move(tmp, dst, true);
            return dst;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or ArgumentException) { log.LogDebug("작은 그림을 못 만들었어요: {E}", e.Message); return null; }
    }

    /// <summary>쓰지 않는 작은 그림 정리 (다시 만들 수 있는 것이라 지워도 돼요)</summary>
    public void Sweep()
    {
        foreach (var f in new DirectoryInfo(st.Dir("Thumbnails")).EnumerateFiles("*.webp", SearchOption.AllDirectories))
            if (f.LastWriteTimeUtc < DateTime.UtcNow.AddDays(-120)) try { f.Delete(); } catch (IOException) { }
    }
}
