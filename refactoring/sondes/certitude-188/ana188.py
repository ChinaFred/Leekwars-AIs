"""Fiche 188 : mises à mort prévues aux tours simulés k de l'enchaînement choisi, contre ce qui se réalise.

python3 -I ana188.py <real.jsonl> <bench.jsonl>:<côté> ... [--rows rows.json]

Pour chaque tour de poireau rejoué (crochet __chain186 : étapes de l'enchaînement choisi), chaque mise à mort prévue à l'étape k (sûre : P = 1 ;
tentative : P de l'étape) donne une ligne. Cadres (biais de sélection) :
  A  : le poireau joue au tour réel r + k et la cible y est vivante au début ;
  L  : A, et la ligne de l'enchaînement a été jouée aux tours réels r .. r + k - 1 (items du combo lancés, cible touchée) ;
  LL : L, et l'étape k elle-même jouée au tour r + k (même test) ;
Issues : `died` (la cible meurt pendant mon tour réel r + k), `q` (le même build, rejoué au tour réel r + k sur l'état réel, prévoit-il au tour
joué de tuer la cible : 1 sûre, P tentative, 0 sinon ; P au tour joué est calibrée, fiche 186), `life_ok` (PV réels <= PV simulés).
Dégâts : pour chaque étape k sans mise à mort qui tire, dégâts prévus contre dégâts réels de mon tour r + k sur les ennemis (cadres A, L, LL), et
contre les dégâts du tour joué du build au tour r + k (`Bd`).
"""
import json, sys, collections, statistics, random

args = [a for a in sys.argv[1:] if not a.startswith('--')]
rows_out = sys.argv[sys.argv.index('--rows') + 1] if '--rows' in sys.argv else None
# --bulbs : les tours de nos bulbes au lieu de ceux des poireaux.
BULBS = '--bulbs' in sys.argv
if rows_out in args:
    args.remove(rows_out)
real_path, benches = args[0], args[1:]
real = {}
for line in open(real_path):
    r = json.loads(line)
    real[r['fight']] = r


def kills_of(st, nxt):
    """Mises à mort prévues d'une étape : (cible, P, genre)."""
    out = []
    f = st['f']
    if st['t'] is None:
        return out
    if st['p'] is not None:
        if f is None:
            out.append((st['t'], st['p'], 'P'))
        else:
            out.append((st['t'], 1.0, 'sure'))
            out.append((f['t'], st['p'], 'P'))
    elif st['kills'] or st['won']:
        out.append((st['t'], 1.0, 'sure'))
        if f is not None:
            if st['won']:
                out.append((f['t'], 1.0, 'sure'))
            elif nxt is not None:
                lives = dict((e, l) for e, l in nxt['lives'])
                if lives.get(f['t'], 0) <= 0:
                    out.append((f['t'], 1.0, 'sure'))
    return out


def played(st, rt):
    """L'étape `st` est-elle jouée au tour réel `rt` : items de ses combos lancés, ses cibles touchées."""
    if rt is None:
        return False
    combo = list(st['combo']) + (list(st['f']['combo']) if st['f'] is not None else [])
    need = collections.Counter(combo)
    have = collections.Counter(rt['items'])
    if not all(have[n] >= c for n, c in need.items()):
        return False
    if st['t'] is not None and str(st['t']) not in rt['hits']:
        return False
    if st['f'] is not None and str(st['f']['t']) not in rt['hits']:
        return False
    return True


