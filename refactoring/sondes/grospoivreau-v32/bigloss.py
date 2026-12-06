import sys, re
sys.path.insert(0, '/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/gp32')
from classify import *
groups = sys.argv[1].split(',')
thr = int(sys.argv[2]) if len(sys.argv) > 2 else 4
for g in groups:
    print('==', g)
    for r in rows_of(g):
        lost = r['tpa'] - r['tpu']
        if lost < thr: continue
        un = r['unchosen']
        reason = ''
        m = re.search(r'reason: (.*)$', un)
        if un.endswith('none'): reason = 'NONE'
        elif m: reason = m.group(1)[:110]
        killed = r['foehp'] - r['dealt'] <= 0
        ch = re.sub(r'^\[Book\] chosen: ', '', r['chosen'])[:150]
        print(f"{r['fid']} T{r['turn']:2} lost {lost:2} d {r['d0']}->{r.get('d1')} hp {r['hp']}/{r['maxhp']} foe {r['foehp']}/{r['foemax']} dealt {r['dealt']}{' KILL' if killed else ''} | {r['acts'][:80]}\n     chosen {ch}\n     unchosen: {un[38:38+130] if not un.endswith('none') else 'none'} || {reason}")
