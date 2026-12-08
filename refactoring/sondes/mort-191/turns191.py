"""Fiche 191 : ce que joue chaque côté aux 17 tours où la 177 perd une mise à mort (types 1 et 2) : cible, mise à mort (sûre, P, aucune),
dégâts prévus. python3 -I turns191.py <sortie>:<côté>..."""
import json, sys
TYPE1 = [('55487848', 6, 'Kassbi'), ('55452514', 2, 'GrosPoivreau'), ('55451727', 3, 'GrosPoivreau'), ('55451518', 10, 'GrosPoivreau'),
         ('55489073', 2, 'GrosPoivreau'), ('55528838', 5, 'GrosPoivreau'), ('55452064', 7, 'GrosPoivreau')]
TYPE2 = [('55487850', 9, 'Kassbi'), ('55489074', 4, 'GrosPoivreau'), ('55528911', 17, 'Kassbi'), ('55451887', 3, 'AIcoleek'),
         ('55452107', 4, 'Kassbi'), ('55451909', 4, 'GrosPoivreau'), ('55528910', 25, 'Kassbi'), ('55451801', 3, 'GrosPoivreau'),
         ('55452509', 3, 'GrosPoivreau'), ('55452512', 5, 'GrosPoivreau')]
want = {(f, r, n) for f, r, n in TYPE1 + TYPE2}
sides = []
for spec in sys.argv[1:]:
    path, side = spec.rsplit(':', 1)
    got = {}
    for line in open(path):
        u = json.loads(line)
        if not any(u['fight'] == f and u['name'] == n for f, _, n in want):
            continue
        s = u['sides'].get(side)
        if s is None or 'turns' not in s:
            continue
        for t in s['turns']:
            if not t['bulb'] and (u['fight'], t['round'], u['name']) in want:
                got[(u['fight'], t['round'], u['name'])] = t
    sides.append((side, got))


def desc(t):
    if t is None:
        return 'absent'
    h = t.get('hook') or {}
    kind = 'aucune'
    if h.get('won') or h.get('kills'):
        kind = 'sûre'
    elif h.get('chance') is not None:
        kind = f"P {h['chance']:.2f}"
    summon = ''
    for _, e in t.get('positions') or []:
        if e.get('id') == h.get('target') and e.get('summon'):
            summon = ' (invocation)'
    return f"#{h.get('target')}{summon} PV {h.get('life')} {kind:7s} dégâts {h.get('damage', 0):6.1f} | {(t.get('chosen') or '-')[15:90]}"


for label, turns in (('type 1', TYPE1), ('type 2', TYPE2)):
    print(f'=== {label}')
    for key in turns:
        print(f'{key[0]} T{key[1]} {key[2]}')
        for side, got in sides:
            print(f'   {side:4s} {desc(got.get(key))}')
