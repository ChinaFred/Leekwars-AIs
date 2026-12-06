import sys, json
sys.path.insert(0, '/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/gp32')
from decomp import load, chain
path, turn, pat = sys.argv[1], int(sys.argv[2]), sys.argv[3]
n = int(sys.argv[4]) if len(sys.argv) > 4 else 1
D = load(path, turn)
for lvl in (0, 1, 2):
    nodes = D.get((lvl, 'next'), [[]])[-1]
    if not nodes: continue
    sel = [x for x in nodes if pat in (x['steps'][0]['cells'] + ' ' + (x['steps'][0]['combo'] or '-'))]
    sc = sorted(n['score'] for n in nodes)
    print(f"level {lvl+1}: {len(nodes)} nodes kept, scores {sc[0]:.1f}..{sc[-1]:.1f}; matching '{pat}': {len(sel)}")
    for x in sorted(sel, key=lambda x: -x['score'])[:n]: print(chain(x)[:3000])
