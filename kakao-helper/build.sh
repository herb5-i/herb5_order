#!/bin/sh
# 허브아이 PC 카톡 도우미 만들기 — 도우미 프로그램(exe) + 확장 프로그램 zip
# 필요: dotnet SDK 8 (리눅스에서도 .NET Framework 4.8용 Windows 프로그램을 만들 수 있어요)
set -e
cd "$(dirname "$0")"
OUT=$(mktemp -d)
dotnet build -c Release -o "$OUT/bin" --nologo -v q
mkdir -p "$OUT/zip"
cp "$OUT/bin/Herb5Kakao.exe" "$OUT/zip/"
cp 설치방법.txt "$OUT/zip/"
python3 - "$OUT/zip" <<'PY'
import os, sys, zipfile
src = sys.argv[1]
def mk(dst, root, names):
    with zipfile.ZipFile(dst, 'w', zipfile.ZIP_DEFLATED) as z:   # 한글 파일 이름도 Windows에서 그대로 보이게 (UTF-8 표시)
        for n in names: z.write(os.path.join(root, n), n)
mk('../ext/herb5-kakao-helper.zip', src, ['Herb5Kakao.exe', '설치방법.txt'])
ext = '../extension/herb5-kakao'
names = sorted(os.path.relpath(os.path.join(d, f), ext) for d, _, fs in os.walk(ext) for f in fs if not f.startswith('.'))
mk('../ext/herb5-kakao.zip', ext, names)
PY
ls -la ../ext/herb5-kakao-helper.zip ../ext/herb5-kakao.zip
rm -rf "$OUT"
