"""Fiche 190, étape 4 : les 10 tours du type 2 de la 177 et les 3 pertes de la v40 attribuées à la valeur, rejoués par plusieurs côtés.
Pour chaque tour : mise à mort prévue de l'étape choisie (cible, sûre ou P), appels, et s'il joue comme la v40 ; fidèle : aucun écart d'appels avant.
python3 -I type2.py <sortie>:<côté> ...   (le premier est la référence, en général la v40)"""
import json, sys

TURNS = [
    ('55487850', 9, 'Kassbi'), ('55489074', 4, 'GrosPoivreau'), ('55528911', 17, 'Kassbi'), ('55451887', 3, 'AIcoleek'),
    ('55452107', 4, 'Kassbi'), ('55451909', 4, 'GrosPoivreau'), ('55528910', 25, 'Kassbi'), ('55451801', 3, 'GrosPoivreau'),
    ('55452509', 3, 'GrosPoivreau'), ('55452512', 5, 'GrosPoivreau'),
    ('55487843', 5, None), ('55528835', 7, None), ('55452094', 5, None),
]
specs = [a.split(':') for a in sys.argv[1:]]
data = []
for path, side in specs:
    d = {}
    for line in open(path):
        u = json.loads(line)
        s = u['sides'].get(side)
        if s is None or 'turns' not in s:
            continue
        d[(u['fight'], u['name'])] = s['turns']
    data.append(d)


def kill(t):
    h = t.get('hook')
    if h is None:
        return '-'
    if h['won'] or h['kills']:
        return f"#{h['target']} sûre"
    if h['chance'] is not None:
        return f"#{h['target']} P {h['chance']:.2f}"
    return f"#{h['target']} rien"


for fight, rnd, name in TURNS:
    names = sorted({n for d in data for (f, n) in d if f == fight and (name is None or n == name)})
    for leek in names:
        ref = None
        print(f'=== {fight} T{rnd} {leek}')
        for (path, side), d in zip(specs, data):
            turns = d.get((fight, leek))
            if turns is None:
                print(f'  {side:6s} absent')
                continue
            t = next((t for t in turns if t['round'] == rnd and not t['bulb']), None)
            if t is None:
                print(f'  {side:6s} pas de tour')
                continue
            before = [x['calls'] for x in turns if not x['bulb'] and x['start'] < t['start']]
            if ref is None:
                ref = (before, t['calls'])
            faithful = before == ref[0]
            same = t['calls'] == ref[1]
            print(f"  {side:6s} {kill(t):12s} {'comme la réf.' if same else 'autre':13s} {'' if faithful else '(non fidèle) '}{' '.join(t['calls'])[:110]}")
