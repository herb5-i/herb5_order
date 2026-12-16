# 허브다섯메 ERP · 매출분석 예시 자료 만들기 (2026-12-16)
# - 진짜 판매 · 입금 기록이 아직 없어서, 매출분석 탭에 이미 있는 달별 매출(2025 · 2026)과
#   제품통계 하루 판매 합계(11/16 ~ 12/16), 미수금 합계에 맞춰 지어낸 숫자예요 (sample: true).
# - 진짜 자료가 오면 같은 모양으로 erp/ana.json을 바꿔 넣으면 돼요.
# 실행: python3 tools/erp_sample_ana.py
import json, random, datetime as dt, os

random.seed(1216)
ROOT = os.path.join(os.path.dirname(__file__), '..', 'erp')
S = json.load(open(os.path.join(ROOT, 'sales.json'), encoding='utf-8'))
BIZ = S['biz']

# 매출분석 '달별 표'(만 원) — 2025년 한 해 864,026,200원 · 2026년 12/16까지 596,436,420원
M25 = [5965, 6095, 6554, 6292, 6161, 6816, 10355, 9897, 9962, 6488, 4784, 6685]
M26 = [4719, 4588, 4981, 5374, 4457, 4653, 6030, 6423, 5898, 5243, 4457, 2493]
DS = {"11-16":204,"11-17":163,"11-18":219,"11-19":180,"11-20":128,"11-21":182,"11-23":239,"11-24":113,"11-25":208,"11-26":184,"11-27":133,"11-28":167,"11-30":223,"12-01":141,"12-02":236,"12-03":186,"12-04":146,"12-05":204,"12-07":224,"12-08":172,"12-09":239,"12-10":209,"12-11":83,"12-12":172,"12-14":190,"12-15":190,"12-16":101}

def fit(ms, total, fixed=None):
    v = [m * 10000 for m in ms]
    fixed = fixed or {}
    free = [i for i in range(12) if i not in fixed]
    rest = total - sum(fixed.values())
    s = sum(v[i] for i in free)
    out = [0] * 12
    for i in free: out[i] = round(v[i] * rest / s / 100) * 100
    for i, x in fixed.items(): out[i] = x
    out[free[-1]] += total - sum(out)
    return out

mon25 = fit(M25, 864026200)
mon26 = fit(M26, 596436420, {11: sum(v for k, v in DS.items() if k[:2] == '12') * 10000})
MON = {}
for i in range(12):
    MON['2025-%02d' % (i + 1)] = mon25[i]
    MON['2026-%02d' % (i + 1)] = mon26[i]

# ---------- 날마다 (일요일 · 명절은 쉼) ----------
HOL = {'2025-01-01', '2025-01-28', '2025-01-29', '2025-01-30', '2025-10-06', '2025-10-07', '2025-10-08', '2025-12-25',
       '2026-01-01', '2026-02-16', '2026-02-17', '2026-02-18', '2026-09-24', '2026-09-25', '2026-09-26', '2026-12-25'}
WW = [1.15, 1.05, 1.1, 1.0, 0.95, 0.75, 0]   # 월 ~ 일
D0, D1 = dt.date(2025, 1, 1), dt.date(2026, 12, 16)
days = {}
for ym, tot in MON.items():
    y, m = map(int, ym.split('-'))
    d = dt.date(y, m, 1); L = []
    while d.month == m and d <= D1:
        L.append(d); d += dt.timedelta(1)
    work = [x for x in L if x.weekday() != 6 and x.isoformat() not in HOL]
    fix = {x: DS[x.strftime('%m-%d')] * 10000 for x in work if ym in ('2026-11', '2026-12') and x.strftime('%m-%d') in DS and x >= dt.date(2026, 11, 16)}
    free = [x for x in work if x not in fix]
    rest = tot - sum(fix.values())
    w = {x: WW[x.weekday()] * random.lognormvariate(0, 0.16) for x in free}
    sw = sum(w.values())
    for x in free: days[x] = round(rest * w[x] / sw / 1000) * 1000
    for x, v in fix.items(): days[x] = v
    if free: days[free[-1]] += tot - sum(days[x] for x in work)
dl = []
d = D0
while d <= D1:
    dl.append(days.get(d, 0)); d += dt.timedelta(1)

