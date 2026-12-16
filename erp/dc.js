/* 허브다섯메 ERP — 화면 그리기 도우미
   pc.dc.html · phone.dc.html(미리보기에서 만든 최종 시제품)을 그대로 읽어서 그려요.
   {{값}} · <sc-if> · <sc-for> · onClick="{{함수}}"만 알아들어요. 화면을 다시 그릴 때는
   바뀐 곳만 고쳐서(스크롤 · 입력 중인 칸이 그대로) 보여 줘요. */
(function () {
  'use strict';

  function DCLogic(props) { this.props = props || {}; this.state = {}; }
  DCLogic.prototype.setState = function (p, cb) {
    var n = typeof p === 'function' ? p(this.state, this.props) : p;
    this.state = Object.assign({}, this.state, n || {});
    if (this.__app) this.__app.soon();
    if (cb) setTimeout(cb, 0);
  };
  DCLogic.prototype.forceUpdate = function () { if (this.__app) this.__app.soon(); };

  var HOLE = /\{\{\s*([^{}]+?)\s*\}\}/g, WHOLE = /^\s*\{\{\s*([^{}]+?)\s*\}\}\s*$/;

  function look(path, scopes) {
    path = path.trim();
    if (path === 'true') return true; if (path === 'false') return false;
    if (path === 'null') return null; if (path === 'undefined') return undefined;
    if (/^-?\d+(\.\d+)?$/.test(path)) return Number(path);
    var q = path.match(/^(['"])(.*)\1$/); if (q) return q[2];
    var parts = path.split('.'), head = parts[0], v, found = false;
    for (var i = scopes.length - 1; i >= 0; i--) {
      if (scopes[i] && Object.prototype.hasOwnProperty.call(scopes[i], head)) { v = scopes[i][head]; found = true; break; }
    }
    if (!found) return undefined;
    for (var j = 1; j < parts.length; j++) { if (v == null) return undefined; v = v[parts[j]]; }
    return v;
  }
  function str(v) { return v == null || v === false ? '' : String(v); }
  function interp(s, scopes) {
    var m = s.match(WHOLE); if (m) return look(m[1], scopes);
    return s.replace(HOLE, function (_, p) { return str(look(p, scopes)); });
  }

  /* 템플릿 → 가상 마디(가벼운 객체) */
  function build(node, scopes, out) {
    if (node.nodeType === 3) {
      var t = node.nodeValue;
      if (t.indexOf('{{') < 0) { out.push({ t: t }); return; }
      var v = interp(t, scopes); out.push({ t: str(v) }); return;
    }
    if (node.nodeType !== 1) return;
    var tag = node.localName;
    if (tag === 'sc-if') {
      if (interp(node.getAttribute('value') || '', scopes)) kids(node, scopes, out);
      return;
    }
    if (tag === 'sc-for') {
      var list = interp(node.getAttribute('list') || '', scopes) || [], as = node.getAttribute('as') || 'item';
      for (var i = 0; i < list.length; i++) { var sc = { $index: i }; sc[as] = list[i]; kids(node, scopes.concat([sc]), out); }
      return;
    }
    if (tag === 'helmet' || tag === 'script') return;
    var el = { tag: tag, ns: node.namespaceURI, a: {}, on: {}, c: [] };
    for (var k = 0; k < node.attributes.length; k++) {
      var at = node.attributes[k], nm = at.name, val = at.value;
      if (/^hint-/.test(nm)) continue;
      var ev = nm.match(/^on([a-z]+)$/i);
      if (ev) { var f = interp(val, scopes); if (typeof f === 'function') el.on[ev[1].toLowerCase()] = f; continue; }
      if (val.indexOf('{{') < 0) { el.a[nm] = val; continue; }
      var r = interp(val, scopes);
      if (r === false || r == null) continue;
      el.a[nm] = r === true ? '' : String(r);
    }
    kids(node, scopes, el.c);
    out.push(el);
  }
  function kids(node, scopes, out) { for (var c = node.firstChild; c; c = c.nextSibling) build(c, scopes, out); }

  /* 가상 마디 → 진짜 화면 (바뀐 곳만) */
  function make(v) {
    if (v.t != null) return document.createTextNode(v.t);
    var el = v.ns && v.ns !== 'http://www.w3.org/1999/xhtml' ? document.createElementNS(v.ns, v.tag) : document.createElement(v.tag);
    patchEl(el, v); return el;
  }
  function fire(e) { var h = this.__on && this.__on[e.type]; if (h) h.call(this, e); }
  function patchEl(el, v) {
    var old = el.__a || {}, k;
    for (k in old) if (!(k in v.a)) el.removeAttribute(k);
    for (k in v.a) if (old[k] !== v.a[k]) {
      try { el.setAttribute(k, v.a[k]); } catch (e) {}
      if (k === 'value' && 'value' in el && document.activeElement !== el) el.value = v.a[k];
      if (k === 'checked') el.checked = true;
    }
    if ('checked' in old && !('checked' in v.a) && el.type === 'checkbox') el.checked = false;
    el.__a = v.a;
    var had = el.__on || {}; el.__on = v.on;
    for (k in v.on) if (!had[k]) el.addEventListener(k, fire);
    for (k in had) if (!v.on[k]) el.removeEventListener(k, fire);
    if (!('data-keep' in v.a)) patchKids(el, v.c);   /* data-keep 칸 안은 바깥 코드(개선 메모 등)가 채워요 — 건드리지 않아요 */
  }
  function same(n, v) {
    if (v.t != null) return n.nodeType === 3;
    if (n.nodeType !== 1 || n.localName !== v.tag) return false;
    var k = v.a['data-keep'] != null ? String(v.a['data-keep']) : null;   /* data-keep 칸은 같은 칸끼리만 이어 써요 (다른 탭 칸을 물려받지 않게) */
    return n.getAttribute('data-keep') === k;
  }
  function patchKids(el, list) {
    var i = 0, n = el.firstChild;
    for (; i < list.length; i++) {
      var v = list[i];
      if (n && same(n, v)) {
        if (v.t != null) { if (n.nodeValue !== v.t) n.nodeValue = v.t; }
        else patchEl(n, v);
        n = n.nextSibling;
      } else {
        var m = make(v); el.insertBefore(m, n || null);
      }
    }
    while (n) { var nx = n.nextSibling; el.removeChild(n); n = nx; }
  }

  /* 파일 하나 = 화면 하나 */
  function App(text, opt) {
    opt = opt || {};
    var doc = new DOMParser().parseFromString(text, 'text/html');
    var root = doc.querySelector('x-dc');
    var helmet = root && root.querySelector('helmet');
    this.head = helmet ? Array.prototype.slice.call(helmet.children) : [];
    this.tpl = root;
    var sc = doc.querySelector('script[data-dc-script]');
    var Comp = new Function('DCLogic', (sc ? sc.textContent : 'class Component extends DCLogic{renderVals(){return{}}}') + '\n;return Component;')(DCLogic);
    this.inst = new Comp(opt.props || {});
    this.inst.state = this.inst.state || {};
    this.inst.__app = this;
    this.fix = opt.fix;
  }
  App.prototype.mount = function (host) {
    this.host = host; this.on = true;
    if (this.inst.componentDidMount) try { this.inst.componentDidMount(); } catch (e) { console.error(e); }
    this.render();
  };
  App.prototype.unmount = function () { this.on = false; if (this.inst.componentWillUnmount) try { this.inst.componentWillUnmount(); } catch (e) {} };
  App.prototype.soon = function () {
    var me = this; if (me._q) return; me._q = true;
    (window.requestAnimationFrame || setTimeout)(function () { me._q = false; if (me.on) me.render(); });
  };
  App.prototype.render = function () {
    var vals = {};
    try { vals = this.inst.renderVals() || {}; } catch (e) { console.error(e); }
    var out = []; kids(this.tpl, [vals], out);
    if (this.fix) this.fix(out);
    patchKids(this.host, out);
    /* 다른 칸(tab)으로 옮기면 맨 위부터 보여 줘요 */
    var tab = this.inst.state && this.inst.state.tab;
    if (this._tab !== undefined && tab !== this._tab) {
      window.scrollTo(0, 0);
      var all = this.host.querySelectorAll('*');
      for (var i = 0; i < all.length; i++) if (all[i].scrollTop) all[i].scrollTop = 0;
    }
    this._tab = tab;
  };

  window.DCRun = { App: App, DCLogic: DCLogic };
})();
