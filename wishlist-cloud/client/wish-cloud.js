/* wish-cloud.js — 기능 후보(wishlist)를 Cloudflare에 저장하고 불러오는 칸
 *
 * wishlist.js보다 먼저 불러와요(공유 HTML 하나로 만들 때도 이 파일을 그대로 앞에 넣어요).
 * 거래처 데이터는 다루지 않아요: wishlist.js가 넘겨주는 '후보 JSON'만 보내요.
 *
 *   const store = WishCloud.create({
 *     app: 'herb-order',                     // 또는 'sengif-erp'
 *     url: 'https://wish-store.<내계정>.workers.dev',
 *     lsKey: 'wishlist:herb-order',          // 지금 wishlist.js가 쓰는 localStorage 이름
 *     localApi: '/api/wishlist',             // 로컬 서버로 열었을 때만 씀(파일로 열면 건너뜀)
 *   });
 *   const data = await store.load();         // 클라우드 → 로컬 서버 → 브라우저 차례로
 *   store.save(data);                        // 고칠 때마다 불러도 돼요(2초 모아서 한 번 보냄)
 *   store.onRemote(d => { 화면 다시 그리기(d) });   // 다른 사람이 고친 게 합쳐졌을 때
 *   패널.appendChild(store.badge());          // '☁ 저장됨' · '💾 이 브라우저에만' · '🔑 키 넣기'
 *
 * 저장 순서
 *   1) 고치면 바로 브라우저(localStorage)에 저장 — 언제나
 *   2) 로컬 서버로 열었으면 /api/wishlist에도 저장 — 예전처럼 wishlist.json 파일이 남아요
 *   3) 2초 뒤 Cloudflare에 저장 — 안 되면 '이 브라우저에만'으로 두고, 다음에 연결되면 합쳐서 올려요
 *
 * 공유 키: 기기마다 한 번 넣어요(배지 누르기, 또는 주소 끝에 #wishkey=키 를 붙여 열기 → 저장 후 주소에서 지워요).
 */
