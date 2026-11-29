import pickle, statistics as st
from collections import defaultdict, Counter
rows = pickle.load(open('turns.pkl', 'rb'))
RECENT = ['201cbee', 'a627a9e', '91a3a43', '51a215f', '1290bf4', '5b54a62', 'bfae93f', 'eb34554', 'c7da0ca', '2f97ffa']
K = [t for t in rows if t['leek'] == 'Kassbi' and t.get('log') and t['pub'] in RECENT]
by = defaultdict(dict)
for t in K: by[t['fight']][t['turn']] = t
n = Counter(); ex = []
for f, ts in by.items():
    for k, t in ts.items():
        nx = ts.get(k + 1)
        if nx is None or not t['log']['threat'] or not nx['log']['threat'] or not t['log']['beams'] or t['log']['chosen'] is None: continue
        best = t['log']['beams'][0]['steps']
        if len(best) < 2: continue
        zero_now = t['log']['threat']['max'] == 0
        n[('carte T nulle' if zero_now else 'carte T non nulle', 'carte T+1 max>0' if nx['log']['threat']['max'] > 0 else 'carte T+1 nulle')] += 1
        if zero_now and nx['log']['threat']['max'] > 0:
            # ce que le faisceau du tour T prévoyait pour le tour 2 et ce que le tour T+1 a retenu
            ex.append((best[1]['danger'], best[1]['dmg'], nx['log']['chosen']['danger'] if nx['log']['chosen'] else None, nx['log']['threat']['min'], nx['log']['threat']['max'], f, k, t['d0']))
print(dict(n))
print('carte du tour T toute à 0 puis danger au tour T+1 : %d tours' % len(ex))
pred = [e[0] for e in ex]; real = [e[2] for e in ex if e[2] is not None]
print('  danger prévu pour le tour 2 : toujours 0 ? max %.1f ; tour suivant : danger retenu moy %.0f, >0 dans %d cas ; carte T+1 min>0 (aucune case sûre) dans %d cas' % (max(pred), st.mean(real), sum(1 for x in real if x > 0), sum(1 for e in ex if e[3] > 0)))
print('  tir prévu au tour 2 dans %d de ces %d tours ; score du tour 2 surévalué de 0,5 x danger retenu = %.0f points en moyenne (poids 0,6 : %.0f)' % (sum(1 for e in ex if e[1] > 0), len(ex), 0.5 * st.mean(real), 0.3 * st.mean(real)))
for e in sorted(ex, key=lambda e: -(e[2] or 0))[:6]: print('   combat %d T%d d0 %s : tour 2 prévu danger %.0f dmg %.0f ; T+1 retenu danger %.0f (carte min %.0f max %.0f)' % (e[5], e[6], e[7], e[0], e[1], e[2] or 0, e[3], e[4]))
