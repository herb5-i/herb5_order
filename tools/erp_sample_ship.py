# 허브다섯메 ERP · 출고율 예시 자료 만들기 (2026-12-16)
# - 진짜 주마다 발주 · 출고 기록이 아직 없어서 지어낸 숫자예요 (sample: true).
#   출고율 탭에 이미 있는 이번 주 표(발주량 · 출고량)와 세 주 출고율은 그대로 맞췄어요.
# - 단위: 꽃은 송이, 생잎은 g, 자스민잎은 잎 (사용자 요청 2026-12-16)
# 실행: python3 tools/erp_sample_ship.py
import json, random, datetime as dt, os

random.seed(1217)
ROOT = os.path.join(os.path.dirname(__file__), '..', 'erp')
BIZ = json.load(open(os.path.join(ROOT, 'sales.json'), encoding='utf-8'))['biz']

# 이름, 단위, 1단위 값(원), 묶음(0 꽃 · 1 허브 · 2 특수잎), 주 발주량 기본, 기본 출고율, 겨울에 모자람(0~1), 수량 단위
IT = [
    ('혼합식용화', '송이', 69, 0, 15000, .97, .1, 30), ('자스민잎', '잎', 50, 2, 16000, .96, .3, 100),
    ('나스터튬잎', 'g', 196, 2, 3600, .95, .3, 25), ('애플민트', 'g', 55, 1, 17000, .93, .45, 100),
    ('로즈마리', 'g', 50, 1, 8000, .95, .5, 100), ('스피아민트', 'g', 53, 1, 15000, .9, .6, 100),
    ('적쏘렐', 'g', 200, 2, 6500, .88, .75, 25), ('비올라', '송이', 93, 0, 3000, .98, .05, 30),
    ('패랭이', '송이', 83, 0, 1500, .98, .05, 30), ('타임', 'g', 60, 1, 1000, .97, .05, 100),
    ('차빌', 'g', 60, 1, 1500, .96, .05, 100), ('미니장미', '송이', 250, 0, 600, .93, .1, 20),
    ('팬지', '송이', 90, 0, 2500, .92, .2, 30), ('보리지', '송이', 100, 0, 1800, .85, .35, 30),
    ('브론즈 휀넬', 'g', 80, 1, 400, .8, .7, 100), ('애플민트 작은잎', 'g', 55, 1, 2000, .85, .9, 100),
    ('차이브', 'g', 60, 1, 1100, .85, .9, 100), ('세이지', 'g', 60, 1, 2200, .85, 1, 100),
    ('오레가노', 'g', 80, 1, 800, .85, .9, 100), ('타라곤', 'g', 80, 1, 1200, .85, .8, 100),
]
N = {x[0]: i for i, x in enumerate(IT)}
# 탭에 있는 세 주 (12/14 · 12/7 · 11/30): 출고율(%) · 이번 주는 발주 · 출고 숫자도
W0 = {'혼합식용화': (15740, 14090), '자스민잎': (17200, 11200), '나스터튬잎': (3700, 2600), '애플민트': (18300, 10400), '로즈마리': (8400, 3500),
      '스피아민트': (16400, 5000), '적쏘렐': (7000, 1325), '차이브': (1150, 0), '세이지': (2210, 0), '오레가노': (800, 0), '타라곤': (1200, 0)}
R0 = {'비올라': 100, '패랭이': 100, '타임': 100, '차빌': 100, '미니장미': 89.8, '팬지': 79.2, '보리지': 58.5, '브론즈 휀넬': 15, '애플민트 작은잎': 0}
R1 = {'혼합식용화': 100, '자스민잎': 100, '나스터튬잎': 86.7, '로즈마리': 68.9, '스피아민트': 55.2, '애플민트': 45.9, '타라곤': 42.9, '적쏘렐': 24.3, '오레가노': 13.6, '차이브': 2.4, '세이지': 0}
R2 = {'혼합식용화': 100, '자스민잎': 100, '나스터튬잎': 94.9, '로즈마리': 88.1, '애플민트': 80.3, '스피아민트': 54, '적쏘렐': 41.3}

W_START, LAST = dt.date(2024, 12, 30), dt.date(2026, 12, 14)
TO = dt.date(2026, 12, 16)
weeks = []
d = W_START
while d <= LAST: weeks.append(d); d += dt.timedelta(7)
NW = len(weeks)

def season(d):   # 주문량: 여름 많이
    m = d.month
    return {1: .85, 2: .85, 3: .95, 4: 1, 5: 1.05, 6: 1.15, 7: 1.45, 8: 1.4, 9: 1.35, 10: 1, 11: .9, 12: .95}[m]
def cold(d):     # 생잎이 모자라는 정도 (겨울)
    m = d.month
    return {12: 1, 1: 1, 2: .8, 3: .4, 11: .6, 10: .2}.get(m, 0)

def rnd(v, step): return max(0, int(round(v / step)) * step)

# 거래처마다 이 품목을 사는지 (주문 많은 곳 먼저)
buy = {}
for i in range(len(IT)):
    k = random.randint(3, 8) if i < 7 else random.randint(2, 5)
    buy[i] = sorted(random.sample(range(1, len(BIZ)), k - 1) + [0])
prio = {b: random.uniform(.85, 1.08) for b in range(len(BIZ))}
prio[3] = .78   # 다동40호는 자주 덜 받아요 (예시)

