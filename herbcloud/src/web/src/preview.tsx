import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, Download, MoreVertical, Pencil, Save, X } from 'lucide-react'
import { api, bump, download, err, fileUrl, size, when, type Entry } from './api'
import { Btn, confirm, Empty, FileIcon, oops, Spin, toast } from './ui'
const K: Record<string, string> = { jpg: 'i', jpeg: 'i', png: 'i', gif: 'i', webp: 'i', bmp: 'i', mp4: 'v', m4v: 'v', webm: 'v', mov: 'v', mkv: 'v', mp3: 'a', m4a: 'a', aac: 'a', wav: 'a', ogg: 'a', flac: 'a', pdf: 'p', txt: 't', md: 't', csv: 't', log: 't', json: 't', xml: 't', ini: 't' }
const OFFICE: Record<string, string> = { hwp: '한글', hwpx: '한글', doc: '워드', docx: '워드', xls: '엑셀', xlsx: '엑셀', xlsm: '엑셀', ppt: '파워포인트', pptx: '파워포인트' }

export function Preview({ e, list, set, share, canDl = true, edit, menu }: { e: Entry; list: Entry[]; set: (e: Entry | null) => void; share?: string; canDl?: boolean; edit?: boolean; menu?: (m: React.MouseEvent) => void }) {
  const i = list.findIndex(x => x.space === e.space && x.path === e.path); const kind = K[e.ext] ?? ''; const [zoom, sz] = useState(false); const [st, ss] = useState<'load' | 'ok' | 'bad'>('load'); const dirty = useRef(false); const [ed, sed] = useState(false); const sv = useRef<() => void>(null); const back = useRef(false)
  const leave = async (f: () => void) => { if (dirty.current && !await confirm('저장하지 않은 글이 있어요', '저장하지 않고 닫을까요?', { ok: '그냥 닫기', bad: true })) return; dirty.current = false; f() }
  const step = (d: number) => { const n = list[i + d]; if (n) leave(() => set(n)) }; const close = () => leave(() => { set(null) })
  useEffect(() => { sz(false); ss('load'); sed(false); dirty.current = false }, [e.path, e.space])
  // 휴대폰 뒤로 가기 = 닫기
  useEffect(() => { history.pushState({ hc: 1, pv: 1 }, ''); const p = () => { back.current = true; set(null) }; addEventListener('popstate', p); return () => { removeEventListener('popstate', p); if (!back.current && history.state?.pv) history.back() } }, [])
  useEffect(() => { const k = (x: KeyboardEvent) => { if (document.querySelector('.modal,.menu-bg')) return; const inp = /TEXTAREA|VIDEO|AUDIO/.test((x.target as HTMLElement).tagName); if (x.key === 'Escape') { x.stopPropagation(); close() } else if (!inp && x.key === 'ArrowLeft') step(-1); else if (!inp && x.key === 'ArrowRight') step(1) }; addEventListener('keydown', k); return () => removeEventListener('keydown', k) })
  const t = useRef<{ x: number; y: number; n: number } | null>(null); const url = fileUrl('view', e, share)
  return createPortal(<div className="pv" role="dialog" aria-modal="true" aria-label={e.name}><header><div><b>{e.name}</b><small>{size(e.size)} · {when(e.mtime)}{list.length > 1 && i >= 0 && ` · ${i + 1}/${list.length}`}</small></div>{kind === 't' && edit && !ed && <Btn kind="ghost" aria-label="고치기" icon={<Pencil />} onClick={() => sed(true)} />}{ed && <Btn kind="ghost" icon={<Save />} onClick={() => sv.current?.()}>저장</Btn>}{canDl && <Btn kind="ghost" aria-label="내려받기" icon={<Download />} onClick={() => download([e], share).catch(oops)} />}{menu && <Btn kind="ghost" aria-label="더 보기" icon={<MoreVertical />} onClick={menu} />}<Btn kind="ghost" aria-label="닫기" icon={<X />} onClick={close} /></header>
    <div className={'pv-b' + (zoom ? ' zoom' : '')} onTouchStart={x => { t.current = x.touches.length === 1 && !zoom && (visualViewport?.scale ?? 1) < 1.05 && kind !== 't' && kind !== 'p' ? { x: x.touches[0].clientX, y: x.touches[0].clientY, n: Date.now() } : null }} onTouchEnd={x => { const a = t.current; if (!a) return; const dx = x.changedTouches[0].clientX - a.x, dy = x.changedTouches[0].clientY - a.y; if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.6) step(dx > 0 ? -1 : 1); else if (dy > 110 && Math.abs(dx) < 60 && kind !== 'v') close() }}>
      {i > 0 && <button className="pv-n l" aria-label="앞 파일" onClick={() => step(-1)}><ChevronLeft /></button>}{i >= 0 && i < list.length - 1 && <button className="pv-n r" aria-label="다음 파일" onClick={() => step(1)}><ChevronRight /></button>}
      {kind === 'i' && st !== 'bad' ? <>{st === 'load' && <Spin />}<img key={url} src={url} alt={e.name} style={st === 'load' ? { opacity: 0 } : undefined} onLoad={() => ss('ok')} onError={() => ss('bad')} onDoubleClick={() => sz(!zoom)} /></>
        : kind === 'v' && st !== 'bad' ? <video key={url} src={url} controls autoPlay playsInline controlsList={canDl ? undefined : 'nodownload'} onError={() => ss('bad')} /> : kind === 'a' && st !== 'bad' ? <audio key={url} src={url} controls autoPlay controlsList={canDl ? undefined : 'nodownload'} onError={() => ss('bad')} />
          : kind === 'p' ? <Pdf key={url} url={url} /> : kind === 't' ? <Txt key={url} e={e} share={share} ed={ed} dirty={dirty} save={sv} done={() => { sed(false); bump() }} />
            : <Empty icon={<FileIcon e={e} />} t={OFFICE[e.ext] ? `${OFFICE[e.ext]} 파일이에요` : '여기서는 미리 볼 수 없어요'} d={canDl ? '내려받아서 프로그램이나 앱으로 열어 주세요.' : '보기만 할 수 있는 공유라 내려받을 수 없어요.'}>{canDl && <Btn kind="pri" icon={<Download />} onClick={() => download([e], share).catch(oops)}>내려받기</Btn>}</Empty>}</div></div>, document.body)
}

