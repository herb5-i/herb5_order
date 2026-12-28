import { useEffect, useRef, useState, type ReactNode, type ButtonHTMLAttributes, type CSSProperties, cloneElement, isValidElement } from 'react'
import { createPortal } from 'react-dom'
import { X, Check, AlertTriangle, Folder, FileText, FileSpreadsheet, FileImage, FileVideo, FileAudio, FileArchive, File as FileIc, Presentation, ShieldCheck, Loader2, FileType2, ChevronDown, Copy } from 'lucide-react'
import { api, err, store, type Entry, type Job, type Op, size, dur } from './api'

export function useMobile() { const m = matchMedia('(max-width: 819px)'); const [v, s] = useState(m.matches); useEffect(() => { const f = () => s(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f) }, []); return v }
export function Btn({ kind = '', icon, busy, children, ...p }: { kind?: '' | 'pri' | 'bad' | 'ghost'; icon?: ReactNode; busy?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) { return <button type="button" {...p} disabled={p.disabled || busy} className={`btn ${kind} ${!children ? 'ico' : ''} ${p.className ?? ''}`}>{busy ? <Loader2 className="spin" /> : icon}{children && <span>{children}</span>}</button> }
export const Spin = ({ t }: { t?: string }) => <div className="loading"><Loader2 className="spin" />{t && <span>{t}</span>}</div>
export const Empty = ({ icon, t, d, children }: { icon?: ReactNode; t: string; d?: string; children?: ReactNode }) => <div className="empty">{icon}<b>{t}</b>{d && <p>{d}</p>}{children}</div>
export const Bad = ({ e, retry }: { e: unknown; retry?: () => void }) => <div className="empty"><AlertTriangle /><b>{err(e)}</b>{retry && <Btn onClick={retry}>다시 불러오기</Btn>}</div>
export const Bar = ({ v, bad }: { v: number; bad?: boolean }) => <div className={'bar' + (bad ? ' bad' : '')}><i style={{ width: Math.min(100, Math.max(0, v * 100)) + '%' }} /></div>
export function Switch({ on, set, label, disabled }: { on: boolean; set: (v: boolean) => void; label: string; disabled?: boolean }) { return <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} className="sw" onClick={() => set(!on)}><i /></button> }
export const Field = ({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) => <label className="field"><span>{label}</span>{isValidElement(children) ? cloneElement(children as any, { 'aria-label': label }) : children}{hint && <small>{hint}</small>}</label>
export const Row = ({ t, d, children, icon }: { t: ReactNode; d?: ReactNode; children?: ReactNode; icon?: ReactNode }) => <div className="row">{icon && <span className="row-i">{icon}</span>}<div className="row-t"><b>{t}</b>{d && <small>{d}</small>}</div>{children && <div className="row-c">{children}</div>}</div>
export const Card = ({ t, right, children, className = '', d }: { t?: ReactNode; right?: ReactNode; children: ReactNode; className?: string; d?: ReactNode }) => <section className={'card ' + className}>{(t || right) && <header><div><h2>{t}</h2>{d && <p>{d}</p>}</div>{right}</header>}{children}</section>
export const Note = ({ kind = 'info', children }: { kind?: 'info' | 'warn' | 'bad' | 'ok'; children: ReactNode }) => <div className={'note ' + kind}>{kind === 'ok' ? <Check /> : <AlertTriangle />}<div>{children}</div></div>
export function Seg<T extends string>({ v, set, items }: { v: T; set: (v: T) => void; items: [T, ReactNode][] }) { const r = useRef<HTMLDivElement>(null); useEffect(() => { const b = r.current, e = b?.querySelector<HTMLElement>("[aria-selected=true]"); if (b && e) b.scrollLeft = e.offsetLeft - b.offsetLeft - (b.clientWidth - e.offsetWidth) / 2 }, [v]); return <div className="seg" role="tablist" ref={r}>{items.map(([k, t]) => <button type="button" role="tab" aria-selected={v === k} key={k} onClick={() => set(k)}>{t}</button>)}</div> }
export const Pick = ({ v, set, items, label }: { v: string; set: (v: string) => void; items: [string, string][]; label: string }) => <span className="pick"><select aria-label={label} value={v} onChange={e => set(e.target.value)}>{items.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select><ChevronDown /></span>

/* 아래 알림 */
const toasts = store<{ id: number; t: string; k: string; act?: [string, () => void] }[]>([]); let tn = 0
export function toast(t: string, k: 'ok' | 'bad' | 'info' = 'ok', act?: [string, () => void]) { const id = ++tn; toasts.set(l => [...l.slice(-2), { id, t, k, act }]); setTimeout(() => toasts.set(l => l.filter(x => x.id !== id)), act ? 7000 : 2500 + t.length * 45) }
export const oops = (e: unknown) => { if ((e as any)?.name !== 'AbortError') toast(err(e), 'bad') }
export const Toasts = () => <div className="toasts" role="status">{toasts.use().map(x => <div key={x.id} className={'toast ' + x.k}>{x.k === 'bad' ? <AlertTriangle /> : <Check />}<span>{x.t}</span>{x.act && <button onClick={() => { x.act![1](); toasts.set(l => l.filter(y => y.id !== x.id)) }}>{x.act[0]}</button>}</div>)}</div>

/* 창 · 묻기 */
export function Modal({ t, close, children, foot, wide, sheet }: { t: ReactNode; close?: () => void; children: ReactNode; foot?: ReactNode; wide?: boolean; sheet?: boolean }) {
  const r = useRef<HTMLDivElement>(null); const c = useRef(close); c.current = close
  useEffect(() => {
    const was = document.activeElement as HTMLElement | null; const el = r.current!; (el.querySelector<HTMLElement>('[autofocus],input:not([type=checkbox]),textarea') ?? el).focus()
    const k = (e: KeyboardEvent) => { if (document.querySelector('.modal:last-of-type .dlg') && [...document.querySelectorAll('.dlg')].pop() !== el) return; if (e.key === 'Escape') { e.stopPropagation(); c.current?.() } if (e.key === 'Tab') { const f = [...el.querySelectorAll<HTMLElement>('button:not(:disabled),input,select,textarea,a[href]')].filter(x => x.offsetParent); if (!f.length) return; const i = f.indexOf(document.activeElement as any); if (e.shiftKey && i <= 0) { e.preventDefault(); f.at(-1)!.focus() } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus() } } }
    addEventListener('keydown', k, true); return () => { removeEventListener('keydown', k, true); was?.focus?.() }
  }, [])
  return createPortal(<div className={'modal' + (sheet ? ' sheet' : '')} onPointerDown={e => { if (e.target === e.currentTarget) close?.() }}><div ref={r} tabIndex={-1} className={'dlg' + (wide ? ' wide' : '')} role="dialog" aria-modal="true"><header><h2>{t}</h2>{close && <Btn kind="ghost" aria-label="닫기" icon={<X />} onClick={close} />}</header><div className="dlg-b">{children}</div>{foot && <footer>{foot}</footer>}</div></div>, document.body)
}
interface Ask { t: string; d?: ReactNode; ok?: string; bad?: boolean; input?: string; label?: string; pw?: boolean; sel?: 'name'; type?: string; res: (v: any) => void }
const asks = store<Ask | null>(null)
export const confirm = (t: string, d?: ReactNode, o: { ok?: string; bad?: boolean } = {}) => new Promise<boolean>(res => asks.set({ t, d, ...o, res }))
export const prompt = (t: string, o: { value?: string; label?: string; d?: ReactNode; ok?: string; pw?: boolean; sel?: 'name' } = {}) => new Promise<string | null>(res => asks.set({ t, input: o.value ?? '', ...o, res }))
export function Asks() {
  const a = asks.use(); const [v, s] = useState(''); const r = useRef<HTMLInputElement>(null)
  useEffect(() => { if (a?.input !== undefined) { s(a.input); setTimeout(() => { const i = r.current; if (!i) return; i.focus(); const dot = a.input!.lastIndexOf('.'); if (a.sel === 'name' && dot > 0) i.setSelectionRange(0, dot); else i.select() }) } }, [a])
  if (!a) return null; const inp = a.input !== undefined; const end = (x: any) => { asks.set(null); a.res(x) }
  return <Modal t={a.t} close={() => end(inp ? null : false)} foot={<><Btn onClick={() => end(inp ? null : false)}>그만두기</Btn><Btn kind={a.bad ? 'bad' : 'pri'} disabled={inp && !v.trim()} onClick={() => end(inp ? (a.pw ? v : v.trim()) : true)}>{a.ok ?? '확인'}</Btn></>}>{a.d && <div className="ask-d">{a.d}</div>}{inp && <form onSubmit={e => { e.preventDefault(); if (v.trim()) end(a.pw ? v : v.trim()) }}><Field label={a.label ?? '이름'}><input ref={r} type={a.pw ? 'password' : 'text'} autoComplete={a.pw ? 'current-password' : 'off'} value={v} onChange={e => s(e.target.value)} /></Field></form>}</Modal>
}

/* 메뉴 (오른쪽 누르기 · 길게 누르기) */
export type MI = { t: string; icon?: ReactNode; on: () => void; bad?: boolean; off?: boolean } | '-' | false | null | undefined
const menus = store<{ x: number; y: number; items: MI[]; title?: string } | null>(null)
export const openMenu = (e: { clientX: number; clientY: number }, items: MI[], title?: string) => menus.set({ x: e.clientX, y: e.clientY, items, title })
export function Menus() {
  const m = menus.use(); const mob = useMobile(); const r = useRef<HTMLDivElement>(null); const [pos, sp] = useState<CSSProperties>({ visibility: 'hidden' })
  useEffect(() => { if (!m) return; const el = r.current!; const b = el.getBoundingClientRect(); sp({ left: Math.max(8, Math.min(m.x, innerWidth - b.width - 8)), top: Math.max(8, Math.min(m.y, innerHeight - b.height - 8)) }); el.querySelector<HTMLElement>('button')?.focus({ preventScroll: true }); const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); menus.set(null) } const b = [...el.querySelectorAll<HTMLElement>('button:not(:disabled)')]; const i = b.indexOf(document.activeElement as any); if (e.key === 'ArrowDown') { e.preventDefault(); b[(i + 1) % b.length]?.focus() } if (e.key === 'ArrowUp') { e.preventDefault(); b.at(i - 1)?.focus() } }; addEventListener('keydown', k, true); return () => { removeEventListener('keydown', k, true); sp({ visibility: 'hidden' }) } }, [m])
  if (!m) return null
  return createPortal(<div className={'menu-bg' + (mob ? ' sheet' : '')} onPointerDown={e => { if (e.target === e.currentTarget) menus.set(null) }} onContextMenu={e => { e.preventDefault(); menus.set(null) }}><div ref={r} className="menu" role="menu" style={mob ? undefined : pos}>{m.title && <div className="menu-t">{m.title}</div>}{m.items.map((x, i) => !x ? null : x === '-' ? <hr key={i} /> : <button key={i} role="menuitem" className={x.bad ? 'bad' : ''} disabled={x.off} onClick={() => { menus.set(null); x.on() }}>{x.icon}<span>{x.t}</span></button>)}</div></div>, document.body)
}

