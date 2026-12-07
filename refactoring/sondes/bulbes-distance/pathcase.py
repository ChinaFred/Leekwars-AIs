"""Case d'invocation si l'invocateur avait invoqué depuis une case de son chemin du tour (départ compris) : meilleure distance au poireau ennemi (sans danger : majorant)."""
import sys, json, pickle, collections, statistics as st
sys.path.insert(0, "/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/strat-bulbes/tools")
from recon import build, los, range_ok, md, CAT, TPL2CHIP
S = "/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/strat-bulbes"
B = pickle.load(open(f"{S}/dist/summons.pkl", "rb"))
data = {f['fid']: f for f in pickle.load(open(f"{S}/recon.pkl", "rb"))}
want = {(b['fid'], b['bulb']): b for b in B}
res = []
for fid in sorted({b['fid'] for b in B}):
    f = data[fid]; p = f"{f['dir']}/{fid}"
    d = json.load(open(f"{p}/fight.json"))['data']; ents = {l['id']: l for l in d['leeks']}
    cells, bx = build(d['map'])
    cell = {i: l.get('cellPos') for i, l in ents.items()}; alive = {i for i, l in ents.items() if not l.get('summon')}
    tn = 1; actor = None; path = []
    for a in d['actions']:
        if not isinstance(a, list) or not a: continue
        k = a[0]
        if k == 6: tn = a[1]
        elif k == 7: actor = a[1]; path = [cell.get(actor)]
        elif k == 10:
            cell[a[1]] = a[2]
            if a[1] == actor: path += list(a[3])
        elif k == 5: alive.discard(a[1])
        elif k == 12:
            cid = TPL2CHIP.get(a[1]); eff = {e['id'] for e in CAT[str(cid)]['effects']} if cid is not None else set()
            if len(a) > 3 and a[3] and a[3] > 0 and actor is not None and 10 in eff: cell[actor] = a[2]; path.append(a[2])
        elif k == 9 and len(a) > 4 and a[4] and a[4] > 0:
            b = want.get((fid, a[2]))
            if b is not None:
                ch = CAT[str(77 if b['model'] == 'iced_bulb' else 76)]
                occ = {cell[i] for i in alive if cell.get(i) is not None and i != actor}
                el = [cell[i] for i in alive if ents[i]['team'] != f['ourteam'] and not ents[i].get('summon') and cell.get(i) is not None]
                best = {}
                for src in dict.fromkeys(path):
                    o = occ | {src}
                    bd = 99
                    for c, cc in cells.items():
                        if cc['obs'] or c in o: continue
                        if not range_ok(cells, src, c, ch): continue
                        if ch['los'] and not los(cells, bx, src, c, o): continue
                        bd = min(bd, min([md(cells, c, x) for x in el] or [99]))
                    best[src] = bd
                chosen = b['chosen']['dl'] if b['chosen'] else None
                res.append((b['ver'], 'test' if b['test'] else 'classé', b['model'], chosen, min(best.values()), best.get(path[0], 99), len(path)))
            alive.add(a[2]); cell[a[2]] = a[3]
G = collections.defaultdict(list)
for r in res: G[r[:3]].append(r)
for g in sorted(G):
    rs = G[g]
    gain_path = [r[3] - r[4] for r in rs if r[3] is not None]
    gain_start = [r[3] - r[5] for r in rs if r[3] is not None]
    print(g, 'n', len(rs), '| gain si invoqué de la meilleure case du chemin: med', st.median(gain_path), 'moy %.1f' % (sum(gain_path) / len(gain_path)), '>0:', sum(1 for x in gain_path if x > 0),
          '| depuis la case de départ: moy %.1f' % (sum(gain_start) / len(gain_start)), '>0:', sum(1 for x in gain_start if x > 0))
