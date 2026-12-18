// 탭별 "기능 후보" — 나중에 추가할 기능을 골라 저장
//   ☁ Cloudflare — 누가 어디서 열든 저장하면 한곳에 모여요(공유 키 없음). 기능 후보 JSON만 보내요(거래처 데이터 X)
//   + 로컬 서버로 열면 이 앱 폴더의 wishlist.json에도 (예전 그대로)
//   + 언제나 이 브라우저(localStorage)에도 — 클라우드가 안 되면 여기 두었다가, 다시 연결되면 합쳐서 올려요
(() => {
  const W = window.WISH; if (!W) return;
  const LS = 'wish-' + W.app;
  const OFF = !/^https?:$/.test(location.protocol);   // HTML 파일 하나로 열었을 때 (서버 없음) → /api/wishlist는 안 씀
  const CLOUD = String(window.WISH_CLOUD || 'https://wish-store.lemontea9605.workers.dev').replace(/\/+$/, '');
  const BASE_LS = LS + ':cloud', PEND_LS = LS + ':pend';
  let saved = { tabs: {} };      // 서버에 저장된 것
  let draft = { tabs: {} };      // 패널에서 고치는 중인 것
  let view = 'tab', open = false;
  const clone = o => JSON.parse(JSON.stringify(o));
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const SP = Object.keys(W.tabs).filter(k => k[0] === '_');   // 탭이 아닌 별도 칸 (두 앱 연동 · 홈 화면)
  const isSp = () => view[0] === '_';
  const cur = () => isSp() ? view : (route() || Object.keys(W.tabs)[0]);
  const route = () => { const r = location.hash.replace('#/', '') || 'home'; return W.tabs[r] && r[0] !== '_' ? r : null; };
  const picked = (d, r) => (d.tabs[r] && d.tabs[r].picked) || [];
  const notes = (d, r) => (d.tabs[r] && d.tabs[r].notes) || {};
  const noteCount = (d, r) => Object.values(notes(d, r)).filter(Boolean).length;
  const openNote = new Set();   // + 눌러 펼친 줄
  const total = d => Object.keys(W.tabs).reduce((n, r) => n + picked(d, r).length, 0);
  const dirty = () => JSON.stringify(norm(draft)) !== JSON.stringify(norm(saved));
  const norm = d => Object.keys(W.tabs).map(r => [picked(d, r).slice().sort((a, b) => a - b), (d.tabs[r] && d.tabs[r].memo) || '', Object.entries(notes(d, r)).filter(([, v]) => v).sort()]);

  // ---------- 클라우드 저장 ----------
  const lsGet = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const lsSet = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } };
  let cloud = 'wait';   // wait 확인 중 · on 연결됨 · down 연결 안 됨
  const hasAny = d => !!(d && d.tabs && Object.keys(d.tabs).length);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const isObj = x => x && typeof x === 'object' && !Array.isArray(x);
  // 세 갈래 합치기: base(마지막으로 서버와 같았던 것) · mine(내 것) · theirs(서버 것)
  // 한쪽만 바꾼 칸은 바꾼 쪽 · 체크 목록은 더한 것 · 뺀 것을 둘 다 살림 · 같은 칸을 둘 다 바꾸면 내 것
  function merge3(base, mine, theirs) {
    if (same(mine, theirs) || same(theirs, base)) return clone(mine === undefined ? null : mine);
    if (same(mine, base)) return clone(theirs);
    if (isObj(mine) && isObj(theirs)) {
      const b = isObj(base) ? base : {}, out = {};
      new Set([...Object.keys(theirs), ...Object.keys(mine)]).forEach(k => {
        const inM = k in mine, inT = k in theirs, inB = k in b;
        if (!inM && inB && (!inT || same(theirs[k], b[k]))) return;   // 내가 지움
        if (!inT && inB && (!inM || same(mine[k], b[k]))) return;     // 남이 지움
        out[k] = !inM ? clone(theirs[k]) : !inT ? clone(mine[k]) : merge3(inB ? b[k] : undefined, mine[k], theirs[k]);
      });
      return out;
    }
    if (Array.isArray(mine) && Array.isArray(theirs)) {
      const s = JSON.stringify, B = new Set((Array.isArray(base) ? base : []).map(s)), M = new Set(mine.map(s)), T = new Set(theirs.map(s));
      return [...theirs.filter(x => !(B.has(s(x)) && !M.has(s(x)))), ...mine.filter(x => !B.has(s(x)) && !T.has(s(x)))].map(clone);
    }
    return clone(mine);
  }
  // 고른 것(draft 모양) → 저장할 모양 (항목 글자는 늘 다시 만들어요)
  function build(d) {
    const out = { app: W.app, title: W.title, savedAt: new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 19), tabs: {} };
    Object.keys(W.tabs).forEach(r => { const p = [...new Set(picked(d, r))].filter(i => W.tabs[r].items[i] != null).sort((a, b) => a - b), m = (d.tabs[r] && d.tabs[r].memo) || ''; const ns = {}; Object.entries(notes(d, r)).forEach(([i, v]) => { if (v && String(v).trim()) ns[i] = String(v).trim(); }); if (p.length || m || Object.keys(ns).length) out.tabs[r] = { name: W.tabs[r].name, picked: p, items: p.map(i => W.tabs[r].items[i] + (W.tabs[r].tags ? ` [${W.tabs[r].tags[i]}]` : '') + (ns[i] ? ` — 메모: ${ns[i]}` : '')), notes: ns, memo: m }; });
    return out;
  }
  const core = d => d && d.tabs ? Object.fromEntries(Object.entries(d.tabs).map(([k, v]) => [k, { picked: v.picked || [], notes: v.notes || {}, memo: v.memo || '' }])) : {};
  const mergeDocs = (base, mine, theirs) => { const out = build({ tabs: merge3(core(base), core(mine), core(theirs)) }); return out; };
  function call(method, body) {
    return fetch(CLOUD + '/wish/' + W.app, { method, cache: 'no-store', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined })
      .then(r => r.json().catch(() => ({})).then(j => { j._s = r.status; return j; }));
  }
  const fail = () => { cloud = 'down'; return false; };
  // 서버에 올리기 — 다른 사람이 먼저 저장했으면(409) 합쳐서 다시. 성공하면 합친 문서를 돌려줘요
  function push(doc, n = 0) {
    const base = lsGet(BASE_LS) || { rev: 0, data: null };
    return call('PUT', { base: base.rev, data: doc }).then(j => {
      if (j._s === 200) { cloud = 'on'; lsSet(BASE_LS, { rev: j.rev, data: doc }); lsSet(PEND_LS, null); return doc; }
      if (j._s === 409 && n < 3) { const m = mergeDocs(base.data, doc, j.data); lsSet(BASE_LS, { rev: j.rev, data: j.data }); lsSet(LS, m); return push(m, n + 1); }
      return fail(j);
    }, () => fail());
  }
  // 서버 것 받아 오기 — 내 쪽에 못 올린 변경이 있으면 합쳐서 올려요
  function pull() {
    return call('GET').then(j => {
      if (j._s !== 200) return fail(j) || null;
      cloud = 'on';
      const local = lsGet(LS), base = lsGet(BASE_LS);
      if (!j.rev) return hasAny(local) ? push(local) : null;                                  // 클라우드가 비었으면 처음 한 번 올리기
      if (base && base.rev === j.rev && !lsGet(PEND_LS)) return null;                          // 바뀐 것 없음
      if (hasAny(local) && (lsGet(PEND_LS) || !base) && !same(core(local), core(j.data))) {    // 못 올린 변경 · 이 브라우저에서 처음 연결
        lsSet(BASE_LS, { rev: j.rev, data: j.data });
        return push(mergeDocs(base ? base.data : null, local, j.data));
      }
      lsSet(BASE_LS, { rev: j.rev, data: j.data }); lsSet(PEND_LS, null); lsSet(LS, j.data);
      return j.data;
    }, () => fail() || null);
  }
  // 받은 것을 화면에 — 패널에서 고치는 중이면 고친 것과 합쳐요
  function adopt(doc) {
    if (!doc || !doc.tabs) return;
    const was = saved; saved = doc; lsSet(LS, doc);
    if (open) { draft = dirty() ? { tabs: core(mergeDocs(was, draft, doc)) } : clone(saved); paint(); }
    badge();
  }
  const cloudMsg = () => ({ wait: '클라우드 확인 중', on: '☁ 클라우드에 모여요', down: '클라우드 연결 안 됨 — 이 브라우저에만 (눌러서 다시 연결)' })[cloud];
  let pulling = null;
  const refresh = () => pulling || (pulling = pull().then(d => { pulling = null; if (d) adopt(d); else if (open) paint(); }, () => { pulling = null; }));

  const css = document.createElement('style');
  css.textContent = `
  #wishBtn{position:fixed;right:20px;bottom:20px;z-index:90;display:flex;align-items:center;gap:8px;border:0;border-radius:999px;background:#1B2232;color:#fff;font:inherit;font-size:14.5px;font-weight:700;padding:12px 18px;cursor:pointer;box-shadow:0 8px 24px rgba(15,25,45,.3)}
  #wishBtn i{font-style:normal;background:#F2B705;color:#3A2A00;border-radius:999px;padding:1px 8px;font-size:12.5px}
  #wishBtn i.z{background:#3A445A;color:#C9D3E3}
  #wishDim{display:none!important}
  #wishPanel{position:fixed;top:0;right:0;bottom:0;width:var(--wishW,420px);background:#fff;z-index:96;display:none;flex-direction:column;box-shadow:-6px 0 24px rgba(15,25,45,.16);border-left:1px solid #DCE3EE;color:#1A2333;font-size:15px;word-break:keep-all;container-type:inline-size}
  .wish-on #wishPanel{display:flex} .wish-on #wishBtn{display:none!important}
  /* 옆 창: 앱 화면을 왼쪽으로 밀어 두고 그대로 쓰기 */
  html.wish-side body{margin-right:var(--wishW)!important}
  html.wish-side :is(.bnav,.ov){right:var(--wishW)!important}
  html.wish-side :is(.obar,.ow .ocur:not(.ocur-empty)){right:calc(var(--wishW) + 12px)!important}
  html.wish-side .toast{left:calc((100% - var(--wishW)) / 2)!important}
  /* 좁은 화면: 아래에서 올라오는 창 · 앱 화면은 그 위에서 그대로 */
  html.wish-sheet #wishPanel{top:auto;left:0;width:auto;height:var(--wishH);border-left:0;border-top:1px solid #DCE3EE;border-radius:16px 16px 0 0;box-shadow:0 -8px 24px rgba(15,25,45,.18)}
  html.wish-sheet body{padding-bottom:var(--wishH)!important}
  html.wish-sheet .bnav{bottom:var(--wishH)!important}
  html.wish-sheet :is(.obar,.ow .ocur:not(.ocur-empty)){bottom:calc(var(--wishH) + 12px)!important}
  html.wish-sheet .toast{bottom:calc(var(--wishH) + 16px)!important}
  html.wish-sheet .ov{bottom:var(--wishH)!important}
  html.wish-sheet .wp-h{padding:12px 16px 10px} html.wish-sheet .wp-h small{display:none} html.wish-sheet .wp-seg{margin-top:8px}
  html.wish-sheet .wp-b{padding:10px 16px} html.wish-sheet .wp-f{padding:8px 14px}
  .wp-h{padding:18px 20px 12px;border-bottom:1px solid #E3EAF3}
  .wp-h .t{display:flex;align-items:center;gap:8px}
  .wp-h h3{margin:0;font-size:19px}
  .wp-h small{display:block;color:#5A6680;font-size:13px;margin-top:3px}
  .wp-x{margin-left:auto;border:0;background:#EEF2F8;border-radius:10px;width:34px;height:34px;cursor:pointer;font-size:15px}
  .wp-seg{display:flex;gap:4px;background:#EEF2F8;border-radius:12px;padding:4px;margin-top:12px}
  .wp-seg button{flex:1;white-space:nowrap;font-size:13px!important;padding:8px 4px!important;border:0;background:transparent;border-radius:9px;padding:8px;font:inherit;font-size:14px;font-weight:700;color:#5A6680;cursor:pointer}
  .wp-seg button.on{background:#fff;color:#1A2333;box-shadow:0 1px 3px rgba(0,0,0,.12)}
  .wp-b{flex:1;overflow-y:auto;padding:12px 20px}
  .wp-row{position:relative;border-radius:10px;margin-bottom:2px}
  .wp-row.hot{background:#FFF8E1}
  .wp-row.ck{outline:2px solid #2F6FAE;outline-offset:-2px}
  .wp-row .wp-it{padding-right:46px}
  .wp-plus{position:absolute;right:8px;top:6px;width:30px;height:30px;border-radius:9px;border:1px solid #CFDAE8;background:#fff;color:#2F6FAE;font:inherit;font-size:17px;font-weight:700;line-height:1;cursor:pointer;display:grid;place-items:center}
  .wp-plus:hover{background:#EAF2FA}
  .wp-plus.has{background:#2F6FAE;color:#fff;border-color:#2F6FAE;font-size:14px}
  .wp-plus.op{background:#EEF2F8;color:#46526A}
  .wp-nt{display:block;width:calc(100% - 20px);margin:0 10px 10px 42px;width:calc(100% - 52px);min-height:58px;border:1px solid #9FC0DF;border-radius:9px;padding:8px 10px;font:inherit;font-size:14px;resize:vertical;background:#fff}
  .wp-ntv{margin:-2px 10px 8px 42px;font-size:13.5px;color:#1F5A93;background:#EEF5FC;border-radius:8px;padding:5px 9px;cursor:pointer;white-space:pre-wrap}
  .wp-g .wp-ntv{margin:3px 0 4px;cursor:default}
  .wp-it{display:flex;gap:10px;align-items:flex-start;padding:9px 10px;border-radius:10px;cursor:pointer;line-height:1.4}
  .wp-it:hover{background:#F4F7FB}
  
  .wp-it input{width:18px;height:18px;margin-top:2px;flex:none;accent-color:#2F6FAE}
  .wp-it .n{flex:none;width:22px;height:22px;border-radius:7px;background:#EEF2F8;color:#5A6680;font-size:12px;font-weight:700;display:grid;place-items:center}
  .wp-row.hot .n{background:#F2B705;color:#3A2A00}
  
  .wp-q{display:flex;gap:8px;margin:2px 0 8px}
  .wp-q button{border:1px solid #D6DEEA;background:#fff;border-radius:9px;padding:5px 10px;font:inherit;font-size:13px;cursor:pointer}
  .wp-tag{display:inline-block;margin-left:6px;font-style:normal;font-size:12px;font-weight:600;color:#1F5A93;background:#E3EEF9;border-radius:7px;padding:1px 7px;white-space:nowrap}
  .wp-memo{width:100%;min-height:64px;margin-top:10px;border:1px solid #D6DEEA;border-radius:10px;padding:9px 11px;font:inherit;font-size:14px;resize:vertical}
  .wp-lbl{font-size:13px;font-weight:700;color:#46526A;margin-top:12px}
  .wp-g{margin-bottom:16px}
  .wp-g h4{margin:0 0 6px;font-size:15px;display:flex;gap:6px;align-items:center}
  .wp-g h4 button{margin-left:auto;border:0;background:#EEF2F8;border-radius:8px;padding:3px 9px;font:inherit;font-size:12.5px;cursor:pointer}
  .wp-g li{font-size:14.5px;padding:3px 0}
  .wp-g ol{margin:0;padding-left:20px}
  .wp-g .m{font-size:13.5px;color:#5A6680;margin-top:4px;background:#F4F7FB;border-radius:8px;padding:6px 9px}
  .wp-empty{color:#5A6680;text-align:center;padding:30px 0}
  .wp-f{border-top:1px solid #E3EAF3;padding:12px 20px;display:flex;align-items:center;gap:10px}
  .wp-f span{font-size:13px;color:#5A6680}
  .wp-f span.dirty{color:#B4531B;font-weight:700}
  .wp-f .wp-io{border:1px solid #CFDAE8;background:#fff;color:#1F5A93;border-radius:10px;font:inherit;font-size:13px;font-weight:600;padding:7px 10px;cursor:pointer;white-space:nowrap}
  .wp-f .wp-io:hover{background:#EAF2FA}
  .wp-f span{flex:1;min-width:0}
  .wp-f button[data-w=save]{margin-left:auto;border:0;border-radius:12px;background:#2F6FAE;color:#fff;font:inherit;font-size:15px;font-weight:700;padding:11px 22px;cursor:pointer}
  .wp-f button:disabled{opacity:.45;cursor:default}
  .wp-f .wp-key{flex:none;width:36px;padding:7px 0;text-align:center}
  .wp-f .wp-key.bad{border-color:#E3A27A;background:#FFF4EC}
  @media (max-width:720px){ #wishBtn{bottom:84px;right:12px;padding:10px 14px;font-size:13.5px} }
  @container (max-width:420px){ .wp-f{gap:6px;padding:10px 14px} .wp-f span{font-size:12px} .wp-f .wp-io{padding:7px 8px} .wp-f .wp-key{width:32px} .wp-f button[data-w=save]{padding:11px 16px} }
  @container (max-width:380px){ .wp-f{flex-wrap:wrap;row-gap:6px} .wp-f span{flex:1 0 100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis} .wp-f button[data-w=save]{padding:9px 16px} .wp-h{padding:14px 14px 10px} .wp-b{padding:10px 12px} }`;
  document.head.appendChild(css);

  const btn = document.createElement('button'); btn.id = 'wishBtn'; btn.type = 'button';
  const dim = document.createElement('div'); dim.id = 'wishDim';
  const pan = document.createElement('aside'); pan.id = 'wishPanel'; pan.setAttribute('aria-label', '추가 기능 후보');
  document.body.append(btn, dim, pan);