/* 파일 그림 */
export function FileIcon({ e }: { e: Pick<Entry, 'dir' | 'ext' | 'kind'> }) {
  const x = e.ext; const [I, c] = e.dir ? [Folder, 'dir'] : e.kind === 'photo' ? [FileImage, 'photo'] : e.kind === 'video' ? [FileVideo, 'video'] : e.kind === 'audio' ? [FileAudio, 'audio'] : e.kind === 'zip' ? [FileArchive, 'zip'] : ['xls', 'xlsx', 'csv', 'ods', 'xlsm'].includes(x) ? [FileSpreadsheet, 'xls'] : ['ppt', 'pptx', 'odp', 'show'].includes(x) ? [Presentation, 'ppt'] : x === 'pdf' ? [FileType2, 'pdf'] : e.kind === 'doc' ? [FileText, 'doc'] : [FileIc, 'etc']
  return <I className={'fi ' + c} fill={e.dir ? 'currentColor' : 'none'} strokeWidth={e.dir ? 1 : 1.6} />
}
export function CopyBtn({ t, label = '복사' }: { t: string; label?: string }) { return <Btn icon={<Copy />} onClick={async () => { try { await navigator.clipboard.writeText(t) } catch { const i = document.createElement('textarea'); i.value = t; document.body.append(i); i.select(); document.execCommand('copy'); i.remove() } toast('복사했어요') }}>{label}</Btn> }

