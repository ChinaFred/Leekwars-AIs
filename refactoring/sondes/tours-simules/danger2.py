import pickle, statistics as st, math
from collections import defaultdict
rows = pickle.load(open('turns.pkl', 'rb'))
RECENT = ['201cbee', 'a627a9e', '91a3a43', '51a215f', '1290bf4', '5b54a62', 'bfae93f', 'eb34554', 'c7da0ca', '2f97ffa']
def usable(t, who='Kassbi'):
    lg = t.get('log')
    return (t['leek'] == who and lg and lg['chosen'] is not None and 'plan found' in (lg['planning'] or '') and 'end' in t
            and t['enemy_turns'] > 0 and t['cell1'] == lg['chosen']['final'])
for label, sel in (('RÉCENTS', lambda t: t['pub'] in RECENT), ('ARCHIVE', lambda t: True)):
    R = sorted([t for t in rows if usable(t) and sel(t)], key=lambda t: (t['fight'], t['turn']))
    by = defaultdict(list)
    for t in R:
        if t['log']['chosen']['danger'] > 0: by[t['fight']].append(t)
    # corrélation première / seconde moitié
    xs, ys = [], []
    for f, ts in by.items():
        if len(ts) < 4: continue
        h = len(ts) // 2
        a = sum(t['taken'] for t in ts[:h]) / sum(t['log']['chosen']['danger'] for t in ts[:h])
        b = sum(t['taken'] for t in ts[h:]) / sum(t['log']['chosen']['danger'] for t in ts[h:])
        xs.append(a); ys.append(b)
    def corr(x, y):
        mx, my = st.mean(x), st.mean(y)
        num = sum((a - mx) * (b - my) for a, b in zip(x, y)); den = math.sqrt(sum((a - mx) ** 2 for a in x) * sum((b - my) ** 2 for b in y))
        return num / den if den else float('nan')
    print(label, 'combats >=4 obs :', len(xs), 'corrélation 1re/2de moitié : %.2f' % corr(xs, ys))
    # erreur de prévision des PV perdus : fraction fixe contre fraction apprise par combat (a priori 0,5 de poids w)
    def err(pred):
        e = [(pred(t, hist) , t['taken']) for t, hist in seq]
        mae = st.mean(abs(p - a) for p, a in e); rmse = math.sqrt(st.mean((p - a) ** 2 for p, a in e)); bias = st.mean(p - a for p, a in e)
        return mae, rmse, bias
    seq = []
    for f, ts in by.items():
        hist = []
        for t in ts:
            seq.append((t, list(hist)))
            hist.append((t['log']['chosen']['danger'], t['taken']))
    print('  tours à danger>0 :', len(seq))
    for name, pred in (
        ('majorant 1,0 x danger', lambda t, h: t['log']['chosen']['danger']),
        ('fixe 0,5 x danger', lambda t, h: 0.5 * t['log']['chosen']['danger']),
        ('fixe 0,4 x danger', lambda t, h: 0.4 * t['log']['chosen']['danger']),
        ('fixe 0,3 x danger', lambda t, h: 0.3 * t['log']['chosen']['danger']),
        ('apprise par combat, a priori 0,5 poids 1 obs', lambda t, h: t['log']['chosen']['danger'] * (0.5 * st.mean([d for d, _ in h] or [1]) * 1 + sum(k for _, k in h)) / (st.mean([d for d, _ in h] or [1]) * 1 + sum(d for d, _ in h))),
        ('apprise par combat, a priori 0,5 poids 3 obs', lambda t, h: t['log']['chosen']['danger'] * (0.5 * st.mean([d for d, _ in h] or [1]) * 3 + sum(k for _, k in h)) / (st.mean([d for d, _ in h] or [1]) * 3 + sum(d for d, _ in h))),
        ('dernier tour observé (0,5 sinon)', lambda t, h: t['log']['chosen']['danger'] * (min(1.5, h[-1][1] / h[-1][0]) if h else 0.5)),
    ):
        mae, rmse, bias = err(pred)
        print('   %-48s erreur abs. moy. %6.1f  rmse %6.1f  biais %+6.1f' % (name, mae, rmse, bias))
    # tirs ennemis : persistance (a tiré au tour précédent -> tire à ce tour ?)
    fired = lambda t: t['enemy_weapon'] > 0 or t['enemy_chip_hit'] > 0
    n = {(a, b): 0 for a in (0, 1) for b in (0, 1)}
    for f, ts in by.items():
        for p, c in zip(ts, ts[1:]):
            n[(int(fired(p)), int(fired(c)))] += 1
    print('  persistance « a tiré » (tour précédent -> ce tour) : tiré->tiré %d, tiré->pas %d, pas->tiré %d, pas->pas %d' % (n[(1, 1)], n[(1, 0)], n[(0, 1)], n[(0, 0)]))
    # dépassements du « majorant »
    over = [t for ts in by.values() for t in ts if t['taken'] > 1.0001 * t['log']['chosen']['danger']]
    print('  dépassements du danger : %d tours ; excès moyen %.0f PV (%.0f%% du danger), max %.0f%%' % (len(over), st.mean(t['taken'] - t['log']['chosen']['danger'] for t in over),
        100 * st.mean(t['taken'] / t['log']['chosen']['danger'] - 1 for t in over), 100 * max(t['taken'] / t['log']['chosen']['danger'] - 1 for t in over)))
    leth = [t for ts in by.values() for t in ts if t['log']['chosen']['danger'] >= t['life1']]
    print('  tours joués à danger >= PV : %d ; morts avant mon tour suivant : %d' % (len(leth), sum(1 for t in leth if t['died'])))
    near = [t for ts in by.values() for t in ts if 0.75 * t['life1'] <= t['log']['chosen']['danger'] < t['life1']]
    print('  tours à danger entre 75%% et 100%% des PV : %d ; morts : %d' % (len(near), sum(1 for t in near if t['died'])))
