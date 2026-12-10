// 업체별 비교 도우미가 뒤에서 연 탭에서만 화면을 읽어요 (사장님이 직접 연 화면은 건드리지 않아요)
(() => {
  const X = globalThis.H5X; if (!X) return;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  // 옵션 칸(예: '중량 ▾')을 눌러 펼친 뒤 '100g' · '30g (-7,400원)' · '품절' 글자를 읽고 다시 닫아요
  const optParse = t => { t = String(t || '').replace(/\s+/g, ' ').trim(); if (!t || /^(선택|옵션\s*선택|.*선택해\s*주세요)/.test(t)) return null;
    let add = 0; const m = t.match(/\(\s*([+\-−–]?)\s*([\d,]+)\s*원\s*\)/); if (m) { add = Number(m[2].replace(/,/g, '')) * (/[\-−–]/.test(m[1]) ? -1 : 1); t = t.replace(m[0], ' '); }
    const so = /품절|일시\s*품절/.test(t); t = t.replace(/\(?\s*(일시\s*)?품절\s*\)?/g, ' ').replace(/\(\s*재고\s*[\d,]+\s*개?\s*\)/g, ' ').replace(/\s+/g, ' ').trim();
    return t ? { n: t.slice(0, 60), add, stock: so ? 0 : undefined } : null; };
  const readList = () => { const seen = new Set(), out = [];
    document.querySelectorAll('[role="listbox"] [role="option"], [role="listbox"] li, ul[class*="option" i] li, ul[class*="select" i] li').forEach(el => { if (el.closest('[role="option"]') && el.closest('[role="option"]') !== el && el.getAttribute('role') !== 'option') return;
      const o = optParse(el.innerText || el.textContent); if (o && !seen.has(o.n)) { seen.add(o.n); out.push(o); } });
    return out; };
  const domOpts = async () => { const dg = { btn: 0, n: 0 };
    try {
      const vis = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
      let btns = [...document.querySelectorAll('[aria-haspopup="listbox"], [aria-haspopup="true"], [role="combobox"]')].filter(vis);
      if (!btns.length) btns = [...document.querySelectorAll('a, button, div[tabindex]')].filter(el => vis(el) && el.children.length < 6 && /선택/.test((el.innerText || '').slice(0, 30)) && (el.innerText || '').length < 40);
      dg.btn = btns.length;
      for (const b of btns.slice(0, 3)) {
        let L = readList(); if (L.length) { dg.n = L.length; return { opts: L, dg }; }
        try { b.scrollIntoView({ block: 'center' }); } catch (e) {}
        b.click(); await sleep(700); L = readList();
        try { b.click(); } catch (e) {}
        if (L.length) { dg.n = L.length; return { opts: L, dg }; }
      }
    } catch (e) { dg.err = String(e).slice(0, 60); }
    return { opts: [], dg };
  };
  const tell = res => { try { chrome.runtime.sendMessage({ t: 'biz-read', res }); } catch (e) {} };
  chrome.runtime.sendMessage({ t: 'biz-job?' }, async yes => {
    if (chrome.runtime.lastError || !yes) return;
    const type = X.pageType(location), pg = () => Object.assign(X.diagPage(document), { a: document.querySelectorAll('a[href*="/products/"]').length, t: document.title.slice(0, 40) });
    if (type === 'store') {
      for (let i = 0; i < 8; i++) {   // 상품이 늦게 그려지면 내려 보며 다시 읽어요
        try { window.scrollTo(0, document.body.scrollHeight); } catch (e) {}
        await sleep(i ? 1500 : 1200);
        const r = X.readStore(document, location);
        if (r.ok && (i >= 1 || r.list.length >= 40)) { await sleep(800); const r2 = X.readStore(document, location); tell({ ok: true, type, id: r2.id, name: r2.name, list: r2.list.slice(0, 300), dg: { n: r2.list.length } }); return; }
      }
      tell({ ok: false, type, why: '가게 상품 목록을 못 읽었어요', dg: pg() }); return;
    }
    if (type === 'product') {
      // 옵션을 읽는 길 3가지: ① 화면 속 자료 ② 네이버 화면이 옵션을 받아 올 때 옆에서 같이 받아 둔 것(hook.js) ③ 옵션 칸을 눌러 펼쳐서 글자 읽기
      let p = null, api = null, dom = null, hk = null;
      const hookGet = no => { try { const L = JSON.parse(document.documentElement.getAttribute('data-h5biz-opt') || '[]').map(m => m.h5bizOpt).filter(h => h && h.opts && h.opts.length);
        return L.find(h => no && h.no === String(no)) || L.find(h => !h.no) || (L.length === 1 ? L[0] : null); } catch (e) { return null; } };
      for (let i = 0; i < 8; i++) {
        p = X.readProduct(document, location);
        if (p.ok && p.opts && p.opts.length) break;
        hk = hookGet(p.no); if (p.ok && hk) { p.opts = hk.opts; p.via = 'hook'; break; }
        if (p.ok && i >= 2 && !dom) { dom = await domOpts(); if (dom.opts.length) { p.opts = dom.opts; p.via = 'dom'; break; } }
        if (p.ok && p.no && i >= 2 && !api) { api = await X.apiProduct(document, location, p.no); if (api.opts && api.opts.length) { p.opts = api.opts; p.via = 'api'; break; } }
        if (p.ok && i >= 5) { if (dom && !dom.opts.length) { dom = await domOpts(); if (dom.opts.length) { p.opts = dom.opts; p.via = 'dom'; } } break; }   // 옵션이 없는 상품일 수 있어요
        await sleep(1500);
      }
      if (p && p.ok) { tell({ ok: true, type, no: p.no, store: p.store, title: p.title.slice(0, 100), price: p.price, opts: (p.opts || []).slice(0, 60), dg: { via: p.via, n: (p.opts || []).length, api: api ? { ch: api.ch, st: api.tried, n: (api.opts || []).length } : null, dom: dom ? dom.dg : null, pg: (p.opts || []).length ? null : pg() } }); return; }
      tell({ ok: false, type, why: '상품 가격을 못 읽었어요', dg: pg() }); return;
    }
    tell({ ok: false, type: '', why: '스마트스토어 가게 · 상품 화면이 아니에요', dg: { t: document.title.slice(0, 40) } });
  });
})();