function Txt({ e, share, ed, dirty, save, done }: { e: Entry; share?: string; ed: boolean; dirty: React.RefObject<boolean>; save: React.RefObject<(() => void) | null>; done: () => void }) {
  const [r, sr] = useState<any>(null); const [x, sx] = useState<unknown>(null); const a = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { api(`files/text?space=${e.space}&path=${encodeURIComponent(e.path)}${share ? '&share=' + share : ''}`).then(sr).catch(sx) }, [])
  save.current = async () => { try { const content = a.current!.value; const n = await api('files/text', { body: { space: e.space, path: e.path, content, expectMtime: r.mtime } }); sr({ ...r, text: content, mtime: n.mtime }); dirty.current = false; toast('저장했어요'); done() } catch (y) { oops(y) } }
  if (x) return <Empty t={err(x)} />; if (!r) return <Spin />; if (ed && r.cut) return <Empty t="너무 큰 파일이라 여기서 고칠 수 없어요" />
  return <div className="pv-doc">{ed ? <textarea ref={a} autoFocus spellCheck={false} defaultValue={r.text} onChange={() => { dirty.current = true }} /> : <pre>{r.text || '(빈 파일)'}{r.cut && '\n\n… 앞부분 1MB만 보여 드려요.'}</pre>}</div>
}

function Pdf({ url }: { url: string }) {
  const box = useRef<HTMLDivElement>(null); const [s, ss] = useState<'load' | 'ok' | string>('load')
  useEffect(() => {
    let stop = false, task: any, io: IntersectionObserver | undefined
    ;(async () => {
      const [p, w] = await Promise.all([import('pdfjs-dist/legacy/build/pdf.min.mjs' as any), import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url' as any)]); if (stop) return; p.GlobalWorkerOptions.workerSrc = w.default
      task = p.getDocument({ url, cMapUrl: '/pdf/cmaps/', cMapPacked: true, standardFontDataUrl: '/pdf/standard_fonts/', wasmUrl: '/pdf/wasm/', isEvalSupported: false, enableXfa: false }); const doc = await task.promise; if (stop) return; ss('ok'); const el = box.current!; const W = Math.min(el.clientWidth - 24, 1000); const done = new Set<Element>()
      io = new IntersectionObserver(l => { for (const x of l) if (x.isIntersecting && !done.has(x.target)) { done.add(x.target); (async () => { const c = x.target as HTMLCanvasElement; const pg = await doc.getPage(+c.dataset.n!); const v = pg.getViewport({ scale: W / pg.getViewport({ scale: 1 }).width }); const r = Math.min(2, devicePixelRatio || 1); c.width = v.width * r; c.height = v.height * r; c.style.height = v.height + 'px'; await pg.render({ canvasContext: c.getContext('2d'), canvas: c, viewport: v, transform: [r, 0, 0, r, 0, 0] }).promise })().catch(() => { }) } }, { root: el, rootMargin: '800px' })
      const v1 = (await doc.getPage(1)).getViewport({ scale: 1 }); for (let n = 1; n <= doc.numPages; n++) { const c = document.createElement('canvas'); c.dataset.n = String(n); c.style.width = W + 'px'; c.style.height = W * v1.height / v1.width + 'px'; el.append(c); io.observe(c) }
    })().catch(e => { if (!stop) ss(e?.name === 'PasswordException' ? '비밀번호가 걸린 PDF예요. 내려받아서 열어 주세요.' : 'PDF를 열지 못했어요. 내려받아서 열어 주세요.') }); return () => { stop = true; io?.disconnect(); task?.destroy() }
  }, []); return <div className="pdf-v" ref={box}>{s === 'load' ? <Spin /> : s !== 'ok' && <Empty t={s} />}</div>
}
