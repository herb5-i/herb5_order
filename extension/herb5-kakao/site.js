// 허브아이 사이트 쪽 — 사이트에 '도우미 있어요' 표시를 하고, [PC 카톡] 버튼 말을 확장 프로그램에 전해요.
(() => {
  let VER = ''; try { VER = chrome.runtime.getManifest().version; } catch (e) { return; }
  if (window.top !== window) return;
  document.documentElement.dataset.h5kt = VER;
  const post = m => window.postMessage(m, location.origin);
  let port = null;
  const open = () => {
    if (port) return port;
    try { port = chrome.runtime.connect({ name: 'site' }); } catch (e) { port = null; post({ h5x: 'kakaost', on: false, err: 'ext' }); return null; }
    port.onMessage.addListener(m => { if (m && m.t === 'st') post(Object.assign({}, m, { h5x: 'kakaost', t: undefined })); });
    port.onDisconnect.addListener(() => { port = null; void chrome.runtime.lastError; });
    return port;
  };
  const say = m => { const p = open(); if (!p) return; try { p.postMessage(m); } catch (e) { port = null; const q = open(); if (q) q.postMessage(m); } };
  window.addEventListener('message', e => {
    if (e.source !== window || !e.data || e.data.h5x !== 'kakao') return;
    const a = e.data.act;
    if (a === 'toggle' || a === 'off' || a === 'get' || a === 'reset') say({ t: a, title: document.title });
  });
  const hello = () => post({ h5x: 'kakaohi', ver: VER });
  hello(); document.addEventListener('DOMContentLoaded', () => { hello(); say({ t: 'get' }); });
})();
