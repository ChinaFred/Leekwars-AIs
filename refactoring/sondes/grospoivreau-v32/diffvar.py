import sys
sys.path.insert(0, '/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/gp32')
from metrics import k0s, RANKED, TEST
def short(s):
    sup = '+'.join(s.get('supports') or [])
    return f"[{s['cells']} {s['combo'] or '-'}{' sup:'+sup if sup else ''}{' summon:'+s['summon']['chip'] if s.get('summon') else ''}{' leap' if s.get('leap') else ''}] dmg {s['damage']:.0f} tp {s['tp']}{' L' if s.get('lethal') else ''}"
v = sys.argv[1]; group = RANKED if (len(sys.argv) < 3 or sys.argv[2] == 'r') else TEST
n = 0
for fid in group:
    a, b = k0s('base', fid), k0s(v, fid)
    for t in sorted(a):
        if t in b and short(a[t]) != short(b[t]):
            n += 1
            el = a[t].get('enemyLife') or [[0, 0]]
            print(f"{fid} T{t:2} life {a[t]['startLife']:.0f} foe {el[0][1]:.0f} | base {short(a[t])} -> {short(b[t])}")
print('changed', n)
