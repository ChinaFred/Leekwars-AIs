"""Fiche 196 : étape choisie, crochet et appels de deux côtés d'un banc pour des tours donnés.
python3 -I turns196.py <banc.jsonl> <côté A> <côté B> <combat>:<tour>:<poireau> ..."""
import json, sys
path, a, b = sys.argv[1:4]
want = set()
for spec in sys.argv[4:]:
    f, r, n = spec.split(':')
    want.add((f, int(r), n))
for line in open(path):
    u = json.loads(line)
    sa, sb = u['sides'].get(a), u['sides'].get(b)
    if not sa or not sb or 'turns' not in sa or 'turns' not in sb:
        continue
    for t in sa['turns']:
        if t['bulb']:
            continue
        key = (u['fight'], t['round'], u['name'])
        if key not in want:
            continue
        other = [x for x in sb['turns'] if x['round'] == t['round'] and x['entity'] == t['entity'] and not x['bulb']]
        print('==', key, 'écart au combat réel', t.get('diverged'))
        for side, x in ((a, t), (b, other[0] if other else None)):
            if x is None:
                continue
            h = x.get('hook') or {}
            print('  ', side, (x['chosen'] or '')[15:420])
            print('      crochet', {k: h.get(k) for k in ('lethal', 'death', 'kills', 'won', 'chance', 'life', 'damage')}, 'appels', x['calls'][:8])
