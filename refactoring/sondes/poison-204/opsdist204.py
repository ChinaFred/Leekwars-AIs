"""Fiche 204 : distribution de l'écart d'ops N − B par tour de poireau aux appels identiques et sans poison lu (ni « poison », ni antidote, ni
« cleanse ») ; et les niveaux du livre (ligne « [Book] ops: ») d'un tour donné. python3 -I opsdist204.py <banc.jsonl> [fight round entity]"""
import json, sys
path = sys.argv[1]
want = tuple(sys.argv[2:5]) if len(sys.argv) > 4 else None
rel = []
for line in open(path):
    u = json.loads(line)
    sb, sn = u['sides'].get('B'), u['sides'].get('N')
    if not sb or not sn or 'turns' not in sb or 'turns' not in sn: continue
    nt = {(t['entity'], t['round']): t for t in sn['turns'] if not t['bulb']}
    for b in sb['turns']:
        if b['bulb'] or b['ops'] is None: continue
        n = nt.get((b['entity'], b['round']))
        if n is None or n['ops'] is None: continue
        if want is not None:
            if (u['fight'], str(b['round']), str(b['entity'])) == want:
                for side, t in (('B', b), ('N', n)):
                    print(side, t['ops'], [l for l in t['search'] if l.startswith('[Book] ops:')])
            continue
        cb, cn = b.get('chosen') or '', n.get('chosen') or ''
        if ' poison ' in cb or ' poison ' in cn or 'antidote' in cb or 'antidote' in cn or 'cleanse' in cb or b['calls'] != n['calls']: continue
        rel.append((n['ops'] - b['ops'], b['ops'], u['fight'], b['round'], b['entity'], u['name']))
if want is None:
    rel.sort()
    k = len(rel)
    print('tours', k, 'Σ écart', sum(r[0] for r in rel), 'médiane', rel[k // 2][0], 'quartiles', rel[k // 4][0], rel[3 * k // 4][0])
    print('négatifs', sum(1 for r in rel if r[0] < 0), 'nuls', sum(1 for r in rel if r[0] == 0))
    for r in rel[:3] + rel[-5:]: print(r)
