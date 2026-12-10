// (화면 쪽) 스마트스토어 화면이 옵션 자료를 받아 올 때 그 내용만 살짝 같이 받아 둬요 — 화면 동작은 그대로예요
(() => {
  const KEY = 'optionCombinations';
  const pick = j => { let out = null, base = null; const st = [j], seen = new Set(); let n = 0;
    while (st.length && n++ < 200000) { const o = st.pop(); if (!o || typeof o !== 'object' || seen.has(o)) continue; seen.add(o);
      if (Array.isArray(o[KEY]) && o[KEY].length && !out) { out = o[KEY]; base = o; }
      for (const k in o) { const v = o[k]; if (v && typeof v === 'object') st.push(v); } }
    if (!out) return null;
    const bv = base.benefitsView || {};
    return { opts: out.slice(0, 80).map(c => ({ n: [c.optionName1, c.optionName2, c.optionName3].filter(Boolean).join(' / '), add: Number(c.price) || 0, stock: c.stockQuantity })).filter(x => x.n),
      price: Number(bv.discountedSalePrice != null ? bv.discountedSalePrice : base.discountedSalePrice != null ? base.discountedSalePrice : base.salePrice) || null, no: String(base.productNo || base.id || '') };
  };
  const take = (url, txt) => { try { if (!txt || txt.indexOf(KEY) < 0) return; const r = pick(JSON.parse(txt)); if (r) { const m = { h5bizOpt: r, u: String(url || '').slice(0, 120) }; try { const L = JSON.parse(document.documentElement.getAttribute('data-h5biz-opt') || '[]'); L.push(m); document.documentElement.setAttribute('data-h5biz-opt', JSON.stringify(L.slice(-6))); } catch (e) {} window.postMessage(m, location.origin); } } catch (e) {} };
  const f0 = window.fetch;
  if (f0) window.fetch = function () { const p = f0.apply(this, arguments); try { const u = arguments[0] && (arguments[0].url || arguments[0]); p.then(r => { try { const ct = r.headers.get('content-type') || ''; if (/json|text/.test(ct)) r.clone().text().then(t => take(u, t)).catch(() => {}); } catch (e) {} }).catch(() => {}); } catch (e) {} return p; };
  const X0 = XMLHttpRequest.prototype.open, S0 = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (m, u) { this.__h5u = u; return X0.apply(this, arguments); };
  XMLHttpRequest.prototype.send = function () { try { this.addEventListener('load', () => { try { if (!this.responseType || this.responseType === 'text') take(this.__h5u, this.responseText); else if (this.responseType === 'json') take(this.__h5u, JSON.stringify(this.response)); } catch (e) {} }); } catch (e) {} return S0.apply(this, arguments); };
})();
