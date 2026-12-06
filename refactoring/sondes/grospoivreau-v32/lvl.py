import json, sys
sys.path.insert(0, '/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/gp32')
from decomp import load, chain
path, turn, level = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
pat = sys.argv[4] if len(sys.argv) > 4 else None
n = int(sys.argv[5]) if len(sys.argv) > 5 else 3
D = load(path, turn)
nodes = D.get((level, 'next'), [[]])[-1]
sel = [x for x in nodes if pat is None or (pat in json.dumps(x['steps'][0]))]
sel.sort(key=lambda x: -x['score'])
print(f"niveau {level+1}: {len(nodes)} noeuds, {len(sel)} retenus par le filtre")
for x in sel[:n]: print(chain(x))
