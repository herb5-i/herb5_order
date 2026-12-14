// 허브아이 택배 도우미 — 뒤에서 파일을 잠깐 들고 있다가 건네줘요 (이 컴퓨터 크롬 안에만, 30분 뒤 지워요)
const SITE = 'https://herb5-i.github.io/herb5_order/shop/';
const HJ = 'https://focus.hanjin.com/';
const HJ_HOME = 'https://focus.hanjin.com/dashboard';
const HJ_LIST = 'https://focus.hanjin.com/release/listup';   // 출고관리 › 출력자료등록

// 한진 탭에 도우미(hanjin.js)가 붙어 있는지 — 도우미를 새로 깔거나 ↻ 하기 전에 열어 둔 탭은 도우미가 없어요(0.2.1)
const hjAlive = async id => { const r = await chrome.tabs.sendMessage(id, { t: 'ping' }, { frameId: 0 }).catch(() => null); return !!(r && r.ok); };
async function hjWake(t) {   // 도우미가 없으면 그 탭을 새로 고쳐서 붙여요
  if (!t || !/^https:\/\/focus\.hanjin\.com\//.test(t.url || '') || t.status === 'loading' || await hjAlive(t.id)) return false;
  await chrome.tabs.reload(t.id); await log('한진 화면을 새로 고쳤어요 · 도우미가 안 붙어 있었어요'); return true;
}

async function focusOrOpen(prefix, url) {
  const tabs = await chrome.tabs.query({ url: prefix + '*' });
  const t = tabs.find(x => x.active) || tabs[0];
  if (t) { await chrome.tabs.update(t.id, { active: true }); try { await chrome.windows.update(t.windowId, { focused: true }); } catch (e) {} if (prefix === HJ) await hjWake(t); return t; }
  return chrome.tabs.create({ url });
}

async function log(t) {
  const { hist = [] } = await chrome.storage.local.get('hist');
  hist.unshift({ at: Date.now(), t }); await chrome.storage.local.set({ hist: hist.slice(0, 30) });
}

const MSG = new Set(['ship', 'inv', 'invok', 'shipdone', 'put', 'scan', 'gridall', 'open']);
chrome.runtime.onMessage.addListener((m, s, reply) => {
  if (!m || !MSG.has(m.t)) return false;
  (async () => {
    if (m.t === 'ship') {   // 사이트 → 한진 엑셀
      const auto = typeof m.auto === 'string' && m.auto ? m.auto : '';
      await chrome.storage.local.set(Object.assign({ ship: { name: m.name, b64: m.b64, at: Date.now(), auto } }, auto ? { run: { id: auto, k: 'hj', st: 'run', msg: '한진 출력자료등록 화면을 여는 중 · 로그인이 풀렸으면 로그인해 주세요', slow: 1, at: Date.now() }, runctl: null } : {}));
      await log('엑셀 받음 · ' + m.name + (auto ? ' (택배 한 번에)' : ''));
      if (auto) {   // 택배 한 번에: 출력자료등록 화면으로 (이미 그 화면이면 그대로 — hanjin.js가 이어서 해요)
        const tabs = await chrome.tabs.query({ url: HJ + '*' }), t = tabs.find(x => /\/release\/listup/.test(x.url || '')) || tabs.find(x => x.active) || tabs[0];
        if (t) { const onL = /\/release\/listup/.test(t.url || ''); await chrome.tabs.update(t.id, Object.assign({ active: true }, onL ? {} : { url: HJ_LIST })); try { await chrome.windows.update(t.windowId, { focused: true }); } catch (e) {} if (onL) await hjWake(t); }
        else await chrome.tabs.create({ url: HJ_LIST });
      } else await focusOrOpen(HJ, HJ_HOME);
      reply({ ok: true });
    } else if (m.t === 'inv') {   // 한진 → 사이트 송장 파일
      const id = 'i' + Date.now();
      await chrome.storage.local.set({ inv: { id, name: m.name, b64: m.b64, at: Date.now(), force: true } });
      await log('송장 파일 보냄 · ' + m.name);
      const tabs = await chrome.tabs.query({ url: 'https://herb5-i.github.io/herb5_order/*' });
      const t = tabs.find(x => /\/shop\//.test(x.url || ''));
      if (t) { await chrome.tabs.update(t.id, { active: true }); try { await chrome.windows.update(t.windowId, { focused: true }); } catch (e) {} }
      else await chrome.tabs.create({ url: SITE });
      reply({ ok: true, id });
    } else if (m.t === 'invok') {
      const { inv } = await chrome.storage.local.get('inv');
      if (inv && inv.id === m.id) await chrome.storage.local.remove('inv');
      await log('허브아이가 송장 파일을 받았어요');
      reply({ ok: true });
    } else if (m.t === 'shipdone') {   // 한진 화면에 넣었으면 엑셀은 지워요
      await chrome.storage.local.remove('ship'); await log('한진에 넣음 · ' + (m.name || '')); reply({ ok: true });
    } else if (m.t === 'put') {   // 한진 탭 안 모든 칸(iframe)에 '파일 넣어 줘' 전달
      const r = await chrome.tabs.sendMessage(s.tab.id, { t: 'put', name: m.name, b64: m.b64 }).catch(() => null);
      reply(r || { ok: false, why: 'nofile' });
    } else if (m.t === 'scan') {   // 모든 칸에서 송장번호 표 · 버튼 찾기 (진단)
      const frames = await chrome.webNavigation?.getAllFrames?.({ tabId: s.tab.id }).catch(() => null);
      const out = [];
      for (const f of frames || [{ frameId: 0 }]) {
        const r = await chrome.tabs.sendMessage(s.tab.id, { t: 'scan' }, { frameId: f.frameId }).catch(() => null);
        if (r) out.push(r);
      }
      reply(out);
    } else if (m.t === 'gridall') {   // 모든 칸에서 화면 표 송장번호 모으기
      const frames = await chrome.webNavigation.getAllFrames({ tabId: s.tab.id }).catch(() => null), rows = [];
      for (const f of frames || []) { const r = await chrome.tabs.sendMessage(s.tab.id, { t: 'grid' }, { frameId: f.frameId }).catch(() => null); if (r && r.rows) rows.push(...r.rows); }
      reply({ rows });
    } else if (m.t === 'open') {
      if (m.what === 'site') await focusOrOpen('https://herb5-i.github.io/herb5_order/shop/', SITE);
      if (m.what === 'hj') await focusOrOpen(HJ, HJ_HOME);
      reply({ ok: true });
    }
  })();
  return true;
});

// 30분 지난 파일은 지워요 (손님 이름 · 전화가 들어 있어서)
async function sweep() {
  const o = await chrome.storage.local.get(['ship', 'inv', 'run', 'runctl']), old = [];
  for (const k of ['ship', 'inv']) if (o[k] && Date.now() - o[k].at > 30 * 60e3) old.push(k);
  for (const k of ['run', 'runctl']) if (o[k] && Date.now() - o[k].at > 3 * 3600e3) old.push(k);
  if (old.length) await chrome.storage.local.remove(old);
}
chrome.runtime.onStartup.addListener(sweep);
chrome.alarms?.create?.('sweep', { periodInMinutes: 10 });
chrome.alarms?.onAlarm?.addListener(sweep);
setTimeout(sweep, 1000);

// 한진에서 내려받은 엑셀(합포 List 저장 등)을 잡아 둬요 → 한진 화면 도우미 칸에 '받은 파일'로 보여요
const b64of = buf => { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
async function capAdd(c) {
  const { cap = [] } = await chrome.storage.local.get('cap');
  const L = [c].concat(cap.filter(x => !(x.name === c.name && Math.abs(x.at - c.at) < 5000))).slice(0, 4);
  await chrome.storage.local.set({ cap: L });
}
chrome.runtime.onMessage.addListener((m, s, reply) => {
  if (m.t !== 'cap') return false;
  capAdd({ name: m.name || '한진파일.xlsx', b64: m.b64, at: Date.now(), via: 'page' }).then(() => reply({ ok: true }));
  return true;
});
chrome.downloads.onChanged.addListener(async d => {
  if (!d.state || d.state.current !== 'complete') return;
  const [it] = await chrome.downloads.search({ id: d.id }); if (!it) return;
  const from = (it.referrer || '') + ' ' + (it.finalUrl || it.url || '');
  if (!/focus\.hanjin\.com/.test(from)) return;
  const name = (it.filename || '').split(/[\\/]/).pop() || '한진파일';
  if (!/\.(xlsx|xls|csv)$/i.test(name)) return;
  const url = it.finalUrl || it.url || '';
  let b64 = '';
  if (/^https:\/\/focus\.hanjin\.com\//.test(url)) { try { const r = await fetch(url, { credentials: 'include' }); if (r.ok) b64 = b64of(await r.arrayBuffer()); } catch (e) {} }
  const { cap = [] } = await chrome.storage.local.get('cap');
  if (!b64 && cap.some(x => x.name === name && Date.now() - x.at < 15000 && x.b64)) return;   // 화면에서 이미 잡았어요
  await capAdd({ name, b64, at: Date.now(), via: 'dl', path: b64 ? '' : name });
});
// 잡아 둔 파일도 30분 뒤 지워요
chrome.alarms?.onAlarm?.addListener(async () => { const { cap = [] } = await chrome.storage.local.get('cap'); const L = cap.filter(x => Date.now() - x.at < 30 * 60e3); if (L.length !== cap.length) await chrome.storage.local.set({ cap: L }); });
