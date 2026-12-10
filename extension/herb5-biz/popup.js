// 작은 창: 주소 넣기 · 우리 품목 · 가게
const X = globalThis.H5X, $ = id => document.getElementById(id), E = X.esc, NM = k => String(k).replace(/^식용꽃혼합$/, '식용꽃 혼합');
let TAB = 'add', S = {};
$('ver').textContent = chrome.runtime.getManifest().version;
function toast(t) { const e = $('toast'); e.textContent = t; e.classList.add('show'); clearTimeout(e._h); e._h = setTimeout(() => e.classList.remove('show'), 2400); }
const send = m => new Promise(r => chrome.runtime.sendMessage(m, x => r(chrome.runtime.lastError ? null : x)));
const ago = t => { if (!t) return ''; const m = (Date.now() - t) / 6e4; if (m < 60) return '오늘 ' + X.hm(t); if (X.day(t) === X.day()) return '오늘 ' + X.hm(t); const d = Math.round((Date.parse(X.day()) - Date.parse(X.day(t))) / 864e5); return d <= 1 ? '어제' : d + '일 전'; };
const sortK = (a, b) => (parseFloat(a) || 0) * (/kg/.test(a) ? 1000 : 1) - (parseFloat(b) || 0) * (/kg/.test(b) ? 1000 : 1) || a.localeCompare(b);
const diff = (p, o) => { if (o == null || !p) return '<span></span>'; const d = p - o; return d === 0 ? '<span class="d eq">같음</span>' : `<span class="d ${d > 0 ? 'up' : 'dn'}">${X.sgn(d)}</span>`; };

document.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { TAB = b.dataset.t; document.querySelectorAll('[data-t]').forEach(x => x.classList.toggle('on', x === b)); ['add', 'mine', 'stores'].forEach(k => $('p-' + k).classList.toggle('hidden', k !== TAB)); draw(); });

async function load() { S = await X.get(['ours', 'stores', 'optOn', 'run', 'last', 'upRes', 'up', 'oursErr']); S.stores = S.stores || []; S.optOn = S.optOn || {}; draw(); }
chrome.storage.onChanged.addListener((c, a) => { if (a === 'local') load(); });

