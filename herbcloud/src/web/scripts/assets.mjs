// PDF 글꼴 · 아이콘을 public으로 복사 (인터넷 없이도 열리게 전부 안에 담아요)
import { cpSync, mkdirSync, existsSync, copyFileSync } from 'node:fs'
const p = 'node_modules/pdfjs-dist/'
mkdirSync('public/pdf', { recursive: true })
for (const d of ['cmaps', 'standard_fonts', 'wasm']) if (existsSync(p + d)) cpSync(p + d, 'public/pdf/' + d, { recursive: true })
copyFileSync('../../assets/herbcloud.ico', 'public/favicon.ico')