rows = []
drows = []
done = set()
seen = collections.Counter()
for spec in benches:
    path, side = spec.rsplit(':', 1)
    for line in open(path):
        u = json.loads(line)
        s = u['sides'].get(side)
        if s is None or 'turns' not in s or u['fight'] not in real or (u['fight'], u['leek']) in done:
            continue
        done.add((u['fight'], u['leek']))
        R = real[u['fight']]
        by = {}
        for t in R['turns']:
            by.setdefault((t['entity'], t['round']), t)
        team = {}
        for t in s['turns']:
            for cell, e in t['positions']:
                team[e['id']] = e['team']
        bench = {}
        for t in s['turns']:
            bench.setdefault((t['entity'], t['round']), t)
        for t in s['turns']:
            if (t['bulb'] and not BULBS) or (not t['bulb'] and BULBS) or t['causes'] or t['error'] or not t.get('chain'):
                continue
            leek, r = t['entity'], t['round']
            mine = team.get(leek)
            chain = t['chain']
            for k, st in enumerate(chain):
                nxt = chain[k + 1] if k + 1 < len(chain) else None
                rt = by.get((leek, r + k))
                line_ok = all(played(chain[j], by.get((leek, r + j))) for j in range(k))
                line0 = k == 0 or played(chain[0], by.get((leek, r)))
                evs = kills_of(st, nxt)
                for (x, p, kind) in evs:
                    seen[(k, kind)] += 1
                    if rt is None:
                        seen[(k, kind, 'pas de tour réel')] += 1
                        continue
                    life = rt['lives'].get(str(x))
                    if life is None or life <= 0:
                        seen[(k, kind, 'morte avant')] += 1
                        continue
                    sim = dict((e, l) for e, l in st['lives']).get(x)
                    bt = bench.get((leek, r + k))
                    q = None
                    if bt is not None and not bt['causes'] and not bt['error'] and bt.get('chain'):
                        q = 0.0
                        for (y, py, _) in kills_of(bt['chain'][0], bt['chain'][1] if len(bt['chain']) > 1 else None):
                            if y == x:
                                q = max(q, py)
                    rows.append({
                        'v': u['version'], 'fight': u['fight'], 'name': u['name'], 'leek': leek, 'r': r, 'k': k, 'x': x, 'p': p, 'kind': kind,
                        'died': x in rt['deaths'], 'q': q, 'line': line_ok, 'line0': line0, 'same': played(st, rt), 'life': life, 'sim': sim,
                        'team': u['team'], 'last': st['last'] if kind == 'P' else st['won'], 'lethal': st['lethal']})
                # Dégâts d'une étape qui tire sans tuer.
                if st['t'] is not None and not evs and st['dmg'] > 0 and rt is not None:
                    real_dmg = sum(v for e, v in rt['hits'].items() if team.get(int(e)) is not None and team.get(int(e)) != mine)
                    bt = bench.get((leek, r + k))
                    bd = None
                    if bt is not None and not bt['causes'] and not bt['error'] and bt.get('hook') is not None:
                        bd = bt['hook']['damage']
                    drows.append({'v': u['version'], 'fight': u['fight'], 'k': k, 'pred': st['dmg'], 'real': real_dmg, 'bd': bd, 'line': line_ok,
                                  'line0': line0, 'same': played(st, rt)})

print('mises à mort prévues :', dict(sorted((str(k), v) for k, v in seen.items())))


def mean(xs):
    xs = list(xs)
    return sum(xs) / len(xs) if xs else float('nan')


def table(sel, label):
    n = len(sel)
    if n == 0:
        return
    qs = [r for r in sel if r['q'] is not None]
    lk = [r for r in sel if r['sim'] is not None]
    print(f"  {label:28s} n {n:5d}  P {mean(r['p'] for r in sel):.3f}  morts {mean(1.0 if r['died'] else 0.0 for r in sel):.3f}"
          f"  q {mean(r['q'] for r in qs):.3f} (n {len(qs)}, P {mean(r['p'] for r in qs):.3f})"
          f"  PV réels <= simulés {mean(1.0 if r['life'] <= r['sim'] + 0.5 else 0.0 for r in lk):.3f}")


for k in (0, 1, 2):
    print(f'k = {k}')
    for kind in ('sure', 'P'):
        base = [r for r in rows if r['k'] == k and r['kind'] == kind]
        table(base, f'{kind} A')
        table([r for r in base if r['line']], f'{kind} L')
        table([r for r in base if r['line'] and r['same']], f'{kind} LL')
        table([r for r in base if r['same']], f'{kind} 186 (étape k seule)')

print('dégâts des étapes qui tirent sans tuer : réels / prévus (mon tour r + k), build rejoué / prévus')
for k in (0, 1, 2):
    for label, sel in (('A', [d for d in drows if d['k'] == k]), ('L', [d for d in drows if d['k'] == k and d['line']]),
                       ('LL', [d for d in drows if d['k'] == k and d['line'] and d['same']])):
        if not sel:
            continue
        b = [d for d in sel if d['bd'] is not None]
        print(f"  k={k} {label:3s} n {len(sel):5d}  réels/prévus {sum(d['real'] for d in sel) / sum(d['pred'] for d in sel):.3f}"
              f"  build/prévus {sum(d['bd'] for d in b) / max(1e-9, sum(d['pred'] for d in b)):.3f}")

if rows_out:
    json.dump({'rows': rows, 'drows': drows}, open(rows_out, 'w'))
