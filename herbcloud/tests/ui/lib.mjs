// 화면 시험 도우미: 임시 폴더에 진짜 서버를 켜고, Windows 프로그램(트레이 · 도우미) 대신 '흉내 트레이'가 답해요.
import { spawn, execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
const pw = createRequire(import.meta.url)('playwright')
// 언어 설정이 없으면 크롬이 한글 이름 파일을 못 열어요
export const chromium = { launch: () => pw.chromium.launch({ env: { ...process.env, LC_ALL: 'C.UTF-8' } }) }
export const HERE = dirname(fileURLToPath(import.meta.url)); const DLL = join(HERE, '../../src/HerbCloud.Server/bin/Debug/net10.0/HerbCloud.Server.dll')
export const PW = 'herb-test-2026!'
export async function box({ fake = true, remote = true, d, e } = {}) {
  const R = mkdtempSync(join(tmpdir(), 'hcui-')); for (const d of ['home', 'd', 'e', 'con/tailscale']) mkdirSync(join(R, d), { recursive: true })
  const port = 20000 + Math.floor(Math.random() * 20000); writeFileSync(join(R, 'home/server.json'), JSON.stringify({ port })); writeFileSync(join(R, 'con/tailscale/connector.json'), readFileSync(join(HERE, '../../src/HerbCloud.Connector.Tailscale/connector.json')))
  const p = spawn('dotnet', [DLL], { env: { ...process.env, HERBCLOUD_HOME: join(R, 'home'), HERBCLOUD_TEST_DRIVES: `D:=${d ?? R + '/d'}|E:=${e ?? R + '/e'}`, HERBCLOUD_CONNECTORS: join(R, 'con'), HERBCLOUD_CONSOLE: '1' }, stdio: 'ignore' })
  const url = `http://localhost:${port}`; const api = `${url}/api/v1/`; for (let i = 0; i < 150; i++) { try { if ((await fetch(api + 'ping')).ok) break } catch { } await new Promise(r => setTimeout(r, 100)) }
  let on = fake, serving = false; const k = f => readFileSync(join(R, 'home', f), 'utf8').trim(); const call = (u, key, body) => fetch(api + u, { method: body ? 'POST' : 'GET', headers: { 'X-Agent-Key': k(key), 'X-HerbCloud': '1', 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }).then(r => r.json())
  ;(async () => { while (on) { try { const s = await call('agent/poll', 'agent.key'); for (const o of s.ops) if (o.autoLaunch) { const t = await call(`helper/${o.id}/take`, 'helper.key', {}); await new Promise(r => setTimeout(r, 500)); await call(`helper/${o.id}/done`, 'helper.key', { results: t.steps.map(x => ({ kind: x.kind, ok: true, message: '' })), cancelled: false }) } if (s.command) { serving = s.command.action === 'enable' ? true : s.command.action === 'disable' ? false : serving; await call('agent/command', 'agent.key', { id: s.command.id, ok: true, message: '켰어요' }) } if (remote && s.storage === 'online') await call('agent/remote', 'agent.key', { connector: 'tailscale', installed: true, version: '1.80.0', status: 'connected', ip: '100.101.102.103', hostName: 'herb-shop.tail1234.ts.net', serving, url: serving ? 'https://herb-shop.tail1234.ts.net' : null, keepAlive: false, problems: [] }) } catch { } await new Promise(r => setTimeout(r, 700)) } })()
  return { R, url, api, port, kill: () => p.kill('SIGKILL'), stop: () => { on = false; p.kill('SIGKILL'); rmSync(R, { recursive: true, force: true }) } }
}
export function samples() { const d = join(tmpdir(), 'hcui-samples'); if (!existsSync(join(d, '거래명세서 12월.pdf'))) execFileSync('python3', [join(HERE, 'sample.py'), d]); const v = join(d, '택배 포장하는 법.mp4'); if (!existsSync(v)) execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=640x360:rate=24:duration=6', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', v]); return d }
/** 화면 없이 API로 채우기 */
export async function seed(b) {
  let ck = ''; const c = async (u, body, m) => { const r = await fetch(b.api + u, { method: m ?? (body ? 'POST' : 'GET'), headers: { 'X-HerbCloud': '1', cookie: ck, ...(body && !(body instanceof Uint8Array) ? { 'Content-Type': 'application/json' } : {}) }, body: body instanceof Uint8Array ? body : body && JSON.stringify(body) }); const s = r.headers.getSetCookie?.()[0]; if (s) ck = s.split(';')[0]; const j = await r.json(); if (!r.ok) throw new Error(u + ' ' + JSON.stringify(j)); return j }
  await c('setup/create', { path: join(b.R, 'd'), login: 'boss', name: '사장님', password: PW }); await c('admin/finish', {}); const d = samples(); const { readdirSync, statSync } = await import('node:fs')
  const up = async (space, dir, name, buf, mtime) => { const u = await c('uploads', { space, dir, name, size: buf.length, mtime, conflict: 'rename' }); for (let o = 0; o < buf.length; o += u.chunk) await c(`uploads/${u.id}?offset=${o}`, new Uint8Array(buf.subarray(o, o + u.chunk)), 'PUT'); await c(`uploads/${u.id}/finish`, {}) }
  await c('files/mkdir', { space: 1, path: '', name: '세금 · 정산' }); await c('files/mkdir', { space: 2, path: '', name: '거래처별 폴더' }); await c('files/mkdir', { space: 2, path: '거래처별 폴더', name: '꽃집 봄날' }); await c('files/mkdir', { space: 2, path: '', name: '상품 사진' })
  for (const n of readdirSync(d)) { const f = readFileSync(join(d, n)), t = Math.floor(statSync(join(d, n)).mtimeMs); await up(1, '', n, f, t); if (n.endsWith('.jpg')) await up(2, '상품 사진', n, f, t); if (/pdf|xlsx/.test(n)) await up(2, '거래처별 폴더/꽃집 봄날', n, f, t) }
  const u = await c('users', { login: 'kim', name: '김직원', role: 'staff', password: 'temp-pass-1', mustChange: false }); await c('users', { login: 'lee', name: '이름이아주아주긴직원이에요', role: 'personal', password: 'temp-pass-2' }); await c('favorites', { space: 1, path: '거래처 연락 순서.txt', on: true }); await c('favorites', { space: 1, path: '세금 · 정산', on: true }); await up(1, '', '지울 파일.txt', Buffer.from('x'), Date.now()); await c('files/delete', { items: [{ space: 1, path: '지울 파일.txt' }] }); const s = await c('shares', { space: 2, path: '상품 사진', days: 7, download: true, audience: [u.id] }); const p = await c('admin/backup/plans', { name: '매일 백업', kind: 'full', target: join(b.R, 'e'), keep: 14, schedule: { every: 'day', time: '03:00', days: [] } }); await c(`admin/backup/plans/${p.id}/run`, {}); await new Promise(r => setTimeout(r, 1500)); return { token: s.token, c }
}
export async function login(page, b, id = 'boss', pw = PW) { await page.goto(b.url); await page.getByLabel('아이디').fill(id); await page.getByLabel('비밀번호', { exact: true }).fill(pw); await page.getByRole('button', { name: '로그인' }).click(); await page.locator('.app').waitFor() }
