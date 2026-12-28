import { api, ApiError, B, bump, store, err } from './api'

export interface Up { id: number; file: File; space: number; dir: string; relDir: string; name: string; size: number; done: number; state: 'wait' | 'run' | 'pause' | 'done' | 'skip' | 'fail' | 'ask' | 'cancel'; msg?: string; sid?: string; conflict: string }
export const ups = store<Up[]>([])
export const speed = store(0)
export const askStore = store<{ up: Up; left: number; ok: (how: string, all: boolean) => void } | null>(null)
let n = 0, running = 0; const MAX = 3; const xhrs = new Map<number, XMLHttpRequest>(); let all: string | null = null; let asking: Promise<void> = Promise.resolve()
const set = (id: number, p: Partial<Up>) => ups.set(l => l.map(x => x.id === id ? { ...x, ...p } : x)); const get = (id: number) => ups.get().find(x => x.id === id)!

export function addFiles(files: { file: File; relDir?: string }[], space: number, dir: string) {
  if (!files.length) return; if (!ups.get().some(x => ['wait', 'run', 'pause', 'ask'].includes(x.state))) { ups.set([]); all = null }
  ups.set(l => [...l, ...files.map(f => ({ id: ++n, file: f.file, space, dir, relDir: f.relDir ?? '', name: f.file.name.normalize('NFC'), size: f.file.size, done: 0, state: 'wait' as const, conflict: 'ask' }))]); pump()
}
function pump() { while (running < MAX) { const x = ups.get().find(x => x.state === 'wait'); if (!x) break; running++; set(x.id, { state: 'run' }); one(x.id).finally(() => { running--; pump(); if (!running) { speed.set(0); bump() } }) } }

let win: [number, number][] = []
function count(b: number) { const t = Date.now(); win.push([t, b]); win = win.filter(x => t - x[0] < 4000); speed.set(win.reduce((a, x) => a + x[1], 0) / Math.max(1, (t - win[0][0]) / 1000 || 1)) }

function put(u: Up, off: number, blob: Blob) {
  return new Promise<number>((ok, no) => {
    const x = new XMLHttpRequest(); xhrs.set(u.id, x); let last = 0; x.open('PUT', `${B}uploads/${u.sid}?offset=${off}`); x.setRequestHeader('X-HerbCloud', '1'); x.setRequestHeader('Content-Type', 'application/octet-stream'); x.timeout = 180000
    x.upload.onprogress = e => { count(e.loaded - last); last = e.loaded; set(u.id, { done: off + e.loaded }) }
    const bad = () => no(new ApiError(0, 'offline', '연결이 끊겼어요.')); x.onerror = bad; x.ontimeout = bad; x.onabort = () => no(new DOMException('', 'AbortError'))
    x.onload = () => { let j: any = null; try { j = JSON.parse(x.responseText) } catch { /* */ } if (x.status === 200) ok(j.offset); else no(new ApiError(x.status, j?.error?.code ?? 'error', j?.error?.message ?? '올리지 못했어요.', j?.error?.data)) }
    x.send(blob)
  }).finally(() => xhrs.delete(u.id))
}
const ask = (u: Up) => { let done!: () => void; const prev = asking; asking = new Promise(r => done = r); return prev.then(() => all ?? new Promise<string>(ok => askStore.set({ up: u, left: ups.get().filter(x => x.state === 'wait' || x.state === 'ask').length, ok: (how, every) => { if (every) all = how; askStore.set(null); ok(how) } }))).finally(() => done()) }
const wait = (ms: number) => new Promise(r => setTimeout(r, ms)); const live = (id: number) => get(id)?.state === 'run' || get(id)?.state === 'pause'