# ---------- 거래처마다 달 매출 · 주문 횟수 ----------
amt = {}
for r in S['rows']: amt[r[1]] = amt.get(r[1], 0) + r[5]
start = {'허브식당': '2025-09', '패션5 한남점': '2026-03', '그린박사': '2026-06', '태승상회': '2026-10', '일용그린': '2025-05'}
gaps = {'이반유통': ('2026-06', '2026-08'), '영주농산': ('2025-12', '2026-02'), '다동40호': ('2026-04', '2026-05'), '조광유통': ('2025-08', '2025-10'),
        '다원푸드': ('2026-01', '2026-01'), '속리산유통': ('2025-07', '2025-07')}
size = {b: max(60000, amt.get(i, 100000) / random.uniform(9, 16)) for i, b in enumerate(BIZ)}
size['허브아이'] = amt[0] / 26
bm = {}
for ym, tot in MON.items():
    w = {}
    for i, b in enumerate(BIZ):
        if b in start and ym < start[b]: continue
        if b in gaps and gaps[b][0] <= ym <= gaps[b][1]: continue
        base = amt.get(i, 100000)
        if b in start and ym < (start[b][:5] + '%02d' % min(12, int(start[b][5:]) + 2)) and ym[:4] == start[b][:4]: base *= 0.5   # 처음엔 조금
        w[i] = base * random.lognormvariate(0, 0.2)
    sw = sum(w.values())
    row = {}
    for i, v in w.items(): row[i] = round(tot * v / sw / 100) * 100
    k = max(row, key=row.get); row[k] += tot - sum(row.values())
    bm[ym] = {str(i): [v, max(1, round(v / size[BIZ[i]] * random.uniform(0.85, 1.15)))] for i, v in sorted(row.items())}

# ---------- 품목 묶음 ----------
GN = ['식용꽃', '허브', '특수잎']
GI = {'혼합식용화': 0, '비올라': 0, '팬지': 0, '미니장미': 0, '보리지': 0, '패랭이': 0,
      '로즈마리': 1, '애플민트': 1, '스피아민트': 1, '타임': 1, '세이지': 1, '차빌': 1, '자스민잎': 2, '나스터튬잎': 2, '적쏘렐': 2}
gb = [0, 0, 0]
for r in S['rows']: gb[GI[S['items'][r[2]]['n']]] += r[5]
gm = {}
for ym, tot in MON.items():
    mo = int(ym[5:])
    sea = [1 + 0.35 * (mo in (4, 5, 6, 7, 8, 9)) - 0.15 * (mo in (12, 1, 2)), 1 + 0.2 * (mo in (7, 8, 9)), 1.0]
    w = [gb[g] * sea[g] * random.lognormvariate(0, 0.08) for g in range(3)]
    sw = sum(w); v = [round(tot * x / sw / 100) * 100 for x in w]; v[0] += tot - sum(v)
    gm[ym] = v

# ---------- 입금 (달 끝 미수 = 지금 미수금 합계가 되게) ----------
RECV = sum(v[0] for v in S['recv'].values())
keys = sorted(MON)
open0 = 98000000
pay = {}
bal = open0
for i, ym in enumerate(keys):
    prev = MON[keys[i - 1]] if i else MON[ym]
    p = round((0.72 * prev + 0.27 * MON[ym]) * random.uniform(0.93, 1.05) / 1000) * 1000
    pay[ym] = p; bal += MON[ym] - p
diff = bal - RECV   # 마지막 4달에 나눠서 맞춰요
for ym in keys[-4:]: pay[ym] += round(diff / 4)
pay[keys[-1]] += (open0 + sum(MON.values()) - sum(pay.values())) - RECV

out = {
    '_설명': '허브다섯메 ERP 매출분석 자료. sample:true = 예시 자료(tools/erp_sample_ana.py). 금액은 원. days = from부터 하루씩 매출(쉬는 날 0). '
            'bm = 달 → 거래처 번호(biz) → [매출, 주문 횟수]. gm = 달 → 품목 묶음(groups) 매출. pay = 달마다 들어온 돈. open = 2025-01 처음 미수 잔액.',
    'sample': True, 'from': D0.isoformat(), 'to': D1.isoformat(), 'biz': BIZ, 'groups': GN,
    'mon': MON, 'days': dl, 'bm': bm, 'gm': gm, 'pay': pay, 'open': open0,
}
p = os.path.join(ROOT, 'ana.json')
json.dump(out, open(p, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('ana.json', os.path.getsize(p), 'bytes · 2025', sum(mon25), '· 2026', sum(mon26), '· 끝 미수', open0 + sum(MON.values()) - sum(pay.values()), '(목표', RECV, ')',
      '· 최소 입금', min(pay.values()))