function drawRun() {
  const r = S.run, el = $('run'), on = r && r.on && Date.now() - r.at < 120e3;
  if (on) { el.innerHTML = `<div class="prog"><span class="spin" role="img" aria-label="읽는 중"></span><span>${E(r.now || '')} · ${E(r.sub || '')}</span><button class="x" id="stop" type="button">멈추기</button></div>`; $('stop').onclick = () => send({ t: 'biz-stop' }).then(() => toast('지금 읽는 상품까지만 하고 멈춰요')); }
  else if (r && r.err && Date.now() - r.at < 600e3) el.innerHTML = `<div class="err">😥 ${E(r.err)}</div>`;
  else el.innerHTML = '';
  el.classList.toggle('hidden', !el.innerHTML); $('go').disabled = !!on;
  return on;
}
function itemBox(kw, it, ours, head) {
  const o = (ours && ours.items[kw] && ours.items[kw].o) || {}, keys = Object.keys(it.o).sort(sortK);
  return `<div class="it"><div class="ih"><b>${E(NM(kw))}</b><span class="src">${head}</span></div>${keys.map(k => { const p = it.o[k], our = o[k] && !o[k].so ? o[k].p : null; return `<div class="op"><span>${E(k)}</span><span class="p">${X.won(p)}</span>${diff(p, our)}</div>`; }).join('')}${it.from && it.from.length > 1 ? `<div class="from">${it.from.slice(0, 3).map(t => `'${E(t)}'`).join(' · ')}</div>` : ''}</div>`;
}
function drawAdd() {
  const st = S.stores.find(s => s.id === S.last), box = $('res');
  if (!st) { box.innerHTML = ''; return; }
  const kws = Object.keys(st.items || {}), nOpt = kws.reduce((a, k) => a + Object.keys(st.items[k].o).length, 0), sk = st.skip || {};
  const skipN = (sk.notOurs || 0) + (sk.junk || 0) + (sk.so || 0);
  box.innerHTML = `<div style="display:flex;flex-direction:column;gap:8px"><div class="store"><b>${E(st.name)}</b><small>상품 ${st.n}개 읽음 · 우리 품목 ${kws.length}개</small></div>
    ${kws.length ? kws.map(k => itemBox(k, st.items[k], S.ours, st.items[k].from.length > 1 ? `상품 ${st.items[k].from.length}개 묶음` : '상품 1개')).join('') : '<div class="empty">허브아이가 파는 품목과 같은 상품을 못 찾았어요</div>'}
    ${skipN || sk.opt ? `<div class="skip">뺀 상품 ${skipN}개 — 우리가 안 파는 품목 ${sk.notOurs || 0}개 · 화분 · 세트 · 다른 품종 ${sk.junk || 0}개 · 품절 ${sk.so || 0}개${sk.opt ? ` · 우리가 안 파는 옵션 ${sk.opt}개` : ''}${st.more ? ` · 너무 많아 못 읽은 상품 ${st.more}개` : ''}</div>` : ''}
    <button class="btn pri" id="up" type="button" ${nOpt ? '' : 'disabled'}>업체별 비교에 올리기</button>${upLine()}</div>`;
  const u = $('up'); if (u) u.onclick = doUp;
}
function upLine() { const r = S.upRes; if (S.up) return '<div class="hint">사이트를 열면 들어가요 (로그인된 허브아이 사이트 탭)</div>'; if (r && Date.now() - r.at < 600e3) return r.ok ? `<div class="hint">✓ 사이트에 올렸어요 · 가게 ${r.n || 0}곳</div>` : `<div class="err">😥 ${E(r.err || '올리지 못했어요')}</div>`; return ''; }
async function doUp() { const r = await send({ t: 'biz-up' }); if (!r || !r.ok) toast((r && r.why) || '올리지 못했어요'); else toast('허브아이 사이트를 열어 업체별 비교에 넣어요'); }
function drawMine() {
  const box = $('p-mine'), ours = S.ours;
  let h = '<div class="hint">허브아이 스마트스토어에서 지금 파는 것만 비교해요. 품절 옵션은 빠져 있고, 다시 팔면 [넣기]로 넣어요.</div>';
  if (S.oursErr) h += `<div class="err">😥 허브아이 상품 목록을 못 읽었어요 (${E(S.oursErr.why)}) · 위 [📋 진단 복사]를 눌러 보내 주세요</div>`;
  if (!ours) h += '<div class="empty">아직 우리 품목을 안 읽었어요</div>';
  else {
    h += `<div class="hint">${ago(ours.at)} 읽음 · 품목 ${Object.keys(ours.items).length}개</div>`;
    Object.entries(ours.items).sort((a, b) => a[0].localeCompare(b[0], 'ko')).forEach(([kw, it]) => {
      const keys = Object.keys(it.o).sort(sortK), live = keys.some(k => !it.o[k].so);
      h += `<div class="it"><div class="ih"><b>${E(NM(kw))}</b>${live ? '<span class="tag on">판매중</span>' : '<span class="tag so">품절</span>'}</div>${keys.map(k => { const v = it.o[k], key = kw + '|' + k, on = !!S.optOn[key];
        return v.so ? `<div class="op${on ? '' : ' off'}"><span>${E(k)} <span class="tag so">품절</span></span><span class="p">${v.p ? X.won(v.p) : '—'}</span><button class="tg${on ? ' in' : ''}" type="button" data-tg="${E(key)}">${on ? '빼기' : '넣기'}</button></div>`
          : `<div class="op"><span>${E(k)}</span><span class="p">${X.won(v.p)}</span><span class="tag on">비교</span></div>`; }).join('')}${it.noOpt || it.bad ? `<div class="warn">⚠ ${it.bad ? `상품 ${it.bad}개를 못 읽었어요` : ''}${it.bad && it.noOpt ? ' · ' : ''}${it.noOpt ? `상품 ${it.noOpt}개는 옵션이 없거나 못 읽어서 상품 이름의 무게만 썼어요` : ''}</div>` : ''}</div>`;
    });
  }
  h += '<button class="btn" type="button" id="re">허브아이 상품 다시 읽기</button>';
  box.innerHTML = h;
  $('re').onclick = () => send({ t: 'biz-ours' }).then(r => toast(r && r.ok ? '허브아이 스마트스토어를 다시 읽어요' : '지금 다른 일을 하는 중이에요'));
  box.querySelectorAll('[data-tg]').forEach(b => b.onclick = async () => { const k = b.dataset.tg, o = Object.assign({}, S.optOn); if (o[k]) delete o[k]; else o[k] = 1; await X.set({ optOn: o }); toast(o[k] ? '다음에 올릴 때부터 이 옵션도 비교해요' : '비교에서 뺐어요'); });
}
let arm = '';
function drawStores() {
  const box = $('p-stores'), L = S.stores;
  box.innerHTML = (L.length ? L.map(s => `<div class="sl"><b data-one="${E(s.id)}" title="이 가게만 다시 읽기">${E(s.name)}</b><small>${ago(s.at)} · ${Object.keys(s.items || {}).length}품목</small><button class="ic${arm === s.id ? ' arm' : ''}" type="button" data-del="${E(s.id)}" aria-label="가게 빼기">🗑</button></div>`).join('')
    + '<button class="btn pri" type="button" id="all">전부 다시 읽고 올리기</button><div class="hint">가게 이름을 누르면 그 가게만 다시 읽어요</div>'
    : '<div class="empty">아직 넣은 가게가 없어요. [🔗 주소 넣기]에서 가게 주소를 넣어 주세요.</div>');
  const a = $('all'); if (a) a.onclick = () => send({ t: 'biz-all' }).then(r => toast(r && r.ok ? `가게 ${L.length}곳을 차례로 읽고 올려요` : '지금 다른 일을 하는 중이에요'));
  box.querySelectorAll('[data-one]').forEach(b => b.onclick = () => send({ t: 'biz-all', only: [b.dataset.one] }).then(r => toast(r && r.ok ? '이 가게만 다시 읽어요' : '지금 다른 일을 하는 중이에요')));
  box.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
    const id = b.dataset.del;
    if (arm !== id) { arm = id; drawStores(); toast('한 번 더 누르면 이 가게를 빼요'); setTimeout(() => { if (arm === id) { arm = ''; drawStores(); } }, 3000); return; }
    arm = ''; await X.set({ stores: L.filter(s => s.id !== id), last: S.last === id ? '' : S.last }); toast('뺐어요 · 다음에 올릴 때 사이트에서도 빠져요');
  });
}
function draw() {
  drawRun(); $('t-st').textContent = '🏪 가게' + (S.stores.length ? ' ' + S.stores.length : '');
  if (TAB === 'add') drawAdd(); else if (TAB === 'mine') drawMine(); else drawStores();
}
$('go').onclick = async () => { const u = $('url').value.trim(); if (!u) { toast('주소를 붙여 넣어 주세요'); return; } const r = await send({ t: 'biz-add', url: u }); toast(r && r.ok ? '읽기 시작했어요 · 창을 닫아도 계속 읽어요' : (r && r.why) || '시작하지 못했어요'); };
$('url').addEventListener('keydown', e => { if (e.key === 'Enter') $('go').click(); });
chrome.tabs.query({ active: true, currentWindow: true }, t => { const u = t && t[0] && t[0].url || ''; if (/^https:\/\/(smartstore|brand)\.naver\.com\/[\w.-]+/.test(u) && X.storeOf(u) !== X.storeOf(X.HOME)) $('url').value = u; });
load();

