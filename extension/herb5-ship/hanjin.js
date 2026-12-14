// 한진 n-Focus 화면 도우미 — ① 허브아이 엑셀 넣기 ② 송장번호 파일을 허브아이로 보내기
(() => {
  const TOP = window === window.top;
  const VER = chrome.runtime.getManifest().version;
  const txt = el => String((el && (el.innerText || el.textContent || el.value)) || '').replace(/\s+/g, '');
  const vis = el => { if (!el || !el.getClientRects().length) return false; const s = getComputedStyle(el); return s.visibility !== 'hidden' && s.display !== 'none'; };
  const u8of = b64 => { const s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };
  const b64of = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
  const wait = ms => new Promise(r => setTimeout(r, ms));

  // ---------- 페이지 쪽(hook.js)이 잡은 엑셀 ----------
  const blobs = new Map();
  window.addEventListener('message', e => {
    if (e.source !== window || !e.data || !e.data.h5hj) return; const d = e.data;
    if (d.h5hj === 'blob') { blobs.set(d.url, d); setTimeout(() => { const x = blobs.get(d.url); if (x && !x.sent) { x.sent = 1; send(x, ''); } }, 1500); }
    if (d.h5hj === 'name') { const x = blobs.get(d.url); if (x && !x.sent) { x.sent = 1; send(x, d.name); } else setTimeout(() => { const y = blobs.get(d.url); if (y && !y.sent) { y.sent = 1; send(y, d.name); } }, 800); }
  });
  function send(x, name) {
    const nm = name || ('한진_' + new Date().toTimeString().slice(0, 5).replace(':', '') + (/csv/.test(x.type) ? '.csv' : '.xlsx'));
    chrome.runtime.sendMessage({ t: 'cap', name: nm, b64: x.b64 });
  }

  // ---------- 파일 넣기 (모든 칸에서 시도 · 파일 칸이 있는 곳만 답해요) ----------
  const fileInputs = () => [...document.querySelectorAll('input[type=file]')];
  const pickInput = () => { const L = fileInputs(); return L.find(i => /xls|csv|sheet/i.test(i.accept || '')) || L.find(vis) || L[0]; };
  const bulkBtn = () => [...document.querySelectorAll('button,a,input[type=button],span,div')].find(el => /엑셀파일로일괄등록|엑셀일괄등록|일괄등록/.test(txt(el)) && txt(el).length <= 14 && vis(el));
  async function put(name, b64) {
    let inp = pickInput();
    if (!inp) { const b = bulkBtn(); if (!b) return null; b.click(); for (let i = 0; i < 20 && !inp; i++) { await wait(150); inp = pickInput(); } }
    if (!inp) return { ok: false, why: 'noinput' };
    const f = new File([u8of(b64)], name, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const dt = new DataTransfer(); dt.items.add(f); inp.files = dt.files;
    inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true }));
    return { ok: true, name, accept: inp.accept || '' };
  }

  // ---------- 화면 표에서 송장번호 읽기 ----------
  const COLS = [['받는분', /^(받는분|받으시는분|수하인|수하인명|받는사람|수령인)$/], ['전화번호', /^(전화번호|수하인전화번호|받는분전화)$/], ['휴대폰번호', /^(휴대폰번호|핸드폰|수하인휴대폰|휴대폰)$/], ['주소', /^(주소|수하인주소|받는분주소)$/], ['품목명', /^품목명$/], ['내품명', /^내품명$/], ['출고번호', /^출고번호$/], ['운송장번호', /^(운송장번호|송장번호|운송장)$/]];
  function gridRead() {
    const out = [];
    const tryRows = rows => {   // rows: [[셀 글자…]…] 첫 줄 = 머리글
      if (rows.length < 2) return;
      for (let h = 0; h < Math.min(rows.length, 3); h++) {
        const head = rows[h].map(c => c.replace(/\s+/g, '')), ix = COLS.map(([, rx]) => head.findIndex(x => rx.test(x)));
        if (ix[7] < 0 || (ix[0] < 0 && ix[1] < 0 && ix[2] < 0)) continue;
        rows.slice(h + 1).forEach(r => { const v = ix.map(i => i < 0 ? '' : String(r[i] || '').trim()); if (/\d{4}-?\d{4}-?\d{2,4}|\d{10,14}/.test(v[7])) out.push(v); });
        return;
      }
    };
    document.querySelectorAll('table').forEach(t => { if (!vis(t)) return; tryRows([...t.rows].map(r => [...r.cells].map(c => c.innerText || ''))); });
    // 머리글 표와 내용 표가 나뉜 화면(그리드) — 같은 칸 묶음 안에서 머리글 줄 + 내용 줄 합치기
    document.querySelectorAll('[role=grid],[class*=grid],[class*=Grid]').forEach(g => {
      const hr = g.querySelector('[role=row]'), rows = [...g.querySelectorAll('[role=row]')];
      if (hr && rows.length > 1) tryRows(rows.map(r => [...r.querySelectorAll('[role=columnheader],[role=gridcell],[role=cell]')].map(c => c.innerText || '')));
      const ts = [...g.querySelectorAll('table')]; if (ts.length >= 2) { const H = ts[0].rows[0]; if (H) ts.slice(1).forEach(t => tryRows([[...H.cells].map(c => c.innerText || '')].concat([...t.rows].map(r => [...r.cells].map(c => c.innerText || ''))))); }
    });
    const seen = new Set(); return out.filter(v => { const k = v[7].replace(/\D/g, ''); if (seen.has(k)) return false; seen.add(k); return true; });
  }

  const rowsN = () => { let n = 0; document.querySelectorAll('table tbody tr').forEach(tr => { if (!vis(tr)) return; const t = tr.innerText || ''; if (tr.cells && tr.cells.length >= 5 && /\d{2,4}-?\d{3,4}-?\d{4}|\d{5}/.test(t)) n++; }); return n; };
  const cnt = () => { const T = (document.body && document.body.innerText) || '', g = rx => { const m = T.match(rx); return m ? +m[1].replace(/,/g, '') : null; };
    return { tot: g(/Total\s*[:：]?\s*([\d,]+)/i), ok: g(/정상\s*(?:건수)?\s*[:：]?\s*([\d,]+)/), bad: g(/오류\s*(?:건수)?\s*[:：]?\s*([\d,]+)\s*건?/) }; };
  const rowsAll = () => { let n = 0; document.querySelectorAll('table tr').forEach(tr => { if (vis(tr) && tr.cells && tr.cells.length >= 5 && !tr.querySelector('th')) n++; }); return n; };
  const mask = t => String(t || '').replace(/\s+/g, ' ').replace(/\d{4,}/g, '#').slice(0, 80);
  const dlgs = () => [...document.querySelectorAll('[role=dialog],[role=alertdialog],.modal,.popup,.layer,[class*=Modal],[class*=Popup],[class*=Dialog],[class*=dialog],[class*=modal],[class*=popup]')].filter(vis).slice(0, 6).map(d => ({ cls: String(d.className || '').slice(0, 40), msg: mask(d.innerText).slice(0, 60), btns: [...d.querySelectorAll('button,a,input[type=button]')].map(txt).filter(t => t && t.length < 12).slice(0, 8) }));
  // ---------- 진단 (손님 정보는 빼고 화면 모양만) ----------
  function scan() {
    const heads = [];
    document.querySelectorAll('th,[role=columnheader]').forEach(h => { const t = txt(h); if (t && t.length < 12 && heads.length < 40 && !heads.includes(t)) heads.push(t); });
    const btns = [...document.querySelectorAll('button,a,input[type=button]')].map(txt).filter(t => /엑셀|일괄|저장|출력|List|송장|운송장|오류|합포/.test(t) && t.length < 20).slice(0, 30);
    return { url: location.href.replace(/[?#].*$/, ''), top: TOP, files: fileInputs().map(i => ({ acc: i.accept || '', vis: vis(i), id: i.id || i.name || '' })), heads, btns, tables: document.querySelectorAll('table').length, canvas: document.querySelectorAll('canvas').length, iframes: document.querySelectorAll('iframe').length, grid: gridRead().length, rowsN: rowsN(), rowsAll: rowsAll(), cnt: cnt(), dlg: dlgs() };
  }

  chrome.runtime.onMessage.addListener((m, s, reply) => {
    if (m.t === 'put') { if (!pickInput() && !bulkBtn()) return false; put(m.name, m.b64).then(r => reply(r)); return true; }
    if (m.t === 'ping') { if (!TOP) return false; reply({ ok: true, ver: VER, list: /\/release\/listup/.test(location.pathname) }); return false; }   // 맨 위 화면에 도우미가 살아 있는지
    if (m.t === 'scan') { reply(scan()); return false; }
    if (m.t === 'grid') { const g = gridRead(); if (!g.length) return false; reply({ rows: g }); return false; }
    return false;
  });

  if (!TOP) return;

  // ---------- 오른쪽 아래 도우미 칸 (맨 위 화면에만) ----------
  const host = document.createElement('div'); host.id = 'h5hj-host';
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>
    :host{all:initial}
    .w{position:fixed;right:16px;bottom:16px;z-index:2147483646;width:300px;max-width:calc(100vw - 32px);font:13px/1.45 -apple-system,'Malgun Gothic','Apple SD Gothic Neo',sans-serif;color:#1f2a24;background:#fff;border:1px solid #cfdcd2;border-radius:14px;box-shadow:0 10px 30px rgba(0,0,0,.18);word-break:keep-all;overflow:hidden}
    .hd{display:flex;align-items:center;gap:8px;padding:9px 12px;background:#2f6b45;color:#fff;cursor:pointer;user-select:none}
    .hd b{flex:1;font-size:13px}.hd .v{opacity:.7;font-size:11px}.hd .t{font-size:14px;line-height:1}
    .bd{padding:10px 12px;display:flex;flex-direction:column;gap:10px;max-height:min(70vh,520px);overflow:auto}
    .w.min .bd{display:none}.w.min{width:auto}
    .sec{display:flex;flex-direction:column;gap:6px}.sec h4{margin:0;font-size:12px;color:#5b6b60;font-weight:700}
    .f{display:flex;align-items:center;gap:6px;padding:7px 9px;border:1px solid #e2ebe4;border-radius:9px;background:#f6faf7}
    .f .n{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600}.f small{color:#7a877e;white-space:nowrap}
    button{all:unset;box-sizing:border-box;cursor:pointer;text-align:center;border-radius:9px;padding:8px 10px;font-weight:700;font-size:13px;background:#eef4f0;color:#24563a;border:1px solid #cfdcd2;white-space:nowrap}
    button.pri{background:#2f6b45;color:#fff;border-color:#2f6b45}button.sm{padding:4px 8px;font-size:12px}
    button:hover{filter:brightness(.96)}button:focus-visible{outline:2px solid #2f6b45;outline-offset:2px}
    .row{display:flex;gap:6px;flex-wrap:wrap}.row>button{flex:1}
    .msg{font-size:12px;color:#5b6b60;min-height:0}.msg.ok{color:#2f6b45;font-weight:700}.msg.err{color:#c0392b;font-weight:700}
    .hint{font-size:12px;color:#7a877e}
    .ft{display:flex;justify-content:space-between;gap:6px;border-top:1px solid #eef2ef;padding-top:8px}
    .ft button{background:none;border:none;color:#7a877e;font-weight:500;font-size:12px;padding:2px 4px}
    @media (prefers-color-scheme:dark){.w{background:#1c231f;color:#e6efe8;border-color:#34423a}.f{background:#232c27;border-color:#34423a}button{background:#26332b;color:#cfe6d6;border-color:#3a4a40}button.pri{background:#3d8a59;border-color:#3d8a59;color:#fff}.sec h4,.msg,.hint,.f small,.ft button{color:#9fb0a5}.msg.ok{color:#7fd19c}.msg.err{color:#ff8a80}.ft{border-color:#2c3630}}
  </style>
  <div class="w" id="w"><div class="hd" id="hd"><b>허브아이 택배 도우미</b><span class="v">${VER}</span><span class="t" id="tg">▾</span></div>
    <div class="bd">
      <div class="sec"><h4>① 허브아이 엑셀 → 한진</h4><div id="ship"></div></div>
      <div class="sec"><h4>② 송장번호 → 허브아이</h4><div id="cap"></div>
        <div class="row"><button id="grid" type="button">화면 표에서 읽기</button><button id="pick" type="button">파일 고르기</button></div>
        <input type="file" id="fi" accept=".xlsx,.xls,.csv" hidden></div>
      <div class="msg" id="msg"></div>
      <div class="ft"><button id="site" type="button">허브아이 열기</button><button id="diag" type="button">진단 복사</button></div>
    </div></div>`;
  (document.body || document.documentElement).appendChild(host);
  const $ = id => root.getElementById(id), W = $('w');
  const say = (t, c) => { const m = $('msg'); m.className = 'msg' + (c ? ' ' + c : ''); m.textContent = t; };
  const hm = at => { const d = new Date(at); return d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0'); };
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  try { if (localStorage.getItem('h5hj_min') === '1') W.classList.add('min'); } catch (e) {}
  $('hd').onclick = () => { W.classList.toggle('min'); $('tg').textContent = W.classList.contains('min') ? '▴' : '▾'; try { localStorage.setItem('h5hj_min', W.classList.contains('min') ? '1' : '0'); } catch (e) {} };
  $('tg').textContent = W.classList.contains('min') ? '▴' : '▾';

  async function draw() {
    const { ship, cap = [] } = await chrome.storage.local.get(['ship', 'cap']);
    $('ship').innerHTML = ship && Date.now() - ship.at < 30 * 60e3
      ? `<div class="f"><span class="n" title="${esc(ship.name)}">${esc(ship.name)}</span><small>${hm(ship.at)}</small></div><div class="row" style="margin-top:6px"><button class="pri" id="put" type="button">📥 한진에 넣기</button></div>`
      : `<div class="hint">허브아이 정리 화면에서 [한진] 버튼(트럭)을 누르면 여기로 와요</div>`;
    const L = cap.filter(x => Date.now() - x.at < 30 * 60e3);
    $('cap').innerHTML = L.length ? L.map((x, i) => `<div class="f"><span class="n" title="${esc(x.name)}">${esc(x.name)}</span><small>${hm(x.at)}</small>${x.b64 ? `<button class="sm pri" data-cap="${i}" type="button">보내기</button>` : ''}</div>${x.b64 ? '' : `<div class="hint">이 파일은 바로 못 읽었어요 · [파일 고르기]로 다운로드 폴더의 파일을 골라 주세요</div>`}`).join('')
      : `<div class="hint">송장을 뽑은 뒤 [합포 List 저장]처럼 엑셀로 저장하면 여기에 떠요</div>`;
    const p = $('put'); if (p) p.onclick = () => doPut(ship);
    root.querySelectorAll('[data-cap]').forEach(b => b.onclick = () => toSite(L[+b.dataset.cap].name, L[+b.dataset.cap].b64));
  }
  chrome.storage.onChanged.addListener((ch, a) => { if (a === 'local' && (ch.ship || ch.cap)) draw(); });
  draw();

  async function doPut(ship) {
    say('한진 화면에 넣는 중…');
    let r = await put(ship.name, ship.b64).catch(() => null);   // 맨 위 화면에 파일 칸이 있으면 바로
    if (!r) r = await chrome.runtime.sendMessage({ t: 'put', name: ship.name, b64: ship.b64 }).catch(() => null);   // 아니면 안쪽 칸들
    if (r && r.ok) { say('넣었어요 · 한진 화면에서 올리기(확인)를 누르고 Total · 정상 · 오류 건수를 봐 주세요', 'ok'); chrome.runtime.sendMessage({ t: 'shipdone', name: ship.name }); }
    else say(r && r.why === 'noinput' ? '[엑셀파일로 일괄등록] 창은 열었는데 파일 칸을 못 찾았어요 · [진단 복사]를 눌러 보내 주세요' : '파일 넣는 칸을 못 찾았어요 · 출고관리 › 출력자료등록 화면에서 다시 눌러 주세요', 'err');
  }
  function toSite(name, b64) { chrome.runtime.sendMessage({ t: 'inv', name, b64 }).then(r => say(r && r.ok ? '허브아이로 보냈어요 · 허브아이 송장 등록 칸에서 확인해 주세요' : '보내지 못했어요', r && r.ok ? 'ok' : 'err')).catch(() => say('보내지 못했어요', 'err')); }

  $('grid').onclick = async () => {
    let rows = gridRead();
    if (!rows.length) { const r = await chrome.runtime.sendMessage({ t: 'gridall' }).catch(() => null); rows = (r && r.rows) || []; }
    if (!rows.length) { say('화면 표에서 운송장번호 칸을 못 찾았어요 · [합포 List 저장]으로 내려받거나 [파일 고르기]를 써 주세요', 'err'); return; }
    const q = v => /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
    const csv = '﻿' + [COLS.map(c => c[0])].concat(rows).map(r => r.map(q).join(',')).join('\r\n');
    const u8 = new TextEncoder().encode(csv);
    toSite('한진화면_' + rows.length + '건.csv', b64of(u8));
    say('송장 ' + rows.length + '건을 허브아이로 보냈어요', 'ok');
  };


  // ---------- 📦 택배 한 번에 (허브아이 [▶ 시작]에서 온 엑셀일 때만 · 사람이 누르던 한진 버튼을 같은 순서로 눌러요) ----------
  // 엑셀 넣기 → 목록이 뜨면 오류 건수 보기 → [운송장 즉시출력] → (사장님이 프로그램에서 인쇄 · 허브아이 [다 뽑았어요]) → [합포 List 저장] → 받은 파일을 허브아이로
  const LIST = /\/release\/listup/.test(location.pathname), ME = Math.random().toString(36).slice(2);
  const A = { id: '', ph: '', t0: 0, stop: false, busy: false };
  const st = async r => { await chrome.storage.local.set({ run: Object.assign({ id: A.id, at: Date.now(), own: ME }, r) });
    try { const { hist = [] } = await chrome.storage.local.get('hist'); hist.unshift({ at: Date.now(), t: '한 번에 · ' + r.k + ' ' + r.st + ' · ' + mask(r.msg || r.why || '') }); await chrome.storage.local.set({ hist: hist.slice(0, 30) }); } catch (e) {} };
  const btnOf = name => [...document.querySelectorAll('button,a,input[type=button],input[type=submit],span,div,li')].filter(el => txt(el) === name && vis(el)).sort((a, b) => a.querySelectorAll('*').length - b.querySelectorAll('*').length)[0];
  const press = el => { try { el.scrollIntoView({ block: 'center' }); } catch (e) {} ['pointerdown', 'mousedown', 'pointerup', 'mouseup'].forEach(t => el.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, view: window }))); el.click(); };
  async function aStart(ship) {
    if (A.busy || !LIST) return;
    const { run } = await chrome.storage.local.get('run');
    if (run && run.id === ship.auto && run.own && run.own !== ME && Date.now() - run.at < 20000) return;   // 다른 한진 탭이 하는 중
    A.id = ship.auto; A.stop = false; A.busy = true;
    try {
      await st({ k: 'hj', st: 'run', msg: '한진에 엑셀 넣는 중' });
      let r = await put(ship.name, ship.b64).catch(() => null);
      if (!r) r = await chrome.runtime.sendMessage({ t: 'put', name: ship.name, b64: ship.b64 }).catch(() => null);
      if (!r || !r.ok) { await st({ k: 'hj', st: 'bad', msg: '엑셀을 못 넣었어요', why: '한진 화면에 엑셀을 못 넣었어요 · 한진 탭에서 [엑셀파일로 일괄등록]으로 직접 넣고 [이어서 하기]를 눌러 주세요' }); A.ph = 'put'; return; }
      chrome.runtime.sendMessage({ t: 'shipdone', name: ship.name }); say('택배 한 번에 · 엑셀을 넣었어요', 'ok');
      await aCheck();
    } finally { A.busy = false; }
  }
  async function aCheck() {   // 목록이 뜰 때까지 기다리고 오류 건수를 봐요
    A.ph = 'list'; await st({ k: 'hj', st: 'run', msg: '한진 목록이 뜨기를 기다리는 중 · 한진 화면에 창이 뜨면 [확인]을 눌러 주세요', slow: 1 });
    let n = 0; for (let i = 0; i < 90 && !A.stop; i++) { n = rowsN() || ((cnt().tot || 0) > 0 ? rowsAll() || cnt().tot : 0); if (n) { await wait(1500); n = rowsN() || rowsAll() || cnt().tot || n; break; } await wait(1000); }
    if (A.stop) return;
    if (!n) { await st({ k: 'hj', st: 'bad', msg: '목록이 안 보여요', why: '엑셀을 넣었는데 한진 목록이 안 보여요 · 한진 화면을 확인하고 [이어서 하기]를 눌러 주세요' }); return; }
    const c = cnt(), sum = c.tot != null ? `Total ${c.tot} · 정상 ${c.ok != null ? c.ok : '?'} · 오류 ${c.bad != null ? c.bad : 0}` : `목록 ${n}줄`;
    if (c.bad) { A.ph = 'err'; await st({ k: 'hj', st: 'bad', msg: sum, why: `한진에서 오류 ${c.bad}건이 나와서 멈췄어요 · 한진 화면에서 오류 줄을 고치거나 빼고 [이어서 하기]를 눌러 주세요` }); return; }
    await aPrint(sum);
  }
  async function aPrint(sum) {   // [운송장 즉시출력]
    const b = btnOf('운송장즉시출력');
    if (!b) { A.ph = 'err'; await st({ k: 'hj', st: 'bad', msg: sum, why: '[운송장 즉시출력] 버튼을 못 찾았어요 · 한진 화면에서 직접 눌러 출력하고 [다 뽑았어요]를 눌러 주세요' }); return; }
    press(b); A.ph = 'print';
    await st({ k: 'print', st: 'wait', hj: sum, msg: '한진 프로그램에서 [인쇄]를 눌러 주세요 · 다 뽑으면 [다 뽑았어요]' });
  }
  async function aSave() {   // 다 뽑았어요 → [합포 List 저장] → 받은 파일을 허브아이로
    A.ph = 'inv'; A.t0 = Date.now();
    const b = btnOf('합포List저장');
    if (b) { press(b); await st({ k: 'inv', st: 'run', msg: '합포 List 저장 중' }); }
    else await st({ k: 'inv', st: 'bad', why: '[합포 List 저장] 버튼을 못 찾았어요 · 한진 화면에서 직접 눌러 주세요 · 저장하면 저절로 이어가요' });
    setTimeout(async () => { if (A.ph === 'inv' && !A.stop) await st({ k: 'inv', st: 'bad', why: '송장 파일이 안 왔어요 · 한진 화면에서 [합포 List 저장]을 눌러 주세요 · 저장하면 저절로 이어가요' }); }, 45000);
  }
  async function aCap(L) {   // 합포 List 저장으로 받은 파일
    if (A.ph !== 'inv' || A.stop) return;
    const x = (L || []).find(c => c.at >= A.t0 - 3000); if (!x) return;
    if (!x.b64) { A.ph = 'done'; await st({ k: 'inv', st: 'bad', why: '받은 파일을 바로 못 읽었어요 · [송장 파일 직접 올리기]로 다운로드 폴더의 파일을 골라 주세요' }); return; }
    A.ph = 'done'; toSite(x.name, x.b64); await st({ k: 'inv', st: 'ok', msg: '송장 파일을 허브아이로 보냈어요' });
  }
  if (TOP && LIST) {
    const go = async () => { const { ship } = await chrome.storage.local.get('ship'); if (ship && ship.auto && ship.b64 && Date.now() - ship.at < 30 * 60e3) aStart(ship); };
    chrome.storage.onChanged.addListener(async (ch, a) => {
      if (a !== 'local') return;
      if (ch.ship && ch.ship.newValue && ch.ship.newValue.auto) go();
      if (ch.cap && ch.cap.newValue) aCap(ch.cap.newValue);
      const c = ch.runctl && ch.runctl.newValue; if (!c || !c.id) return;
      if (!A.id) { const { run } = await chrome.storage.local.get('run'); if (!run || run.id !== c.id) return; A.id = c.id; }   // 한진 화면이 새로 열렸어도 이어서 해요
      if (c.id !== A.id) return;
      if (c.act === 'stop') { A.stop = true; A.ph = ''; say('택배 한 번에를 멈췄어요'); }
      else if (c.act === 'printed') { A.stop = false; aSave(); }
      else if (c.act === 'go' && !A.busy) { A.stop = false; if (A.ph === 'put') { const { ship } = await chrome.storage.local.get('ship'); if (ship && ship.auto === A.id) aStart(ship); else aCheck(); } else aCheck(); }
    });
    setTimeout(go, 1200);
  }

  $('pick').onclick = () => $('fi').click();
  $('fi').onchange = async () => { const f = $('fi').files[0]; $('fi').value = ''; if (!f) return; toSite(f.name, b64of(new Uint8Array(await f.arrayBuffer()))); };
  $('site').onclick = () => chrome.runtime.sendMessage({ t: 'open', what: 'site' });
  $('diag').onclick = async () => {
    const fr = await chrome.runtime.sendMessage({ t: 'scan' }).catch(() => null);
    const { cap = [], ship, hist = [] } = await chrome.storage.local.get(['cap', 'ship', 'hist']);
    const d = { ver: VER, at: new Date().toISOString(), frames: fr || [scan()], ship: ship ? { name: ship.name, at: ship.at } : null, cap: cap.map(x => ({ name: x.name, at: x.at, via: x.via, has: !!x.b64 })), hist: hist.slice(0, 10) };
    const t = JSON.stringify(d, null, 1);
    try { await navigator.clipboard.writeText(t); say('진단을 복사했어요 · 대화에 붙여 넣어 주세요 (손님 정보는 없어요)', 'ok'); }
    catch (e) { const ta = document.createElement('textarea'); ta.value = t; root.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); say('진단을 복사했어요', 'ok'); }
  };
})();
