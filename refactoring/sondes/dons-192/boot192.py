"""Fiche 192 : intervalles à 95 % (combats rééchantillonnés, 2000 tirages) de la constante et de c + a·part, et constante hors de chaque
version, sur les poireaux presque morts au bord de l'horizon. python3 -I boot192.py pairs3.jsonl <séries> [--kind leek] [--maxlh 150] [--cap N]"""
import json, sys, collections
import numpy as np
H = 3
args = sys.argv[1:]
opt = lambda n, d: args[args.index(n) + 1] if n in args else d
SER = args[1].split('+'); KIND = opt('--kind', 'leek'); MAXLH = float(opt('--maxlh', '150')); CAP = int(opt('--cap', '0'))
def kind(p):
    if p['esummon']: return 'summon'
    return 'last' if p['n_leeks_h'] == 1 else 'leek'
rows = []
for l in open(args[0]):
    p = json.loads(l)
    if p['killed_now'] or p['life_h'] is None or kind(p) != KIND or p['life_h'] >= MAXLH: continue
    hi = None if CAP == 0 else H + CAP
    rows.append((p['fight'], p['v'], p['self'] + p['mates'] + p['bulbs'], sum(sum(p[s][H:hi]) for s in SER)))
byf = collections.defaultdict(list)
for r in rows: byf[r[0]].append(r)
fights = list(byf)
rng = np.random.default_rng(192)
cs, cc, aa = [], [], []
for _ in range(2000):
    pick = [r for f in rng.choice(fights, len(fights)) for r in byf[f]]
    y = np.array([r[3] for r in pick]); x = np.array([r[2] for r in pick])
    cs.append(y.mean())
    b = np.linalg.lstsq(np.c_[np.ones(len(x)), x], y, rcond=None)[0]; cc.append(b[0]); aa.append(b[1])
q = lambda v: f'[{np.percentile(v, 2.5):.0f} ; {np.percentile(v, 97.5):.3g}]'
y = np.array([r[3] for r in rows])
print(f'{"+".join(SER)} {KIND} PVh<{MAXLH:g} cap {CAP}: n {len(rows)}, combats {len(fights)} ; moyenne {y.mean():.1f} {q(cs)} ; médiane {np.median(y):.1f} ; '
      f'moyenne tronquée 5 % {np.mean(np.sort(y)[int(.05*len(y)):int(.95*len(y))]):.1f} ; c {q(cc)} a [{np.percentile(aa, 2.5):.3f} ; {np.percentile(aa, 97.5):.3f}]')
vs = sorted({r[1] for r in rows})
print('  constante hors de chaque version :', ', '.join(f'v{v} {np.mean([r[3] for r in rows if r[1] != v]):.0f}' for v in vs),
      '; moyenne dans chaque version :', ', '.join(f'v{v} {np.mean([r[3] for r in rows if r[1] == v]):.0f} ({sum(1 for r in rows if r[1] == v)})' for v in vs))
