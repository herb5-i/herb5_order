import { useEffect, useState } from 'react'
import { Link2, X } from 'lucide-react'
import { api, bump, type Entry } from './api'
import { Btn, CopyBtn, Field, Modal, oops, Pick } from './ui'
export const shareLink = (t: string) => location.origin + '/s/' + t
export function ShareDlg({ e, close }: { e: Entry; close: () => void }) {
  const [p, sp] = useState<{ id: number; name: string }[]>([]); const [to, st] = useState<number[]>([]); const [all, sa] = useState(true); const [days, sd] = useState('7'); const [dl, sdl] = useState(true); const [t, stt] = useState(''); const [b, sb] = useState(false)
  useEffect(() => { api('people').then(sp).catch(oops) }, [])
  const mk = async () => { sb(true); try { const r = await api('shares', { body: { space: e.space, path: e.path, days: +days || null, download: dl, audience: all ? null : to } }); stt(r.token); bump() } catch (x) { oops(x) } sb(false) }
  return <Modal t="공유 링크" close={close} foot={t ? <Btn kind="pri" onClick={close}>다 했어요</Btn> : <Btn kind="pri" icon={<Link2 />} busy={b} disabled={!all && !to.length} onClick={mk}>링크 만들기</Btn>}>{t ? <div className="stack"><div className="addr"><code>{shareLink(t)}</code><CopyBtn t={shareLink(t)} /></div><p className="dim">HerbCloud에 로그인한 우리 사용자만 열 수 있어요. 모르는 사람은 주소를 알아도 못 열어요.</p></div>
    : <div className="form"><b style={{ overflowWrap: 'anywhere' }}>{e.name}</b><Field label="누가 볼 수 있나요?"><div className="opts"><label className="check"><input type="radio" checked={all} onChange={() => sa(true)} /><span>로그인한 사용자 모두</span></label><label className="check"><input type="radio" checked={!all} onChange={() => sa(false)} /><span>고른 사람만</span></label></div></Field>{!all && <div className="btns">{p.map(x => <Btn key={x.id} className={'sm' + (to.includes(x.id) ? ' on' : '')} aria-pressed={to.includes(x.id)} onClick={() => st(to.includes(x.id) ? to.filter(y => y !== x.id) : [...to, x.id])}>{x.name}</Btn>)}</div>}<div className="form2"><Field label="언제까지"><Pick label="기간" v={days} set={sd} items={[['1', '하루'], ['7', '일주일'], ['30', '한 달'], ['365', '1년'], ['0', '계속']]} /></Field><Field label="할 수 있는 일"><Pick label="권한" v={dl ? '1' : '0'} set={v => sdl(v === '1')} items={[['1', '보기 + 내려받기'], ['0', '보기만']]} /></Field></div></div>}</Modal>
}
export const Off = X