/* 오래 걸리는 일 */
export function useJob(id: string | null, done?: (j: Job) => void, pre = 'jobs') {
  const [j, s] = useState<Job | null>(null); const d = useRef(done); d.current = done
  useEffect(() => { if (!id) { s(null); return } let stop = false; (async () => { while (!stop) { try { const x = await api<Job>(`${pre}/${id}`); if (stop) return; s(x); if (x.state !== 'run') { d.current?.(x); return } } catch (e: any) { if (e.status === 404) { s(null); return } } await new Promise(r => setTimeout(r, 700)) } })(); return () => { stop = true } }, [id]); return j
}
export function JobView({ j, pre = 'jobs' }: { j: Job | null; pre?: string }) {
  const r = useRef<[number, number][]>([]); if (!j) return null; const v = j.totalBytes ? j.bytes / j.totalBytes : j.total ? j.done / j.total : 0
  r.current.push([Date.now(), j.bytes]); r.current = r.current.slice(-12); const [a, b] = [r.current[0], r.current.at(-1)!]; const sp = b[0] > a[0] ? Math.max(0, (b[1] - a[1]) / ((b[0] - a[0]) / 1000)) : 0
  return <div className="job"><div className="job-h"><b>{j.title}</b><span>{j.state === 'run' ? Math.floor(v * 100) + '%' : j.state === 'done' ? '끝났어요' : j.state === 'cancel' ? '멈췄어요' : '못 했어요'}</span></div><Bar v={j.state === 'done' ? 1 : v} bad={j.state === 'fail'} /><small>{j.state === 'run' ? <>{j.now} · {j.done.toLocaleString()}/{j.total.toLocaleString()}개 {j.totalBytes > 0 && <>· {size(j.bytes)}/{size(j.totalBytes)}</>}{sp > 1024 && <> · {size(sp)}/초 · {dur((j.totalBytes - j.bytes) / sp)} 남음</>}</> : j.error ?? ''}</small>{j.state === 'run' && <Btn className="sm" onClick={() => api(`${pre}/${j.id}/cancel`, { body: {} }).catch(oops)}>멈추기</Btn>}</div>
}

