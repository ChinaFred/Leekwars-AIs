import sys, re
sys.path.insert(0, '/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/gp32')
from classify import *
from collections import defaultdict
for g in sys.argv[1].split(','):
    agg = defaultdict(lambda: [0, 0.0, 0.0, 0.0, 0, 0.0])
    detail = []
    for r in rows_of(g):
        m = re.search(r'danger ([\d.]+), exposed ([\d.]+), loss ([\d.]+)', r['danger'])
        if not m: continue
        dang, exp, loss = map(float, m.groups())
        if exp < 100: continue
        if r['foehp'] - r['dealt'] <= 0: continue
        a = agg[r['foe']]
        a[0] += 1; a[1] += exp; a[2] += r['taken_after']; a[3] += loss
        if r['taken_after'] > 0: a[4] += 1; a[5] += exp
        detail.append((r['fid'], r['turn'], r['foe'], exp, loss, r['taken_after']))
    print('==', g)
    tot = [0, 0, 0, 0, 0, 0]
    for foe, a in sorted(agg.items(), key=lambda x: -x[1][0]):
        hit = sum(d[5] for d in detail if d[2] == foe and d[5] > 0)
        print(f"  {foe:15} tours {a[0]:3} exposé {a[1]:8.0f} subi {a[2]:7.0f} ratio {a[2]/a[1]:.2f} | perte prévue {a[3]:7.0f} | tours touchés {a[4]}/{a[0]} ratio si touché {hit/max(1,a[5]):.2f}")
        for i in range(6): tot[i] += a[i]
    hit = sum(d[5] for d in detail if d[5] > 0)
    print(f"  TOTAL tours {tot[0]} exposé {tot[1]:.0f} subi {tot[2]:.0f} ratio {tot[2]/max(1,tot[1]):.2f} perte prévue {tot[3]:.0f} (prévue/exposé {tot[3]/max(1,tot[1]):.2f}) touchés {tot[4]} ratio si touché {hit/max(1,tot[5]):.2f}")
    if len(sys.argv) > 2:
        for d in detail: print('   ', d)
