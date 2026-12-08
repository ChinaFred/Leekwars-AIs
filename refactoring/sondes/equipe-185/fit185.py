"""Fiche 185, mesure : ce qu'un ennemi vivant inflige ensuite à nos AUTRES entités, rapporté à sa part du danger sur leurs cases lue par le
planificateur au tour de sa décision (meas.jsonl de drive185.mjs). Moindres carrés, validation croisée par version (chaque version écartée à son
tour). python3 -I fit185.py meas.jsonl [--ranked] [--min 15]"""
import json, sys, collections, math

PATH = sys.argv[1]
RANKED = '--ranked' in sys.argv
BULB_RATE, LEEK_RATE = 0.051, 0.5
H = 3


def index_events(events):
    turns = collections.defaultdict(list)
    hits = collections.defaultdict(list)
    for e in events:
        if e[0] == 'T':
            turns[e[2]].append(e[1])
        elif e[0] in ('H', 'P'):
            hits[(e[2], e[3])].append((e[1], e[4]))
    return turns, hits


def phases(index, start, enemy, friend):
    """Dégâts de `enemy` sur `friend` à chacun de ses H tours après `start` (coups pendant son tour, poison qui tombe jusqu'à son tour suivant)."""
    turns, hits = index
    after = [t for t in turns.get(enemy, []) if t > start]
    got = hits.get((enemy, friend), [])
    out = []
    for j in range(H):
        if j >= len(after):
            out.append(0.0)
            continue
        lo = after[j]
        hi = after[j + 1] if j + 1 < len(after) else 10 ** 9
        out.append(sum(v for at, v in got if lo <= at < hi))
    return out


samples = []
skipped = collections.Counter()
for line in open(PATH):
    u = json.loads(line)
    if RANKED and u['test']:
        continue
    res = u['result']
    if 'unplayable' in res:
        skipped['unplayable'] += 1
        continue
    ents = {e['id']: e for e in res['entities']}
    events = res['events']
    deaths = {}
    for e in events:
        if e[0] == 'D':
            deaths.setdefault(e[2], e[1])
    turn_ends = sorted(e[1] for e in events if e[0] == 'T')
    index = index_events(events)
    for row in res['rows']:
        d = row['dump']
        if d is None or row['causes'] or row['error']:
            skipped['row'] += 1
            continue
        start = row['start']
        # Fin du tour du planificateur : début de tour suivant.
        end = next((t for t in turn_ends if t > start), 10 ** 9)
        for f in d['friends']:
            fid = f['id']
            if fid not in ents:
                continue
            fkind = 'bulb' if f['summoned'] else 'leek'
            parts = {e: x for e, x in f['parts']}
            for eid, life in d['enemies']:
                # Ennemi tué pendant le tour du planificateur : contrefactuel inconnu.
                if eid in deaths and start < deaths[eid] < end:
                    skipped['killed by planner'] += 1
                    continue
                x = parts.get(eid, 0.0)
                ys = phases(index, start, eid, fid)
                rate = d['rates'].get(str(eid), LEEK_RATE) if fkind == 'leek' else BULB_RATE
                samples.append({
                    'v': u['version'], 'fight': u['fight'], 'P': 'bulb' if row['bulb'] else 'leek', 'F': fkind, 'x': x, 'y': ys, 'rate': rate,
                    'esummon': ents.get(eid, {}).get('summon', False), 'life': f['life'], 'team': u['team'],
                    'own': ents.get(fid, {}).get('owner') == row['entity'] or ents.get(row['entity'], {}).get('owner') == fid
                })
print('échantillons', len(samples), dict(skipped))
versions = sorted({s['v'] for s in samples})
print('versions', versions)
by = collections.Counter((s['v'], s['F']) for s in samples)
print('paires par version (poireau, bulbe) :', {v: (by[(v, 'leek')], by[(v, 'bulb')]) for v in versions})


