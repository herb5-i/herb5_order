// 업체별 비교 도우미가 뒤에서 연 탭에서만 화면을 읽어요 (사장님이 직접 연 화면은 건드리지 않아요)
(() => {
  const X = globalThis.H5X; if (!X) return;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const tell = res => { try { chrome.runtime.sendMessage({ t: 'biz-read', res }); } catch (e) {} };
  chrome.runtime.sendMessage({ t: 'biz-job?' }, async yes => {
    if (chrome.runtime.lastError || !yes) return;
    const type = X.pageType(location);
    if (type === 'store') {
      for (let i = 0; i < 8; i++) {   // 상품이 늦게 그려지면 내려 보며 다시 읽어요
        try { window.scrollTo(0, document.body.scrollHeight); } catch (e) {}
        await sleep(i ? 1500 : 1200);
        const r = X.readStore(document, location);
        if (r.ok && (i >= 1 || r.list.length >= 40)) { await sleep(800); const r2 = X.readStore(document, location); tell({ ok: true, type, id: r2.id, name: r2.name, list: r2.list.slice(0, 300) }); return; }
      }
      tell({ ok: false, type, why: '가게 상품 목록을 못 읽었어요' }); return;
    }
    if (type === 'product') {
      for (let i = 0; i < 7; i++) {
        const p = X.readProduct(document, location);
        if (p.ok) {
          if (!(p.opts && p.opts.length) && p.no) { const ap = await X.apiProduct(document, location, p.no); if (ap.opts && ap.opts.length) p.opts = ap.opts; }
          tell({ ok: true, type, no: p.no, store: p.store, title: p.title.slice(0, 100), price: p.price, opts: (p.opts || []).slice(0, 60) }); return; }
        await sleep(1500);
      }
      tell({ ok: false, type, why: '상품 가격을 못 읽었어요' }); return;
    }
    tell({ ok: false, type: '', why: '스마트스토어 가게 · 상품 화면이 아니에요' });
  });
})();