/* 관리자 승인이 필요한 일 */
const opS = store<{ op: Op; pre: string; res: (ok: boolean) => void } | null>(null)
export const runOp = async (p: Promise<Op>, pre = 'admin/ops') => { const op = await p; return new Promise<boolean>(res => opS.set({ op, pre, res })) }
export function OpBox() {
  const o = opS.use(); const [op, s] = useState<Op | null>(null); const [agent, sa] = useState(true); const [gone, sg] = useState(false)
  useEffect(() => {
    if (!o) return; s(o.op); sg(false); let stop = false; let n = 0
    ;(async () => { while (!stop) { await new Promise(r => setTimeout(r, 900)); if (stop) return; try { const r = await api<any>(`${o.pre}/${o.op.id}`); const x: Op = r.op ?? r; s(x); if (n++ % 3 === 0) sa(r.agent ?? (await api('admin/ops')).agent); sg(false); if (!['wait', 'run'].includes(x.state)) { if (x.state === 'done') { stop = true; setTimeout(() => { opS.set(null); o.res(true) }, 900) } return } } catch (e: any) { if (e.status === 404) { stop = true; opS.set(null); o.res(true) } else sg(true) } } })(); return () => { stop = true }
  }, [o]); if (!o || !op) return null; const end = () => { if (op.state === 'wait') api(`${o.pre}/${op.id}`, { m: 'DELETE' }).catch(() => { }); opS.set(null); o.res(op.state === 'done') }
  return <Modal t={op.title} close={end} foot={<Btn onClick={end}>{op.state === 'wait' ? '그만두기' : '닫기'}</Btn>}><div className="op"><ShieldCheck /><p>{op.state === 'done' ? '다 됐어요.' : op.state === 'fail' ? '하지 못했어요.' : op.state === 'cancel' ? '승인하지 않아서 아무것도 바꾸지 않았어요.' : gone ? '서버가 다시 시작되는 중이에요…' : op.state === 'run' ? '하는 중이에요…' : '서버 컴퓨터에서 Windows 승인 창의 [예]를 눌러 주세요.'}</p></div><ul className="steps">{op.steps.map((x, i) => <li key={i} className={op.results[i] ? op.results[i].ok ? 'ok' : 'bad' : ''}>{x}{op.results[i]?.message && <small>{op.results[i].message}</small>}</li>)}</ul>{op.state === 'wait' && !agent && <Note kind="warn">작업 표시줄의 HerbCloud 프로그램이 꺼져 있어요. 서버 컴퓨터의 시작 메뉴에서 <b>HerbCloud</b>를 한 번 열어 주세요.</Note>}{op.state === 'wait' && agent && <p className="dim">승인 창이 안 보이면 작업 표시줄의 HerbCloud 아이콘을 오른쪽으로 눌러 '승인하기'를 골라 주세요.</p>}</Modal>
}