(function (root) {
  'use strict';

  var DEBOUNCE = 2000;
  var POLL = 60000;               // 화면이 보일 때 1분마다 다른 사람 변경 확인(읽기라 무료 한도 넉넉해요)
  var KEY_LS = 'wish_cloud_key';  // 공유 키(이 브라우저에만)
  var BY_LS = 'wish_cloud_by';    // 누가 고쳤는지 이름(선택)

  function clone(x) { return x === undefined ? undefined : JSON.parse(JSON.stringify(x)); }
  function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
  function isObj(x) { return x && typeof x === 'object' && !Array.isArray(x); }
  function lsGet(k) { try { var v = localStorage.getItem(k); return v == null ? undefined : JSON.parse(v); } catch (e) { return undefined; } }
  function lsSet(k, v) { try { if (v === undefined) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function lsRaw(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }

  /* 세 갈래 합치기: base(둘 다 마지막으로 같았던 값) · mine(내 것) · theirs(서버 것)
   * - 한쪽만 바꾼 곳은 바꾼 쪽을 따라요
   * - 체크 목록 · 메모 목록 같은 배열은 '더한 것 · 뺀 것'을 둘 다 살려요
   * - 같은 칸을 둘 다 다르게 바꾸면 내 것(나중에 저장한 쪽)이 이겨요 */
  function merge3(base, mine, theirs) {
    if (same(mine, theirs)) return clone(mine);
    if (same(mine, base)) return clone(theirs);
    if (same(theirs, base)) return clone(mine);
    if (isObj(mine) && isObj(theirs)) {
      var b = isObj(base) ? base : {}, out = {}, keys = {}, k;
      for (k in theirs) keys[k] = 1;
      for (k in mine) keys[k] = 1;
      for (k in keys) {
        var inM = k in mine, inT = k in theirs, inB = k in b;
        if (!inM && inB && (!inT || same(theirs[k], b[k]))) continue;  // 내가 지움
        if (!inT && inB && (!inM || same(mine[k], b[k]))) continue;    // 남이 지움
        if (!inM) { out[k] = clone(theirs[k]); continue; }
        if (!inT) { out[k] = clone(mine[k]); continue; }
        out[k] = merge3(inB ? b[k] : undefined, mine[k], theirs[k]);
      }
      return out;
    }
    if (Array.isArray(mine) && Array.isArray(theirs)) {
      var bb = Array.isArray(base) ? base : [];
      var sig = function (x) { return JSON.stringify(x); };
      var inBase = {}, inMine = {}, inTheirs = {};
      bb.forEach(function (x) { inBase[sig(x)] = 1; });
      mine.forEach(function (x) { inMine[sig(x)] = 1; });
      theirs.forEach(function (x) { inTheirs[sig(x)] = 1; });
      var res = theirs.filter(function (x) { var s = sig(x); return !(inBase[s] && !inMine[s]); }); // 내가 뺀 것 빼기
      mine.forEach(function (x) { var s = sig(x); if (!inBase[s] && !inTheirs[s]) res.push(clone(x)); }); // 내가 더한 것 더하기
      return res;
    }
    return clone(mine);
  }

  function create(opt) {
    if (!opt || !opt.app) throw new Error('WishCloud: app이 필요해요');
    var app = opt.app;
    var url = String(opt.url || '').replace(/\/+$/, '');
    var lsKey = opt.lsKey || ('wishlist:' + app);
    var BASE = lsKey + ':cloud-base';      // {rev, data} 마지막으로 서버와 같았던 값
    var PEND = lsKey + ':cloud-pending';   // 1이면 아직 서버에 못 올린 변경 있음
    var served = /^https?:$/.test(location.protocol);
    var localApi = served && opt.localApi !== false ? (opt.localApi || '/api/wishlist') : null;

    var st = { mode: 'local', msg: '이 브라우저에만 저장돼요', at: null };
    var subs = [], remoteSubs = [], timer = null, busy = null, polling = null, badges = [];

    // 주소 끝 #wishkey=… 로 키 받기
    try {
      var m = location.hash.match(/[#&]wishkey=([^&]+)/);
      if (m) {
        localStorage.setItem(KEY_LS, decodeURIComponent(m[1]));
        var h = location.hash.replace(/[#&]?wishkey=[^&]+/, '').replace(/^#&/, '#');
        history.replaceState(null, '', location.pathname + location.search + (h === '#' ? '' : h));
      }
    } catch (e) {}

    function key() { return lsRaw(KEY_LS); }
    function setStatus(mode, msg) {
      st = { mode: mode, msg: msg, at: new Date() };
      subs.forEach(function (f) { try { f(st); } catch (e) {} });
      badges.forEach(paintBadge);
    }
    function cloudOn() { return !!(url && key()); }

    function call(method, body) {
      return fetch(url + '/wish/' + app, {
        method: method,
        headers: Object.assign({ 'X-Wish-Key': key() }, body ? { 'Content-Type': 'application/json' } : {}),
        body: body ? JSON.stringify(body) : undefined,
        cache: 'no-store',
      }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) { j._status = r.status; return j; });
      });
    }

    function why(j) {
      if (j._status === 401) return ['nokey', '공유 키가 맞지 않아요 — 이 브라우저에만 저장 중'];
      if (j._status === 400 || j._status === 413) return ['error', '올릴 수 없는 내용이에요(' + (j.msg || j.error) + ') — 이 브라우저에만 저장 중'];
      return ['offline', '클라우드에 못 닿았어요 — 이 브라우저에만 저장 중'];
    }

    // 로컬 서버(/api/wishlist) — 파일로 열었으면 안 씀
    function localLoad() {
      if (!localApi) return Promise.resolve(undefined);
      return fetch(localApi, { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : undefined; })
        .catch(function () { return undefined; });
    }
    function localSave(data) {
      if (!localApi) return;
      fetch(localApi, { method: opt.localMethod || 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) })
        .catch(function () {});
    }

    function adopt(rev, data, fromRemote) {
      lsSet(BASE, { rev: rev, data: data });
      lsSet(lsKey, data);
      lsSet(PEND, undefined);
      if (fromRemote) remoteSubs.forEach(function (f) { try { f(clone(data)); } catch (e) {} });
    }

    // 서버로 올리기(충돌이면 합쳐서 한 번 더)
    function push(data, tries) {
      var base = lsGet(BASE) || { rev: 0, data: undefined };
      return call('PUT', { base: base.rev, data: data, by: lsRaw(BY_LS) || null }).then(function (j) {
        if (j._status === 200) {
          var cur = lsGet(lsKey);
          if (!same(cur, data)) { lsSet(BASE, { rev: j.rev, data: data }); return push(cur, 0); } // 올리는 동안 또 고침
          adopt(j.rev, data, false);
          setStatus('cloud', '클라우드에 저장됐어요');
          return data;
        }
        if (j._status === 409 && (tries || 0) < 3) {
          var merged = merge3(base.data, data, j.data);
          lsSet(BASE, { rev: j.rev, data: j.data });
          lsSet(lsKey, merged);
          remoteSubs.forEach(function (f) { try { f(clone(merged)); } catch (e) {} });
          return push(merged, (tries || 0) + 1);
        }
        var w = why(j); setStatus(w[0], w[1]); return data;
      }, function () {
        var w = why({}); setStatus(w[0], w[1]); return data;
      });
    }

    function flush() {
      timer = null;
      if (!cloudOn()) return Promise.resolve();
      if (busy) return busy.then(flush);
      var data = lsGet(lsKey);
      if (data === undefined) return Promise.resolve();
      setStatus('saving', '저장하는 중…');
      busy = push(data).then(function (d) { busy = null; return d; });
      return busy;
    }

    // 불러오기: 클라우드 → 로컬 서버 → 브라우저
    function load() {
      var local = lsGet(lsKey);
      var pending = !!lsGet(PEND);
      if (!url) { setStatus('local', '클라우드 주소가 없어요 — 이 브라우저에만 저장돼요'); return localFirst(local); }
      if (!key()) { setStatus('nokey', '공유 키를 넣으면 클라우드에 모여요 — 지금은 이 브라우저에만'); return localFirst(local); }
      return call('GET').then(function (j) {
        if (j._status !== 200) { var w = why(j); setStatus(w[0], w[1]); return localFirst(local); }
        var base = lsGet(BASE);
        if (!j.rev) {
          // 클라우드가 비어 있음 → 처음 한 번, 가진 것을 올려요(브라우저 → 없으면 로컬 서버 파일)
          return localFirst(local).then(function (d) {
            if (d === undefined) { setStatus('cloud', '클라우드에 연결됐어요(아직 비어 있어요)'); return d; }
            lsSet(lsKey, d); lsSet(BASE, { rev: 0, data: undefined });
            return push(d);
          });
        }
        if (pending && local !== undefined && !same(local, j.data)) {
          // 연결 안 될 때 고친 게 있으면 합쳐서 올려요
          var merged = merge3(base && base.rev ? base.data : undefined, local, j.data);
          lsSet(lsKey, merged); lsSet(BASE, { rev: j.rev, data: j.data });
          return push(merged);
        }
        adopt(j.rev, j.data, false);
        setStatus('cloud', '클라우드에서 불러왔어요');
        return clone(j.data);
      }, function () {
        var w = why({}); setStatus(w[0], w[1]); return localFirst(local);
      }).then(function (d) { startPoll(); return d; });
    }
    function localFirst(local) {
      if (local !== undefined) return Promise.resolve(local);
      return localLoad().then(function (d) { if (d !== undefined) lsSet(lsKey, d); return d; });
    }

    function save(data) {
      lsSet(lsKey, data);
      lsSet(PEND, 1);
      localSave(data);
      if (!cloudOn()) { if (st.mode === 'cloud' || st.mode === 'saving') setStatus('local', '이 브라우저에만 저장됐어요'); badges.forEach(paintBadge); return; }
      clearTimeout(timer);
      timer = setTimeout(flush, DEBOUNCE);
      setStatus('saving', '저장 기다리는 중…');
    }

    // 다른 사람이 고친 것 받아오기(내 변경이 없을 때만 그대로 받기, 있으면 저장할 때 합쳐요)
    function check() {
      if (!cloudOn() || timer || busy || document.hidden) return;
      call('GET').then(function (j) {
        if (j._status !== 200 || !j.rev) return;
        var base = lsGet(BASE);
        if (base && base.rev === j.rev) { if (st.mode !== 'cloud') setStatus('cloud', '클라우드와 같아요'); return; }
        if (lsGet(PEND)) { flush(); return; }
        adopt(j.rev, j.data, true);
        setStatus('cloud', '다른 곳에서 고친 내용을 받았어요');
      }, function () {});
    }
    function startPoll() {
      if (polling || !cloudOn()) return;
      polling = setInterval(check, POLL);
      document.addEventListener('visibilitychange', function () { if (!document.hidden) check(); });
      window.addEventListener('online', function () { if (lsGet(PEND)) flush(); else check(); });
    }

    function setKey(k) {
      try { if (k) localStorage.setItem(KEY_LS, k); else localStorage.removeItem(KEY_LS); } catch (e) {}
      return load().then(function (d) { remoteSubs.forEach(function (f) { try { f(clone(d)); } catch (e) {} }); return d; });
    }

    // 내보내기 · 불러오기(예전 json 파일 그대로 쓰기)
    function exportFile(name) {
      var data = lsGet(lsKey);
      var blob = new Blob([JSON.stringify(data === undefined ? {} : data, null, 2)], { type: 'application/json' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = name || ('wishlist-' + app + '.json');
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
    }
    function importFile(file, how) {   // how: 'merge'(기본, 지금 것과 합치기) · 'replace'(바꾸기)
      return file.text().then(function (t) {
        var d = JSON.parse(t);
        var cur = lsGet(lsKey);
        var next = how === 'replace' || cur === undefined ? d : merge3(undefined, d, cur);
        save(next);
        return next;
      });
    }

    // 작은 상태 배지 — 누르면 키 넣기
    function paintBadge(el) {
      var ic = { cloud: '☁', saving: '⏳', local: '💾', offline: '💾', nokey: '🔑', error: '⚠' }[st.mode] || '💾';
      var tx = { cloud: '클라우드 저장', saving: '저장 중', local: '이 브라우저에만', offline: '이 브라우저에만', nokey: '키 넣기', error: '이 브라우저에만' }[st.mode] || '';
      el.textContent = ic + ' ' + tx;
      el.title = st.msg + (st.mode === 'cloud' ? '' : ' (눌러서 공유 키 넣기)');
      el.dataset.mode = st.mode;
    }
    function badge() {
      var el = document.createElement('button');
      el.type = 'button';
      el.className = 'wish-cloud-badge';
      el.style.cssText = 'font:12px/1.4 system-ui,sans-serif;border:1px solid #ccc;border-radius:999px;padding:2px 10px;background:#fff;color:#333;cursor:pointer;white-space:nowrap';
      el.addEventListener('click', function () {
        var k = prompt('공유 키를 넣어 주세요 (비우면 이 브라우저에만 저장)', key());
        if (k === null) return;
        var who = prompt('이름(누가 고쳤는지 남겨요 · 비워도 돼요)', lsRaw(BY_LS));
        try { if (who) localStorage.setItem(BY_LS, who.slice(0, 40)); } catch (e) {}
        setKey(k.trim());
      });
      badges.push(el); paintBadge(el);
      return el;
    }

    return {
      load: load, save: save, flush: flush, setKey: setKey, hasKey: function () { return !!key(); },
      status: function () { return st; },
      onStatus: function (f) { subs.push(f); f(st); },
      onRemote: function (f) { remoteSubs.push(f); },
      exportFile: exportFile, importFile: importFile, badge: badge,
    };
  }

  root.WishCloud = { create: create, merge3: merge3 };
})(typeof window !== 'undefined' ? window : globalThis);
