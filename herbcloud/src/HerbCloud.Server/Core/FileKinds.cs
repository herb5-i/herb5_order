namespace HerbCloud.Server.Core;

public static class FileKinds
{
    static readonly Dictionary<string, (string kind, string mime)> Map = new(StringComparer.OrdinalIgnoreCase)
    {
        [".jpg"]=("photo","image/jpeg"),[".jpeg"]=("photo","image/jpeg"),[".png"]=("photo","image/png"),[".gif"]=("photo","image/gif"),[".webp"]=("photo","image/webp"),[".bmp"]=("photo","image/bmp"),
        [".heic"]=("photo","application/octet-stream"),[".heif"]=("photo","application/octet-stream"),[".tif"]=("photo","application/octet-stream"),[".tiff"]=("photo","application/octet-stream"),[".svg"]=("doc","application/octet-stream"),
        [".mp4"]=("video","video/mp4"),[".m4v"]=("video","video/mp4"),[".webm"]=("video","video/webm"),[".mov"]=("video","video/quicktime"),[".mkv"]=("video","video/x-matroska"),[".avi"]=("video","application/octet-stream"),[".wmv"]=("video","application/octet-stream"),
        [".mp3"]=("audio","audio/mpeg"),[".m4a"]=("audio","audio/mp4"),[".aac"]=("audio","audio/aac"),[".wav"]=("audio","audio/wav"),[".ogg"]=("audio","audio/ogg"),[".flac"]=("audio","audio/flac"),[".wma"]=("audio","application/octet-stream"),
        [".pdf"]=("doc","application/pdf"),[".txt"]=("doc","text/plain"),[".md"]=("doc","text/plain"),[".csv"]=("doc","text/plain"),[".log"]=("doc","text/plain"),[".json"]=("doc","text/plain"),[".xml"]=("doc","text/plain"),[".ini"]=("doc","text/plain"),
        [".doc"]=("doc","application/octet-stream"),[".docx"]=("doc","application/octet-stream"),[".xls"]=("doc","application/octet-stream"),[".xlsx"]=("doc","application/octet-stream"),[".xlsm"]=("doc","application/octet-stream"),[".ppt"]=("doc","application/octet-stream"),[".pptx"]=("doc","application/octet-stream"),
        [".hwp"]=("doc","application/octet-stream"),[".hwpx"]=("doc","application/octet-stream"),[".rtf"]=("doc","application/octet-stream"),
        [".zip"]=("zip","application/octet-stream"),[".7z"]=("zip","application/octet-stream"),[".rar"]=("zip","application/octet-stream"),[".alz"]=("zip","application/octet-stream"),[".egg"]=("zip","application/octet-stream"),
    };
    public static string Kind(string name) => Map.TryGetValue(Path.GetExtension(name), out var x) ? x.kind : "etc";
    public static string Ext(string name) => Path.GetExtension(name).TrimStart('.').ToLowerInvariant();

    /// <summary>브라우저 안에서 바로 보여 줘도 되는 것만. HTML · SVG · 스크립트는 절대 넣지 않아요.</summary>
    public static string? InlineMime(string name) => Map.TryGetValue(Path.GetExtension(name), out var x) && x.mime != "application/octet-stream" ? x.mime : null;
    public static bool CanThumb(string name) => Path.GetExtension(name).ToLowerInvariant() is ".jpg" or ".jpeg" or ".png" or ".gif" or ".webp" or ".bmp";
}
