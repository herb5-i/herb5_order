// 허브다섯메 주문 · 주문관리 미리보기(FarmOrder.html) 화면 점검 — 허브아이 src/audit_all.js와 같은 항목
// 쓰는 법:  node docs/previews/audit_farm.js 340,390,768 [dark]
// 폭마다 보기 5가지(나란히 · 주문관리 PC/휴대폰 · 업체 앱 PC/휴대폰)에서 모든 탭 · 하위 칸 · 창을 열어
// OUT(화면 밖) · STICK(자기 칸 밖) · CLIP(잘림) · OVER(겹침) · WRAP/ICON(버튼 글씨 꺾임 · 아이콘 밀림)
// · SQUISH(입력 칸 쪼그라듦) · WRAP2(낱말 중간 꺾임) · DOT(달력 점이 숫자 아래 가운데에서 밀림) · 스크립트 오류를 찾아요.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const WS = (process.argv[2] || '340,390,768,1280').split(',').map(Number);
const DARK = process.argv[3] === 'dark';
const html = '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}</style></head><body>' + fs.readFileSync(path.join(__dirname, 'FarmOrder.html'), 'utf8') + '</body></html>';
const VIEWS = [['both', 'pc'], ['admin', 'pc'], ['admin', 'mob'], ['client', 'pc'], ['client', 'mob']];
const APAGES = ['home', 'iss', 'orders', 'proxy', 'pre', 'stock', 'hvp', 'hvr', 'lot', 'share', 'crm', 'biz', 'req', 'sale', 'buy', 'quote', 'money', 'staff', 'acct', 'qna', 'set'];
const CTABS = ['amt', 'unpaid', 'long', 'item', 'surge', 'new'];
const CPAGES = ['home', 'shop', 'hist', 'pay', 'qna'];