// 진단 복사: 도우미가 열어 본 화면마다 읽은 것 · 못 읽은 이유 (가게 · 상품 이름과 가격만 · 손님 정보 없음)
$('diag').onclick = async () => {
  const v = await X.get(['run', 'ours', 'oursErr', 'stores', 'optOn', 'dlog', 'upRes']);
  const out = { ver: chrome.runtime.getManifest().version, ua: navigator.userAgent.slice(0, 80), run: v.run, oursErr: v.oursErr, upRes: v.upRes,
    ours: v.ours ? { at: v.ours.at, n: v.ours.n, items: Object.fromEntries(Object.entries(v.ours.items || {}).map(([k, it]) => [k, { o: Object.keys(it.o).map(o => o + (it.o[o].so ? '(품절)' : '')), from: it.from, n: it.n, noOpt: it.noOpt, bad: it.bad }])) } : null,
    stores: (v.stores || []).map(s => ({ id: s.id, n: s.n, at: s.at, skip: s.skip, more: s.more, items: Object.fromEntries(Object.entries(s.items || {}).map(([k, it]) => [k, { o: it.o, from: it.from }])) })),
    optOn: v.optOn, log: (v.dlog || []).slice(-60) };
  const t = JSON.stringify(out);
  try { await navigator.clipboard.writeText(t); toast('진단 정보를 복사했어요 · 대화에 붙여 넣어 주세요'); }
  catch (e) { const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); toast('진단 정보를 복사했어요 · 대화에 붙여 넣어 주세요'); }
};
