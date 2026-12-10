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