function CHECK(sel) {
  const out = [], F = document.querySelector(sel); if (!F) return out;
  const FR = F.getBoundingClientRect(), W = document.documentElement.clientWidth;
  if (document.documentElement.scrollWidth > W + 1) out.push('PAGE 가로 스크롤 ' + document.documentElement.scrollWidth);
  const vis = e => { const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden') return null; if (!e.offsetParent && cs.position !== 'fixed') return null; return cs; };
  const inScroll = e => { for (let a = e.parentElement; a && a !== F; a = a.parentElement) { const c = getComputedStyle(a); if (/(auto|scroll|hidden)/.test(c.overflowX) && a.scrollWidth > a.clientWidth + 1) return true; } return false; };
  const all = [...F.querySelectorAll('*')];
  all.forEach(e => { const cs = vis(e); if (!cs) return; const r = e.getBoundingClientRect(); if (!r.width || !r.height) return; const sc = inScroll(e);
    if (!sc && (r.right > Math.min(FR.right, W) + 1 || r.left < Math.max(FR.left, 0) - 1)) out.push('OUT ' + e.tagName + '.' + String(e.className.baseVal ?? e.className).slice(0, 24) + ' "' + (e.textContent || '').trim().slice(0, 16) + '"');
    const pa = e.parentElement; if (!sc && pa && pa !== F && cs.position !== 'absolute' && cs.position !== 'fixed') { const pc = getComputedStyle(pa); if (pc.overflowX === 'visible' && !/^(TD|TH|TR|TBODY|THEAD|TABLE|svg|g)$/i.test(pa.tagName)) { const pr = pa.getBoundingClientRect(); if (pr.width > 0 && r.right > pr.right + 3) out.push('STICK ' + e.tagName + '.' + String(e.className.baseVal ?? e.className).slice(0, 20) + ' 부모 밖 ' + Math.round(r.right - pr.right) + 'px "' + (e.textContent || '').trim().slice(0, 14) + '"'); } }
    if (!sc && /^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName) && !/^(checkbox|radio|hidden|file)$/.test(e.type) && r.width < 44) out.push('SQUISH ' + e.tagName + '#' + e.id + ' 폭 ' + Math.round(r.width));
    if (e.children.length === 0 && !/^(INPUT|TEXTAREA|SELECT|OPTION)$/.test(e.tagName) && !e.closest('svg') && (e.textContent || '').replace(/\s/g, '').length <= 12) { const tw = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); const rg = document.createRange(); let n; while ((n = tw.nextNode())) { const re = /\S+/g; let m; while ((m = re.exec(n.textContent))) { if (m[0].length < 2) continue; rg.setStart(n, m.index); rg.setEnd(n, m.index + m[0].length); const ys = new Set([...rg.getClientRects()].filter(q => q.width > 1 && q.height > 1).map(q => Math.round((q.top + q.bottom) / 8))); if (ys.size > 1) out.push('WRAP2 ' + e.tagName + ' 낱말 꺾임 "' + m[0] + '"'); } } }
    if (e.children.length === 0 && (e.textContent || '').trim() && /(hidden|clip)/.test(cs.overflowX) && cs.textOverflow !== 'ellipsis' && e.scrollWidth > e.clientWidth + 2 && !/svg|path/i.test(e.tagName)) out.push('CLIP ' + e.tagName + ' "' + e.textContent.trim().slice(0, 20) + '"');
  });
  F.querySelectorAll('button,.chip,.pill,.tog,.lv,.stk').forEach(e => { const cs = vis(e); if (!cs || +cs.opacity < .2) return; if (e.closest('.cg')) return;
    const txt = (e.innerText || '').trim(); if (!txt || txt.includes('\n')) return; const rg = document.createRange(); const boxes = []; let wrapped = false;
    const tw = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); let n; while ((n = tw.nextNode())) { if (!n.textContent.trim()) continue; let ab = false; for (let a = n.parentElement; a && a !== e; a = a.parentElement) if (/absolute|fixed/.test(getComputedStyle(a).position)) ab = true; if (ab) continue; rg.selectNodeContents(n); const nt = new Set(); for (const x of rg.getClientRects()) if (x.width > 2 && x.height > 2) { nt.add(Math.round((x.top + x.bottom) / 8)); boxes.push(x); } if (nt.size > 1) wrapped = true; }
    const nm = e.tagName + '.' + String(e.className).slice(0, 20) + ' "' + txt.slice(0, 16) + '"';
    if (txt.replace(/\s/g, '').length <= 12 && wrapped) out.push('WRAP ' + nm);
    if (cs.display.includes('flex') && cs.flexDirection === 'row' && cs.flexWrap === 'nowrap' && boxes.length > 1) { const ys = boxes.map(x => (x.top + x.bottom) / 2); if (Math.max(...ys) - Math.min(...ys) > 8) out.push('WRAP ' + nm); }
    const ic = e.querySelector(':scope > svg'); if (ic && boxes.length && cs.flexDirection !== 'column' && cs.display !== 'grid') { const q = ic.getBoundingClientRect(); const cy = (q.top + q.bottom) / 2; if (q.height > 2 && !boxes.some(x => cy >= x.top - 3 && cy <= x.bottom + 3)) out.push('ICON ' + nm); }
  });
  // 줄 · 칸 맞춤: 아래로 삐져나옴(STICKV) · 같은 줄 높이 · 위가 안 맞음(ALIGN) · 같은 모양 줄끼리 열이 안 맞음(COL)
  all.forEach(e => { const cs = vis(e); if (!cs || /absolute|fixed|sticky/.test(cs.position)) return; const pa = e.parentElement; if (!pa || pa === F || e.closest('.cartbar,svg,.toast,.sug')) return; const pc = getComputedStyle(pa); if (pc.display === 'inline' || cs.display === 'inline' || pc.overflowY !== 'visible' || inScroll(e)) return; const r = e.getBoundingClientRect(), q = pa.getBoundingClientRect(); if (r.height && q.height && r.bottom > q.bottom + 3) out.push('STICKV ' + e.tagName + '.' + String(e.className.baseVal ?? e.className).slice(0, 18) + ' 아래로 ' + Math.round(r.bottom - q.bottom) + 'px "' + (e.textContent || '').trim().slice(0, 12) + '"'); });
  all.forEach(g => { const cs = vis(g); if (!cs) return; const isGrid = cs.display.includes('grid'), isFlex = cs.display.includes('flex') && cs.flexDirection === 'row'; if (!isGrid && !isFlex) return; if (g.closest('svg,.cg,.bars,.mini,.toast,.sug,.strip,.gg')) return;
    const kids = [...g.children].filter(k => { const s = getComputedStyle(k); return s.display !== 'none' && s.position !== 'absolute' && s.position !== 'fixed' && s.gridRowStart === 'auto' && s.gridRowEnd === 'auto' && k.getBoundingClientRect().height > 0; }); if (kids.length < 2) return;
    const ai = cs.alignItems; const rows = []; kids.forEach(k => { const r = k.getBoundingClientRect(); const row = rows.find(x => Math.abs(x.t - r.top) < 12 || (isGrid && Math.abs(x.t - r.top) < 1)); if (row) row.k.push([k, r]); else rows.push({ t: r.top, k: [[k, r]] }); });
    rows.forEach(row => { if (row.k.length < 2) return; const self = row.k.map(([k]) => getComputedStyle(k).alignSelf);
      if (/center/.test(ai)) { const cs2 = row.k.filter((x, i) => self[i] === 'auto').map(([, r]) => (r.top + r.bottom) / 2); if (cs2.length > 1 && Math.max(...cs2) - Math.min(...cs2) > 2) out.push('ALIGN 가운데가 안 맞음 .' + String(g.className).slice(0, 18)); }
      else if (/normal|stretch|start/.test(ai)) { const ts = row.k.filter((x, i) => self[i] === 'auto').map(([k, r]) => r.top - (parseFloat(getComputedStyle(k).marginTop) || 0)); if (ts.length > 1 && Math.max(...ts) - Math.min(...ts) > 1.5) out.push('ALIGN 위가 삐뚤 .' + String(g.className).slice(0, 18) + ' ' + (Math.max(...ts) - Math.min(...ts)).toFixed(1) + 'px');
        if (isGrid && /normal|stretch/.test(ai)) { const hs = row.k.filter((x, i) => self[i] === 'auto' && !/^(BUTTON|INPUT|SELECT|TEXTAREA|LABEL|SPAN|B|SMALL|EM|I|MARK)$/.test(x[0].tagName)).map(([, r]) => r.height); if (hs.length > 1 && Math.max(...hs) - Math.min(...hs) > 2) out.push('ALIGN 높이가 다름 .' + String(g.className).slice(0, 18)); } } }); });
  { const seen = new Set(); all.forEach(row => { const cs = vis(row); if (!cs || !cs.display.includes('grid') || !row.className || seen.has(row)) return; const pa = row.parentElement; if (!pa) return; const L0 = row.getBoundingClientRect().left; const sib = [...pa.children].filter(x => x.className === row.className && x.children.length === row.children.length && vis(x) && Math.abs(x.getBoundingClientRect().left - L0) < 1.5); sib.forEach(x => seen.add(x)); if (sib.length < 2) return;
    for (let c = 0; c < row.children.length; c++) { const rs = sib.map(x => x.children[c]).filter(k => k && getComputedStyle(k).gridColumnStart === 'auto' && getComputedStyle(k).display !== 'none').map(k => k.getBoundingClientRect()); const spread = f => { const v = rs.map(f); return Math.max(...v) - Math.min(...v); }; if (rs.length > 1 && spread(r => r.left) > 1.5 && spread(r => r.right) > 1.5 && spread(r => (r.left + r.right) / 2) > 1.5) { out.push('COL 열이 안 맞음 .' + String(row.className).slice(0, 18) + ' ' + (c + 1) + '번째 칸'); break; } } }); }
  // 안쪽 여백 침범(PAD): 글씨 · 칸이 상자 안쪽 여백까지 밀고 들어가 끝에 붙음
  all.forEach(e => { const cs = vis(e); if (!cs || cs.display === 'inline' || cs.display === 'contents' || e.closest('svg,.cartbar,.toast,.sug,.cg,.bars,.mini,.gg,.strip')) return; if (inScroll(e) || cs.overflowX !== 'visible' && e.scrollWidth > e.clientWidth) return;
    const pr = parseFloat(cs.paddingRight), pl = parseFloat(cs.paddingLeft); if (pr < 4 && pl < 4) return; const r = e.getBoundingClientRect(); if (!r.width) return; const cR = r.right - parseFloat(cs.borderRightWidth) - pr, cL = r.left + parseFloat(cs.borderLeftWidth) + pl;
    const boxes = []; [...e.childNodes].forEach(n => { if (n.nodeType === 3) { if (!n.textContent.trim()) return; const rg = document.createRange(); rg.selectNodeContents(n); [...rg.getClientRects()].forEach(x => x.width > 1 && boxes.push(x)); } else if (n.nodeType === 1) { const s = getComputedStyle(n); if (s.display === 'none' || /absolute|fixed/.test(s.position) || parseFloat(s.marginRight) < 0 || parseFloat(s.marginLeft) < 0) return; const q = n.getBoundingClientRect(); if (q.width) boxes.push(q); } });
    if (boxes.some(x => x.right > cR + 1.5) && pr >= 4) out.push('PAD 오른쪽 여백까지 밀림 ' + e.tagName + '.' + String(e.className).slice(0, 18) + ' "' + (e.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 16) + '"');
    else if (boxes.some(x => x.left < cL - 1.5) && pl >= 4) out.push('PAD 왼쪽 여백까지 밀림 ' + e.tagName + '.' + String(e.className).slice(0, 18) + ' "' + (e.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 16) + '"'); });
  // 빈 공간(EMPTY): 옆 칸 때문에 늘어난 카드 아래가 크게 비어 균형이 안 맞음
  F.querySelectorAll('.card').forEach(c => { const cs = vis(c); if (!cs) return; const pa = c.parentElement; const ps = getComputedStyle(pa); if (!ps.display.includes('grid') || [...pa.children].length < 2) return; const r = c.getBoundingClientRect(); let bot = r.top; [...c.children].forEach(k => { const s = getComputedStyle(k); if (s.display === 'none' || s.position === 'absolute') return; bot = Math.max(bot, k.getBoundingClientRect().bottom); }); const empty = r.bottom - parseFloat(cs.paddingBottom) - bot; if (empty > 90 && empty > r.height * 0.28) out.push('EMPTY 카드 아래 ' + Math.round(empty) + 'px 비어 있음 "' + (c.querySelector('h3') || c).innerText.trim().slice(0, 12) + '"'); });
  // 입력 칸 안내 글씨(PH)가 잘림 · 고른 값이 잘림
  { const cv = document.createElement('canvas').getContext('2d'); F.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=file]),select').forEach(e => { const cs = vis(e); if (!cs || inScroll(e)) return; cv.font = cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily; const room = e.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - (e.tagName === 'SELECT' ? 18 : 0); const txt = e.tagName === 'SELECT' ? (e.options[e.selectedIndex] || {}).text || '' : (e.value || (e.tagName === 'TEXTAREA' ? '' : e.placeholder) || ''); if (txt && cv.measureText(txt).width > room + 1) out.push('PH 칸 글씨가 잘림 ' + e.tagName + (e.id ? '#' + e.id : '') + ' "' + txt.slice(0, 18) + '"'); }); }
  // 달력 점: 숫자 바로 아래 가운데, 칸 안
  F.querySelectorAll('.cg button').forEach(b => { if (!vis(b)) return; const s = b.querySelector('span').getBoundingClientRect(), br = b.getBoundingClientRect(); const cx = (s.left + s.right) / 2;
    if (Math.abs(cx - (br.left + br.right) / 2) > 1.5) out.push('DOT 숫자가 칸 가운데가 아님 ' + b.textContent);
    b.querySelectorAll('.dots i').forEach(i => { const q = i.getBoundingClientRect(); if (q.top < s.bottom - .5 || q.bottom > br.bottom + .5 || q.left < br.left || q.right > br.right) out.push('DOT 점이 밀림 ' + b.textContent); });
    const d = b.querySelector('.dots').getBoundingClientRect(); if (d.width && Math.abs((d.left + d.right) / 2 - cx) > 1.5) out.push('DOT 점이 가운데가 아님 ' + b.textContent); });
  // 겹침
  const L = []; all.forEach(e => { const cs = vis(e); if (!cs || +cs.opacity < .2) return; if (e.closest('svg,.cg,.bars,.mini,.toast,.ov,.cartbar,.sug')) return; { const sg = [...F.querySelectorAll('.sug:not([hidden])')]; if (sg.some(g => { const q = g.getBoundingClientRect(), r = e.getBoundingClientRect(); return r.bottom > q.top && r.top < q.bottom && r.right > q.left && r.left < q.right; })) return; }
    const own = [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()); if (!own && !/^(BUTTON|INPUT|SELECT|TEXTAREA)$/.test(e.tagName)) return;
    let r = e.getBoundingClientRect(); if (r.width < 4 || r.height < 4) return;
    for (let a = e.parentElement; a && a !== F; a = a.parentElement) { const c = getComputedStyle(a); if (/(auto|scroll|hidden)/.test(c.overflowY + c.overflowX)) { const q = a.getBoundingClientRect(); const l = Math.max(r.left, q.left), t = Math.max(r.top, q.top), rr = Math.min(r.right, q.right), bb = Math.min(r.bottom, q.bottom); if (rr - l < 4 || bb - t < 4) return; r = { left: l, top: t, right: rr, bottom: bb, width: rr - l, height: bb - t }; } }
    L.push([e, r]); });
  const ovl = F.querySelector('.ov'); const Lx = ovl ? L.filter(([e]) => ovl.contains(e)) : L;
  if (Lx.length < 1500) for (let i = 0; i < Lx.length; i++) for (let j = i + 1; j < Lx.length; j++) { const [a, ra] = Lx[i], [c, rc] = Lx[j]; if (a.contains(c) || c.contains(a)) continue;
    const ix = Math.min(ra.right, rc.right) - Math.max(ra.left, rc.left), iy = Math.min(ra.bottom, rc.bottom) - Math.max(ra.top, rc.top);
    if (ix > 4 && iy > 4 && ix * iy > 0.25 * Math.min(ra.width * ra.height, rc.width * rc.height)) out.push('OVER "' + a.textContent.trim().slice(0, 12) + '" × "' + c.textContent.trim().slice(0, 12) + '"'); }
  return [...new Set(out)].slice(0, 10);
}

