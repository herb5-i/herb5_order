// 허브아이 사이트 쪽: 도우미가 정리한 가격을 사이트(업체별 비교)에 건네줘요
// 도우미를 새로 깔거나 다시 켜면, 전에 열어 둔 사이트 탭의 옛 연결은 끊겨요 → 조용히 멈춰요(오류 안 남김). 탭을 새로 고치면 새 연결로 다시 돼요
(() => {
  const alive = () => { try { return !!(chrome.runtime && chrome.runtime.id); } catch (e) { return false; } };
  const post = m => window.postMessage(m, location.origin);
  try { document.documentElement.dataset.h5biz = chrome.runtime.getManifest().version; } catch (e) { return; }
  const give = () => { if (!alive()) return stop(); try { chrome.storage.local.get('up', r => {
    if (chrome.runtime.lastError) return; const up = r && r.up;
    if (!up || !up.data || document.hidden) return;
    post({ h5x: 'bizcmp', id: up.id, data: up.data });
  }); } catch (e) { stop(); } };
  const onMsg = e => {
    if (e.source !== window || !e.data || typeof e.data !== 'object') return;
    if (!alive()) return stop();
    try {
      if (e.data.h5x === 'bizcmpok' && e.data.id) chrome.runtime.sendMessage({ t: 'biz-upok', id: e.data.id, err: e.data.err || '', n: e.data.n || 0 }, () => void chrome.runtime.lastError);
      if (e.data.h5x === 'bizready') give();   // 사이트가 받을 준비가 됐어요 (로그인 · 자료 불러오기 끝)
    } catch (er) { stop(); }
  };
  const onStore = (ch, a) => { if (a === 'local' && ch.up && ch.up.newValue) give(); };
  const onVis = () => { if (!document.hidden) give(); };
  function stop() { window.removeEventListener('message', onMsg); document.removeEventListener('visibilitychange', onVis); try { delete document.documentElement.dataset.h5biz; } catch (e) {} }
  window.addEventListener('message', onMsg);
  chrome.storage.onChanged.addListener(onStore);
  document.addEventListener('visibilitychange', onVis);
})();
