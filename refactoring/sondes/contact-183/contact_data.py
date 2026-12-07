"""Fiche 183 : contact de nos bulbes, données par tour de bulbe.

Pour chaque tour de chacun de nos bulbes (âge 0 = tour de l'invocation, il joue juste après son invocateur) : case, PM, ennemis vivants
(case, PM courants), distance de Manhattan et distance de marche jusqu'à la zone de tir de chaque ennemi, et si un tir est possible ce
tour (case atteignable avec ses PM, une puce à dégâts du modèle à portée, motif et vue, zone comprise), sur deux ensembles de cibles :
tous les ennemis sauf les coffres ('all'), les poireaux ennemis ('leeks').
Sortie : rows.pkl (une ligne par tour de bulbe).
"""
import sys, os, json, pickle, collections
sys.path.insert(0, "/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/strat-bulbes/tools")
from recon import build, los, range_ok, md, CAT, TEMPL, TPL2CHIP, AREA_R

HERE = os.path.dirname(os.path.abspath(__file__))
INDEX = json.load(open(f"{HERE}/index.json"))
MODELS = ("puny_bulb", "rocky_bulb", "iced_bulb")
WANT = set(sys.argv[1].split(",")) if len(sys.argv) > 1 else None


def damage_chips(model):
    return [CAT[str(c)] for c in TEMPL[model]['chips'] if any(e['id'] == 1 for e in CAT[str(c)]['effects'])]


DCHIPS = {m: damage_chips(m) for m in MODELS}
MAXD = {m: max(ch['max_range'] for ch in DCHIPS[m]) for m in MODELS}


def bfs(cells, byxy, frm, blocked):
    dist = {frm: 0}; order = [frm]; i = 0
    while i < len(order):
        c = order[i]; i += 1
        x, y = cells[c]['x'], cells[c]['y']
        for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            n = byxy.get((nx, ny))
            if n is None or n in dist or cells[n]['obs'] or n in blocked: continue
            dist[n] = dist[c] + 1; order.append(n)
    return dist, order


def fires(cells, byxy, c, ecell, chips, occ, area=True):
    """Un tir d'une puce à dégâts depuis la case c touche l'ennemi en ecell (zone comprise), ligne de vue avec les occupants."""
    for ch in chips:
        R = AREA_R.get(ch['area'], 0) if area else 0
        if md(cells, c, ecell) > ch['max_range'] + R: continue
        targets = [ecell]
        if R > 0:
            ex, ey = cells[ecell]['x'], cells[ecell]['y']
            for dx in range(-R, R + 1):
                for dy in range(-(R - abs(dx)), R - abs(dx) + 1):
                    if dx == 0 and dy == 0: continue
                    t = byxy.get((ex + dx, ey + dy))
                    if t is not None and not cells[t]['obs']: targets.append(t)
        o = occ | {c}
        for tc in targets:
            if not range_ok(cells, c, tc, ch): continue
            if ch['los'] and not los(cells, byxy, c, tc, o): continue
            return True
    return False


