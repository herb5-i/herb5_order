// 허브아이 비교 도우미 — 같이 쓰는 도우미 (화면 칸 · 작은 창 둘 다 써요)
// 이 확장 프로그램은 사장님이 연 화면만 읽어요. 다른 페이지를 혼자 열고 다니지 않아요.
// 저장은 이 컴퓨터 크롬 안(chrome.storage.local)에만 해요. 손님 이름 · 전화 · 주소는 읽지도 저장하지도 않아요.
(function () {
  'use strict';
  const X = {};
  X.VER = '0.1.2';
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
    const stop = new Set(['국내산', '당일', '수확', '산지직송', '무농약', '친환경', '신선', '생', '허브아이', '판매', '특가', '무료배송', '용', '요리용', '당일수확', '생잎', '허브', '모히또용', '대용량', '소포장', '데코용', '장식용', '가니쉬', '가니시', '잎', '프레시', '모히토용', '향신료', '샐러드용', '식용', '업소용', '가정용', '정품', '햇', '산지', '직송', '농장', '손질', '줄기', '베이킹', '토핑', '최상품', '상품', '선물용', '포장', '유기농', '신선한', '특품', '제주산', '국산', '친환경', '농장직송', '허브농장', '직접재배', '프리미엄', '고급', '싱싱한', '실속형', '카페용', '데코', '플레이팅용', '식용허브', '생허브']);
    const w = t.split(' ').filter(x => x && !stop.has(x));
    const GEN = /^(식용꽃|먹는꽃|생화|식용|꽃)$/; let w0 = w[0]; if (w0 && GEN.test(w0)) { const nx = w.find(x => !GEN.test(x)); w0 = nx ? (/^(혼합|모둠|믹스|모음)$/.test(nx) ? '식용꽃혼합' : nx) : w0; }   // 식용꽃 비올라 → 비올라
    const f = (w0 || t.slice(0, 20)).replace(/^생(?=[가-힣]{2})/, ''); return f.replace(/(생잎|잎|허브|순)$/, '').length >= 2 ? f.replace(/(생잎|잎|허브|순)$/, '') : f;   // 로즈마리잎 → 로즈마리   // 첫 낱말 하나 (애플민트 · 로즈마리 · 식용꽃) — 검색 결과와 같은 묶음이 되게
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
    // 숨은 자료가 다른 모양일 때: 화면 안 모든 <script> 글에서 "salePrice" · "optionCombinations" 같은 이름을 찾아요 (Next.js 글처럼 \" 로 감싼 것도)
    if (out.price == null || !(out.opts && out.opts.length)) { const T = X.scriptsText(doc);
      if (T) { const at = out.no ? Math.max(0, T.indexOf(out.no)) : 0, seg = T.slice(Math.max(0, at - 20000));
        const dsp = X.keyNum(seg, 'discountedSalePrice') ?? X.keyNum(T, 'discountedSalePrice'), sp = X.keyNum(seg, 'salePrice') ?? X.keyNum(T, 'salePrice');
        if (out.price == null && (dsp || sp)) { out.price = dsp || sp; out.list = sp || dsp; out.via = out.via === 'meta' ? 'script' : out.via || 'script'; }
        if (!(out.opts && out.opts.length)) { const oc = X.keyJson(seg, 'optionCombinations') || X.keyJson(T, 'optionCombinations');
          if (Array.isArray(oc)) out.opts = oc.slice(0, 60).map(c => ({ n: [c.optionName1, c.optionName2, c.optionName3].filter(Boolean).join(' / '), add: X.num(c.price) || 0, stock: c.stockQuantity })).filter(x => x.n); }
        if (!out.store) { const cn = X.keyStr(seg, 'channelName'); if (cn) out.store = cn; } } }
    // 상품 표준 정보(JSON-LD) · meta
    if (out.price == null) { for (const s of doc.querySelectorAll('script[type="application/ld+json"]')) { try { let j = JSON.parse(s.textContent); j = Array.isArray(j) ? j : [j];
        for (const x of j) { const of = x && (x.offers || (x['@graph'] || []).map(g => g.offers).find(Boolean)); const o = Array.isArray(of) ? of[0] : of; const v = o && X.num(o.price != null ? o.price : o.lowPrice); if (v) { out.price = v; out.via = 'ld'; if (x.name && !/\d/.test(out.title)) out.title = String(x.name); break; } } } catch (e) {} if (out.price != null) break; } }
    if (out.price == null) { const pm = doc.querySelector('meta[property="product:price:amount"], meta[property="og:price:amount"], meta[itemprop="price"]'); if (pm) { out.price = X.num(pm.content); if (out.price != null) out.via = 'meta-price'; } }
    // 마지막: 화면에 보이는 숫자 중 '원'이 붙은 가장 큰 글씨 (줄 그은 정가는 빼요)
    if (out.price == null) { const v = X.domPrice(doc); if (v) { out.price = v; out.via = 'dom'; } }
    out.title = String(out.title || '').trim(); out.store = String(out.store || '').trim();
    out.g = X.gramOf(out.title + ' ' + ((out.opts && out.opts[0] && out.opts[0].n) || ''));
    out.ok = !!(out.title && out.price);
    return out;
  };

  // <script> 글 모으기 (너무 길면 앞 6MB만) · \" 를 " 로 풀어서 같이 찾아요
  X.scriptsText = doc => { let t = ''; for (const s of doc.querySelectorAll('script:not([src])')) { const x = s.textContent || ''; if (/salePrice|optionCombinations|channelName/.test(x)) t += '\n' + x; if (t.length > 6e6) break; }
    return t.includes('\\"') ? t + '\n' + t.replace(/\\\\"/g, '"').replace(/\\"/g, '"') : t; };
  X.keyNum = (t, k) => { const m = new RegExp('"' + k + '"\\s*:\\s*"?(\\d{2,9})(?:\\.\\d+)?"?').exec(t); return m ? Number(m[1]) : null; };
  X.keyStr = (t, k) => { const m = new RegExp('"' + k + '"\\s*:\\s*"([^"]{1,60})"').exec(t); return m ? m[1] : ''; };
  X.keyJson = (t, k) => { const i = t.indexOf('"' + k + '"'); if (i < 0) return null; let j = t.indexOf(':', i) + 1; while (/\s/.test(t[j])) j++; const open = t[j], close = open === '[' ? ']' : open === '{' ? '}' : ''; if (!close) return null;
    let d = 0, inS = false, esc = false; for (let x = j; x < t.length && x < j + 400000; x++) { const c = t[x];
      if (inS) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inS = false; continue; }
      if (c === '"') { inS = true; continue; } if (c === open) d++; else if (c === close) { d--; if (!d) { try { return JSON.parse(t.slice(j, x + 1)); } catch (e) { return null; } } } } return null; };
  X.domPrice = doc => { if (!doc.body || typeof getComputedStyle !== 'function') return null; let best = null, n = 0;
    const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT); let nd;
    while ((nd = walker.nextNode()) && n < 6000) { n++; const t = nd.nodeValue; if (!t || !/\d/.test(t)) continue; const m = t.match(/^\s*([\d]{1,3}(?:,\d{3})+|\d{3,7})\s*(원)?\s*$/); if (!m) continue;
      const el = nd.parentElement; if (!el || el.closest('#h5x-host, del, s, strike, script, style, [class*="coupon"], [class*="review"], [class*="delivery"]')) continue;
      const near = m[2] || /^\s*원/.test((el.nextSibling && el.nextSibling.textContent) || '') || /원/.test((el.parentElement && el.parentElement.textContent || '').slice(0, 60)); if (!near) continue;
      const cs = getComputedStyle(el); if (/line-through/.test(cs.textDecorationLine || cs.textDecoration || '') || cs.visibility === 'hidden' || cs.display === 'none') continue;
      const r = el.getBoundingClientRect(); if (!r.width || !r.height || r.top + (globalThis.scrollY || 0) > 1600) continue;
      const v = X.num(m[1]), fs = parseFloat(cs.fontSize) || 0; if (!v || v < 100) continue;
      if (!best || fs > best.fs + 0.5) best = { v, fs }; }
    return best ? best.v : null; };
  // 진단: 어떤 자료가 화면에 있는지만 (글 내용 · 손님 정보는 안 넣어요)
  X.diagPage = doc => { const sc = [...doc.querySelectorAll('script:not([src])')], names = new Set(); let sale = 0, oc = 0, nf = 0;
    sc.forEach(s => { const t = s.textContent || ''; (t.match(/window\.(__[A-Z_]+__)/g) || []).forEach(x => names.add(x.slice(7))); if (/salePrice/.test(t)) sale++; if (/optionCombinations/.test(t)) oc++; if (/__next_f/.test(t)) nf++; });
    return { sc: sc.length, win: [...names].slice(0, 8), sale, oc, nf, ld: doc.querySelectorAll('script[type="application/ld+json"]').length, next: !!doc.getElementById('__NEXT_DATA__') }; };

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
    const k = X.kwOf(t); return X.norm(k).replace(/[^가-힣a-z0-9]/g, '').slice(0, 10); };   // 무게 · 개수가 없으면 대표 이름 하나 (로즈마리)
  X.optOld = k => !/^\d/.test(k) && String(k).length > 10;   // 예전에 이름 통째로 만든 긴 옵션 이름
  X.optLabel = k => String(k || '');
  X.pageType = loc => { const h = loc.hostname, p = loc.pathname;
    if (/(^|\.)search\.shopping\.naver\.com$/.test(h) && /\/(search|ns\/search)/.test(p)) return 'search';
    if (/(^|\.)shopping\.naver\.com$/.test(h) && /search/.test(p) && X.searchQuery(loc)) return 'search';
    if (/(^|\.)(smartstore|brand)\.naver\.com$/.test(h) && /\/products\/\d+/.test(p)) return 'product';
    if (/(^|\.)(smartstore|brand)\.naver\.com$/.test(h) && X.storeId(loc.href)) return 'store';
    return ''; };

  // 검색 결과를 저장할 모양 (위 40개만 · 꼭 필요한 칸만)
  X.snapOf = (res, ours) => { const L = res.list.filter(x => !x.ad).slice(0, 40).map(x => ({ t: x.title.slice(0, 80), m: x.mall.slice(0, 30), p: x.price, k: X.optKey(x.title), pos: x.pos, o: X.isOurs(x.mall, ours) ? 1 : 0 }));
    const us = L.find(x => x.o); return { at: Date.now(), q: res.q, n: L.length, rank: us ? us.pos : null, list: L }; };

  // 즐겨찾기 주소: 물음표 뒤(추적 글자)는 빼요 · 검색 결과는 검색어만 남겨요
  // ---------- 가게 화면 (가게 첫 화면 · 전체 상품 · 가게 안 검색) ----------
  X.HOME = 'https://smartstore.naver.com/herbi';   // 기준 = 허브아이 스마트스토어
  const NOT_STORE = new Set(['main', 'i', 'inflow', 'search', 'products', 'category', 'm', 'v', 'sell', 'seller']);
  X.storeId = u => { try { const x = new URL(u); if (!/(^|\.)(smartstore|brand)\.naver\.com$/.test(x.hostname)) return ''; const seg = x.pathname.split('/').filter(Boolean);
    if (!seg.length || NOT_STORE.has(seg[0].toLowerCase()) || seg.includes('products')) return ''; return /^[\w.-]+$/.test(seg[0]) ? seg[0] : ''; } catch (e) { return ''; } };
  X.storeOf = u => { try { const x = new URL(u), seg = x.pathname.split('/').filter(Boolean); return seg[0] && !NOT_STORE.has(seg[0].toLowerCase()) ? seg[0] : ''; } catch (e) { return ''; } };
  X.storeHome = u => { const id = X.storeOf(u); try { return id ? new URL(u).origin + '/' + id : ''; } catch (e) { return ''; } };
  // 가게 화면에 보이는 상품 링크 모으기: 이름 · 가격 · 주소
  // 상품 이름이 아닌 글자 (링크마다 붙은 '상품 상세보기' · 품절 · 리뷰 · 할인 같은 것)
  const JUNK = /^(상품\s*)?상세\s*보기$|^품절|^일시\s*품절|^(BEST|NEW|HOT|SALE)$|^무료\s*배송|^오늘\s*출발|^도착\s*보장|^리뷰|^평점|^찜|^구매|^\d+%|할인|^[0-9,.\s]+(원)?$|원$|^쿠폰|^적립|^별점|^배송비|^(장바구니|바로\s*구매|더\s*보기|선택)$|^N\s*pay|^네이버페이|^\(?[0-9.,]+\s*[가-힣a-zA-Z]*\s*당\s*[0-9,]+\s*원|리뷰\s*[0-9,]|^[0-9.]+\s*리뷰|(니다|어요|해요|세요|이에요|입니다|있다|된다|한다|이다|준다)[.!]?$|[.!?]$|^\d+\s*개\s*구매|^판매\s*[0-9]|이미지$|^썸네일|^thumbnail|^image|^img|^사진$|^대표|^메인|^상품\s*(사진|이미지)?$|^톡톡|^알림받기|^관심|^공유/i;
  X.junkName = t => { t = String(t || '').replace(/\s+/g, ' ').trim(); return !t || t.length < 2 || JUNK.test(t) || /상세\s*보기/.test(t) && t.length < 12; };
  const cleanName = t => String(t || '').replace(/\s+/g, ' ').replace(/(상품\s*)?상세\s*보기|일시\s*품절|품절/g, ' ').replace(/\s+/g, ' ').trim();
  // 가게 화면에 보이는 상품 링크 모으기: 이름 · 가격 · 주소 · 품절
  X.readStore = (doc, loc) => {
    const id = X.storeOf(loc.href), out = { type: 'store', id, name: '', q: X.searchQuery(loc), list: [] }, seen = {};
    const og = doc.querySelector('meta[property="og:site_name"],meta[property="og:title"]'); out.name = ((og && og.content) || doc.title || '').split(/\s*[:|]\s*/)[0].trim();
    const noOf = a => { const m = (a.getAttribute('href') || '').match(/\/([\w.-]+)\/products\/(\d+)/) || (a.href || '').match(/\/([\w.-]+)\/products\/(\d+)/); return m && m[1] === id ? m[2] : null; };
    // 상품 한 칸(카드) 찾기: 같은 상품 링크만 들어 있는 가장 큰 조상
    const cardOf = (a, no) => { let c = a, up = a.parentElement;
      for (let i = 0; i < 6 && up && up !== doc.body; i++, up = up.parentElement) { const nos = new Set([...up.querySelectorAll('a[href*="/products/"]')].map(noOf).filter(Boolean)); if (nos.size > 1 || !nos.has(no)) break; c = up; }
      return c; };
    const nameIn = (c, a, no) => { const T = [[], [], []];
      c.querySelectorAll('a[href*="/products/"]').forEach(l => { if (noOf(l) !== no) return; T[0].push(l.getAttribute('title'), l.getAttribute('aria-label')); String(l.innerText || l.textContent || '').split(/\n+/).forEach(t => T[0].push(t)); });
      c.querySelectorAll('img[alt]').forEach(im => T[1].push(im.getAttribute('alt')));
      c.querySelectorAll('[title],[aria-label]').forEach(e => { T[2].push(e.getAttribute('title'), e.getAttribute('aria-label')); });
      String(c.innerText || c.textContent || '').split(/\n+/).forEach(t => T[2].push(t));
      for (const L of T) { const ok = L.map(cleanName).filter(t => !X.junkName(t) && /[가-힣a-zA-Z]{2}/.test(t) && t.length <= 100);
        ok.sort((x, y) => (/[가-힣]/.test(y) - /[가-힣]/.test(x)) || Math.min(y.length, 60) - Math.min(x.length, 60)); if (ok[0]) return ok[0]; }   // 상품 링크 글 먼저 · 한글 · 긴 것
      return ''; };
    doc.querySelectorAll('a[href*="/products/"]').forEach(a => { const no = noOf(a); if (!no) return;
      const c = cardOf(a, no), txt = String(c.innerText || c.textContent || '').replace(/\s+/g, ' ').trim(), name = nameIn(c, a, no);
      const pm = txt.replace(/\([^)]*당[^)]*\)/g, ' ').replace(/할인\s*[0-9,]+\s*원|[0-9,]+\s*원\s*할인|쿠폰[^원]*원|적립[^원]*원|배송비\s*[0-9,]+\s*원/g, ' ').match(/([0-9][0-9,]{2,})\s*원/g);
      const ps = pm ? pm.map(x => +x.replace(/[^0-9]/g, '')).filter(v => v >= 100) : [], price = ps.length ? Math.min(...ps) : null, so = /품절/.test(txt) ? 1 : 0;
      const o = seen[no]; if (o) { if (!o.name && name) o.name = name; if (o.price == null && price) o.price = price; return; }
      seen[no] = { no, url: location.origin + '/' + id + '/products/' + no, name: name.slice(0, 80), price, so }; out.list.push(seen[no]); });
    out.list = out.list.filter(x => x.name); out.ok = out.list.length > 0; return out; };
  // 이 상품 이름이 그 품목(검색어)인가요? 맞으면 점수 (높을수록 잘 맞아요)
  const ALIAS = [['바질', '바실', '스위트바질'], ['자스민', '쟈스민'], ['로즈마리', '로즈메리'], ['캐모마일', '카모마일'], ['레몬밤', '레몬바암'], ['차빌', '처빌', '쳐빌'], ['나스터튬', '한련화', '한련', '한련잎'], ['스피아민트', '스피어민트'], ['쥬리안', '쥴리안', '줄리안'], ['이탈리안파슬리', '이태리파슬리', '파슬리'], ['비올라', '미니팬지']];
  // 이 상품 이름이 그 품목(검색어)인가요? 맞으면 점수 (8 이상이면 같은 품목) · others = 우리가 파는 다른 품목 이름들
  const PRE_OK = /(생|스위트|커먼|잉글리시|국산|유기농|신선|햇|제주|특|큰|작은)$/;
  X.kwScore = (name, kw, others) => { const raw = String(name || ''), n = X.norm(raw), k = X.norm(kw); if (!k) return 0; const ks = [k]; ALIAS.forEach(g => { if (g.includes(k)) g.forEach(x => ks.push(x)); });
    const core = X.norm(X.kwOf(raw)); let sc = 0;
    const hit = ks.find(x => n.includes(x));
    if (hit) { // 레몬타임 · 초코민트처럼 앞에 다른 말이 붙어 다른 품종이면 빼요 (생로즈마리 · 스위트바질은 괜찮아요)
      const plain = raw.replace(/\[[^\]]*\]|\([^)]*\)/g, ' ').replace(/\s+/g, ' '); let ok = false, re = 0;
      for (const x of ks) { let at = -1; const P = X.norm(plain); while ((at = P.indexOf(x, at + 1)) >= 0) { re++; const before = P.slice(0, at); if (!before || !/[가-힣]$/.test(before) || PRE_OK.test(before) || plain.replace(/\s+/g, ' ').split(' ').some(wd => X.norm(wd).startsWith(x))) { ok = true; break; } } if (ok) break; }
      sc = ok || !re ? 10 : 4; }
    else if (core.length >= 2 && ks.some(x => x.length >= 2 && (core.includes(x) || x.includes(core)))) sc = 8;
    if (!sc) return 0; if (ks.includes(core)) sc += 10;
    // 이름 맨 앞 품목이 우리가 파는 다른 품목이면 (애플민트생잎 … 스피아민트) 그 품목 상품이에요
    if (others && core && !ks.includes(core) && others.some(o => { const oo = X.norm(o); return oo && oo !== k && !ks.includes(oo) && (core === oo || core.startsWith(oo)); })) return Math.min(sc, 4);
    if (/세트|모둠|모음|혼합|선물|씨앗|모종|화분|키우기|건조|말린|드라이|가루|분말|차$|티백|오일|비누|향초|스머지|포푸리|방향제|입욕/.test(raw) && !/세트|모둠|모음|혼합|선물|씨앗|모종|화분|건조|가루|티백|오일/.test(kw)) return 4;   // 화분 · 세트 · 말린 것 같은 다른 물건은 빼요
    return sc - Math.min(2, Math.floor(n.length / 20)); };
  // 스마트스토어 상품 자료를 직접 물어보기 (화면 안에 옵션 자료가 없을 때)
  X.apiProduct = async (doc, loc, no) => { const html = doc.documentElement.innerHTML, out = { tried: [] };
    const ch = (html.match(/"channelUid"\s*:\s*"([\w-]+)"/) || html.match(/channelUid\\?"\s*:\s*\\?"([\w-]+)/) || [])[1]; out.ch = !!ch;
    const urls = []; if (ch) urls.push(`${loc.origin}/i/v2/channels/${ch}/products/${no}?withWindow=false`); urls.push(`${loc.origin}/i/v1/products/${no}`);
    for (const u of urls) { try { const r = await fetch(u, { credentials: 'include', headers: { accept: 'application/json' } }); out.tried.push(r.status); if (!r.ok) continue; const j = await r.json(); let best = null;
        X.walk(j, o => { if (o && Array.isArray(o.optionCombinations) && o.optionCombinations.length && !best) best = o; });
        if (best) { out.opts = best.optionCombinations.slice(0, 60).map(c => ({ n: [c.optionName1, c.optionName2, c.optionName3].filter(Boolean).join(' / '), add: X.num(c.price) || 0, stock: c.stockQuantity })).filter(x => x.n); return out; } } catch (e) { out.tried.push('err'); } }
    return out; };
  X.favKind = u => { try { return X.pageType(new URL(u)); } catch (e) { return ''; } };
  X.favUrl = u => { try { const x = new URL(u); if (X.storeId(u)) return X.storeHome(u); if (/search/.test(x.pathname) && x.searchParams.get('query')) return x.origin + x.pathname + '?query=' + encodeURIComponent(x.searchParams.get('query')); return x.origin + x.pathname; } catch (e) { return String(u || ''); } };
  X.favOk = u => { try { const x = new URL(u); return x.protocol === 'https:' && !!X.pageType(x); } catch (e) { return false; } };
  globalThis.H5X = X;
})();