async function one(id: number) {
  let tries = 0
  while (true) {
    const u = get(id); if (!u || u.state === 'cancel') return
    try {
      if (!u.sid) {
        // 예전에 끊긴 올리기가 서버에 남아 있으면 이어서 해요
        const old = (await api<any[]>('uploads')).find(x => x.space === u.space && x.name === u.name && x.size === u.size && x.mtime === u.file.lastModified && x.offset > 0 && x.dir === [u.dir, u.relDir].filter(Boolean).join('/') && !ups.get().some(o => o.sid === x.id))
        if (old) { u.sid = old.id; set(id, { sid: old.id, done: old.offset }) }
        else {
          try { const r = await api('uploads', { body: { space: u.space, dir: u.dir, relDir: u.relDir, name: u.name, size: u.size, mtime: u.file.lastModified, conflict: u.conflict } }); u.sid = r.id; set(id, { sid: r.id }) }
          catch (e) { if (e instanceof ApiError && e.code === 'conflict' && u.conflict === 'ask') { set(id, { state: 'ask' }); const how = await ask(u); if (how === 'skip') { set(id, { state: 'skip', msg: '건너뛰었어요' }); return } if (get(id).state === 'cancel') return; set(id, { state: 'run', conflict: how }); continue } throw e }
        }
      }
      let off = (await api(`uploads/${u.sid}`)).offset as number; const chunk = 8 * 1024 * 1024; set(id, { done: off, state: 'run', msg: undefined })
      while (off < u.size) { if (!live(id)) return; try { off = await put(get(id), off, u.file.slice(off, Math.min(u.size, off + chunk))) } catch (e) { if (e instanceof ApiError && e.code === 'offset') off = e.data.offset; else throw e } set(id, { done: off }); tries = 0 }
      try { const r = await api(`uploads/${u.sid}/finish`, { body: { conflict: get(id).conflict === 'ask' ? undefined : get(id).conflict } }); set(id, { state: r.skipped ? 'skip' : 'done', done: u.size }) }
      catch (e) { if (e instanceof ApiError && e.code === 'conflict') { set(id, { state: 'ask' }); const how = await ask(u); if (how === 'skip') { await api(`uploads/${u.sid}`, { m: 'DELETE' }); set(id, { state: 'skip', msg: '건너뛰었어요' }); return } set(id, { state: 'run', conflict: how }); continue } throw e }
      return
    } catch (e: any) {
      if (e?.name === 'AbortError' || get(id)?.state === 'cancel') return
      const c = e instanceof ApiError ? e.code : ''
      // 잠깐 끊긴 것이면 기다렸다가 이어서 올려요 (30분까지)
      if ((c === 'offline' || c === 'busy' || c === 'storage_offline' || c === 'upload_busy' || c === 'frozen') && tries < 90) { tries++; set(id, { state: 'pause', msg: c === 'storage_offline' ? '저장장치 연결을 기다리는 중' : c === 'offline' ? '연결을 기다리는 중 — 이어서 올려요' : '차례를 기다리는 중' }); await wait(Math.min(20000, 1000 * 2 ** Math.min(tries, 5))); if (!live(id)) return; set(id, { state: 'run' }); continue }
      if (e instanceof ApiError && e.status === 404 && u.sid && tries < 2) { tries++; set(id, { sid: undefined, done: 0 }); u.sid = undefined; continue }
      if (!(e instanceof ApiError) && u.file) { set(id, { state: 'fail', msg: '파일을 읽지 못했어요. 폴더째 올릴 때는 [폴더 올리기]를 눌러 주세요.' }); return }
      set(id, { state: 'fail', msg: err(e) }); return
    }
  }
}
export async function cancelUp(id: number) { const u = get(id); if (!u || ['done', 'skip', 'cancel'].includes(u.state)) return; set(id, { state: 'cancel', msg: '취소했어요' }); xhrs.get(id)?.abort(); if (u.sid) try { await api(`uploads/${u.sid}`, { m: 'DELETE' }) } catch { /* 7일 뒤 저절로 정리돼요 */ } }
export function retryUp(id: number) { set(id, { state: 'wait', msg: undefined }); pump() }
export const clearUps = () => ups.set(l => l.filter(x => ['wait', 'run', 'pause', 'ask'].includes(x.state)))
addEventListener('beforeunload', e => { if (ups.get().some(x => ['wait', 'run', 'pause'].includes(x.state))) e.preventDefault() })

/** 끌어다 놓은 것(폴더 포함)에서 파일 모두 꺼내기 */
export async function fromDrop(dt: DataTransfer) {
  const out: { file: File; relDir?: string }[] = []; const es = [...dt.items].filter(i => i.kind === 'file').map(i => (i as any).webkitGetAsEntry?.() ?? i.getAsFile())
  async function walk(e: any, rel: string): Promise<void> {
    if (e instanceof File) { out.push({ file: e }); return }
    if (e.isFile) { out.push({ file: await new Promise<File>((a, b) => e.file(a, b)), relDir: rel }); return }
    const r = e.createReader(); const dir = rel ? rel + '/' + e.name : e.name; while (true) { const l: any[] = await new Promise((a, b) => r.readEntries(a, b)); if (!l.length) break; for (const x of l) await walk(x, dir) }
  }
  for (const e of es) if (e) await walk(e, ''); return out
}
export const fromInput = (l: FileList | null) => [...(l ?? [])].map(f => ({ file: f, relDir: f.webkitRelativePath ? f.webkitRelativePath.split('/').slice(0, -1).join('/') : undefined }))
