// 허브아이 업체별 비교 도우미 — 뒤에서 탭을 열어 읽고, 정리해서 사이트로 올려요
// 사람처럼 한 번에 하나씩 · 상품 사이에 1.5~3초 쉬어요 · 가게 하나에 상품 40개까지
importScripts('common.js');
const X = globalThis.H5X;
const SITE = 'https://herb5-i.github.io/herb5_order/shop/';
const RUN = { on: false, stop: false };
const pend = new Map();   // 탭 번호 → 결과 기다리기
const sleep = ms => new Promise(r => setTimeout(r, ms));
const prog = p => X.set({ run: Object.assign({ at: Date.now() }, p) });
const MAX_PER_STORE = 40;

chrome.runtime.onMessage.addListener((m, s, reply) => {
  if (!m) return false;
  if (m.t === 'biz-job?') { reply(!!(s.tab && pend.has(s.tab.id))); return false; }
  if (m.t === 'biz-read' && s.tab && pend.has(s.tab.id)) { pend.get(s.tab.id)(m.res); pend.delete(s.tab.id); return false; }
  if (m.t === 'biz-add') { if (RUN.on) { reply({ ok: false, why: '지금 다른 일을 하는 중이에요' }); return false; } job(() => addUrl(m.url)); reply({ ok: true }); return false; }
  if (m.t === 'biz-ours') { if (RUN.on) { reply({ ok: false }); return false; } job(() => loadOurs(true)); reply({ ok: true }); return false; }
  if (m.t === 'biz-all') { if (RUN.on) { reply({ ok: false }); return false; } job(() => readAll(m.only || null)); reply({ ok: true }); return false; }
  if (m.t === 'biz-stop') { RUN.stop = true; reply({ ok: true }); return false; }
  if (m.t === 'biz-up') { upload().then(r => reply(r)); return true; }
  if (m.t === 'biz-upok') { (async () => { const { up } = await X.get('up'); if (up && up.id === m.id) { await chrome.storage.local.remove('up'); await X.set({ upRes: { at: Date.now(), ok: !m.err, err: m.err, n: m.n } }); } })(); return false; }
  return false;
});

async function job(fn) {
  RUN.on = true; RUN.stop = false;
  try { await fn(); } catch (e) { await prog({ on: false, err: String(e && e.message || e) }); RUN.on = false; return; }
  const { run } = await X.get('run'); await prog(Object.assign({}, run || {}, { on: false, stopped: RUN.stop, end: Date.now() }));
  RUN.on = false;
}

async function readOne(url) {
  let tab; try { tab = await chrome.tabs.create({ url, active: false }); } catch (e) { return { ok: false, why: '탭을 열지 못했어요' }; }
  const res = await new Promise(resolve => { pend.set(tab.id, resolve); setTimeout(() => { if (pend.has(tab.id)) { pend.delete(tab.id); resolve({ ok: false, why: '30초 안에 읽지 못했어요' }); } }, 30e3); });
  await sleep(300); try { await chrome.tabs.remove(tab.id); } catch (e) {}
  try { const { dlog = [] } = await X.get('dlog'); let path = ''; try { path = new URL(url).pathname; } catch (e) {}
    dlog.push({ at: Date.now(), u: path.slice(0, 60), ok: !!res.ok, why: res.why || '', ti: (res.title || res.name || '').slice(0, 40), pr: res.price || null, no: (res.opts || []).length, on: (res.opts || []).slice(0, 8).map(o => String(o.n).slice(0, 20) + (o.add ? '+' + o.add : '') + (o.stock === 0 ? '(품절)' : '')), ln: (res.list || []).length || undefined, dg: res.dg || null });
    await X.set({ dlog: dlog.slice(-80) }); } catch (e) {}
  return res;
}
const catUrl = home => home.replace(/\/+$/, '') + '/category/ALL';
async function readList(home) { let r = await readOne(catUrl(home)); if (!r.ok || !(r.list || []).length) r = await readOne(home); if (!r.ok || !(r.list || []).length) { await sleep(2000); r = await readOne(catUrl(home)); } return r; }
async function readProd(url) { let p = await readOne(url); if (!p.ok) { await sleep(1500); p = await readOne(url); } return p; }

