"""Moment de l'invocation : l'invocateur pouvait-il tirer ce tour (journal), tire-t-il aux tours suivants, de combien une invocation un tour plus tard aurait été plus proche."""
import sys, json, pickle, collections, re, statistics as st
sys.path.insert(0, "/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/strat-bulbes/tools")
from recon import build, md, CAT, TPL2CHIP
S = "/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/strat-bulbes"
B = pickle.load(open(f"{S}/dist/summons.pkl", "rb"))
data = {f['fid']: f for f in pickle.load(open(f"{S}/recon.pkl", "rb"))}
byfight = collections.defaultdict(list)
for b in B: byfight[b['fid']].append(b)
rows = []
for fid, bs in byfight.items():
    f = data[fid]; p = f"{f['dir']}/{fid}"
    fight = json.load(open(f"{p}/fight.json")); d = fight['data']; meta = json.load(open(f"{p}/meta.json"))
    L = json.load(open(f"{p}/logs.json")); fv = L.get(str(meta['farmer_id'])) or {}
    ents = {l['id']: l for l in d['leeks']}; cells, byxy = build(d['map'])
    cell = {i: l.get('cellPos') for i, l in ents.items()}; alive = {i for i, l in ents.items() if not l.get('summon')}
    tn = 1; actor = None; ends = {}; shots = collections.Counter(); enemies_at_end = {}; span = {}
    for idx, a in enumerate(d['actions']):
        if not isinstance(a, list) or not a: continue
        k = a[0]
        if k == 6: tn = a[1]
        elif k == 7: actor = a[1]; span[(tn, actor)] = [idx, idx]
        elif k == 10: cell[a[1]] = a[2]
        elif k == 5: alive.discard(a[1])
        elif k == 9 and len(a) > 4 and a[4] and a[4] > 0: alive.add(a[2]); cell[a[2]] = a[3]
        elif k == 12:
            cid = TPL2CHIP.get(a[1]); eff = {e['id'] for e in CAT[str(cid)]['effects']} if cid is not None else set()
            if 1 in eff: shots[(tn, actor)] += 1
            if len(a) > 3 and a[3] and a[3] > 0 and actor is not None:
                if 10 in eff: cell[actor] = a[2]
                elif 11 in eff:
                    o = [i for i in alive if cell.get(i) == a[2]]
                    if o: cell[o[0]], cell[actor] = cell[actor], a[2]
        elif k == 16: shots[(tn, actor)] += 1
        elif k == 8:
            ends[(tn, actor)] = cell.get(actor)
            if (tn, actor) in span: span[(tn, actor)][1] = idx
            enemies_at_end[(tn, actor)] = [cell[i] for i in alive if ents[i]['team'] != f['ourteam'] and not ents[i].get('summon') and cell.get(i) is not None]
    # journal de l'invocateur par tour
    def lines_of(turn):
        out = []
        a0, a1 = span.get((turn, bs[0]['summoner']), (0, -1))
        for key in range(a0, a1 + 1):
            for e in fv.get(str(key), []):
                if isinstance(e, list) and len(e) > 2: out.append(str(e[2]))
        return out
    for b in bs:
        ls = lines_of(b['turn'])
        unch = next((l for l in ls if l.startswith('[Book] unchosen with more damage')), None)
        chosen = next((l for l in reversed(ls) if l.startswith('[Book] chosen')), None)
        # premier tour suivant où l'invocateur tire
        nxt = None
        for t in range(b['turn'] + 1, b['turn'] + 8):
            if shots.get((t, b['summoner'])): nxt = t - b['turn']; break
        # case de fin de l'invocateur au tour suivant : distance au poireau ennemi le plus proche (ennemis à cette fin de tour)
        e1 = ends.get((b['turn'] + 1, b['summoner'])); en1 = enemies_at_end.get((b['turn'] + 1, b['summoner'])) or []
        e0 = ends.get((b['turn'], b['summoner'])); en0 = enemies_at_end.get((b['turn'], b['summoner'])) or []
        d1 = min([md(cells, e1, x) for x in en1] or [None], key=lambda x: 99 if x is None else x) if e1 is not None else None
        d0 = min([md(cells, e0, x) for x in en0] or [None], key=lambda x: 99 if x is None else x) if e0 is not None else None
        rows.append({**{k: b[k] for k in ('fid', 'ver', 'test', 'model', 'bulb', 'turn')}, 'unch': unch, 'chosen': chosen, 'next_shot': nxt, 'd_end0': d0, 'd_end1': d1,
                     'first_poss': next((i for i, x in enumerate(b['life']) if x[2]), None), 'n_life': len(b['life']), 'died': b['died']})
pickle.dump(rows, open(f"{S}/dist/moment.pkl", "wb"))
G = collections.defaultdict(list)
for r in rows: G[(r['ver'], 'test' if r['test'] else 'classé', r['model'])].append(r)
for g in sorted(G):
    rs = G[g]
    none = sum(1 for r in rs if r['unch'] and r['unch'].endswith('none'))
    other = sum(1 for r in rs if r['unch'] and not r['unch'].endswith('none'))
    nolog = sum(1 for r in rs if r['unch'] is None)
    ns = collections.Counter(r['next_shot'] for r in rs)
    gain = [r['d_end0'] - r['d_end1'] for r in rs if r['d_end0'] is not None and r['d_end1'] is not None]
    print(g, 'n', len(rs), '| tir plus fort possible au tour d\'invocation: non', none, 'oui', other, 'sans journal', nolog,
          '| 1er tir de l\'invocateur après (tours):', dict(sorted(ns.items(), key=lambda x: 99 if x[0] is None else x[0])),
          '| invocateur plus près d\'un poireau au tour suivant: med %.1f cases (n %d)' % (st.median(gain) if gain else float('nan'), len(gain)))
    if '-v' in sys.argv:
        for r in rs:
            if r['unch'] and not r['unch'].endswith('none'): print('   ', r['fid'], 'T', r['turn'], r['unch'][:200])
