"""Répartition des tours hors de portée (distance de MARCHE) : moment, case d'invocation, approche (pas de marche perdus aux tours précédents)."""
import sys, json, pickle, collections
sys.path.insert(0, "/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/strat-bulbes/tools")
sys.path.insert(0, "/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/strat-bulbes/dist")
from recon import build, reach, md
from classify import label
from pathdist import field
S = "/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/strat-bulbes"
B = pickle.load(open(f"{S}/dist/summons.pkl", "rb"))
data = {f['fid']: f for f in pickle.load(open(f"{S}/recon.pkl", "rb"))}
R = {"iced_bulb": 8, "rocky_bulb": 7}
geo = {}
def G(f):
    if f['fid'] not in geo: geo[f['fid']] = build(json.load(open(f"{f['dir']}/{f['fid']}/fight.json"))['data']['map'])
    return geo[f['fid']]
rows = []
for b in B:
    f = data[b['fid']]; cells, bx = G(f)
    ts = sorted([t for t in f['turns'] if t['id'] == b['bulb']], key=lambda t: t['start'])
    # case d'invocation : meilleure case possible en distance de marche au tour 0
    lost = 0; out = []
    for age, t in enumerate(ts):
        srcs = [v[0] for v in t['enemies0'].values() if not v[1]]
        if not srcs: continue
        fd = field(cells, bx, srcs)
        occ = {v[0] for v in t['enemies0'].values()} | {v[0] for i, v in t['allies0'].items() if i != t['id']}
        z = reach(cells, bx, t['cell0'], t['MP'], occ)
        best = min(fd.get(c, 99) for c in z); end = fd.get(t.get('cell1', t['cell0']), 99); start = fd.get(t['cell0'], 99)
        lab, _ = label(t)
        chest = {i for i, v in t['enemies0'].items() if str(v[5]).endswith('_chest')}
        poss = any(s[3] >= 5 and s[1] not in chest for s in t.get('shots', []))
        if age == 0:
            cands = b['cands']
            cbest = min(fd.get(c['cell'], 99) for c in cands) if cands else start
            cell_lost = max(0, start - cbest)
        rows.append({'g': (b['ver'], 'test' if b['test'] else 'classé', b['model']), 'age': age, 'lab': lab, 'start': start, 'best': best, 'end': end,
                     'lost_before': lost, 'cell_lost': cell_lost, 'MP': t['MP'], 'poss': poss, 'fid': b['fid'], 'turn': t['turn'], 'id': t['id']})
        if not poss: lost += max(0, end - best)
pickle.dump(rows, open(f"{S}/dist/split2.pkl", "wb"))
C = collections.defaultdict(collections.Counter); AGE = collections.defaultdict(collections.Counter); L = collections.defaultdict(list)
for r in rows:
    g = r['g']
    if r['lab'].startswith('a:hors'): L[g].append(max(0, r['end'] - r['best']))
    if r['lab'] != 'a:hors de portée': continue
    deficit = r['best'] - R[g[2]]
    a_ok = deficit <= r['lost_before']; c_ok = deficit <= r['cell_lost']
    k = 'approche' if a_ok and not c_ok else 'case' if c_ok and not a_ok else 'approche ou case' if a_ok and c_ok else 'approche + case' if deficit <= r['lost_before'] + r['cell_lost'] else 'moment'
    C[g]['n'] += 1; C[g][k] += 1; C[g]['deficit'] += deficit; AGE[g][(k, min(r['age'], 4))] += 1
for g in sorted(C):
    c = C[g]; n = c['n']
    print(g, 'hors de portée', n, {k: '%d (%.0f%%)' % (c[k], 100 * c[k] / n) for k in ('moment', 'approche', 'case', 'approche ou case', 'approche + case')}, 'déficit de marche moyen %.1f' % (c['deficit'] / n))
    print('    par âge 0..4+ :', {k: [AGE[g][(k, a)] for a in range(5)] for k in ('moment', 'approche')}, '| pas de marche perdus par tour hors de portée/vue : moy %.2f, tours avec perte %d/%d' % (sum(L[g]) / max(1, len(L[g])), sum(1 for x in L[g] if x > 0), len(L[g])))
