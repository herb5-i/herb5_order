// 허브아이 PC 카톡 도우미 — 사이트 버튼 ↔ Windows 도우미 프로그램(com.herb5.kakao) 사이를 이어 줘요.
// 창을 옮기는 일은 도우미 프로그램이 하고, 여기서는 말만 전해요. 카톡 내용은 오가지 않아요.
const HOST = 'com.herb5.kakao';
const ports = new Set();            // 사이트 탭 · 작은 창
let nat = null, st = { t: 'st', on: false }, offT = 0, diagTo = null;

const tell = m => { for (const p of ports) { try { p.postMessage(m); } catch (e) {} } };
const setSt = m => { st = Object.assign({ t: 'st' }, m); tell(st); };

function connect() {
  if (nat) return nat;
  try { nat = chrome.runtime.connectNative(HOST); }
  catch (e) { nat = null; setSt({ on: false, err: 'nohost' }); return null; }
  nat.onMessage.addListener(m => {
    if (!m || typeof m !== 'object') return;
    if (m.t === 'hello') { st.ver = m.ver; return; }
    if (m.t === 'diag') { if (diagTo) { try { diagTo.postMessage(m); } catch (e) {} } return; }
    if (m.t === 'st') {
      setSt(Object.assign({ ver: st.ver }, m));
      clearTimeout(offT);
      if (!m.on && !m.wait) offT = setTimeout(() => { if (nat && !st.on && !st.wait) { try { nat.disconnect(); } catch (e) {} nat = null; } }, 4000);   // 끈 뒤 도우미도 쉬게
    }
  });
  nat.onDisconnect.addListener(() => {
    const err = (chrome.runtime.lastError && chrome.runtime.lastError.message) || '';
    nat = null;
    let code = '';
    if (/not found|not registered|specified native messaging host/i.test(err) && !/forbidden/i.test(err)) code = 'nohost';
    else if (/forbidden/i.test(err)) code = 'forbid';
    else if (st.on || st.wait) code = 'gone';
    setSt({ on: false, err: code, raw: err.slice(0, 160) });
  });
  return nat;
}

async function send(m, tab) {
  const n = connect(); if (!n) return;
  if (tab && tab.windowId !== undefined && (m.t === 'toggle' || m.t === 'on')) {
    try { const w = await chrome.windows.get(tab.windowId); Object.assign(m, { left: w.left, top: w.top, width: w.width, height: w.height }); } catch (e) {}
  }
  try { n.postMessage(m); } catch (e) { setSt({ on: false, err: 'gone' }); }
}

chrome.runtime.onConnect.addListener(p => {
  if (p.name !== 'site' && p.name !== 'pop') return;
  ports.add(p);
  p.onDisconnect.addListener(() => { ports.delete(p); if (diagTo === p) diagTo = null; });
  p.onMessage.addListener(m => {
    if (!m || typeof m !== 'object') return;
    const title = typeof m.title === 'string' ? m.title.slice(0, 200) : '';
    if (m.t === 'toggle' || m.t === 'off') send({ t: m.t, title }, p.sender && p.sender.tab);
    else if (m.t === 'get') { p.postMessage(st); if (nat) send({ t: 'get' }); }
    else if (m.t === 'reset') send({ t: 'reset' });
    else if (m.t === 'diag') { diagTo = p; send({ t: 'diag' }); }
  });
});
