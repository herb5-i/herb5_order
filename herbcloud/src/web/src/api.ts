import { useSyncExternalStore } from 'react'

export type Kind = 'dir' | 'photo' | 'video' | 'audio' | 'doc' | 'zip' | 'etc'
export interface Entry { space: number; path: string; name: string; dir: boolean; size: number; mtime: number; ext: string; kind: Kind; fav: boolean }
export interface Space { id: number; name: string; kind: 'private' | 'shared' | 'admin'; smbShare: string | null; w: boolean; d: boolean }
export interface User { id: number; login: string; name: string; role: 'owner' | 'admin' | 'staff' | 'personal'; mustChange: boolean; disabled: boolean; quota: number | null; smbOn: boolean; lastLogin: number | null }
export interface Me { user: User; used: number; local: boolean; version: string; notices: number }
export interface Job { id: string; kind: string; title: string; state: 'run' | 'done' | 'fail' | 'cancel'; total: number; done: number; bytes: number; totalBytes: number; now: string | null; error: string | null; result: any }
export interface Op { id: string; title: string; state: 'wait' | 'run' | 'done' | 'fail' | 'cancel'; steps: string[]; results: { ok: boolean; message: string }[] }

export class ApiError extends Error { constructor(public status: number, public code: string, m: string, public data?: any) { super(m) } }
export const B = '/api/v1/'

/* 작은 저장소: 값이 바뀌면 쓰는 화면만 다시 그려요 */
export function store<T>(init: T) {
  let v = init; const l = new Set<() => void>()
  const s = { get: () => v, set: (n: T | ((o: T) => T)) => { v = typeof n === 'function' ? (n as any)(v) : n; l.forEach(f => f()) }, sub: (f: () => void) => { l.add(f); return () => { l.delete(f) } }, use: () => useSyncExternalStore(s.sub, () => v) }
  return s
}
/** ok · offline(서버에 못 닿음) · storage(HDD 빠짐) */
export const net = store<{ s: 'ok' | 'offline' | 'storage'; msg?: string }>({ s: 'ok' })
export const me = store<Me | null | undefined>(undefined)
export const spaces = store<Space[]>([])
export const spaceName = (id: number) => { const s = spaces.get().find(x => x.id === id); return !s ? '' : s.kind === 'private' ? '내 파일' : s.name }

export async function api<T = any>(path: string, opt: { m?: string; body?: any; signal?: AbortSignal; quiet?: boolean } = {}): Promise<T> {
  let r: Response
  try { r = await fetch(B + path, { method: opt.m ?? (opt.body !== undefined ? 'POST' : 'GET'), headers: { 'X-HerbCloud': '1', ...(opt.body !== undefined ? { 'Content-Type': 'application/json' } : {}) }, body: opt.body !== undefined ? JSON.stringify(opt.body) : undefined, credentials: 'same-origin', signal: opt.signal, cache: 'no-store' }) }
  catch (e: any) { if (e?.name === 'AbortError') throw e; net.set({ s: 'offline' }); throw new ApiError(0, 'offline', '서버에 연결하지 못했어요.') }
  const j = r.headers.get('content-type')?.includes('json') ? await r.json() : null
  if (r.ok) { if (net.get().s !== 'ok') net.set({ s: 'ok' }); return j }
  const e = new ApiError(r.status, j?.error?.code ?? (r.status >= 502 ? 'offline' : 'error'), j?.error?.message ?? '처리하지 못했어요. 잠시 뒤 다시 해 주세요.', j?.error?.data)
  if (e.code === 'storage_offline') net.set({ s: 'storage', msg: e.message }); else if (e.code === 'offline') net.set({ s: 'offline' }); else if (net.get().s === 'offline') net.set({ s: 'ok' })
  if (e.code === 'auth' && me.get()) me.set(null)
  if (e.code === 'must_change' && me.get()) me.set(m => m ? { ...m, user: { ...m.user, mustChange: true } } : m)
  throw e
}
export const q = encodeURIComponent
export const fileUrl = (what: 'view' | 'download' | 'thumb', e: { space: number; path: string; mtime?: number }, share?: string, size?: number) =>
  `${B}files/${what}?space=${e.space}&path=${q(e.path)}${share ? '&share=' + q(share) : ''}${size ? '&size=' + size : ''}${what === 'thumb' ? '&v=' + (e.mtime ?? 0) : ''}`
