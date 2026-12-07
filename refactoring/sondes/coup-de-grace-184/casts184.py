"""Fiche 184 : lancers des bulbes sur les poireaux ennemis et sur les invocations ennemies, par build (sorties de cmp179.mjs), règle de ana179.
python3 casts184.py cmp-v33.jsonl [cmp-v3435.jsonl ...]"""
import json, sys, collections

VERSIONS = {'151eb40': 'v33', 'ad5cf35': 'v34', '95d0d4d': 'v35'}


def walk(t):
    pos = dict(t['positions'])
    out = []
    for call in t['calls']:
        if call.startswith('move>'):
            here = next((c for c, e in pos.items() if e['id'] == t['entity']), None)
            if here is not None:
                pos[call[5:]] = pos.pop(here)
            continue
        if '@' in call:
            out.append(pos.get(call.split('@', 1)[1]))
    return out


C = collections.Counter()
for path in sys.argv[1:]:
    for line in open(path):
        r = json.loads(line)
        if 'unplayable' in r['a'] or 'unplayable' in r['b']:
            continue
        v = VERSIONS.get(r['version'], r['version'])
        A = {(t['entity'], t['start']): t for t in r['a']['turns']}
        B = {(t['entity'], t['start']): t for t in r['b']['turns']}
        for key in set(A) & set(B):
            for side, t in (('A', A[key]), ('B', B[key])):
                if not t['bulb'] or t['error']:
                    continue
                for e in walk(t):
                    if e and e['team'] != t['team']:
                        C[(v, 'invocations' if e['summon'] else 'poireaux', side)] += 1
tot = collections.Counter()
for (v, kind, side), n in sorted(C.items()):
    print(v, kind, side, n)
    tot[(kind, side)] += n
print('total', dict(tot))
