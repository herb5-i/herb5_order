// 허브아이 비교 도우미 — 즐겨찾기 목록 · 한꺼번에 가져오기 화면
(async function () {
  'use strict';
  const X = globalThis.H5X, $ = id => document.getElementById(id);
  const toast = m => { const t = $('toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('on'), 2400); };
  const arm = (b, msg) => { if (b.classList.contains('arm')) { b.classList.remove('arm'); return true; } document.querySelectorAll('.arm').forEach(x => x.classList.remove('arm')); b.classList.add('arm'); toast(msg); setTimeout(() => b.classList.remove('arm'), 3000); return false; };
  const send = m => new Promise(r => { try { chrome.runtime.sendMessage(m, x => { void chrome.runtime.lastError; r(x); }); } catch (e) { r(null); } });
  const when = t => { if (!t) return ''; const d = X.day(t); return (d === X.day() ? '오늘' : d.slice(5).replace('-', '/')) + ' ' + X.hm(t); };
  const typeOf = u => { try { return X.pageType(new URL(u)); } catch (e) { return ''; } };
  const nameOf = f => { if (f.name || f.title) return f.name || f.title; try { const x = new URL(f.url); return typeOf(f.url) === 'search' ? '검색 ‘' + (x.searchParams.get('query') || '') + '’' : x.pathname.split('/').filter(Boolean)[0] || x.hostname; } catch (e) { return f.url; } };
  $('ver').textContent = 'v' + X.VER;
  let RUN = null;

  async function getFav() { const { fav } = await X.get('fav'); return Array.isArray(fav) ? fav : []; }
  async function addUrls(urls, why) {
    const F = await getFav(); let n = 0, bad = 0;
    for (const raw of urls) { if (!X.favOk(raw)) { bad++; continue; } const u = X.favUrl(raw); if (F.some(f => f.url === u)) continue; F.push({ url: u, name: '', title: '', add: Date.now(), last: null }); n++; }
    await X.set({ fav: F }); return { n, bad };
  }

  async function draw() {
    const F = await getFav(), cur = RUN && RUN.on ? RUN.now : '';
    $('favn').textContent = F.length ? F.length + '개' : '';
    $('go').disabled = !F.length || !!(RUN && RUN.on);
    $('list').innerHTML = F.length ? F.map((f, i) => {
      const t = typeOf(f.url), L = f.last, nm = nameOf(f);
      let res = '<div class="res mu">아직 안 가져왔어요</div>';
      if (L && L.ok && L.type === 'search') res = `<div class="res"><b>${L.rank ? '허브아이 ' + L.rank + '등' : '순위 밖'}</b><small>상품 ${L.n || 0}개 · ${when(L.at)}</small></div>`;
      else if (L && L.ok) res = `<div class="res"><b>${L.price != null ? X.won(L.price) : '가격 —'}</b><small>옵션 ${L.n || 0}개 · ${when(L.at)}</small></div>`;
      else if (L) res = `<div class="res bad">못 읽었어요<small>${X.esc(L.why || '')} · ${when(L.at)}</small></div>`;
      if (cur && cur === (f.name || f.title || f.url)) res = '<div class="res wait">읽는 중…</div>';
      return `<li class="${cur && cur === (f.name || f.title || f.url) ? 'now' : ''}"><span class="tg">${t === 'search' ? '검색' : '상품'}</span>
        <span><span class="nm"><a href="${X.esc(f.url)}" target="_blank" rel="noopener">${X.esc(nm)}</a></span>${f.title && f.name ? `<small>${X.esc(f.title)}</small>` : ''}</span>${res}
        <span class="acts"><button class="x" data-one="${i}" title="이것만 가져오기" aria-label="이것만 가져오기"${RUN && RUN.on ? ' disabled' : ''}>↻</button><button class="x" data-del="${i}" title="즐겨찾기에서 빼기" aria-label="즐겨찾기에서 빼기">✕</button></span></li>`;
    }).join('') : '<li class="empty" style="display:block">아직 즐겨찾기가 없어요. 위에서 주소를 넣거나, 상품 화면 칸의 ☆을 눌러 주세요.</li>';
  }
  async function drawRun() {
    const { favRun } = await X.get('favRun'); RUN = favRun || null;
    // 크롬이 뒤 일꾼을 쉬게 해서 멈춘 경우(1분 넘게 소식 없음)는 멈춘 것으로 봐요
    if (RUN && RUN.on && Date.now() - (RUN.at || 0) > 60e3) RUN = Object.assign({}, RUN, { on: false, stopped: true });
    const on = !!(RUN && RUN.on), tot = RUN ? RUN.total || 0 : 0, dn = RUN ? RUN.done || 0 : 0;
    $('stop').disabled = !on; $('barv').style.width = tot ? Math.round(dn / tot * 100) + '%' : '0';
    $('runst').textContent = !RUN ? '' : on ? `${dn} / ${tot}` : RUN.stopped ? `멈췄어요 · ${dn} / ${tot} · 읽음 ${RUN.good || 0}` : `끝났어요 · ${tot}개 중 ${RUN.good || 0}개 읽음 · ${when(RUN.end)}`;
    $('runnow').textContent = on && RUN.now ? '지금: ' + RUN.now : '';
    await draw();
  }

  $('go').onclick = async () => { const F = await getFav(); if (!F.length) return; await send({ t: 'fav-run' }); toast(`${Math.min(F.length, 50)}개를 하나씩 가져올게요`); };
  $('stop').onclick = async () => { await send({ t: 'fav-stop' }); toast('지금 것만 읽고 멈춰요'); };
  $('add').onclick = async () => { const v = $('url').value.trim(); if (!v) { toast('주소를 붙여 넣어 주세요'); return; }
    const urls = v.split(/\s+/).filter(Boolean), r = await addUrls(urls);
    if (r.n) { $('url').value = ''; toast(`${r.n}개 넣었어요`); } else toast(r.bad ? '스마트스토어 상품 주소나 네이버 쇼핑 검색 주소만 넣을 수 있어요' : '이미 있는 주소예요'); draw(); };
  $('url').onkeydown = e => { if (e.key === 'Enter') $('add').click(); };
  $('list').onclick = async e => {
    const d = e.target.closest('[data-del]'), o = e.target.closest('[data-one]');
    if (d) { if (!arm(d, '한 번 더 누르면 즐겨찾기에서 빼요')) return; const F = await getFav(); F.splice(+d.dataset.del, 1); await X.set({ fav: F }); toast('뺐어요'); draw(); }
    if (o) { const F = await getFav(), f = F[+o.dataset.one]; if (f) { await send({ t: 'fav-run', urls: [f.url] }); toast('이것만 가져올게요'); } }
  };
  // 크롬 북마크 폴더에서 넣기
  let BM = [];
  $('bmo').onclick = async () => {
    const box = $('bm'); if (box.classList.toggle('on') === false) return;
    if (!chrome.bookmarks) { $('bmn').textContent = '북마크를 읽을 수 없어요'; return; }
    const tree = await chrome.bookmarks.getTree(); BM = [];
    const walk = (n, path) => { if (n.children) { const urls = []; const all = c => c.forEach(k => { if (k.url) urls.push(k.url); if (k.children) all(k.children); }); all(n.children);
      const ok = urls.filter(X.favOk); if (path && ok.length) BM.push({ name: path, urls: ok }); n.children.forEach(c => c.children && walk(c, path ? path + ' › ' + c.title : c.title)); } };
    tree.forEach(t => walk(t, ''));
    $('bmf').innerHTML = BM.length ? BM.map((b, i) => `<option value="${i}">${X.esc(b.name)} (${b.urls.length}개)</option>`).join('') : '<option>스마트스토어 · 쇼핑 검색 북마크가 없어요</option>';
    $('bmgo').disabled = !BM.length; $('bmn').textContent = BM.length ? '폴더 안의 스마트스토어 상품 · 쇼핑 검색 주소만 넣어요 (아래 폴더까지)' : '';
  };
  $('bmgo').onclick = async () => { const b = BM[+$('bmf').value]; if (!b) return; const r = await addUrls(b.urls); toast(r.n ? `${r.n}개 넣었어요` : '새로 넣을 주소가 없어요 (이미 다 있어요)'); draw(); };

  chrome.storage.onChanged.addListener((ch, ar) => { if (ar === 'local' && (ch.fav || ch.favRun)) drawRun(); });
  setInterval(drawRun, 20e3);
  drawRun();
})();