def cum(s, h):
    return sum(s['y'][:h])


def fit_slope(rows, xf, yf):
    sxy = sum(xf(s) * yf(s) for s in rows)
    sxx = sum(xf(s) ** 2 for s in rows)
    return sxy / sxx if sxx > 0 else 0.0


def cv(model, h, rows):
    """Erreur quadratique hors version : chaque version prédite par le modèle ajusté sur les autres. model(train) -> prédicteur."""
    sse = 0.0
    n = 0
    params = []
    for v in versions:
        train = [s for s in rows if s['v'] != v]
        test = [s for s in rows if s['v'] == v]
        if not test:
            continue
        pred, p = model(train, h)
        params.append((v, p))
        for s in test:
            sse += (cum(s, h) - pred(s)) ** 2
            n += 1
    return sse / max(1, n), params


def m0(train, h):
    return (lambda s: 0.0), None


def m_single(train, h):
    a = fit_slope(train, lambda s: s['x'], lambda s: cum(s, h))
    return (lambda s: a * s['x']), round(a, 4)


def m_type(train, h):
    al = fit_slope([s for s in train if s['F'] == 'leek'], lambda s: s['x'], lambda s: cum(s, h))
    ab = fit_slope([s for s in train if s['F'] == 'bulb'], lambda s: s['x'], lambda s: cum(s, h))
    return (lambda s: (al if s['F'] == 'leek' else ab) * s['x']), (round(al, 4), round(ab, 4))


def m_rate(train, h):
    """Fraction de celui qui la subit (poireau : apprise de l'ennemi, bulbe : 0,051), facteur d'horizon c ajusté."""
    c = fit_slope(train, lambda s: s['rate'] * s['x'], lambda s: cum(s, h))
    return (lambda s: c * s['rate'] * s['x']), round(c, 4)


def m_rate1(train, h):
    """Fraction de celui qui la subit, sans facteur (c = 1)."""
    return (lambda s: s['rate'] * s['x']), 1.0


def m_flat(train, h):
    """Sans part : l'ennemi frappe chacune de nos entités pareil (moyenne par type de victime, part > 0 ou non)."""
    ml = sum(cum(s, h) for s in train if s['F'] == 'leek') / max(1, sum(1 for s in train if s['F'] == 'leek'))
    mb = sum(cum(s, h) for s in train if s['F'] == 'bulb') / max(1, sum(1 for s in train if s['F'] == 'bulb'))
    return (lambda s: ml if s['F'] == 'leek' else mb), (round(ml, 2), round(mb, 2))


for scope, rows in (('toutes', samples), ('victime poireau', [s for s in samples if s['F'] == 'leek']), ('victime bulbe', [s for s in samples if s['F'] == 'bulb'])):
    print(f'\n== {scope} : {len(rows)} paires, part > 0 : {sum(1 for s in rows if s["x"] > 0)}')
    for h in range(1, H + 1):
        tot = sum(cum(s, h) for s in rows)
        print(f'  horizon {h} : dégâts observés {tot:.0f}, Σ part {sum(s["x"] for s in rows):.0f}')
        for name, model in (('0', m0), ('plat', m_flat), ('a·part', m_single), ('a(type)·part', m_type), ('fraction·part', m_rate1), ('c·fraction·part', m_rate)):
            err, params = cv(model, h, rows)
            ps = [p for _, p in params if p is not None]
            spread = ''
            if ps and not isinstance(ps[0], tuple):
                spread = f' [{min(ps):.3f} ; {max(ps):.3f}]'
            elif ps:
                spread = ' [' + ' ; '.join(f'{min(p[i] for p in ps):.3f}..{max(p[i] for p in ps):.3f}' for i in range(len(ps[0]))) + ']'
            full = model(rows, h)[1]
            print(f'    {name:16s} EQM hors version {err:10.1f}  (RMS {math.sqrt(err):6.1f})  tout : {full}{spread}')
