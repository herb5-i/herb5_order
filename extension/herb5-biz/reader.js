// 업체별 비교 도우미가 뒤에서 연 탭에서만 화면을 읽어요 (사장님이 직접 연 화면은 건드리지 않아요)
(() => {
  const X = globalThis.H5X; if (!X) return;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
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
      // 옵션은 화면이 다 그려진 뒤에 생길 때가 많아서, 옵션이 보일 때까지 1.5초마다 8번까지 다시 읽어요 · 3번째부터는 상품 자료를 직접 물어봐요
      let p = null, api = null;
      for (let i = 0; i < 8; i++) {
        p = X.readProduct(document, location);
        if (p.ok && p.opts && p.opts.length) break;
        if (p.ok && p.no && i >= 2 && !api) { api = await X.apiProduct(document, location, p.no); if (api.opts && api.opts.length) { p.opts = api.opts; break; } }
        if (p.ok && i >= 5) break;   // 옵션이 없는 상품일 수 있어요
        await sleep(1500);
      }
      if (p && p.ok) { tell({ ok: true, type, no: p.no, store: p.store, title: p.title.slice(0, 100), price: p.price, opts: (p.opts || []).slice(0, 60), dg: { via: p.via, n: (p.opts || []).length, api: api ? { ch: api.ch, st: api.tried, n: (api.opts || []).length } : null, pg: (p.opts || []).length ? null : pg() } }); return; }
      tell({ ok: false, type, why: '상품 가격을 못 읽었어요', dg: pg() }); return;
    }
    tell({ ok: false, type: '', why: '스마트스토어 가게 · 상품 화면이 아니에요', dg: { t: document.title.slice(0, 40) } });
  });
})();
