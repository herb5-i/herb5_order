// 허브다섯메 ERP 세 칸(제품통계 · 매출분석 · 출고율) 모양 점검: 칸 밖으로 삐져나옴 · 겹침 · 잘림 · 글씨 꺾임 · 줄 정렬
// 쓰는 법: 맨 위 폴더에서 python3 -m http.server 8819 를 켜고 node tools/erp_lay_t.mjs (폭 목록은 쉼표로, 비우면 21가지)
import pw from '/opt/node-tools/node_modules/playwright/index.js';
const W = (process.argv[2] || '320,340,360,390,412,457,480,600,700,768,820,900,960,1024,1100,1180,1280,1366,1440,1600,1920').split(',').map(Number);
const P = { prod: 'px', ana: 'ax', ship: 'sx' };
const b = await pw.chromium.launch(); let bad = 0; const seen = new Set();
for (const w of W) {
  const ctx = await b.newContext({ viewport: { width: w, height: 900 } }); const pg = await ctx.newPage();
  pg.on('pageerror', e => { bad++; console.log('ERR', w, e.message); });
  await pg.route('https://herb5-erp.lemontea9605.workers.dev/**', rt => rt.fulfill({ status: 200, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' }, body: '{"list":[]}' }));
  await pg.goto('http://localhost:8819/erp/'); await pg.waitForTimeout(600);
  for (const t of Object.keys(P)) {
    const p = P[t]; await pg.evaluate(t => window.__go(t), t); await pg.waitForTimeout(1100);
    const keys = await pg.evaluate(p => [...document.querySelectorAll(`[data-${p}="rx"]`)].map(x => x.dataset.k), p);
    for (const k of keys) {
      await pg.evaluate(([p, k]) => { const b = document.querySelector(`[data-${p}="rx"][data-k="${k}"]`); b && b.click(); }, [p, k]); await pg.waitForTimeout(250);
      const R = await pg.evaluate(p => {
        const root = document.querySelector(`#erp-${p}`) || document.querySelector(`.${p}`); if (!root) return ['NOROOT'];
        const out = [], vis = e => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
        const nm = e => (e.className && typeof e.className === 'string' ? '.' + e.className.split(' ')[0] : e.tagName.toLowerCase()) + ' «' + (e.innerText || e.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 24) + '»';
        const scrolls = e => { for (let a = e.parentElement; a && a !== root; a = a.parentElement) { const o = getComputedStyle(a); if (/(auto|scroll)/.test(o.overflowX)) return true; } return false; };
        const all = [...root.querySelectorAll('*')].filter(e => !(e instanceof SVGElement && e.tagName !== 'svg') && vis(e));
        for (const e of all) {
          const cs = getComputedStyle(e); if (cs.position === 'absolute' || cs.position === 'fixed' || scrolls(e)) continue;
          const pa = e.parentElement; if (!pa || !root.contains(pa)) continue; const pc = getComputedStyle(pa); if (pc.display === 'inline' || pc.display === 'contents') continue;
          const r = e.getBoundingClientRect(), q = pa.getBoundingClientRect(), bl = parseFloat(pc.borderLeftWidth) || 0, br = parseFloat(pc.borderRightWidth) || 0;
          if (r.right > q.right - br + 1.5 || r.left < q.left + bl - 1.5) out.push('STICK ' + nm(e) + ` ${Math.round(r.right - q.right)}px 밖 (부모 ${nm(pa).slice(0, 20)})`);
          if (/hidden|clip/.test(cs.overflowX) && e.scrollWidth > e.clientWidth + 1 && cs.textOverflow !== 'ellipsis') out.push('CLIP ' + nm(e));
          if (cs.textOverflow === 'ellipsis' && e.scrollWidth > e.clientWidth + 1) out.push('CUT… ' + nm(e));
          if ((e.tagName === 'BUTTON' || /chip|tag|rail/.test(e.className)) && e.innerText && !/\n/.test(e.innerText.trim())) { const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.3; const tx = [...e.querySelectorAll('b,span')].concat([e]).map(x => x.getClientRects().length).reduce((a, b) => Math.max(a, b), 0); if (e.tagName === 'BUTTON' && tx > 1 && r.height > lh * 1.9 + parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom)) out.push('WRAP ' + nm(e)); }
        }
        // 겹침: 같은 부모의 글자 있는 형제끼리
        const txt = all.filter(e => e.childElementCount < 6 && (e.innerText || '').trim() && getComputedStyle(e).position === 'static');
        const byP = new Map(); txt.forEach(e => { const a = byP.get(e.parentElement) || []; a.push(e); byP.set(e.parentElement, a); });
        for (const L of byP.values()) for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { const a = L[i].getBoundingClientRect(), c = L[j].getBoundingClientRect(); const ix = Math.min(a.right, c.right) - Math.max(a.left, c.left), iy = Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top); if (ix > 2 && iy > 2) out.push('OVER ' + nm(L[i]) + ' × ' + nm(L[j])); }
        // 왼쪽 탭: 단추가 탭 칸 안에 있고, 아이콘 자리가 같은지
        const rail = root.querySelector(`.${p}-rail`); if (rail) { const rr = rail.getBoundingClientRect(), bs = [...rail.querySelectorAll('button')]; const col = getComputedStyle(rail).display === 'grid';
          bs.forEach(x => { const r = x.getBoundingClientRect(); if (r.right > rr.right + 1 || r.left < rr.left - 1) out.push('RAIL 탭 밖 ' + nm(x)); x.querySelectorAll('em,b').forEach(y => { const z = y.getBoundingClientRect(); if (z.right > r.right + 1) out.push('RAIL 글자 밖 ' + nm(y)); }); });
          if (col) { const xs = new Set(bs.map(x => Math.round(x.querySelector('svg').getBoundingClientRect().left))); if (xs.size > 1) out.push('ROW 탭 아이콘 자리 ' + [...xs].join('/')); } }
        // 칸이 화면 밖
        if (document.documentElement.scrollWidth > innerWidth + 1) out.push('OUT 화면 폭 ' + document.documentElement.scrollWidth);
        return out;
      }, p);
      for (const m of R) { const key = t + '|' + k + '|' + m.replace(/-?\d+px/, ''); if (/^CUT…/.test(m)) { if (!seen.has(key)) { seen.add(key); console.log('  참고', w, t, k, m); } continue; } bad++; if (!seen.has(key)) { seen.add(key); console.log('✗', w, t, k, m); } }
    }
  }
  await ctx.close();
}
await b.close(); console.log(bad ? `문제 ${bad}` : '모두 0건');