/*@PV@*/

  function badge() {
    const r = route(); btn.style.display = r && document.querySelector('#root') && !document.querySelector('.login') ? '' : 'none';
    const n = r ? picked(saved, r).length : 0;
    btn.innerHTML = `＋ 기능 후보 <i class="${n ? '' : 'z'}">${n}/20</i>`;
  }
  const EYE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  const eyeBtn = (r, i, x) => `<button class="wp-eye ${pvHas(r, i) ? 'on' : ''}" data-w="eye" data-k="${r}:${i}" aria-pressed="${pvHas(r, i)}" aria-label="${esc(x)} 미리보기" title="앱 화면에 미리보기 켜고 끄기">${EYE}</button>`;
  function paint() {
    const r = cur(), T = W.tabs[r], p = picked(draft, r), all = total(draft), hot = T.hot || 3, pt = picked(draft, route() || Object.keys(W.tabs)[0]).length;
    const at = (saved.savedAt ? `저장됨 ${saved.savedAt.slice(5, 16).replace('T', ' ')}` : '아직 저장 안 함') + (cloud === 'down' ? ' · 이\u00a0기기만' : '');
    let body;
    if (view !== 'all') {
      body = `<div class="wp-q"><button data-w="all">추천 ${hot}개만</button><button data-w="none">모두 해제</button><button class="wp-pvoff" data-w="pvoff" ${pvSet.size ? '' : 'hidden'} title="켜 둔 미리보기를 모두 꺼요">👁 <span class="lg">미리보기 </span>끄기 <b>${pvSet.size}</b></button></div>
        ${T.items.map((x, i) => { const nt = notes(draft, r)[i] || '', op = openNote.has(r + ':' + i); return `<div class="wp-row ${i < hot ? 'hot' : ''} ${p.includes(i) ? 'ck' : ''}"><label class="wp-it"><input type="checkbox" data-w="ck" data-i="${i}" ${p.includes(i) ? 'checked' : ''}><span class="n">${i < hot ? '★' : i + 1}</span><span>${esc(x)}${T.tags ? `<em class="wp-tag">${esc(T.tags[i])}</em>` : ''}</span></label>${eyeBtn(r, i, x)}<button class="wp-plus ${nt ? 'has' : ''} ${op ? 'op' : ''}" data-w="pl" data-i="${i}" aria-label="${esc(x)} 메모" aria-expanded="${op}" title="이 기능에 메모">${op ? '−' : nt ? '✎' : '+'}</button>${op ? `<textarea class="wp-nt" data-w="nt" data-i="${i}" placeholder="이 기능에 대한 메모 (예: 버튼은 맨 위에, 금요일까지)">${esc(nt)}</textarea>` : nt ? `<div class="wp-ntv" data-w="pl" data-i="${i}">${esc(nt)}</div>` : ''}</div>`; }).join('')}
        <div class="wp-lbl">${isSp() ? esc(T.name) : '이 탭'} 요청 메모</div><textarea class="wp-memo" data-w="memo" placeholder="예: 1번은 다음주까지, 5번은 버튼을 크게">${esc((draft.tabs[r] && draft.tabs[r].memo) || '')}</textarea>`;
    } else {
      const g = Object.keys(W.tabs).filter(k => picked(draft, k).length || noteCount(draft, k) || (draft.tabs[k] && draft.tabs[k].memo));
      body = g.length ? g.map(k => `<div class="wp-g"><h4>${esc(W.tabs[k].name)} <small style="color:#5A6680;font-weight:500">${picked(draft, k).length}개</small><button data-w="go" data-r="${k}">${k[0] === '_' ? '보기' : '이 탭으로'}</button></h4>
        <ol>${[...new Set([...picked(draft, k), ...Object.keys(notes(draft, k)).filter(i => notes(draft, k)[i]).map(Number)])].sort((a, b) => a - b).map(i => `<li>${eyeBtn(k, i, W.tabs[k].items[i])}${i < (W.tabs[k].hot || 3) ? '★ ' : ''}${esc(W.tabs[k].items[i])}${picked(draft, k).includes(i) ? '' : ' <small style="color:#B4531B">(체크 안 함)</small>'}${notes(draft, k)[i] ? `<div class="wp-ntv">${esc(notes(draft, k)[i])}</div>` : ''}</li>`).join('')}</ol>
        ${draft.tabs[k] && draft.tabs[k].memo ? `<div class="m">메모: ${esc(draft.tabs[k].memo)}</div>` : ''}</div>`).join('') : '<div class="wp-empty">아직 고른 기능이 없어요.<br>탭마다 [이 탭]에서 골라 주세요.</div>';
    }
    pan.innerHTML = `<div class="wp-h"><div class="t"><h3>${view === 'tab' ? esc(T.name) + ' 탭 · 추가 기능 후보' : isSp() ? esc(T.name) + ' · 추가 기능 후보' : '저장할 기능 전체'}</h3><button class="wp-x" data-w="close" aria-label="닫기">✕</button></div>
      <small>${esc(W.title)} · ${isSp() && T.sub ? esc(T.sub) : '나중에 넣을 기능을 골라 저장해 두세요'}</small>
      <div class="wp-seg"><button class="${view === 'tab' ? 'on' : ''}" data-w="v" data-v="tab">이 탭 (${pt})</button>${SP.map(k => `<button class="${view === k ? 'on' : ''}" data-w="v" data-v="${k}">${esc(W.tabs[k].name)} (${picked(draft, k).length})</button>`).join('')}<button class="${view === 'all' ? 'on' : ''}" data-w="v" data-v="all">전체 탭 (${all})</button></div></div>
      <div class="wp-b">${body}</div>
      <div class="wp-f"><span class="${dirty() ? 'dirty' : ''}">${dirty() ? '저장 안 한 변경 있음' : at}</span><button class="wp-io" data-w="exp" title="고른 기능을 파일(.json)로 받기">내보내기</button><button class="wp-io" data-w="imp" title="내보낸 파일 불러오기">불러오기</button><button class="wp-io wp-key ${cloud === 'down' ? 'bad' : ''}" data-w="sync" title="${esc(cloudMsg())}" aria-label="${esc(cloudMsg())}">${cloud === 'down' ? '⚠' : '☁'}</button><button data-w="save" ${dirty() ? '' : 'disabled'}>저장</button></div>`;
  }
  // 옆 창 / 아래 창 크기 — 앱 화면 폭으로 정해요 (나란히 보기에서는 앱 칸 폭)
  // 넓으면 앱 화면을 왼쪽으로 밀고(wish-side), 앱이 좁아질 만큼이면 밀지 않고 오른쪽 위에 띄워요(앱 모양이 안 깨지게)
  function lay() {
    const de = document.documentElement, w = innerWidth, pw = Math.round(Math.min(420, Math.max(300, w * .38)));
    const wide = open && w >= 600, side = wide && w - pw >= 820, sheet = open && !wide;
    de.classList.toggle('wish-side', side); de.classList.toggle('wish-float', wide && !side); de.classList.toggle('wish-sheet', sheet);
    de.style.setProperty('--wishW', pw + 'px');
    de.style.setProperty('--wishH', Math.round(Math.min(innerHeight * .55, Math.max(300, innerHeight * .5))) + 'px');
  }
  addEventListener('resize', () => { if (open) lay(); });
  function setOpen(on) {
    if (on && !open) draft = clone(saved);
    open = on; if (!on) openNote.clear(); document.body.classList.toggle('wish-on', on); lay(); if (on) { view = 'tab'; paint(); refresh(); }
  }
  const tabOf = r => { const t = (draft.tabs[r] = draft.tabs[r] || { picked: [], memo: '' }); t.notes = t.notes || {}; return t; };
  function save() {
    const out = build(draft);
    lsSet(LS, out); lsSet(PEND_LS, 1);
    saved = out; draft = clone(saved); paint(); badge(); flash('저장하는 중…');
    if (!OFF) fetch('/api/wishlist', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(out) }).catch(() => { });   // 예전처럼 wishlist.json에도
    const sv = pulling ? pulling.then(() => push(lsGet(LS))) : push(out);
    sv.then(doc => {
      if (doc) { if (!same(core(doc), core(saved))) adopt(doc); else { saved = doc; lsSet(LS, doc); } paint(); flash(same(core(doc), core(out)) ? '☁ 클라우드에 저장했어요.' : '☁ 다른 곳에서 고친 것과 합쳐서 저장했어요.'); return; }
      paint(); flash('이 브라우저에 저장했어요. 클라우드에 다시 연결되면 합쳐서 올려요.');
    });
  }
  function flash(t) { const s = pan.querySelector('.wp-f span'); if (s) { s.textContent = t; s.className = ''; } }

  btn.addEventListener('click', () => setOpen(true));
  dim.addEventListener('click', () => { if (!dirty() || confirm('저장하지 않은 선택이 있어요. 닫을까요?')) setOpen(false); });
  pan.addEventListener('click', e => {
    const el = e.target.closest('[data-w]'); if (!el) return; const w = el.dataset.w, r = cur();
    if (w === 'close') { if (!dirty() || confirm('저장하지 않은 선택이 있어요. 닫을까요?')) setOpen(false); }
    if (w === 'v') { view = el.dataset.v; paint(); }
    if (w === 'all') { tabOf(r).picked = [...Array(W.tabs[r].hot || 3).keys()]; paint(); }
    if (w === 'pl') { const k = r + ':' + el.dataset.i; if (openNote.has(k)) openNote.delete(k); else openNote.add(k); paint(); const ta = pan.querySelector(`.wp-nt[data-i="${el.dataset.i}"]`); if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); } }
    if (w === 'none') { tabOf(r).picked = []; paint(); }
    if (w === 'eye') { const [er, ei] = el.dataset.k.split(':'); pvToggle(er, +ei); }
    if (w === 'pvoff') { pvAll(); paint(); }
    if (w === 'save') save();
    if (w === 'sync') { flash('클라우드에서 다시 받는 중…'); refresh().then(() => flash(cloud === 'on' ? '☁ 클라우드와 맞췄어요.' : '아직 클라우드에 닿지 않아요. 이 브라우저에 저장돼 있어요.')); }
    if (w === 'exp') { if (dirty() && !confirm('저장 안 한 변경은 빼고 내보낼까요? (먼저 저장하면 같이 나가요)')) return; const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(saved, null, 2)], { type: 'application/json' })); a.download = 'wishlist-' + W.app + '.json'; document.body.appendChild(a); a.click(); a.remove(); flash('파일로 내보냈어요.'); }
    if (w === 'imp') { const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json'; inp.onchange = () => { const f = inp.files[0]; if (!f) return; f.text().then(t => { const j = JSON.parse(t); if (!j || !j.tabs || (j.app && j.app !== W.app)) throw 0; draft = { tabs: {} }; Object.entries(j.tabs).forEach(([k, v]) => { if (W.tabs[k]) draft.tabs[k] = { picked: v.picked || [], memo: v.memo || '', notes: v.notes || {} }; }); paint(); flash('불러왔어요. 저장을 눌러 확정하세요.'); }).catch(() => alert('이 앱의 기능 후보 파일이 아니에요.')); }; inp.click(); }
    if (w === 'go') { if (el.dataset.r[0] === '_') { view = el.dataset.r; paint(); } else { view = 'tab'; location.hash = '#/' + el.dataset.r; } }
  });
  pan.addEventListener('change', e => {
    const el = e.target; if (el.dataset.w !== 'ck') return; const t = tabOf(cur()), i = +el.dataset.i;
    t.picked = el.checked ? [...new Set([...t.picked, i])] : t.picked.filter(x => x !== i); paint();
  });
  const foot = () => { const f = pan.querySelector('.wp-f'); f.querySelector('span').className = dirty() ? 'dirty' : ''; f.querySelector('span').textContent = dirty() ? '저장 안 한 변경 있음' : '변경 없음'; f.querySelector('button').disabled = !dirty(); };
  pan.addEventListener('input', e => { if (e.target.dataset.w === 'nt') { const t = tabOf(cur()), i = +e.target.dataset.i; t.notes[i] = e.target.value; if (e.target.value.trim() && !t.picked.includes(i)) { t.picked.push(i); const row = e.target.closest('.wp-row'); row.classList.add('ck'); row.querySelector('input').checked = true; } return foot(); } if (e.target.dataset.w === 'memo') { tabOf(cur()).memo = e.target.value; const f = pan.querySelector('.wp-f'); f.querySelector('span').className = dirty() ? 'dirty' : ''; f.querySelector('span').textContent = dirty() ? '저장 안 한 변경 있음' : '변경 없음'; f.querySelector('button').disabled = !dirty(); } });
  // Esc: 기능 후보 창 안에서 누를 때만 닫아요 (앱 화면의 창을 닫는 Esc와 겹치지 않게)
  addEventListener('keydown', e => { if (e.key === 'Escape' && open && pan.contains(e.target)) { if (e.target.dataset && e.target.dataset.w === 'nt') { openNote.delete(cur() + ':' + e.target.dataset.i); return paint(); } if (!dirty() || confirm('저장하지 않은 선택이 있어요. 닫을까요?')) setOpen(false); } });
  addEventListener('hashchange', () => { badge(); if (open) { if (isSp() && !pvNav) view = 'tab'; paint(); } pvNav = false; });
  new MutationObserver(badge).observe(document.getElementById('root') || document.body, { childList: true });

  try { saved = JSON.parse(localStorage.getItem(LS)) || saved; } catch (e) { }
  badge();
  // 처음 열 때: 로컬 서버 wishlist.json(있으면) → 클라우드 차례로 받아요
  const fileFirst = OFF ? Promise.resolve() : fetch('/api/wishlist', { cache: 'no-store' }).then(r => r.json()).then(j => { if (j && j.tabs && !lsGet(PEND_LS) && !hasAny(saved)) { saved = j; lsSet(LS, j); } badge(); }).catch(() => { });
  fileFirst.then(refresh);
  pvRun(true);
  addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  addEventListener('online', refresh);
})();
