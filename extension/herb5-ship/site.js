// 허브아이 사이트 쪽 연결 — 사이트에 '도우미 있어요' 표시를 하고, 엑셀 · 송장 파일을 주고받아요.
(() => {
  const VER = chrome.runtime.getManifest().version;
  document.documentElement.dataset.h5ext = VER;
  const post = m => window.postMessage(m, location.origin);
  const hello = () => post({ h5x: 'hello', ver: VER });
  hello(); document.addEventListener('DOMContentLoaded', hello); window.addEventListener('load', hello);

  window.addEventListener('message', e => {
    if (e.source !== window || !e.data || typeof e.data !== 'object') return;
    const d = e.data;
    if (d.h5x === 'ship' && typeof d.b64 === 'string' && d.b64.length < 30e6) {   // 사이트가 만든 한진 엑셀 → 도우미 → 한진 탭
      chrome.runtime.sendMessage({ t: 'ship', name: String(d.name || '한진.xlsx'), b64: d.b64 }, r => {
        if (chrome.runtime.lastError) return;
        if (r && r.ok) post({ h5x: 'shipok', name: d.name });
      });
    }
    if (d.h5x === 'invok' && d.id) chrome.runtime.sendMessage({ t: 'invok', id: d.id });
  });

  // 한진에서 받은 송장 파일 → 사이트 송장 등록 칸으로 (사이트가 보이는 탭 하나만 받으면 지워요)
  const give = () => chrome.storage.local.get('inv', o => {
    const v = o.inv; if (!v || !v.b64 || Date.now() - v.at > 30 * 60e3) return;
    if (document.hidden && !v.force) return;
    if (!document.getElementById('invcard')) return;   // 송장 등록 칸이 있는 허브아이 화면만
    post({ h5x: 'inv', id: v.id, name: v.name, b64: v.b64 });
  });
  chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && ch.inv && ch.inv.newValue) give(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) give(); });
  window.addEventListener('load', () => setTimeout(give, 1500));
})();
