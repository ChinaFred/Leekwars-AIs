"""Tours fidèles où A gagnait sans certitude (won, P < 1) ou où B porte une chance : choix de A et de B.
  python3 won.py A B"""
import json, sys, collections
B = "/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/f119/bench/"
NAMES = {'fc603c3': 'v32', '151eb40': 'v33', '6fc2e34': 'v29', '8d17b57': 'v30', '5b0c33d': 'v31', 'ad5cf35': 'v34', '95d0d4d': 'v35', 'cd3be2c': 'v36', '5dfbcdf': 'v20'}
SA, SB = sys.argv[1], sys.argv[2]


def load(path):
    head, units = None, {}
    try:
        f = open(path)
    except FileNotFoundError:
        return None, {}
    for line in f:
        d = json.loads(line)
        if d['kind'] == 'head':
            head = d
        else:
            units[(d['fight'], d['leek'])] = d
    return head, units


ps = []
wonB = []
for v, name in NAMES.items():
    h1, u1 = load(B + f"out/{v}.jsonl")
    h3, u3 = load(B + f"out3/{v}.jsonl")
    if h3 is None:
        continue
    names = (h1['sides'] if h1 else []) + h3['sides']
    if SA not in names or SB not in names:
        continue
    ia, ib = names.index(SA), names.index(SB)
    for key, d3 in u3.items():
        if 'rows' not in d3:
            continue
        d1 = u1.get(key)
        rows1 = {r['start']: r for r in (d1['rows'] if d1 and 'rows' in d1 else [])}
        split = float('inf')
        for r in sorted(d3['rows'], key=lambda r: r['start']):
            r1 = rows1.get(r['start'])
            sides = (r1['sides'] if r1 else [None, None]) + r['sides']
            a, b = sides[ia], sides[ib]
            if a is None or b is None:
                split = min(split, r['start'])
                continue
            if a.get('calls') != b.get('calls'):
                split = min(split, r['start'])
            if r['start'] > split:
                continue
            valid = r1 is not None and r1['valid']
            if not (valid or (r['sure'] and (r1 is None or r1['sure']))):
                continue
            ha, hb = a.get('hook'), b.get('hook')
            if hb and hb.get('chance') is not None:
                ps.append(hb['chance'])
            if ha and ha['won'] and not ha['certain']:
                print(f"{name} {key[0]}:{r['round']} {key[1]} A won sans certitude")
                print('   A', (a.get('chosen') or '')[15:170])
                print('   B', (b.get('chosen') or '')[15:170], '' if hb is None else f"P={hb.get('chance')}")
            if hb and hb['won'] and not hb['certain']:
                wonB.append(f"{name} {key[0]}:{r['round']} {key[1]} {(b.get('chosen') or '')[15:170]}")
print('B won sans certitude :', len(wonB))
for w in wonB:
    print('  ', w)
c = collections.Counter(min(9, int(p * 10)) for p in ps)
print('chances de B (choix retenus) :', len(ps), 'par dixième', sorted(c.items()))
