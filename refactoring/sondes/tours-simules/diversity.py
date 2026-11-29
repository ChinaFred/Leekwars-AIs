import pickle, statistics as st
from collections import Counter, defaultdict
rows = pickle.load(open('turns.pkl', 'rb'))
RECENT = ['201cbee', 'a627a9e', '91a3a43', '51a215f', '1290bf4', '5b54a62', 'bfae93f', 'eb34554', 'c7da0ca', '2f97ffa']
K = [t for t in rows if t['leek'] == 'Kassbi' and t.get('log') and t['pub'] in RECENT and t['log']['chosen'] is not None and len(t['log']['beams']) >= 2]
print('tours Kassbi récents avec faisceau journalisé :', len(K))
def first_cells(t): return [b['steps'][0]['final'] for b in t['log']['beams'] if b['steps']]
def first_keys(t): return [(b['steps'][0]['shot'], b['steps'][0]['final'], b['steps'][0]['body']) for b in t['log']['beams'] if b['steps']]
for name, S in (('tour 1 du meilleur plan SANS tir', [t for t in K if t['log']['chosen']['dmg'] == 0]), ('tour 1 du meilleur plan AVEC tir', [t for t in K if t['log']['chosen']['dmg'] > 0])):
    c = Counter(len(set(first_cells(t))) for t in S)
    k = Counter(len(set(first_keys(t))) for t in S)
    print('%s : %d tours ; nombre de cases finales distinctes au 1er tour parmi les enchaînements gardés : %s ; premiers tours distincts : %s' % (name, len(S), sorted(c.items()), sorted(k.items())))
# tours sans tir : « lisière » = case retenue à danger 0, la carte contient du danger, ennemi à d <= 14, aucun tir prévu sur l'enchaînement
idle = [t for t in K if t['log']['chosen']['dmg'] == 0]
edge = [t for t in idle if t['log']['chosen']['danger'] == 0 and t['log']['threat'] and t['log']['threat']['max'] > 0]
noshot3 = [t for t in edge if all(s['dmg'] == 0 for s in t['log']['beams'][0]['steps'])]
print('tours sans tir : %d ; case retenue à danger 0 alors que la zone contient du danger : %d ; dont aucun tir prévu sur tout le meilleur enchaînement : %d' % (len(idle), len(edge), len(noshot3)))
print('   distance à l\'ennemi (début) pour ces %d tours :' % len(noshot3), sorted(Counter(t['d0'] for t in noshot3).items()))
one = [t for t in noshot3 if len(set(first_cells(t))) == 1]
print('   dont une seule case finale au 1er tour dans tout le faisceau : %d' % len(one))
# suites : séries consécutives
runs = []
by = defaultdict(list)
for t in noshot3: by[t['fight']].append(t['turn'])
for f, ts in by.items():
    ts.sort(); cur = 1
    for a, b in zip(ts, ts[1:]):
        if b == a + 1: cur += 1
        else: runs.append((cur, f)); cur = 1
    runs.append((cur, f))
print('   séries consécutives (longueur, combat) :', sorted(runs, reverse=True)[:8], '| combats :', len(by))
# approche passive et plans « ne fait rien »
allK = [t for t in rows if t['leek'] == 'Kassbi' and t.get('log') and t['pub'] in RECENT]
print('tours Kassbi récents :', len(allK), '| plan = approche passive :', sum(1 for t in allK if 'passive approach' in (t['log']['planning'] or '')), '| livre « does nothing » :', sum(1 for t in allK if t['log']['nothing']),
      '| plan none :', sum(1 for t in allK if 'plan none' in (t['log']['planning'] or '')))
# tours passifs consécutifs (History passive)
print('   compteur passive de l\'historique :', sorted(Counter(t['log']['hist']['passive'] for t in allK if t['log']['hist']).items()))
# coût : unités de travail et opérations par niveau
import re
lv = defaultdict(list)
for t in K:
    s = t['log']['levels'] or ''
    for m in re.finditer(r"(\d):(\d+)n/(\d+)(!?)", s):
        lv[int(m.group(1))].append((int(m.group(2)), int(m.group(3)), m.group(4) == '!'))
for k in sorted(lv):
    v = lv[k]
    print('   niveau %d : %d tours, nœuds médiane %d, ops médiane %d, ops/nœud médiane %d, coupés %d' % (k, len(v), st.median(n for n, o, c in v), st.median(o for n, o, c in v), st.median(o / n for n, o, c in v if n), sum(1 for n, o, c in v if c)))
tot = [t['log']['ops'] for t in K if t['log']['ops']]
print('   ops du tour / limite : médiane %.2f, p90 %.2f, max %.2f ; tours > 80%% : %d' % (st.median(tot), sorted(tot)[int(.9 * len(tot))], max(tot), sum(1 for x in tot if x > .8)))
d = Counter(t['log']['depth'] for t in K)
print('   profondeur atteinte :', sorted(d.items()))