rows, wd, subs = [], {}, []
WW = [1.2, 1.05, 1.1, 1.0, .95, .7]   # 월~토 주문 몫
WR = [.86, 1.0, 1.02, 1.04, 1.0, .95]   # 월~토 출고율 (월요일이 모자라요)
for wi, w in enumerate(weeks):
    part = w == LAST
    ow = sw = 0
    for i, (n, u, p, g, base, r0, cs, step) in enumerate(IT):
        # 발주량
        if part and n in W0: o = W0[n][0]
        elif part and n in R0 and n not in ('미니장미', '팬지', '보리지', '브론즈 휀넬', '애플민트 작은잎'): o = 0 if random.random() < .0 else 0
        else: o = rnd(base * season(w) * random.lognormvariate(0, .15) * (.45 if part else 1), step)
        if part and n in ('비올라', '패랭이', '타임', '차빌'): o = 0          # 탭 표에서 이번 주 발주 없음(—)
        if wi < 1: o = rnd(o * .6, step)
        if o == 0: continue
        # 출고율
        if part and n in W0: s = W0[n][1]
        else:
            rt = None
            if part: rt = R0.get(n)
            elif wi == NW - 2: rt = R1.get(n)
            elif wi == NW - 3: rt = R2.get(n)
            if rt is None:
                rt = min(1, r0 - cs * cold(w) * random.uniform(.25, .7) + random.gauss(0, .04)) * 100
                if wi >= NW - 6 and n in ('스피아민트', '적쏘렐', '세이지', '차이브', '애플민트 작은잎', '브론즈 휀넬'): rt = min(rt, random.uniform(5, 60))
            s = min(o, rnd(o * max(0, rt) / 100, max(1, step // 10))) if rt < 100 else o
        # 거래처로 나누기
        bs = buy[i]; ws = [random.lognormvariate(0, .5) * (3 if b == 0 else 1) for b in bs]; t = sum(ws)
        ob = [rnd(o * x / t, step) for x in ws]; ob[0] += o - sum(ob)
        if ob[0] < 0: ob[0] = 0
        want = [ob[k] * prio[b] for k, b in enumerate(bs)]; tw = sum(want) or 1
        sb = [min(ob[k], rnd(s * x / tw, max(1, step // 10))) for k, x in enumerate(want)]
        left = s - sum(sb)
        for k in sorted(range(len(bs)), key=lambda k: -prio[bs[k]]):   # 남는 양은 먼저 줄 곳부터
            add = min(left, ob[k] - sb[k]); sb[k] += add; left -= add
        if left > 0: sb[0] += left; ob[0] += left
        for k, b in enumerate(bs):
            if ob[k]: rows.append([wi, i, b, ob[k], sb[k]])
        ow += sum(ob) * p; sw += sum(sb) * p
        # 대신 보낸 것 (모자란 생잎을 같은 묶음 다른 품목으로)
        miss = sum(ob) - sum(sb)
        if miss > 0 and g > 0 and random.random() < .35:
            alt = [j for j, x in enumerate(IT) if x[3] == g and j != i and x[6] < .3 and x[1] == u]
            if alt:
                j = random.choice(alt); q = rnd(miss * random.uniform(.2, .5), step)
                if q: subs.append([wi, i, j, random.choice(bs), q])
    # 요일별 (돈 기준, 이번 주는 월 ~ 수만)
    nd = 3 if part else 6
    wo = [WW[k] * random.lognormvariate(0, .08) for k in range(nd)]; t = sum(wo)
    od = [round(ow * x / t) for x in wo]
    rs = [od[k] * min(1, WR[k] * random.uniform(.95, 1.05)) for k in range(nd)]; tr = sum(rs) or 1
    sd = [min(od[k], round(sw * x / tr)) for k, x in enumerate(rs)]
    wd[wi] = [[od[k], sd[k]] for k in range(nd)]

out = {
    '_설명': '허브다섯메 ERP 출고율 자료. sample:true = 예시 자료(tools/erp_sample_ship.py). weeks = 주 시작(월요일) · rows = [주 번호, 품목 번호, 거래처 번호, 발주량, 출고량] (품목 단위) · '
            'items = {n 이름, u 단위, p 1단위 값(원), g 묶음} · wd = 주 → 월~토 [발주 금액, 출고 금액] · subs = [주, 모자란 품목, 대신 보낸 품목, 거래처, 양(모자란 품목 단위)]',
    'sample': True, 'to': TO.isoformat(), 'weeks': [w.isoformat() for w in weeks], 'groups': ['꽃', '허브', '특수잎'],
    'items': [{'n': n, 'u': u, 'p': p, 'g': g} for n, u, p, g, *_ in IT], 'biz': BIZ, 'rows': rows, 'wd': wd, 'subs': subs,
}
p = os.path.join(ROOT, 'ship.json')
json.dump(out, open(p, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
last = [r for r in rows if r[0] == NW - 1]
chk = {IT[i][0]: (sum(r[3] for r in last if r[1] == i), sum(r[4] for r in last if r[1] == i)) for i in range(len(IT))}
print('ship.json', os.path.getsize(p), 'bytes ·', NW, '주 ·', len(rows), '줄 · 대신', len(subs))
print({k: v for k, v in chk.items() if v[0]})
for nm, R, k in (('지난주', R1, NW - 2), ('2주 전', R2, NW - 3)):
    rr = [r for r in rows if r[0] == k]
    print(nm, {IT[i][0]: round(sum(r[4] for r in rr if r[1] == i) / max(1, sum(r[3] for r in rr if r[1] == i)) * 1000) / 10 for i in range(len(IT)) if IT[i][0] in R})
