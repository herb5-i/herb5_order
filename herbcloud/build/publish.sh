#!/bin/sh
# 화면 + 서버 + 도우미 + 작업 표시줄 프로그램을 out/app 하나에 모아요 (Windows x64 · .NET 포함). 리눅스 · Windows(Git Bash) 둘 다 돼요.
set -e; cd "$(dirname "$0")/.."; VER=$(sed -n 's:.*<Version>\(.*\)</Version>.*:\1:p' Directory.Build.props)
rm -rf out/app; mkdir -p out/app
if [ "$1" != "--no-web" ]; then (cd src/web && npm ci --no-audit --no-fund --loglevel=error && npm run build --silent); fi
P="-c Release -r win-x64 --self-contained true -p:DebugType=none -v q --nologo"
for x in HerbCloud.Server HerbCloud.Helper HerbCloud.Tray; do dotnet publish src/$x $P -o out/app; done
for c in Tailscale; do id=$(echo $c | tr A-Z a-z); dotnet publish src/HerbCloud.Connector.$c -c Release -p:DebugType=none -v q --nologo -o out/con-$id; mkdir -p out/app/connectors/$id; cp out/con-$id/HerbCloud.Connector.$c.dll out/con-$id/connector.json out/app/connectors/$id/; done
rm -f out/app/*.pdb out/app/web.config out/app/libSkiaSharp.so; test -f out/app/wwwroot/index.html; test -f out/app/HerbCloud.exe
echo "HerbCloud $VER → out/app ($(du -sh out/app | cut -f1))"
# 만든 파일마다 해시 (시험한 것과 보내는 것이 같은지 견줘요)
(cd "$(dirname "$0")/../out/app" && find . -type f | LC_ALL=C sort | xargs -d "\n" sha256sum) > "$(dirname "$0")/../out/SHA256SUMS"; echo "내용물 $(sha256sum < "$(dirname "$0")/../out/SHA256SUMS" | cut -c1-64)"
