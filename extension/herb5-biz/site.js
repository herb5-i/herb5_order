// 허브아이 사이트 쪽: 도우미가 정리한 가격을 사이트(업체별 비교)에 건네줘요
(() => {
  const post = m => window.postMessage(m, location.origin);
  document.documentElement.dataset.h5biz = chrome.runtime.getManifest().version;
  const give = () => chrome.storage.local.get('up', ({ up }) => {
    if (!up || !up.data || document.hidden) return;
    post({ h5x: 'bizcmp', id: up.id, data: up.data });
  });
  window.addEventListener('message', e => {
    if (e.source !== window || !e.data || typeof e.data !== 'object') return;
    if (e.data.h5x === 'bizcmpok' && e.data.id) chrome.runtime.sendMessage({ t: 'biz-upok', id: e.data.id, err: e.data.err || '', n: e.data.n || 0 });
    if (e.data.h5x === 'bizready') give();   // 사이트가 받을 준비가 됐어요 (로그인 · 자료 불러오기 끝)
  });
  chrome.storage.onChanged.addListener((ch, a) => { if (a === 'local' && ch.up && ch.up.newValue) give(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) give(); });
})();
