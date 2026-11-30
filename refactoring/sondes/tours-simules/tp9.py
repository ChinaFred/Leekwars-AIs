import pickle, json, re
from collections import Counter
rows = pickle.load(open('turns.pkl', 'rb'))
chips = json.load(open('../objectifs-en-combat/apidata/chips.json'))['chips']
weapons = json.load(open('../objectifs-en-combat/apidata/weapons.json'))['weapons']
cost = {v['name']: v['cost'] for v in chips.values()}
cost.update({v['name']: v['cost'] for v in weapons.values()})
RECENT = ['201cbee', 'a627a9e', '91a3a43', '51a215f', '1290bf4', '5b54a62', 'bfae93f', 'eb34554', 'c7da0ca', '2f97ffa']
K = [t for t in rows if t['leek'] == 'Kassbi' and t.get('log') and t['log']['hist'] and t['pub'] in RECENT]
t1 = [t for t in K if t['turn'] == 1]
print('Kassbi tours 1 (récents) :', len(t1), 'PT disponibles au plan (History) :', Counter(t['log']['hist']['tp_avail'] for t in t1), '| say avant toute action :', Counter(t['says_before_action'] for t in t1), '| PT de fin de tour (action 8) :', Counter(t.get('tp_total') for t in t1))
t2 = [t for t in K if t['turn'] == 2]
print('Kassbi tours 2 : PT disponibles :', Counter(t['log']['hist']['tp_avail'] for t in t2), '| say avant action :', Counter(t['says_before_action'] for t in t2))
later = [t for t in K if t['turn'] >= 2]
print('tours >= 2 : say avant action :', Counter(t['says_before_action'] for t in later))
def tp_of(step):
    items = step['items']
    if items in ('-', ''): return 0
    total = 0
    prev_weapon = None
    for name in items.split('+'):
        name = name.rstrip('*')
        if name not in cost: return None
        total += cost[name]
    return total
# coût des combos du tour 2 simulé dans les faisceaux du tour 1, et PT réellement disponibles au tour 2
n = Counter(); real2 = Counter()
by = {}
for t in K: by[(t['fight'], t['turn'])] = t
for t in t1:
    nx = by.get((t['fight'], 2))
    for b in t['log']['beams']:
        if len(b['steps']) >= 2:
            c = tp_of(b['steps'][1])
            boost = 'motivation' in b['steps'][0]['body']
            n[(boost, c)] += 1
    if nx: real2[(nx['log']['hist']['tp_avail'], nx['log']['hist']['tp_used'])] += 1
print('coût en PT du combo du tour 2 simulé (faisceaux du tour 1) : (motivation au tour 1, coût) ->', sorted(n.items(), key=lambda x: (x[0][0], -(x[0][1] or 0))))
print('tour 2 réel (PT disponibles, PT utilisés) :', sorted(real2.items()))
# même chose pour les faisceaux des tours >= 2 (témoin : PT pleins au moment du plan)
n2 = Counter()
for t in later:
    for b in t['log']['beams']:
        if len(b['steps']) >= 2:
            boost = 'motivation' in b['steps'][0]['body']
            n2[(t['log']['hist']['tp_avail'], boost, tp_of(b['steps'][1]))] += 1
print('témoin tours >= 2 : (PT du tour, motivation ce tour, coût du combo du tour 2 simulé) : max par clé')
agg = {}
for (avail, boost, c), v in n2.items():
    if c is None: continue
    agg.setdefault((avail, boost), Counter())[c] += v
for k in sorted(agg): print('   ', k, sorted(agg[k].items(), reverse=True)[:4])
