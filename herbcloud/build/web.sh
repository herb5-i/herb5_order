#!/bin/sh
# 웹 화면만 다시 만들고, 시험용 서버 폴더에도 넣어요.
set -e; cd "$(dirname "$0")/../src/web"; npx tsc --noEmit; npx vite build --logLevel warn
