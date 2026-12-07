"""Répartition des tours hors de portée : moment (invoqué trop loin), case d'invocation, approche (pas perdus aux tours précédents)."""
import pickle, collections, statistics as st, sys
S = "/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/strat-bulbes"
B = pickle.load(open(f"{S}/dist/summons.pkl", "rb"))
R = {"iced_bulb": 8, "rocky_bulb": 7}
want = sys.argv[1] if len(sys.argv) > 1 else 'classé'
C = collections.defaultdict(collections.Counter)
AGE = collections.defaultdict(collections.Counter)
LOST = collections.defaultdict(list)
for b in B:
    ctx = 'test' if b['test'] else 'classé'
    if ctx != want: continue
    g = (b['ver'], b['model'])
    cell_lost = (b['chosen']['dl'] - min(c['dl'] for c in b['cands'])) if b['chosen'] else 0
    lost = 0
    for age, x in enumerate(b['life']):
        turn, lab, poss, fired, d0, br, d1, MP, used, do0, do1 = x
        if lab == 'a:hors de portée':
            c = C[g]; c['n'] += 1
            deficit = (br if br is not None else 99) - R[b['model']]
            a_ok = deficit <= lost; c_ok = deficit <= cell_lost
            if a_ok and c_ok: k = 'approche ou case'
            elif a_ok: k = 'approche'
            elif c_ok: k = 'case'
            elif deficit <= lost + cell_lost: k = 'approche + case'
            else: k = 'moment'
            c[k] += 1
            AGE[g][(k, min(age, 4))] += 1
            c['deficit_sum'] += deficit
        # pas perdus ce tour (vers le poireau ennemi le plus proche), seulement sans tir possible
        if not poss and d1 is not None and br is not None:
            l = max(0, d1 - br); lost += l
            if lab.startswith('a:hors'): LOST[g].append(l)
for g in sorted(C):
    c = C[g]; n = c['n']
    print(g, 'hors de portée', n, {k: '%d (%.0f%%)' % (c[k], 100 * c[k] / n) for k in ('moment', 'approche', 'case', 'approche ou case', 'approche + case')}, 'déficit moyen %.1f cases' % (c['deficit_sum'] / n))
    print('    par âge (0..4+):', {k: [AGE[g][(k, a)] for a in range(5)] for k in ('moment', 'approche', 'case', 'approche ou case', 'approche + case')})
    L = LOST[g]; print('    pas perdus par tour hors de portée/vue: moyenne %.2f, tours avec perte %d/%d' % (sum(L) / len(L), sum(1 for x in L if x > 0), len(L)))
