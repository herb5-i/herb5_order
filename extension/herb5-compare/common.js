// 허브아이 비교 도우미 — 같이 쓰는 도우미 (화면 칸 · 작은 창 둘 다 써요)
// 이 확장 프로그램은 사장님이 연 화면만 읽어요. 다른 페이지를 혼자 열고 다니지 않아요.
// 저장은 이 컴퓨터 크롬 안(chrome.storage.local)에만 해요. 손님 이름 · 전화 · 주소는 읽지도 저장하지도 않아요.
(function () {
  'use strict';
  const X = {};
  X.VER = '0.1.0';
  X.DEF = { ours: ['허브아이'], open: true, auto: true };
  X.MAX_HIST = 300;

  // ---------- 저장 ----------
  const area = () => (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) || null;
  X.get = keys => new Promise(res => { const a = area(); if (!a) return res({}); try { a.get(keys, v => res(v || {})); } catch (e) { res({}); } });
  X.set = obj => new Promise(res => { const a = area(); if (!a) return res(); try { a.set(obj, () => res()); } catch (e) { res(); } });
  X.settings = async () => { const { cfg } = await X.get('cfg'); return Object.assign({}, X.DEF, cfg || {}); };

  // ---------- 글자 · 숫자 ----------
  X.won = n => (n == null || isNaN(n)) ? '—' : Math.round(n).toLocaleString('ko-KR') + '원';
  X.sgn = n => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(Math.round(n)).toLocaleString('ko-KR');
  X.num = v => { if (typeof v === 'number') return isFinite(v) ? v : null; const m = String(v == null ? '' : v).replace(/,/g, '').match(/\d+(\.\d+)?/); return m ? Number(m[0]) : null; };
  X.norm = s => String(s || '').replace(/\s+/g, '').toLowerCase();
  X.esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  X.day = (t = Date.now()) => new Date(t + 9 * 3600e3).toISOString().slice(0, 10);   // 한국 날짜
  X.hm = t => { const d = new Date(t + 9 * 3600e3); return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0'); };
  X.isOurs = (mall, ours) => { const m = X.norm(mall); return !!m && (ours || []).some(o => { const n = X.norm(o); return n && (m === n || m.includes(n)); }); };
  X.median = a => { const s = a.filter(v => v != null).sort((x, y) => x - y); if (!s.length) return null; const m = s.length >> 1; return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2 / 10) * 10; };

  // 상품 이름 → 검색어 (괄호 · 숫자 · 단위 · 꾸밈말 빼고 앞 두 낱말)
  X.kwOf = title => {
    let t = String(title || '').replace(/\[[^\]]*\]|\([^)]*\)|【[^】]*】|<[^>]*>/g, ' ').replace(/[0-9]+(\.[0-9]+)?\s*(kg|g|그램|키로|송이|개|팩|봉|ea|EA|묶음|단|박스)/gi, ' ');
    t = t.replace(/[^가-힣a-zA-Z\s]/g, ' ').replace(/\s+/g, ' ').trim();
    const stop = new Set(['국내산', '당일', '수확', '산지직송', '무농약', '친환경', '신선', '생', '허브아이', '판매', '특가', '무료배송', '용', '요리용', '당일수확', '생잎', '허브', '모히또용', '대용량', '소포장']);
    const w = t.split(' ').filter(x => x && !stop.has(x));
    return w[0] || t.slice(0, 20);   // 첫 낱말 하나 (애플민트 · 로즈마리 · 식용꽃) — 검색 결과와 같은 묶음이 되게
  };
  // 상품 이름에서 무게(g) 찾기 → 100g당 가격 계산에 써요
  X.gramOf = title => { const m = String(title || '').match(/(\d+(?:\.\d+)?)\s*(kg|키로|g|그램)(?![a-z])/i); if (!m) return null; const v = Number(m[1]) * (/kg|키로/i.test(m[2]) ? 1000 : 1); return v > 0 && v < 100000 ? v : null; };

  // ---------- 화면 안 자료(JSON) 찾기 ----------
  // 너무 깊거나 많이 돌지 않게 한도를 둬요
  X.walk = (root, fn, lim = 200000) => { const st = [[root, 0]]; let n = 0; const seen = new Set();
    while (st.length && n < lim) { const [o, d] = st.pop(); if (!o || typeof o !== 'object' || seen.has(o) || d > 40) continue; seen.add(o); n++;
      if (fn(o) === false) continue; for (const k in o) { const v = o[k]; if (v && typeof v === 'object') st.push([v, d + 1]); } } };
  // <script> 안의  window.__이름__ = {...}  을 읽어요
  X.scriptJson = (doc, name) => {
    if (name === '__NEXT_DATA__') { const s = doc.getElementById('__NEXT_DATA__'); if (s) { try { return JSON.parse(s.textContent); } catch (e) {} } }
    for (const s of doc.querySelectorAll('script:not([src])')) { const t = s.textContent || ''; const i = t.indexOf(name); if (i < 0) continue;
      const j = t.indexOf('{', i); if (j < 0) continue; let depth = 0, inS = false, q = '', esc = false;
      for (let k = j; k < t.length; k++) { const c = t[k];
        if (inS) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === q) inS = false; continue; }
        if (c === '"' || c === "'") { inS = true; q = c; continue; }
        if (c === '{') depth++; else if (c === '}') { depth--; if (!depth) { try { return JSON.parse(t.slice(j, k + 1)); } catch (e) { break; } } } } }
    return null;
  };

  // ---------- 상품 화면 읽기 (스마트스토어 · 브랜드스토어) ----------
  X.readProduct = (doc, loc) => {
    const out = { type: 'product', via: '', url: String(loc.href).split('?')[0], no: (String(loc.pathname).match(/products\/(\d+)/) || [])[1] || '' };
    const st = X.scriptJson(doc, '__PRELOADED_STATE__');
    let best = null;
    if (st) X.walk(st, o => { if (typeof o.name === 'string' && (typeof o.salePrice === 'number' || typeof o.salePrice === 'string') && (o.channel || o.productNo || o.id)) { const sc = (o.channel ? 2 : 0) + (String(o.productNo || o.id) === out.no ? 3 : 0) + (o.optionCombinations ? 1 : 0); if (!best || sc > best.sc) best = { o, sc }; } });
    if (best) { const o = best.o, bv = o.benefitsView || {};
      out.via = 'state'; out.title = o.name; out.store = (o.channel && (o.channel.channelName || o.channel.name)) || '';
      out.list = X.num(o.salePrice); out.price = X.num(bv.discountedSalePrice != null ? bv.discountedSalePrice : o.discountedSalePrice != null ? o.discountedSalePrice : o.salePrice);
      const dv = o.productDeliveryInfo || o.deliveryInfo || {}; out.ship = X.num(dv.baseFee != null ? dv.baseFee : dv.deliveryFee); if (/FREE/i.test(String(dv.deliveryFeeType || ''))) out.ship = 0;
      out.opts = (o.optionCombinations || []).slice(0, 60).map(c => ({ n: [c.optionName1, c.optionName2, c.optionName3].filter(Boolean).join(' / '), add: X.num(c.price) || 0, stock: c.stockQuantity })).filter(x => x.n);
      if (!out.no) out.no = String(o.productNo || o.id || ''); }
    // 못 읽었으면 화면 글자로 (제목 · 가게 이름 · 가격)
    if (!out.title) { const og = doc.querySelector('meta[property="og:title"]'); out.title = (og && og.content) || doc.title.split(' : ')[0] || ''; out.via = 'meta'; }
    if (!out.store) { const parts = String(doc.title || '').split(' : '); if (parts.length > 1) out.store = parts[parts.length - 1].trim(); const sn = doc.querySelector('meta[property="og:site_name"]'); if (!out.store && sn) out.store = sn.content; }
    if (out.price == null) { const pm = doc.querySelector('meta[property="product:price:amount"], meta[property="og:price:amount"]'); if (pm) out.price = X.num(pm.content);
      if (out.price == null) { for (const el of doc.querySelectorAll('[class*="price"] strong, [class*="Price"] strong, strong[class*="price"], span[class*="price_num"]')) { const v = X.num(el.textContent); if (v && v >= 100) { out.price = v; break; } } } }
    out.title = String(out.title || '').trim(); out.store = String(out.store || '').trim();
    out.g = X.gramOf(out.title + ' ' + ((out.opts && out.opts[0] && out.opts[0].n) || ''));
    out.ok = !!(out.title && out.price);
    return out;
  };

  // ---------- 쇼핑 검색 결과 읽기 ----------
  X.searchQuery = loc => { try { const u = new URL(loc.href); return (u.searchParams.get('query') || u.searchParams.get('q') || '').trim(); } catch (e) { return ''; } };
  X.readSearch = (doc, loc) => {
    const out = { type: 'search', q: X.searchQuery(loc), via: '', list: [] };
    const nd = X.scriptJson(doc, '__NEXT_DATA__'); const seen = new Set(); const L = [];
    const push = it => { const k = X.norm(it.mall) + '|' + X.norm(it.title) + '|' + it.price; if (!it.title || !it.price || seen.has(k)) return; seen.add(k); L.push(it); };
    if (nd) X.walk(nd, o => { const mall = o.mallName || o.mallNm || (o.mallInfo && o.mallInfo.name); const pr = o.price != null ? o.price : o.lowPrice; const tt = o.productTitle || o.productName || o.title;
      if (typeof mall === 'string' && mall && pr != null && typeof tt === 'string') { const sh = o.deliveryFeeContent != null ? o.deliveryFeeContent : o.dlvryFee != null ? o.dlvryFee : o.deliveryFee;
        push({ title: tt.replace(/<[^>]+>/g, ''), mall, price: X.num(pr), ship: sh == null ? null : /무료/.test(String(sh)) ? 0 : X.num(sh), ad: !!(o.adId || o.isAd || o.adcrUrl), rank: X.num(o.rank) }); return false; } });
    if (L.length) { out.via = 'next'; L.sort((a, b) => (a.rank || 1e9) - (b.rank || 1e9)); }
    else { out.via = 'dom'; X.cards(doc).forEach(c => push(c.info)); }
    let r = 0; L.forEach(it => { it.g = X.gramOf(it.title); if (!it.ad) it.pos = ++r; });
    out.list = L; out.ok = L.length > 0; return out;
  };
  // 화면의 상품 칸 (꼬리표를 붙일 자리) — 칸 모양이 바뀌어도 되도록 여러 이름으로 찾아요
  X.CARD_SEL = '[class*="product_item"],[class*="adProduct_item"],[class*="superSavingProduct_item"],[class*="basicProductCard"],[class*="productCard"],li[class*="productList_item"]';
  X.cards = doc => { const els = [...doc.querySelectorAll(X.CARD_SEL)].filter(el => !el.parentElement || !el.parentElement.closest(X.CARD_SEL));
    return els.map(el => { const txt = el.innerText || el.textContent || '';
      const tEl = el.querySelector('[class*="product_title"] a, [class*="title"] a, a[title], [class*="productName"], [class*="title"]');
      const pEl = el.querySelector('[class*="price_num"], [class*="price"] em, [class*="price"] strong, [class*="Price"] strong, [class*="price"]');
      const mEl = el.querySelector('[class*="product_mall_title"] a, [class*="mall_title"], [class*="product_mall"], [class*="mallName"], [class*="mall"]');
      const sm = txt.match(/배송비\s*([\d,]+)\s*원/); const title = ((tEl && (tEl.getAttribute('title') || tEl.textContent)) || '').trim();
      let price = pEl ? X.num(pEl.textContent) : null; if (!price) { const m = txt.match(/([\d,]{3,})\s*원/); price = m ? X.num(m[1]) : null; }
      return { el, info: { title, mall: ((mEl && mEl.textContent) || '').replace(/\s+/g, ' ').trim(), price, ship: /무료배송/.test(txt) ? 0 : sm ? X.num(sm[1]) : null, ad: /(^|\s)광고(\s|$)/.test(txt) || /adProduct/.test(el.className) } }; }); };

  // 옵션 이름 → 비교 열쇠: 100g · 0.1kg → '100g', 30송이 → '30송이', 2팩 → '2팩' (같은 열쇠끼리 비교해요)
  X.optKey = name => { const t = String(name || '').replace(/,/g, '');
    const w = t.match(/(\d+(?:\.\d+)?)\s*(kg|키로|g|그램)(?![a-z])/i); if (w) { const g = Number(w[1]) * (/kg|키로/i.test(w[2]) ? 1000 : 1); return (g >= 1000 && g % 1000 === 0 ? g / 1000 + 'kg' : g + 'g'); }
    const c = t.match(/(\d+)\s*(송이|개|팩|봉|묶음|단|박스|ea)/i); if (c) return c[1] + c[2].toLowerCase();
    return X.norm(t).replace(/[^가-힣a-z0-9]/g, '').slice(0, 20); };
  X.optLabel = k => String(k || '');
  X.pageType = loc => { const h = loc.hostname, p = loc.pathname;
    if (/(^|\.)search\.shopping\.naver\.com$/.test(h) && /\/(search|ns\/search)/.test(p)) return 'search';
    if (/(^|\.)shopping\.naver\.com$/.test(h) && /search/.test(p) && X.searchQuery(loc)) return 'search';
    if (/(^|\.)(smartstore|brand)\.naver\.com$/.test(h) && /\/products\/\d+/.test(p)) return 'product';
    return ''; };

  // 검색 결과를 저장할 모양 (위 40개만 · 꼭 필요한 칸만)
  X.snapOf = (res, ours) => { const L = res.list.filter(x => !x.ad).slice(0, 40).map(x => ({ t: x.title.slice(0, 80), m: x.mall.slice(0, 30), p: x.price, k: X.optKey(x.title), pos: x.pos, o: X.isOurs(x.mall, ours) ? 1 : 0 }));
    const us = L.find(x => x.o); return { at: Date.now(), q: res.q, n: L.length, rank: us ? us.pos : null, list: L }; };

  globalThis.H5X = X;
})();