(async () => {
  const b = await chromium.launch(); let total = 0;
  for (const W of WS) for (const [view, dev] of VIEWS) {
    const p = await b.newPage({ viewport: { width: W, height: 900 } }); const errs = [];
    p.on('pageerror', e => errs.push(e.message));
    await p.setContent(html); await p.waitForTimeout(250);
    await p.evaluate(([v, d, dark]) => { document.querySelector(`#vw [data-v=${v}]`).click(); const db = document.querySelector(`#dv [data-d=${d}]`); if (!db.disabled) db.click(); if (dark) document.querySelector('#th [data-t=dark]').click(); }, [view, dev, DARK]);
    const issues = [];
    const run = async (name, sel, fn) => { if (fn) try { await p.evaluate(fn); } catch (e) { issues.push([name, ['열기 실패: ' + e.message.split('\n')[0]]]); return; } await p.waitForTimeout(60); const r = await p.evaluate(CHECK, sel); if (r.length) issues.push([name, r]); };
    const tag = `${W} ${view}/${dev}${DARK ? ' dark' : ''}`;
    if (view !== 'client') {
      for (const k of APAGES) await run('관리 ' + k, '#fa', new Function(`document.querySelector('#fa [data-act=apg][data-k=${k}]').click()`));
      for (const t of CTABS) await run('관리 고객분석/' + t, '#fa', new Function(`document.querySelector('#fa [data-act=apg][data-k=crm]').click();document.querySelector('#fa [data-act=actab][data-k=${t}]').click()`));
      for (const k of ['0', '1', '2', '3', '4', 'r']) await run('관리 주문처리현황 칸 ' + k, '#fa', new Function(`document.querySelector('#fa [data-act=apg][data-k=home]').click();document.querySelector('#fa [data-act=aosb][data-k="${k}"]').click()`));
      await run('관리 대신 넣기 · 담음', '#fa', () => { document.querySelector('#fa [data-act=apg][data-k=proxy]').click(); document.querySelector('#px-t').value = '바질 1kg 3\n허브티 1'; document.querySelector('#fa [data-act=pxparse]').click(); document.querySelector('#fa .pg button.pg-c[data-k="p13|1"]').click(); });
      await run('관리 설정 · 휴무 고름', '#fa', () => { document.querySelector('#fa [data-act=apg][data-k=set]').click(); document.querySelector('#fa [data-act=calpick][data-k=holi][data-d="2026-12-08"]').click(); });
      await run('관리 수확지시 채우기', '#fa', () => { document.querySelector('#fa [data-act=apg][data-k=hvp]').click(); document.querySelector('#fa [data-act=hvfill]').click(); });
      for (const r of ['곤지암', '서울', '평창']) await run('관리 수확지시 ' + r, '#fa', new Function(`document.querySelector('#fa [data-act=areg][data-k=${r}]').click()`));
      await run('관리 수확실적 날짜 달력', '#fa', () => { document.querySelector('#fa [data-act=apg][data-k=hvr]').click(); document.querySelector('#fa [data-act=calopen][data-k=hvd]').click(); });
      await run('관리 판매 기간 달력', '#fa', () => { document.querySelector('#fa [data-act=apg][data-k=sale]').click(); document.querySelector('#fa [data-act=calopen][data-k=sale]').click(); document.querySelector('#fa [data-act=calpick][data-k=sale][data-d="2026-12-01"]').click(); });
      await run('관리 선주문 날짜 달력', '#fa', () => { document.querySelector('#fa [data-act=apg][data-k=pre]').click(); document.querySelector('#fa [data-act=calopen][data-k=pf]').click(); });
      await run('관리 복사 창', '#fa', () => { document.querySelector('#fa [data-act=apg][data-k=stock]').click(); document.querySelector('#fa .card [data-act=copy]').click(); });
      await run('관리 작업 현황 복사 창', '#fa', () => { document.querySelector('#fa [data-act=aclose]').click(); document.querySelector('#fa [data-act=apg][data-k=share]').click(); document.querySelector('#fa [data-act=copy][data-k=share]').click(); });
      await p.evaluate(() => { const x = document.querySelector('#fa [data-act=aclose]'); x && x.click(); });
      await run('관리 이슈 등록 창', '#fa', () => { document.querySelector('#fa [data-act=apg][data-k=iss]').click(); document.querySelector('#fa [data-act=inew]').click(); });
      await run('관리 이슈 보기 창', '#fa', () => { document.querySelector('#fa [data-act=aclose]').click(); document.querySelector('#fa #sl-iss tr[data-act=iopen]').click(); });
      await run('관리 이슈 날짜', '#fa', () => { document.querySelector('#fa [data-act=aclose]').click(); document.querySelector('#fa [data-act=calpick][data-k=iss][data-d="2026-12-01"]').click(); });
      await run('관리 이슈 등록 날짜 달력', '#fa', () => { document.querySelector('#fa [data-act=inew]').click(); document.querySelector('#fa [data-act=calopen][data-k=ifd]').click(); });
      await p.evaluate(() => { const x = document.querySelector('#fa [data-act=aclose]'); x && x.click(); });
      await run('관리 품목 서랍', '#fa', () => { document.querySelector('#fa [data-act=apg][data-k=stock]').click(); document.querySelector('#fa [data-act=pdraw]').click(); });
      await p.evaluate(() => document.querySelector('#fa [data-act=aclose]').click());
      await p.fill('#fa .sin[data-sk=stk]', '탕'); await run('관리 재고 검색 + 후보', '#fa');
      await p.fill('#fa .sin[data-sk=go]', 'ㅅㅎ'); await run('관리 바로가기 후보', '#fa');
      await p.evaluate(() => { document.querySelector('#fa .sin[data-sk=go]').value = ''; document.querySelectorAll('#fa .sug').forEach(x => x.hidden = true); });
      await run('관리 주문창(상품주문)', '#fa', () => { document.querySelector('#fa [data-act=apg][data-k=orders]').click(); document.querySelector('#fa [data-act=aflt][data-k="0"]').click(); document.querySelector('#fa #sl-ord tr[data-act=aopen]').click(); document.querySelector('#fa [data-act=awk]').click(); });
      await run('관리 주문창(준비중)', '#fa', () => { document.querySelector('#fa [data-act=aclose]').click(); document.querySelector('#fa [data-act=aflt][data-k="1"]').click(); document.querySelector('#fa #sl-ord tr[data-act=aopen]').click(); document.querySelector('#fa [data-act=asent][data-v="-1"]').click(); });
      await run('관리 문의창', '#fa', () => { document.querySelector('#fa [data-act=aclose]').click(); document.querySelector('#fa [data-act=apg][data-k=qna]').click(); document.querySelector('#fa [data-act=aqa]').click(); });
      await p.evaluate(() => { const x = document.querySelector('#fa [data-act=aclose]'); x && x.click(); document.querySelector('#fa [data-act=apg][data-k=home]').click(); });
    }
    if (view !== 'admin') {
      for (const k of CPAGES) await run('업체 ' + k, '#fc', new Function(`document.querySelector('#fc [data-act=cpg][data-k=${k}]').click()`));
      await run('업체 단가표로 주문', '#fc', () => { document.querySelector('#fc [data-act=cpg][data-k=shop]').click(); document.querySelector('#fc [data-act=cview][data-k=grid]').click(); document.querySelector('#fc .pg [data-act=cqk][data-k="p1|0"]').click(); document.querySelector('#fc .pg [data-act=cqk][data-k="p13|1"]').click(); });
      await p.fill('#fc .sin[data-sk=cgrid]', 'ㅁㅌ'); await run('업체 단가표 검색', '#fc'); await p.evaluate(() => { const i = document.querySelector('#fc .sin[data-sk=cgrid]'); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); document.querySelectorAll('#fc .sug').forEach(x => x.hidden = true); });
      await run('업체 담기 + 장바구니', '#fc', () => { document.querySelector('#fc [data-act=cview][data-k=buy]').click(); document.querySelector('#fc .plist [data-act=copt][data-k=p2][data-v="2"]').click(); document.querySelector('#fc .plist [data-act=cq][data-k=p2][data-v="1"]').click(); document.querySelector('#fc .plist [data-act=cq][data-k=p13][data-v="1"]').click(); });
      await run('업체 주문서', '#fc', () => document.querySelector('#fc [data-act=csheet][data-k=checkout]').click());
      await run('업체 적어서 주문', '#fc', () => { document.querySelector('#fc [data-act=cclose]').click(); document.querySelector('#fc [data-act=cpg][data-k=home]').click(); document.querySelector('#fc [data-act=csheet][data-k=kakao]').click(); document.querySelector('#fc [data-act=cparse]').click(); });
      await run('업체 예약 문의', '#fc', () => { document.querySelector('#fc [data-act=cclose]').click(); document.querySelector('#fc [data-act=csheet][data-k=rsv]').click(); });
      await run('업체 주문 후 내역', '#fc', () => { document.querySelector('#fc [data-act=cclose]').click(); document.querySelector('#fc [data-act=cpg][data-k=shop]').click(); document.querySelector('#fc [data-act=csheet][data-k=checkout]').click(); document.querySelector('#fc [data-act=corder]').click(); });
      await run('업체 지난 주문', '#fc', () => document.querySelector('#fc [data-act=chtab][data-k=past]').click());
      await run('업체 예약 탭', '#fc', () => document.querySelector('#fc [data-act=chtab][data-k=rsv]').click());
      if (view === 'both') await run('연동 후 관리 홈', '#fa');
    }
    if (errs.length) issues.push(['스크립트 오류', errs]);
    const n = issues.reduce((s, x) => s + x[1].length, 0); total += n;
    console.log(tag + ' — ' + (n ? n + '건' : '문제 없음'));
    issues.forEach(([nm, r]) => console.log('   ' + nm + ': ' + r.join(' | ')));
    await p.close();
  }
  console.log('총 ' + total + '건'); await b.close();
})();
