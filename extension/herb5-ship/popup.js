const $ = id => document.getElementById(id);
$('ver').textContent = chrome.runtime.getManifest().version;
const hm = at => { const d = new Date(at); return d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0'); };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
$('site').onclick = () => chrome.runtime.sendMessage({ t: 'open', what: 'site' }).then(() => window.close());
$('hj').onclick = () => chrome.runtime.sendMessage({ t: 'open', what: 'hj' }).then(() => window.close());
$('side').onclick = async () => { try { const w = await chrome.windows.getCurrent(); await chrome.sidePanel.open({ windowId: w.id }); window.close(); } catch (e) { $('st').textContent = '옆 칸을 열지 못했어요 · 크롬을 새 버전으로 바꿔 주세요'; } };
chrome.storage.local.get(['ship', 'cap', 'hist'], ({ ship, cap = [], hist = [] }) => {
  const L = [];
  L.push(ship ? `한진에 넣을 엑셀: <b>${esc(ship.name)}</b> (${hm(ship.at)})` : '한진에 넣을 엑셀: 없음');
  const c = cap.filter(x => Date.now() - x.at < 30 * 60e3);
  L.push(c.length ? `한진에서 받은 파일 ${c.length}개` : '한진에서 받은 파일: 없음');
  hist.slice(0, 3).forEach(h => L.push(`${hm(h.at)} · ${esc(h.t)}`));
  $('st').innerHTML = L.map(x => `<div>${x}</div>`).join('');
});

// 진단 복사: 열려 있는 한진 탭의 모든 칸에서 화면 모양(버튼 이름 · 칸 이름)만 모아요 — 손님 정보 없음
$('diag').onclick = async () => {
  const st = $('st');
  try {
    const tabs = await chrome.tabs.query({ url: 'https://focus.hanjin.com/*' });
    const t = tabs.find(x => x.active) || tabs[0];
    const d = { ver: chrome.runtime.getManifest().version, at: new Date().toISOString(), hjTabs: tabs.length, frames: [] };
    if (t) {
      d.url = (t.url || '').replace(/[?#].*$/, '');
      const fr = await chrome.webNavigation.getAllFrames({ tabId: t.id }).catch(() => null) || [];
      d.nframes = fr.length;
      for (const f of fr) {
        const r = await chrome.tabs.sendMessage(t.id, { t: 'scan' }, { frameId: f.frameId }).catch(e => ({ url: (f.url || '').replace(/[?#].*$/, ''), noScript: true }));
        d.frames.push(r || { url: (f.url || '').replace(/[?#].*$/, ''), noReply: true });
      }
    }
    const { cap = [], ship, hist = [], run, runctl } = await chrome.storage.local.get(['cap', 'ship', 'hist', 'run', 'runctl']); d.run = run || null; d.runctl = runctl || null;
    d.ship = ship ? { name: ship.name, at: ship.at } : null; d.cap = cap.map(x => ({ name: x.name, at: x.at, via: x.via, has: !!x.b64 })); d.hist = hist.slice(0, 10);
    await navigator.clipboard.writeText(JSON.stringify(d, null, 1));
    if (t && d.frames[0] && d.frames[0].noScript) { await chrome.tabs.reload(t.id); st.innerHTML = '<div><b>진단을 복사했어요</b> · 한진 화면에 도우미가 안 붙어 있어서 <b>새로 고쳤어요</b>. 허브아이에서 [▶ 시작]을 다시 눌러 주세요</div>'; return; }
    st.innerHTML = t ? '<div><b>진단을 복사했어요</b> · 대화에 붙여 넣어 주세요 (손님 정보는 없어요)</div>' : '<div><b>한진 탭이 없어요</b> · [한진 n-Focus 열기] → 출고관리 › 출력자료등록을 연 뒤 다시 눌러 주세요 (지금 상태는 복사했어요)</div>';
  } catch (e) { st.innerHTML = '<div>복사하지 못했어요: ' + String(e && e.message || e).replace(/[<>&]/g, '') + '</div>'; }
};