// 옵션 → { 열쇠: {p: 가격, so: 품절} } (100g · 0.1kg → '100g', 30송이 → '30송이')
function optsOf(r) {
  const o = {}, base = r.price;
  const put = (k, p, so) => { if (!k || !p) return; const x = o[k]; if (!x || (x.so && !so) || (!!x.so === !!so && p < x.p)) o[k] = { p, so: so ? 1 : 0 }; };
  if (r.opts && r.opts.length) r.opts.forEach(x => put(X.optKey(x.n) || X.optKey(r.title), base + (x.add || 0), x.stock === 0));
  else put(X.optKey(r.title), base, 0);
  return o;
}
// 비슷한 이름 하나로: 바실 → 바질처럼 같은 품목은 우리 이름으로
const ALIAS = [['바질', '바실', '스위트바질'], ['자스민', '쟈스민'], ['로즈마리', '로즈메리'], ['캐모마일', '카모마일'], ['차빌', '처빌', '쳐빌'], ['나스터튬', '한련화', '한련'], ['스피아민트', '스피어민트'], ['쥬리안', '쥴리안', '줄리안'], ['비올라', '미니팬지']];
const canon = (k, known) => { const n = X.norm(k); for (const g of ALIAS) if (g.includes(n)) { const hit = known.find(x => g.includes(X.norm(x))); if (hit) return hit; } return k; };

const NOT_ITEM = /세트|선물|씨앗|모종|화분|키우기|건조|말린|드라이|가루|분말|티백|오일|비누|향초|스머지|포푸리|방향제|입욕/;
// ① 허브아이 스마트스토어: 판매중인 상품 → 품목(대표 이름)마다 옵션 가격 · 품절
async function loadOurs(force) {
  const { ours: old, cfg } = await X.get(['ours', 'cfg']);
  if (!force && old && old.at && Date.now() - old.at < 20 * 3600e3 && Object.keys(old.items || {}).length) return old;
  const home = (cfg && cfg.home) || X.HOME;
  await prog({ on: true, now: '허브아이', sub: '상품 목록 읽는 중', done: 0, total: 1 });
  const r = await readList(home);
  if (!r.ok || !(r.list || []).length) { await X.set({ oursErr: { at: Date.now(), why: r.why || '상품이 0개' } }); throw new Error('허브아이 스마트스토어 상품 목록을 못 읽었어요 (' + (r.why || '상품 0개') + ') · [📋 진단 복사]를 보내 주세요'); }
  const L = r.list.filter(x => !X.junkName(x.name)), items = {}, known = [];
  let i = 0;
  for (const x of L) {
    if (RUN.stop) break; i++;
    let kw = X.kwOf(x.name); if (!kw || X.junkName(kw) || NOT_ITEM.test(x.name) || /^(모둠|모음|혼합|믹스|세트)$/.test(kw)) continue;   // 선물 세트 · 화분 · 말린 것은 비교 품목이 아니에요 kw = canon(kw, known); if (!known.includes(kw)) known.push(kw);
    await prog({ on: true, now: '허브아이', sub: kw + ' 읽는 중', done: i, total: L.length });
    const it = items[kw] || (items[kw] = { o: {}, from: [] });
    it.from.push(x.name.slice(0, 60));
    if (x.so) { const k = X.optKey(x.name); if (k && !it.o[k]) it.o[k] = { p: x.price || 0, so: 1 }; continue; }
    const p = await readProd(x.url);
    it.n = (it.n || 0) + 1; if (p.ok && !(p.opts || []).length) it.noOpt = (it.noOpt || 0) + 1; if (!p.ok) it.bad = (it.bad || 0) + 1;
    if (p.ok) { const o = optsOf(p); Object.entries(o).forEach(([k, v]) => { const e = it.o[k]; if (!e || (e.so && !v.so) || (!e.so === !v.so && v.p < e.p)) it.o[k] = v; }); }
    await sleep(1200 + Math.random() * 1300);
  }
  const ours = { at: Date.now(), name: r.name || '허브아이', n: L.length, items };
  await X.set({ ours, oursErr: null }); return ours;
}

