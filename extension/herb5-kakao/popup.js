const $ = id => document.getElementById(id);
const p = chrome.runtime.connect({ name: 'pop' });
const ERR = { nohost: '도우미 프로그램이 아직 없어요. [도우미 프로그램 받기] → 압축 풀기 → Herb5Kakao.exe 두 번 눌러 [설치하기]', forbid: '도우미 프로그램이 이 확장 프로그램을 몰라요. 도우미를 [다시 설치하기] 해 주세요', gone: '도우미 프로그램이 멈췄어요. 사이트에서 다시 눌러 주세요', nokakao: 'PC 카카오톡을 못 찾았어요', nowin: '카톡 창이 뜨지 않았어요', nobr: '크롬 창을 못 찾았어요' };
p.onMessage.addListener(m => {
  if (m.t === 'st') {
    const el = $('st');
    el.className = 'st ' + (m.err ? 'bad' : m.on ? 'ok' : '');
    el.innerHTML = '<b>' + (m.err ? '⚠ ' + (ERR[m.err] || '문제가 생겼어요') : m.wait ? '카톡을 켜는 중이에요' : m.on ? '● 나란히 보는 중' + (m.chat ? ' · 대화방 붙어 있음' : '') : '○ 꺼져 있어요') + '</b>' + (m.ver ? '<small>도우미 프로그램 ' + m.ver + '</small>' : '') + (m.on ? '<small>비율 사이트 ' + m.a + '% · 카톡 ' + m.b + '%</small>' : '');
  }
  if (m.t === 'diag') { const o = $('out'); o.hidden = false; const s = JSON.stringify(m, null, 1); o.textContent = s; navigator.clipboard.writeText(s).then(() => { $('dg').textContent = '진단 복사됨 ✓'; }, () => {}); }
});
p.postMessage({ t: 'get' });
$('rs').onclick = () => p.postMessage({ t: 'reset' });
$('dg').onclick = () => { $('dg').textContent = '살펴보는 중…'; p.postMessage({ t: 'diag' }); };
