// 한진 화면 안(페이지 쪽)에서 '파일로 저장'하는 순간 그 엑셀을 잠깐 잡아요 → hanjin.js가 받아서 도우미 칸에 보여 줘요
(() => {
  if (window.__h5hj) return; window.__h5hj = 1;
  const orig = URL.createObjectURL;
  const isSheet = u8 => (u8[0] === 0x50 && u8[1] === 0x4b) || (u8[0] === 0xd0 && u8[1] === 0xcf) || /^[\s\S]{0,400}(운송장|송장|받는)/.test(new TextDecoder().decode(u8.subarray(0, 4000)));
  URL.createObjectURL = function (obj) {
    const url = orig.apply(this, arguments);
    try {
      if (obj instanceof Blob && obj.size > 50 && obj.size < 30e6) {
        obj.arrayBuffer().then(buf => {
          const u8 = new Uint8Array(buf); if (!isSheet(u8)) return;
          let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
          window.postMessage({ h5hj: 'blob', url, type: obj.type || '', b64: btoa(s) }, '*');
        }).catch(() => {});
      }
    } catch (e) {}
    return url;
  };
  const tell = a => { try { if (a && a.href && a.href.startsWith('blob:')) window.postMessage({ h5hj: 'name', url: a.href, name: a.download || '' }, '*'); } catch (e) {} };
  const ck = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { tell(this); return ck.apply(this, arguments); };
  document.addEventListener('click', e => { const a = e.target && e.target.closest && e.target.closest('a[download]'); if (a) tell(a); }, true);
})();