// 가게 주소 → 그 가게에서 우리 품목만 찾아 옵션 가격
async function readStore(home, ours, label) {
  const kws = Object.keys(ours.items), { optOn = {} } = await X.get('optOn');
  const want = kw => Object.entries(ours.items[kw].o).filter(([k, v]) => !v.so || optOn[kw + '|' + k]).map(([k]) => k);
  await prog({ on: true, now: label || home, sub: '상품 목록 읽는 중' });
  const r = await readList(home);
  if (!r.ok) return { ok: false, why: r.why || '가게 상품 목록을 못 읽었어요' };
  const sname = r.name || X.storeOf(home), sn = X.norm(sname);
  const strip = t => sn.length >= 2 ? t.replace(new RegExp('^\\s*' + sname.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*'), '') : t;
  // 상품마다 가장 잘 맞는 우리 품목 (점수 8 이상) · 품절 상품 · 우리 안 파는 것은 빼요
  const skip = { notOurs: 0, junk: 0, so: 0, opt: 0 }, hits = [];
  (r.list || []).forEach(x => {
    if (x.so) { skip.so++; return; }
    let best = null; kws.forEach(kw => { const sc = X.kwScore(strip(x.name), kw, kws); if (sc >= 8 && (!best || sc > best.sc)) best = { kw, sc }; });
    if (best) hits.push(Object.assign({}, x, best));
    else if (kws.some(kw => X.kwScore(strip(x.name), kw, kws) > 0)) skip.junk++; else skip.notOurs++;
  });
  hits.sort((a, b) => b.sc - a.sc);
  const items = {}; let i = 0;
  const L = hits.slice(0, MAX_PER_STORE);
  for (const h of L) {
    if (RUN.stop) break; i++;
    await prog({ on: true, now: sname, sub: h.kw + ' 읽는 중 ' + i + '/' + L.length, done: i, total: L.length });
    await sleep(1200 + Math.random() * 1500);
    const p = await readProd(h.url); if (!p.ok) { skip.bad = (skip.bad || 0) + 1; continue; }
    const o = optsOf(p), ok = want(h.kw), it = items[h.kw] || (items[h.kw] = { o: {}, from: [] });
    let used = 0;
    Object.entries(o).forEach(([k, v]) => { if (v.so) return; if (!ok.includes(k)) { skip.opt++; return; } used = 1; if (it.o[k] == null || v.p < it.o[k]) it.o[k] = v.p; });
    if (used) it.from.push(h.name.slice(0, 60)); else if (!Object.keys(it.o).length) delete items[h.kw];
  }
  return { ok: true, id: X.storeOf(home), home, name: sname, at: Date.now(), n: (r.list || []).length, items, skip, more: Math.max(0, hits.length - MAX_PER_STORE) };
}

async function saveStore(st) {
  const { stores = [] } = await X.get('stores');
  const i = stores.findIndex(x => x.id === st.id); if (i >= 0) stores[i] = st; else stores.push(st);
  await X.set({ stores, last: st.id });
}

// 주소 붙여 넣기: 가게 주소 · 상품 주소 (상품이면 그 가게 전체를 읽어요)
async function addUrl(url) {
  let home = '';
  try { const u = new URL(String(url).trim()); if (/(^|\.)(smartstore|brand)\.naver\.com$/.test(u.hostname)) home = X.storeHome(u.href); } catch (e) {}
  if (!home) { await prog({ on: false, err: '스마트스토어 가게나 상품 주소를 넣어 주세요' }); return; }
  if (X.storeOf(home) === X.storeOf(X.HOME)) { await loadOurs(true); await prog({ on: false, now: '허브아이', sub: '우리 품목을 새로 읽었어요', end: Date.now() }); return; }
  const ours = await loadOurs(false);
  const st = await readStore(home, ours, X.storeOf(home));
  if (!st.ok) { await prog({ on: false, err: st.why }); return; }
  await saveStore(st);
  await prog({ on: false, now: st.name, sub: '다 읽었어요', end: Date.now(), done: 1, total: 1, last: st.id });
}

// 가게 전부 다시 읽고 올리기
async function readAll(only) {
  const ours = await loadOurs(true);
  const { stores = [] } = await X.get('stores');
  const L = stores.filter(s => !only || only.includes(s.id));
  for (const s of L) { if (RUN.stop) break; const st = await readStore(s.home, ours, s.name); if (st.ok) await saveStore(st); await sleep(2500 + Math.random() * 1500); }
  if (!RUN.stop && !only) await upload();
}

// 사이트로 올릴 모양: 우리 품목 · 옵션(켠 품절 옵션 포함) + 가게마다 그 옵션 가격만
async function payload() {
  const { ours, stores = [], optOn = {} } = await X.get(['ours', 'stores', 'optOn']);
  if (!ours) return null;
  const O = {};
  Object.entries(ours.items || {}).forEach(([kw, it]) => { const o = {}; Object.entries(it.o).forEach(([k, v]) => { if (!v.so || optOn[kw + '|' + k]) o[k] = { p: v.p || 0, so: v.so ? 1 : 0 }; }); if (Object.keys(o).length) O[kw] = o; });
  const S = stores.map(s => { const p = {}; Object.entries(s.items || {}).forEach(([kw, it]) => { if (!O[kw]) return; Object.entries(it.o).forEach(([k, v]) => { if (O[kw][k]) p[kw + '|' + k] = v; }); }); return { id: s.id, n: s.name, at: s.at, url: s.home, p }; });
  return { v: 1, at: Date.now(), ver: chrome.runtime.getManifest().version, ours: O, stores: S };
}
async function upload() {
  const data = await payload(); if (!data) return { ok: false, why: '허브아이 품목을 먼저 읽어 주세요' };
  const id = 'u' + Date.now();
  await X.set({ up: { id, at: Date.now(), data }, upRes: null });
  const tabs = await chrome.tabs.query({ url: 'https://herb5-i.github.io/herb5_order/*' });
  const t = tabs.find(x => /\/shop\//.test(x.url || ''));
  if (t) { await chrome.tabs.update(t.id, { active: true }); try { await chrome.windows.update(t.windowId, { focused: true }); } catch (e) {} }
  else await chrome.tabs.create({ url: SITE + '#cmp' });
  return { ok: true, id, n: data.stores.length };
}
