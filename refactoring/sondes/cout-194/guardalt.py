"""Fiche 194 : règles de la garde par parent rejouées hors ligne sur un rejeu à crochets sans garde (diag194.py mode n, run194g.mjs) :
pour chaque parent i >= 2 d'un niveau k >= 1, la règle prédit son coût à partir des parents déjà développés (coûts, tailles z : cases,
variantes, ennemis vivants lus par expandBasis) ; « passe » si le reste couvre la prédiction. Issue : complet (coût réel) ou coupé.
Règles : max (covers actuel : plus grande des prédictions), moy (moyenne en log des prédictions), der (prédiction du dernier développé).
Contrôle : max recalculé contre l'estimation notée par covers (événement e). python3 -I guardalt.py <sortie.jsonl> [côté=N] [--leek X] [--team|--solo]"""
import json, math, sys, collections
args = sys.argv[1:]
leek = args[args.index('--leek') + 1] if '--leek' in args else None
team = True if '--team' in args else False if '--solo' in args else None
pos = [a for i, a in enumerate(args) if not a.startswith('--') and (i == 0 or args[i - 1] != '--leek')]
path = pos[0]
side = pos[1] if len(pos) > 1 else 'N'
C = {'cells': 0.445, 'variants': 0.532, 'alive': 1.065, 'first': 0.345}


def scale(z):
    return C['cells'] * math.log(max(1, z[0])) + C['variants'] * math.log(max(1, z[1])) + C['alive'] * math.log(max(1, z[2]))


rules = ('max', 'moy', 'der')
stats = {r: collections.Counter() for r in rules}
byver = {r: collections.defaultdict(collections.Counter) for r in rules}
check = []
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
        level = None
        cur = None
        for e in t['g189']:
            if e[0] == 'p':
                if e[1] < 1:
                    cur = None
                    continue
                if level is None or level['k'] != e[1] or e[2] == 0:
                    level = {'k': e[1], 'grown': [], 'dearest': 0}
                cur = {'i': e[2], 'rest': e[4], 'est': None}
            elif e[0] == 'e' and cur is not None:
                cur['est'] = e[2]
            elif e[0] in ('q', 'c') and cur is not None and level is not None and e[1] == level['k']:
                z = e[6] if e[0] == 'q' else e[5]
                real = e[3] if e[0] == 'q' else None
                if cur['i'] >= 1 and z is not None and level['grown']:
                    sc = scale(z)
                    preds = [c * math.exp(sc - sj - (C['first'] if j == 0 else 0)) for j, (c, sj) in enumerate(level['grown'])]
                    est = {'max': max(preds), 'moy': math.exp(sum(math.log(p) for p in preds) / len(preds)), 'der': preds[-1]}
                    if cur['est'] is not None:
                        check.append(est['max'] / cur['est'])
                    fits = real is not None
                    for r in rules:
                        go = cur['rest'] >= level['dearest'] or cur['rest'] >= est[r]
                        key = ('passe' if go else 'arrêt') + (' juste' if go == fits else ' à tort')
                        stats[r][key] += 1
                        byver[r][u['version']][key] += 1
                        if go and fits:
                            stats[r]['ops utiles'] += real
                if real is not None and z is not None:
                    level['grown'].append((real, scale(z)))
                    level['dearest'] = max(level['dearest'], real)
                if e[0] == 'c':
                    level = None
                cur = None
if check:
    check.sort()
    print(f'contrôle max recalculé / estimation de covers : médiane {check[len(check) // 2]:.3f} p10 {check[len(check) // 10]:.3f} p90 {check[9 * len(check) // 10]:.3f} (n {len(check)})')
for r in rules:
    c = stats[r]
    print(f"{r}: passe juste {c['passe juste']}, passe à tort (coupé) {c['passe à tort']}, arrêt juste {c['arrêt juste']}, arrêt à tort (tenait) {c['arrêt à tort']}")
    for v in sorted(byver[r]):
        b = byver[r][v]
        print(f"    v{v}: passe juste {b['passe juste']}, passe à tort {b['passe à tort']}, arrêt juste {b['arrêt juste']}, arrêt à tort {b['arrêt à tort']}")