export async function loadMe() { try { me.set(await api<Me>('me')); if (!me.get()!.user.mustChange) spaces.set(await api('spaces')) } catch (e) { if (e instanceof ApiError && e.status === 401) me.set(null); else if (e instanceof ApiError && me.get() === undefined && e.code !== 'offline' && e.code !== 'storage_offline') me.set(null) } }

/* 보기 좋은 글자 */
export function size(b: number) { const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0; while (b >= 1024 && i < 4) { b /= 1024; i++ } return i === 0 ? b + 'B' : (b >= 100 ? Math.round(b) : Math.round(b * 10) / 10).toLocaleString() + u[i] }
const D = ['일', '월', '화', '수', '목', '금', '토']; const p2 = (n: number) => String(n).padStart(2, '0')
export function when(t: number | string | null | undefined, full = false) {
  if (!t) return '—'; const d = new Date(t), n = new Date(), hm = `${p2(d.getHours())}:${p2(d.getMinutes())}`; const same = d.toDateString() === n.toDateString()
  if (!full && same) return '오늘 ' + hm; const md = `${d.getMonth() + 1}월 ${d.getDate()}일(${D[d.getDay()]})`; const y = d.getFullYear() !== n.getFullYear() ? d.getFullYear() + '년 ' : ''
  return y + md + (full || !y ? ' ' + hm : '')
}
export function ago(t: number | string) { const s = Math.max(0, (Date.now() - new Date(t).getTime()) / 1000); return s < 60 ? '방금' : s < 3600 ? Math.floor(s / 60) + '분 전' : s < 86400 ? Math.floor(s / 3600) + '시간 전' : when(t) }
export function dur(sec: number) { if (!isFinite(sec) || sec < 0) return ''; if (sec < 60) return Math.ceil(sec) + '초'; if (sec < 3600) return Math.ceil(sec / 60) + '분'; if (sec < 86400) return Math.floor(sec / 3600) + '시간 ' + Math.floor(sec % 3600 / 60) + '분'; return Math.floor(sec / 86400) + '일 ' + Math.floor(sec % 86400 / 3600) + '시간' }
export const KIND: Record<Kind, string> = { dir: '폴더', photo: '사진', video: '동영상', audio: '소리', doc: '문서', zip: '압축', etc: '기타' }
export const ROLE = { owner: '최고 관리자', admin: '관리자', staff: '직원', personal: '개인' } as const
export const err = (e: unknown) => e instanceof Error ? e.message : '처리하지 못했어요.'

/* 주소 */
const loc = store(location.pathname + location.search)
addEventListener('popstate', () => loc.set(location.pathname + location.search))
export function go(to: string, replace = false) { if (to === loc.get()) return; history[replace ? 'replaceState' : 'pushState']({ hc: 1 }, '', to); loc.set(to); }
export function useLoc() { const s = loc.use(); const u = new URL(s, location.origin); return { path: u.pathname, q: u.searchParams, all: s } }
export const folderUrl = (space: number, path = '') => `/files/${space}${path ? '?p=' + q(path) : ''}`
export const parent = (p: string) => p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : ''
/** 파일이 바뀌면 목록을 다시 불러오게 하는 신호 */
export const changed = store(0); export const bump = () => changed.set(n => n + 1)
export function ls<T>(k: string, d: T): T { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v) } catch { return d } }
export function lset(k: string, v: unknown) { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* 저장 못 해도 괜찮아요 */ } }
export function save(url: string) { const a = document.createElement('a'); a.href = url; a.download = ''; document.body.append(a); a.click(); a.remove() }
export async function download(items: Entry[], share?: string) {
  if (items.length === 1 && !items[0].dir) return save(fileUrl('download', items[0], share))
  const r = await api('files/zip', { body: { items: items.map(x => ({ space: x.space, path: x.path })), share } }); save(B + 'files/zip/' + r.id)
}

/** 이름 뒤에 '님' (이미 붙어 있으면 그대로) */
export const nim = (n?: string) => !n ? '' : n.endsWith('님') ? n : n + '님'
