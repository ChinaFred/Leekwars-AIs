import sys
sys.path.insert(0, '/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/gp32')
from classify import *
from collections import defaultdict
for g in GROUPS:
    print('==', g)
    rs = rows_of(g)
    by = defaultdict(list)
    for r in rs: by[r['fid']].append(r)
    for fid, l in by.items():
        tpa = sum(r['tpa'] for r in l); tpu = sum(r['tpu'] for r in l)
        small = sum(1 for r in l if 1 <= r['tpa']-r['tpu'] <= 3); big = sum(1 for r in l if r['tpa']-r['tpu'] >= 4); zero = sum(1 for r in l if r['tpu'] == 0)
        lostbig = sum(r['tpa']-r['tpu'] for r in l if r['tpa']-r['tpu'] >= 4)
        lostsmall = sum(r['tpa']-r['tpu'] for r in l if 1 <= r['tpa']-r['tpu'] <= 3)
        hs = sum(r['tpcat']['heal']+r['tpcat']['shield'] for r in l)
        B = sum(1 for r in l if (r['tpcat']['heal']+r['tpcat']['shield']) > 0 and r['tpcat']['dmg'] == 0)
        print(fid, l[0]['foe'], 'tours', len(l), 'PT', tpu, '/', tpa, '| 1-3:', small, '=', lostsmall, 'PT | >=4:', big, '=', lostbig, 'PT, dont 0 PT', zero, '| soin+boucl', hs, 'PT; B', B)
