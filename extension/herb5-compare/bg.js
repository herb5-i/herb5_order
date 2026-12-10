// 허브아이 비교 도우미 — 즐겨찾기 한꺼번에 가져오기 (뒤에서 일해요)
// 즐겨찾기 주소를 하나씩 '안 보이는 탭'으로 열어서, 화면 칸(content.js)이 읽은 결과를 받고 탭을 닫아요.
// 사람이 보는 것처럼 한 번에 하나씩 · 사이에 3~5초 쉬어요. 한 번에 50개까지.
importScripts('common.js');
const X = globalThis.H5X;
const RUN = { on: false, stop: false };
const WAIT_MAX = 30e3;   // 한 화면을 30초 안에 못 읽으면 다음으로
const pend = new Map();  // 탭 번호 → 결과 기다리기

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg && msg.t === 'h5x-read' && sender.tab && pend.has(sender.tab.id)) { pend.get(sender.tab.id)(msg.res); pend.delete(sender.tab.id); }
  if (msg && msg.t === 'fav-run') { if (!RUN.on) runAll(msg.urls || null); reply({ ok: true }); }
  if (msg && msg.t === 'fav-stop') { RUN.stop = true; reply({ ok: true }); }
  return false;
});
const sleep = ms => new Promise(r => setTimeout(r, ms));
const prog = p => X.set({ favRun: Object.assign({ at: Date.now() }, p) });

async function readOne(url) {
  let tab; try { tab = await chrome.tabs.create({ url, active: false }); } catch (e) { return { ok: false, why: '탭을 열지 못했어요' }; }
  const res = await new Promise(resolve => { pend.set(tab.id, resolve); setTimeout(() => { if (pend.has(tab.id)) { pend.delete(tab.id); resolve({ ok: false, why: '30초 안에 읽지 못했어요' }); } }, WAIT_MAX); });
  await sleep(400); try { await chrome.tabs.remove(tab.id); } catch (e) {}
  return res;
}
async function runAll(only) {
  RUN.on = true; RUN.stop = false;
  const { fav } = await X.get('fav'); const F = Array.isArray(fav) ? fav : [];
  const list = F.filter(f => X.favOk(f.url) && (!only || only.includes(f.url))).slice(0, 50);
  let done = 0, good = 0; await prog({ on: true, total: list.length, done, good, now: '' });
  for (const f of list) {
    if (RUN.stop) break;
    await prog({ on: true, total: list.length, done, good, now: f.name || f.title || f.url });
    const r = await readOne(f.url);
    const { fav: F2 } = await X.get('fav'); const g = (F2 || []).find(x => x.url === f.url);
    if (g) { g.last = r.ok ? { at: Date.now(), ok: true, type: r.type, price: r.price, n: r.opts ? Object.keys(r.opts).length : (r.n || 0), rank: r.rank, kw: r.kw } : { at: Date.now(), ok: false, why: r.why || '가격을 읽지 못했어요' };
      if (r.ok && r.store) g.name = r.store; if (r.ok && r.title) g.title = r.title; await X.set({ fav: F2 }); }
    done++; if (r.ok) good++;
    await prog({ on: true, total: list.length, done, good, now: '' });
    if (done < list.length && !RUN.stop) await sleep(3000 + Math.random() * 2000);
  }
  await prog({ on: false, total: list.length, done, good, stopped: RUN.stop, end: Date.now() });
  RUN.on = false;
}
