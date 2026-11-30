import pickle, statistics as st
from collections import defaultdict
rows = pickle.load(open('turns.pkl', 'rb'))
RECENT = ['201cbee', 'a627a9e', '91a3a43', '51a215f', '1290bf4', '5b54a62', 'bfae93f', 'eb34554', 'c7da0ca', '2f97ffa']
K = [t for t in rows if t['leek'] == 'Kassbi' and t.get('log') and t['pub'] in RECENT]
by = defaultdict(dict)
for t in K: by[t['fight']][t['turn']] = t
pairs = []
for f, ts in by.items():
    for n, t in ts.items():
        nx = ts.get(n + 1)
        if nx is None: continue
        lg, ln = t['log'], nx['log']
        if lg['chosen'] is None or not lg['beams'] or 'plan found' not in (lg['planning'] or ''): continue
        best = lg['beams'][0]['steps']
        if len(best) < 2: continue
        pairs.append((t, nx, best))
print('paires de tours consécutifs (Kassbi, récents, meilleur enchaînement de profondeur >= 2) :', len(pairs))
# (1) même case : danger prévu pour le tour 2 simulé contre danger de la même case sur la carte réelle du tour suivant
same = []
for t, nx, best in pairs:
    ln = nx['log']
    c2 = best[1]['final']
    seen = {}
    for b in ln['beams']:
        if b['steps']: seen[b['steps'][0]['final']] = b['steps'][0]['danger']
    if ln['chosen'] is not None: seen[ln['chosen']['final']] = ln['chosen']['danger']
    if c2 in seen:
        same.append((best[1]['danger'], seen[c2], t, nx))
print('(1) case du tour 2 simulé retrouvée dans les étapes journalisées du tour suivant :', len(same))
d = [a - p for p, a, _, _ in same]
print('    danger réel − prévu : moy %+.1f, médiane %+.1f, abs moy %.1f ; sous-estimé (réel > prévu+1) %d, exact (±1) %d, surestimé %d' % (
    st.mean(d), st.median(d), st.mean(abs(x) for x in d), sum(1 for x in d if x > 1), sum(1 for x in d if abs(x) <= 1), sum(1 for x in d if x < -1)))
z = [(p, a, t, nx) for p, a, t, nx in same if p == 0]
print('    prévu 0 : %d cas, dont réel > 0 : %d (moyenne du réel dans ces cas : %.0f)' % (len(z), sum(1 for p, a, _, _ in z if a > 0), st.mean([a for p, a, _, _ in z if a > 0] or [0])))
nz = [(p, a, t, nx) for p, a, t, nx in same if p > 0]
print('    prévu > 0 : %d cas ; réel/prévu agrégé %.2f ; réel = 0 : %d' % (len(nz), sum(a for p, a, _, _ in nz) / max(1, sum(p for p, a, _, _ in nz)), sum(1 for p, a, _, _ in nz if a == 0)))
# selon que la carte du tour T était entièrement nulle (ennemi hors de portée) ou non
for name, cond in (('carte du tour T toute à 0', lambda t: t['log']['threat'] and t['log']['threat']['max'] == 0), ('carte du tour T avec danger', lambda t: t['log']['threat'] and t['log']['threat']['max'] > 0)):
    S = [(p, a) for p, a, t, nx in same if cond(t)]
    if S: print('    %-30s n=%3d prévu moy %.1f réel moy %.1f ; réel>prévu+1 : %d' % (name, len(S), st.mean(p for p, a in S), st.mean(a for p, a in S), sum(1 for p, a in S if a > p + 1)))
# (2) relevé de l'auditeur : étape 2 prévue à danger 0 -> danger de la case finale réelle du tour suivant
z2 = [(t, nx, best) for t, nx, best in pairs if best[1]['danger'] == 0 and nx['log']['chosen'] is not None]
bad = [(t, nx, best) for t, nx, best in z2 if nx['log']['chosen']['danger'] > 0]
nozero = [x for x in bad if x[1]['log']['threat'] and x[1]['log']['threat']['min'] > 0]
print('(2) étapes de tour 2 prévues à danger 0 : %d ; tour suivant fini à danger > 0 : %d (%.0f%%), moyenne %.0f ; dont aucune case à danger 0 au tour suivant : %d' % (
    len(z2), len(bad), 100 * len(bad) / max(1, len(z2)), st.mean([x[1]['log']['chosen']['danger'] for x in bad] or [0]), len(nozero)))
# (3) tir prévu au tour 2 contre tir réel
tab = defaultdict(int)
for t, nx, best in pairs:
    tab[(best[0]['dmg'] > 0, best[1]['dmg'] > 0, nx['dealt'] > 0)] += 1
tot = sum(tab.values()); wrong = sum(v for (a, b, c), v in tab.items() if b != c)
print('(3) prévision tir/pas de tir du tour 2 :', {('T1 tir' if a else 'T1 sans', 'T2 prévu tir' if b else 'T2 prévu sans', 'réel tir' if c else 'réel sans'): v for (a, b, c), v in sorted(tab.items())})
print('    fausse %d sur %d (%.0f%%) : prévu sans/réel tir %d, prévu tir/réel sans %d' % (wrong, tot, 100 * wrong / tot, sum(v for (a, b, c), v in tab.items() if not b and c), sum(v for (a, b, c), v in tab.items() if b and not c)))
# dégâts prévus au tour 2 contre réels
pr = [(best[1]['dmg'], nx['dealt']) for t, nx, best in pairs]
print('    dégâts du tour 2 : prévus %.0f, réels %d (rapport %.2f)' % (sum(p for p, a in pr), sum(a for p, a in pr), sum(a for p, a in pr) / max(1, sum(p for p, a in pr))))
# (4) exemples
for p, a, t, nx in sorted(z, key=lambda x: -x[1])[:8]:
    print('    ex. combat %d T%d : case %s prévue danger 0 au tour 2, réelle %.0f au T%d ; carte T : max %.0f ; d0 %s' % (t['fight'], t['turn'], lg if False else '', a, nx['turn'], t['log']['threat']['max'] if t['log']['threat'] else -1, t['d0']))
