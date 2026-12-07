"""Fiche 179 : banc complet (cmp179, A = base fde0853, B = fraction des bulbes 0,051), chaque tour rejoué depuis l'état réel de son combat.
Tours changés (actions), tirs ajoutés et retirés, lancers sur poireaux ennemis, aides des chétifs (lancers sur un allié), mises à mort prévues
(`ordre-327/kills.py`), tours retenus avec une chance de mort, ops modélisées par tour, lignes COUPURE, erreurs.
usage : python3 ana179.py cmp-v33.jsonl [cmp-v3435.jsonl ...]"""
import json, sys, collections, statistics as st

VERSIONS = {'151eb40': 'v33', 'ad5cf35': 'v34', '95d0d4d': 'v35'}


def walk(t):
    """Lancers du tour : (cible, cellule) ; cible = entité sur la case au moment du lancer (positions de début, déplacements suivis)."""
    pos = dict(t['positions'])
    out = []
    for call in t['calls']:
        if call.startswith('move>'):
            here = next((c for c, e in pos.items() if e['id'] == t['entity']), None)
            if here is not None:
                pos[call[5:]] = pos.pop(here)
            continue
        if '@' not in call:
            continue
        item, cell = call.split('@', 1)
        out.append((item, pos.get(cell)))
    return out


def kills(t):
    dmg = t['dmg'] or 0.0
    return {(e['id'], e['summon']) for _, e in walk(t) if e and e['team'] != t['team'] and e['life'] <= dmg}


def enemy_leek_casts(t):
    return sum(1 for _, e in walk(t) if e and e['team'] != t['team'] and not e['summon'])


def ally_aids(t):
    return sum(1 for _, e in walk(t) if e and e['team'] == t['team'] and e['id'] != t['entity'])


rows = [json.loads(l) for f in sys.argv[1:] for l in open(f) if l.strip()]
S = collections.Counter()
per = collections.defaultdict(collections.Counter)
changed = []
ops = {'leek': [], 'bulb': []}
for r in rows:
    v = VERSIONS.get(r['version'], r['version'])
    for side in ('a', 'b'):
        if 'unplayable' in r[side]:
            S[f'injouables {side}'] += 1
    if 'unplayable' in r['a'] or 'unplayable' in r['b']:
        continue
    A = {(t['entity'], t['start']): t for t in r['a']['turns']}
    B = {(t['entity'], t['start']): t for t in r['b']['turns']}
    S['tours seulement A'] += len(set(A) - set(B))
    S['tours seulement B'] += len(set(B) - set(A))
    for key in sorted(set(A) & set(B)):
        a, b = A[key], B[key]
        kind = 'bulb' if a['bulb'] else 'leek'
        if a['error'] or b['error']:
            S[f'{kind} erreurs A'] += a['error'] is not None
            S[f'{kind} erreurs B'] += b['error'] is not None
            continue
        P = per[(v, kind)]
        P['tours'] += 1
        P['test' if r['test'] else 'classé'] += 1
        if a['ops'] and b['ops']:
            ops[kind].append((b['ops'], a['ops'], v, r['fight'], a['round'], a['name']))
        P['cut A'] += a['cut']; P['cut B'] += b['cut']
        P['tours coupés A'] += a['cut'] > 0; P['tours coupés B'] += b['cut'] > 0
        P['ops A'] += a['ops'] or 0; P['ops B'] += b['ops'] or 0
        P['lethal A'] += a['lethal'] > 0; P['lethal B'] += b['lethal'] > 0
        P['Σlethal A'] += a['lethal']; P['Σlethal B'] += b['lethal']
        P['tirs A'] += (a['dmg'] or 0) > 0; P['tirs B'] += (b['dmg'] or 0) > 0
        P['Σdmg A'] += a['dmg'] or 0; P['Σdmg B'] += b['dmg'] or 0
        P['lancers poireaux A'] += enemy_leek_casts(a); P['lancers poireaux B'] += enemy_leek_casts(b)
        if kind == 'bulb' and a['name'] == 'puny_bulb':
            P['aides chétif A'] += ally_aids(a); P['aides chétif B'] += ally_aids(b)
        ka, kb = kills(a), kills(b)
        P['tués A'] += len(ka); P['tués B'] += len(kb)
        P['tués perdus'] += len(ka - kb); P['tués gagnés'] += len(kb - ka)
        if a['calls'] != b['calls']:
            P['changés'] += 1
            P['changés ' + (a['name'] or '?')] += 1
            da, db = (a['dmg'] or 0) > 0, (b['dmg'] or 0) > 0
            P['tir ajouté'] += (not da) and db
            P['tir retiré'] += da and not db
            changed.append((v, r['fight'], a['round'], a['name'], a['chosen'], b['chosen'], a['calls'], b['calls'], a['lethal'], b['lethal']))

for (v, kind), P in sorted(per.items()):
    print(f'== {v} {kind}')
    for k in sorted(P):
        print(f'   {k}: {round(P[k], 2)}')
print('== global', dict(S))
for kind in ('leek', 'bulb'):
    xs = ops[kind]
    if not xs:
        continue
    rs = sorted(b / a for b, a, *_ in xs)
    ds = sorted(b - a for b, a, *_ in xs)
    q = lambda ys, p: ys[min(len(ys) - 1, int(p * len(ys)))]
    print(f'ops {kind} : {len(xs)} tours ; B/A médiane {st.median(rs):.4f} p90 {q(rs, 0.9):.4f} p99 {q(rs, 0.99):.4f} max {rs[-1]:.3f} min {rs[0]:.3f} ; '
          f'écart médian {st.median(ds):.0f} max {ds[-1]:.0f} min {ds[0]:.0f} ; total A {sum(a for _, a, *_ in xs):.0f} B {sum(b for b, *_ in xs):.0f}')
    big = sorted(xs, key=lambda x: x[0] - x[1])[-5:]
    for x in big:
        print('   +', x[2], x[3], x[4], x[5], x[1], '->', x[0])
    print('   médiane A', st.median(a for _, a, *_ in xs), 'B', st.median(b for b, *_ in xs), 'max A', max(a for _, a, *_ in xs), 'max B', max(b for b, *_ in xs))
print(f'== tours changés : {len(changed)}')
for c in changed:
    print(' ', c[0], c[1], 'T' + str(c[2]), c[3], '| A', c[6], c[4][15:150] if c[4] else None, '| B', c[7], c[5][15:150] if c[5] else None)