def process(entry):
    D, fid = entry['dir'], entry['fid']
    p = f"{D}/{fid}"
    meta = json.load(open(f"{p}/meta.json")); fight = json.load(open(f"{p}/fight.json")); d = fight['data']
    me = meta['farmer_id']
    ents = {l['id']: l for l in d['leeks']}
    ourteam = next(l['team'] for l in d['leeks'] if l.get('farmer') == me and not l.get('summon'))
    team_fight = sum(1 for l in d['leeks'] if l['team'] == ourteam and not l.get('summon')) > 1
    cells, byxy = build(d['map'])
    cell = {i: l.get('cellPos') for i, l in ents.items()}
    alive = {i for i, l in ents.items() if not l.get('summon')}
    mp_total = {i: l['mp'] for i, l in ents.items()}
    age = collections.Counter()
    rows = []; cur = None; tn = 1; actor = None
    born = {}
    for idx, a in enumerate(d['actions']):
        if not isinstance(a, list) or not a: continue
        k = a[0]
        if k == 6: tn = a[1]
        elif k == 7:
            actor = a[1]; cur = None
            e = ents.get(actor)
            if e and e.get('summon') and e.get('farmer') == me and e['name'] in MODELS and actor in alive:
                enemies = [(i, cell[i], mp_total.get(i, ents[i]['mp']), bool(ents[i].get('summon')), ents[i]['name'])
                           for i in alive if ents[i]['team'] != ourteam and cell.get(i) is not None and not str(ents[i]['name']).endswith('_chest')]
                occ = {cell[i] for i in alive if cell.get(i) is not None}
                cur = {'fid': fid, 'ver': entry['ver'], 'test': entry['test'], 'team': team_fight, 'model': e['name'], 'bulb': actor,
                       'summoner': e.get('summoner', born.get(actor, (None,))[0]), 'round': tn, 'age': age[actor], 'cell': cell[actor],
                       'mp_base': e['mp'], 'enemies': enemies, 'occ': occ, 'mp_turn': None, 'fired': False, 'idx': idx}
                age[actor] += 1
                rows.append(cur)
        elif k == 8:
            mp_total[a[1]] = a[3]
            if cur is not None and a[1] == actor: cur['mp_turn'] = a[3]
        elif k == 9:
            if len(a) > 4 and a[4] is not None and a[4] > 0:
                alive.add(a[2]); cell[a[2]] = a[3]; born[a[2]] = (a[1], tn)
        elif k == 10:
            cell[a[1]] = a[2]
        elif k == 5:
            alive.discard(a[1])
        elif k == 12:
            cid = TPL2CHIP.get(a[1])
            eff = {x['id'] for x in CAT[str(cid)]['effects']} if cid is not None else set()
            if len(a) > 3 and a[3] is not None and a[3] > 0 and actor is not None:
                if 10 in eff: cell[actor] = a[2]
                elif 11 in eff:
                    other = [i for i in alive if cell.get(i) == a[2]]
                    if other: cell[other[0]], cell[actor] = cell[actor], a[2]
            if cur is not None and 1 in eff: cur['fired'] = True
    # Tirs possibles et distances, par tour de bulbe.
    for r in rows:
        chips = DCHIPS[r['model']]
        occ = r['occ']; frm = r['cell']
        dist, order = bfs(cells, byxy, frm, occ - {frm})
        maxr = max(ch['max_range'] + AREA_R.get(ch['area'], 0) for ch in chips)
        walk = {}
        left = {e[0]: e for e in r['enemies']}
        for c in order:
            if not left: break
            for eid in list(left):
                ecell = left[eid][1]
                if md(cells, c, ecell) > maxr: continue
                if fires(cells, byxy, c, ecell, chips, occ - {frm}):
                    walk[eid] = dist[c]; del left[eid]
        walk_na = {}
        left = {e[0]: e for e in r['enemies']}
        for c in order:
            if not left: break
            for eid in list(left):
                ecell = left[eid][1]
                if md(cells, c, ecell) > MAXD[r['model']]: continue
                if fires(cells, byxy, c, ecell, chips, occ - {frm}, False):
                    walk_na[eid] = dist[c]; del left[eid]
        r['walk_na'] = {e[0]: walk_na.get(e[0]) for e in r['enemies']}
        mp = r['mp_turn'] if r['mp_turn'] is not None else r['mp_base']
        r['walk'] = {e[0]: walk.get(e[0]) for e in r['enemies']}
        # Variantes moins chères : marche jusqu'à la case de l'ennemi (une voisine + 1), marche jusqu'au losange de portée sans vue.
        maxd = MAXD[r['model']]
        we = {}; wr = {}
        for (eid, ecell, *_rest) in r['enemies']:
            ex, ey = cells[ecell]['x'], cells[ecell]['y']
            nb = [byxy.get((ex + dx, ey + dy)) for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))]
            ds = [dist[n] for n in nb if n is not None and n in dist]
            we[eid] = (min(ds) + 1) if ds else None
        left = {e[0]: e[1] for e in r['enemies']}
        for c in order:
            if not left: break
            for eid in list(left):
                if md(cells, c, left[eid]) <= maxd and c != left[eid]: wr[eid] = dist[c]; del left[eid]
        r['walk_e'] = {e[0]: we.get(e[0]) for e in r['enemies']}
        r['walk_r'] = {e[0]: wr.get(e[0]) for e in r['enemies']}
        r['manh'] = {e[0]: md(cells, frm, e[1]) for e in r['enemies']}
        r['maxd'] = MAXD[r['model']]
        r['mp_now'] = mp
        r['poss_all'] = any(w is not None and w <= mp for w in r['walk'].values())
        r['poss_leeks'] = any(r['walk'][e[0]] is not None and r['walk'][e[0]] <= mp for e in r['enemies'] if not e[3])
        del r['occ']
    return rows


if __name__ == "__main__":
    out = []
    todo = [e for e in INDEX if e['ver'] is not None and (WANT is None or e['ver'] in WANT) and set(e['bulbs']) & set(MODELS)]
    for n, e in enumerate(todo):
        try:
            out.extend(process(e))
        except Exception as ex:
            import traceback; traceback.print_exc(); print("ERR", e['fid'], ex, file=sys.stderr)
    pickle.dump(out, open(f"{HERE}/rows.pkl", "wb"))
    c = collections.Counter((r['ver'], r['model']) for r in out)
    print(len(todo), "combats", len(out), "tours de bulbe")
    for k in sorted(c, key=lambda x: (int(x[0]), x[1])): print(k, c[k])
