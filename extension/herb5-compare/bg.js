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
// 기준 가게(허브아이)에서 파는 품목 → 즐겨찾기 가게마다 같은 품목을 찾아 옵션 가격 읽기
const catUrl = home => home.replace(/\/+$/, '') + '/category/ALL';
async function readStoreList(home) { let r = await readOne(catUrl(home)); if (!r.ok || !(r.list || []).length) r = await readOne(home); return r; }
// 이름에 그 품목(로즈마리)이 들어간 상품을 모두(점수 높은 3개까지) 골라요 — 로즈마리 생잎 100g · 로즈마리 데코용 둘 다
function pick(list, kw, kwOf, others, store) { const sn = X.norm(store || ''); return (list || []).map(x => ({ x, sc: X.kwScore(sn && sn.length >= 2 ? x.name.replace(new RegExp('^\\s*' + String(store).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*'), '') : x.name, kw, others) - (x.so ? 6 : 0) })).filter(o => o.sc >= 8).sort((a, b) => b.sc - a.sc).slice(0, 3).map(o => o.x); }
async function runAll(only) {
  RUN.on = true; RUN.stop = false;
  const v = await X.get(['fav', 'cfg', 'sell', 'kwOf']); const cfg = Object.assign({}, X.DEF, v.cfg || {}), home = X.storeHome(cfg.home || X.HOME) || X.HOME, kwOf = v.kwOf || {};
  const bad = k => !k || X.junkName(k) || /상세보기/.test(k); Object.keys(kwOf).forEach(n => { if (bad(kwOf[n])) delete kwOf[n]; });   // 예전에 '상세보기'로 잘못 붙은 이름 지우기
  if (v.sell && v.sell.list) v.sell.list.forEach(x => { if (bad(x.kw) || X.junkName(x.name)) { x.kw = ''; x.kwSet = 0; x.at = 0; } });
  const F = (Array.isArray(v.fav) ? v.fav : []).filter(f => X.favOk(f.url) && X.storeOf(f.url) !== X.storeOf(home) && (!only || only.includes(f.url))).slice(0, 50);
  const total = 1 + F.length; let done = 0, good = 0;
  const P = (now, sub) => prog({ on: true, total, done, good, now: now || '', sub: sub || '' });
  // ① 기준 가게: 상품 목록 → 품목마다 옵션 가격
  await P('허브아이 (기준)', '상품 목록 읽는 중');
  let sell = v.sell && v.sell.list ? v.sell : { list: [] };
  const r0 = await readStoreList(home);
  if (r0.ok && (r0.list || []).length) {
    const old = {}; (sell.list || []).forEach(x => { old[x.no] = x; });
    sell = { at: Date.now(), id: r0.id || X.storeOf(home), name: r0.name || '허브아이', url: home, list: r0.list.map(x => Object.assign({}, old[x.no] || {}, { no: x.no, url: x.url, name: x.name, kw: (old[x.no] && old[x.no].kwSet) ? old[x.no].kw : (kwOf[x.no] || X.kwOf(x.name)), price: x.price, so: x.so })) };
    const seen = new Set(Object.values(old).map(x => x.kw)), nOff = sell.list.filter(x => x.kw && !seen.has(x.kw) && /세트|선물|모둠|모음|혼합|씨앗|모종|화분/.test(x.name)).map(x => x.kw);
    if (nOff.length) { cfg.selloff = [...new Set((cfg.selloff || []).concat(nOff))]; const { cfg: c0 } = await X.get('cfg'); await X.set({ cfg: Object.assign({}, X.DEF, c0 || {}, { selloff: cfg.selloff }) }); }
    await X.set({ sell });
    const L = sell.list.filter(x => x.kw && !x.so && !(cfg.selloff || []).includes(x.kw));
    let i = 0;
    for (const x of L) { if (RUN.stop) break; i++;
      if (x.at && Date.now() - x.at < 20 * 3600e3) continue;
      kwOf[x.no] = x.kw; await X.set({ kwOf });
      await P('허브아이 (기준)', x.kw + ' 읽는 중 ' + i + '/' + L.length);
      const r = await readOne(x.url);
      if (r.ok) { x.at = Date.now(); x.opts = r.opts || {}; x.price = r.price || x.price; await X.set({ sell }); }
      await sleep(1500 + Math.random() * 1500); }
    good++;
  } else { sell.err = r0.why || '상품 목록을 못 읽었어요'; sell.errAt = Date.now(); await X.set({ sell }); }
  done++;
  const kws = [...new Set((sell.list || []).filter(x => !x.so).map(x => x.kw).filter(k => k && !bad(k) && !(cfg.selloff || []).includes(k)))];
  // ② 즐겨찾기 가게들
  for (const f of F) {
    if (RUN.stop) break;
    const nm = f.name || f.title || f.url, kind = X.favKind(f.url); let last;
    await P(nm, '');
    if (kind === 'store') {
      const sh = X.storeHome(f.url), rs = await readStoreList(sh);
      if (!rs.ok) last = { at: Date.now(), ok: false, type: 'store', why: rs.why || '가게 상품 목록을 못 읽었어요', pg: rs.diag && rs.diag.pg };
      else { const items = {}; let n = 0, k = 0;
        if (rs.name) f.name = rs.name;
        for (const kw of kws) { if (RUN.stop) break; k++;
          await P(f.name || nm, kw + ' 찾는 중 ' + k + '/' + kws.length);
          // 이 가게 · 이 품목 예전 기록은 지우고 새로 읽어요 (예전에 잘못 묶인 레몬타임 같은 것)
          { const sid = X.storeOf(sh), { db } = await X.get('db'), e = (db || {})[X.norm(kw)]; if (e && e.stores) { let ch = 0; Object.keys(e.stores).forEach(m => { if (String(e.stores[m].url || '').includes('/' + sid + '/')) { delete e.stores[m]; ch = 1; } }); if (ch) await X.set({ db }); }
            Object.keys(kwOf).forEach(no => { if (kwOf[no] === kw && (rs.list || []).some(x => x.no === no)) delete kwOf[no]; }); }
          let hits = pick(rs.list, kw, kwOf, kws, rs.name || f.name);
          if (!hits.length) { await sleep(1200); const rq = await readOne(sh + '/search?q=' + encodeURIComponent(kw)); if (rq.ok) hits = pick(rq.list, kw, kwOf, kws, rs.name || f.name); }
          if (!hits.length) { items[kw] = null; continue; }
          let got = null, cnt = 0;
          for (const hit of hits) { if (RUN.stop) break;
            kwOf[hit.no] = kw; await X.set({ kwOf }); await sleep(1500 + Math.random() * 1500);
            const rp = await readOne(hit.url); if (rp.ok) cnt++;
            if (!got || (rp.ok && got.bad)) got = rp.ok ? { url: hit.url, name: hit.name.slice(0, 60), price: rp.price || hit.price, n: Object.keys(rp.opts || {}).length } : { url: hit.url, name: hit.name.slice(0, 60), price: hit.price, bad: 1 }; }
          if (got) got.cnt = cnt; items[kw] = got;
          if (cnt) n++; }
        last = { at: Date.now(), ok: true, type: 'store', n, items, all: (rs.list || []).length, sample: (rs.list || []).slice(0, 12).map(x => x.name.slice(0, 40)) }; }
    } else {
      const r = await readOne(f.url);
      last = r.ok ? { at: Date.now(), ok: true, type: r.type, price: r.price, n: r.opts ? Object.keys(r.opts).length : (r.n || 0), rank: r.rank, kw: r.kw } : { at: Date.now(), ok: false, why: r.why || '가격을 읽지 못했어요' };
      if (r.ok && r.store) f.name = r.store; if (r.ok && r.title) f.title = r.title;
    }
    const { fav: F2 } = await X.get('fav'); const g = (F2 || []).find(x => x.url === f.url);
    if (g) { g.last = last; if (f.name) g.name = f.name; if (f.title) g.title = f.title; await X.set({ fav: F2 }); }
    done++; if (last.ok) good++;
    await P('', '');
    if (done < total && !RUN.stop) await sleep(3000 + Math.random() * 2000);
  }
  await prog({ on: false, total, done, good, stopped: RUN.stop, end: Date.now() });
  RUN.on = false;
}
