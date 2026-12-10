"""Fiche 198 : compare deux côtés d'un banc (bench186.mjs) tour par tour, pour les poireaux (pas les bulbes) : tours dont le choix du livre
ou les appels diffèrent, plans qui lancent une puce donnée (défaut covetousness) de chaque côté.
python3 -I cmp198.py <banc.jsonl> <côté A> <côté B> [puce]"""
import json, sys
path, a, b = sys.argv[1:4]
chip = sys.argv[4] if len(sys.argv) > 4 else 'covetousness'
n = changed = 0
cast = {a: 0, b: 0}
rows = []
for line in open(path):
    u = json.loads(line)
    sa, sb = u['sides'].get(a), u['sides'].get(b)
    if not sa or not sb or 'turns' not in sa or 'turns' not in sb:
        print('non rejouable', u['fight'], u['name'], (sa or {}).get('unplayable'), (sb or {}).get('unplayable'))
        continue
    ta = [t for t in sa['turns'] if not t['bulb']]
    tb = [t for t in sb['turns'] if not t['bulb']]
    for x, y in zip(ta, tb):
        n += 1
        for side, t in ((a, x), (b, y)):
            if t['chosen'] and f'boost:{chip}' in t['chosen'] or any(c.startswith(chip) for c in t['calls']):
                cast[side] += 1
        if x['chosen'] != y['chosen'] or x['calls'] != y['calls']:
            changed += 1
            rows.append((u['fight'], u['name'], x['round'], x["diverged"], x['chosen'], y['chosen'], x['calls'], y['calls']))
print(f'tours de poireau comparés {n} ; changés {changed} ; plans avec {chip} : {a} {cast[a]}, {b} {cast[b]}')
for fight, name, rnd, div, ca, cb, la, lb in rows:
    print(f"\n{fight} T{rnd} {name} (A s'écarte du combat réel à : {div})")
    print(f'  {a}: {(ca or "")[15:260]}\n      {la}')
    print(f'  {b}: {(cb or "")[15:260]}\n      {lb}')
