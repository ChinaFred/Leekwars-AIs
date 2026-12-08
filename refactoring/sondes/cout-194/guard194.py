"""Fiche 194 : ouverture et garde par parent mesurées sur un rejeu à crochets (diag194.py, run194g.mjs), côté N (gardes notées, non
appliquées). python3 -I guard194.py <sortie.jsonl> [côté=N] [--leek Kassbi] [--team|--solo]
1. Ouverture d'un niveau k+1 >= 2 : reste / coût exigé (nœud du niveau précédent), coût des 2 premiers parents, niveau gardé (2 parents complets).
2. Garde par parent : estimation de covers (branche du modèle) contre coût réel du parent (complet) ou reste (coupé : coût > reste)."""
import json, math, statistics, sys, collections
args = sys.argv[1:]
leek = args[args.index('--leek') + 1] if '--leek' in args else None
team = True if '--team' in args else False if '--solo' in args else None
pos = [a for i, a in enumerate(args) if not a.startswith('--') and (i == 0 or args[i - 1] != '--leek')]
path = pos[0]
side = pos[1] if len(pos) > 1 else 'N'


def q(xs, f):
    xs = sorted(xs)
    if not xs:
        return float('nan')
    return xs[min(len(xs) - 1, int(f * len(xs)))]


opens = []   # (version, k, rest/need, need, rest, c1, c2, kept, cut_at, key)
ests = []    # (version, k, estimate, real or None, rest, i)
for line in open(path):
    u = json.loads(line)
    if leek and u['name'] != leek:
        continue
    if team is not None and u['team'] != team:
        continue
    s = u['sides'].get(side)
    if not s or 'turns' not in s:
        continue
    for t in s['turns']:
        if t['bulb'] or not t.get('g189'):
            continue
        ev = t['g189']
        cur = None
        pending = None
        for e in ev:
            if e[0] == 'o':
                cur = {'k': e[1], 'rest': e[2], 'need': e[3], 'costs': [], 'cut': None, 'stop': None}
                opens.append((u['version'], cur, (u['fight'], u['name'], t['round'])))
            elif e[0] == 'p':
                pending = {'k': e[1], 'i': e[2], 'rest': e[4], 'est': None}
            elif e[0] == 'e' and pending is not None:
                pending['est'] = e[2]
            elif e[0] == 'w' and cur is not None and cur['k'] == e[1] and cur['stop'] is None:
                cur['stop'] = e[2]
            elif e[0] == 'q':
                if cur is not None and e[1] == cur['k']:
                    cur['costs'].append(e[3])
                if pending is not None and pending['est'] is not None and e[1] >= 1:
                    ests.append((u['version'], e[1], pending['est'], e[3], pending['rest'], pending['i']))
                pending = None
            elif e[0] == 'c':
                if cur is not None and e[1] == cur['k']:
                    cur['cut'] = e[2]
                if pending is not None and pending['est'] is not None and e[1] >= 1:
                    ests.append((u['version'], e[1], pending['est'], None, pending['rest'], pending['i']))
                pending = None

print(f'côté {side}, {len(opens)} ouvertures (niveau >= 2), {len(ests)} estimations de covers')
for lvl in (1, 2):
    rows = [(v, o, key) for v, o, key in opens if o['k'] == lvl]
    if not rows:
        continue
    print(f'\n== ouverture du niveau {lvl + 1} : {len(rows)}')
    for name, cond in (('reste >= exigé (ouvert)', lambda o: o['rest'] >= o['need']), ('reste < exigé (sauté en vrai)', lambda o: o['rest'] < o['need'])):
        sub = [o for v, o, key in rows if cond(o)]
        kept = sum(1 for o in sub if len(o['costs']) >= 2)
        r1 = [o['costs'][0] / o['need'] for o in sub if len(o['costs']) >= 1 and o['need'] > 0]
        r2 = [(o['costs'][0] + o['costs'][1]) / o['need'] for o in sub if len(o['costs']) >= 2 and o['need'] > 0]
        print(f'  {name}: {len(sub)}, gardé (2 parents complets) {kept} ; c1/exigé médiane {q(r1, .5):.2f} p75 {q(r1, .75):.2f} p90 {q(r1, .9):.2f} (n {len(r1)}) ;'
              f' (c1+c2)/exigé médiane {q(r2, .5):.2f} p75 {q(r2, .75):.2f} p90 {q(r2, .9):.2f} (n {len(r2)})')
    print('  sautés en vrai, détail (reste/exigé, coûts des parents / exigé, gardé) :')
    for v, o, key in sorted(rows, key=lambda r: r[1]['rest'] / max(1, r[1]['need'])):
        if o['rest'] >= o['need']:
            continue
        cs = ' '.join(f'{c / o["need"]:.2f}' for c in o['costs'][:4])
        print(f'    {key} v{v} {o["rest"] / o["need"]:.2f} reste {o["rest"]} exigé {o["need"]} parents [{cs}] coupé {o["cut"]} gardé {len(o["costs"]) >= 2}')
print('\n== garde par parent (branche du modèle) : réel / estimation')
by = collections.defaultdict(list)
for v, k, est, real, rest, i in ests:
    by[(v, k)].append((est, real, rest))
for key in sorted(by):
    xs = by[key]
    done = [r / e for e, r, rest in xs if r is not None and e > 0]
    censored = sum(1 for e, r, rest in xs if r is None)
    logs = [math.log(x) for x in done if x > 0]
    print(f'  v{key[0]} niveau {key[1] + 1}: n {len(xs)} complets {len(done)} coupés {censored} ; réel/estim médiane {q(done, .5):.2f} p25 {q(done, .25):.2f}'
          f' p75 {q(done, .75):.2f} ; moyenne log {statistics.mean(logs) if logs else float("nan"):.2f}')
allr = [r / e for v, k, e, r, rest, i in ests if r is not None and e > 0]
wrong_stop = sum(1 for v, k, e, r, rest, i in ests if e > rest and r is not None and r <= rest)
right_stop = sum(1 for v, k, e, r, rest, i in ests if e > rest and (r is None or r > rest))
wrong_go = sum(1 for v, k, e, r, rest, i in ests if e <= rest and r is None)
right_go = sum(1 for v, k, e, r, rest, i in ests if e <= rest and r is not None)
print(f'  tous : réel/estim médiane {q(allr, .5):.2f} p10 {q(allr, .1):.2f} p90 {q(allr, .9):.2f} (n {len(allr)})')
print(f'  décisions de covers : arrêt juste {right_stop}, arrêt à tort (le parent tenait) {wrong_stop}, passage juste {right_go}, passage à tort (coupé) {wrong_go}')
