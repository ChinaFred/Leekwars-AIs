"""Fiche 197 : force de chaque entité lue sur son équipement (fight.json, table des items), comme l'IA peut la lire.
dcap : dégâts qu'elle peut faire par tour. Par item : dégâts moyens d'un lancer = Σ effets DAMAGE (1) (moyenne v1 + v2/2) × (1 + force/100),
POISON (13) × (1 + magie/100) × tours, NOVA_DAMAGE (30) × (1 + science/100), LIFE_DAMAGE (28) ignoré (part de vie) ; une puce est disponible
1/(recharge + 1) tour sur deux (lancers fractionnaires), une arme jusqu'à max_uses lancers (−1 : sans borne) ; ses PT remplis par ordre de
dégâts par PT décroissants (relâché fractionnaire). Ajoute aussi level, maxlife, str, tp.
python3 -I cap197.py <items.json> <fights.txt> <pairs.jsonl> <sortie.jsonl>
  fights.txt : « <combat> <dossier> » par ligne."""
import json, sys, os

ITEMS, LIST, PAIRS, OUT = sys.argv[1:5]
it = json.load(open(ITEMS))
chips = it['chips']['chips']
weapons = {str(w['item']): w for w in it['weapons']['weapons'].values()}
tmpl = it['summons']['summon_templates']


def per_use(item, ent):
    d = 0.0
    for e in item['effects']:
        m = e['value1'] + e['value2'] / 2
        if e['type'] == 1:
            d += m * (1 + max(0, ent.get('strength', 0)) / 100)
        elif e['type'] == 13:
            d += m * (1 + max(0, ent.get('magic', 0)) / 100) * max(1, e['turns'])
        elif e['type'] == 30:
            d += m * (1 + max(0, ent.get('science', 0)) / 100)
    return d


def capacity(ent, wl, cl):
    """Dégâts par tour : (dégâts par PT, PT disponibles par tour, dégâts) remplis jusqu'aux PT de l'entité."""
    offers, missing = [], 0
    for w in wl:
        item = weapons.get(str(w))
        if item is None:
            missing += 1
            continue
        d = per_use(item, ent)
        if d > 0:
            uses = item['max_uses'] if item['max_uses'] > 0 else 99
            offers.append((d / item['cost'], item['cost'] * uses, d * uses))
    for c in cl:
        item = chips.get(str(c))
        if item is None:
            missing += 1
            continue
        d = per_use(item, ent)
        if d > 0:
            f = 1.0 / (item['cooldown'] + 1) if item['cooldown'] >= 0 else 1.0 / 64
            uses = (item['max_uses'] if item.get('max_uses', -1) > 0 else 1) * f
            offers.append((d / item['cost'], item['cost'] * uses, d * uses))
    tp = ent.get('tp', 0)
    left, total, wcap = float(tp), 0.0, 0.0
    for rate, cost, dmg in sorted(offers, key=lambda o: -o[0]):
        take = min(cost, left)
        total += rate * take
        left -= take
        if left <= 0:
            break
    return round(total, 1), missing


caps = {}
for line in open(LIST):
    fid, d = line.split()
    raw = json.load(open(os.path.join(d, fid, 'fight.json')))
    for l in raw['data']['leeks']:
        eq = l.get('equipment')
        wl = eq.get('weapons') if eq else None
        cl = eq.get('chips') if eq else None
        if eq is None and l.get('summon'):
            t = next((t for t in tmpl.values() if t['name'] == l['name']), None)
            cl, wl = (t['chips'] if t else []), []
        dcap, missing = capacity(l, wl or [], cl or [])
        caps[(fid, l['id'])] = {'level': l.get('level', 0), 'maxlife': l.get('life', 0), 'str': l.get('strength', 0), 'tp': l.get('tp', 0),
                                'dcap': dcap, 'capmiss': missing + (1 if eq is None and not l.get('summon') else 0)}
out = open(OUT, 'w')
miss = 0
for line in open(PAIRS):
    p = json.loads(line)
    c = caps.get((p['fight'], p['e']))
    if c is None:
        miss += 1
        c = {'level': 0, 'maxlife': 0, 'str': 0, 'tp': 0, 'dcap': 0.0, 'capmiss': 99}
    p.update(c)
    out.write(json.dumps(p) + '\n')
print('paires sans entité lue', miss, file=sys.stderr)
