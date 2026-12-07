"""Moment et case d'invocation de nos bulbes d'attaque (fight.json) : cases possibles, distance, tir possible au premier tour, vie avant le premier tir possible."""
import sys, json, pickle, collections, re
sys.path.insert(0, "/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/strat-bulbes/tools")
import recon
from recon import build, los, reach, range_ok, md, CAT, TEMPL, TPL2CHIP
from classify import label
S = "/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/strat-bulbes"
data = pickle.load(open(f"{S}/recon.pkl", "rb"))
SUMMON_CHIP = {"iced_bulb": 77, "rocky_bulb": 76}
DMG = {"iced_bulb": [2, 30, 31], "rocky_bulb": [19, 7, 32]}

def shot_from(cells, byxy, start, mp, occ, enemies, model):
    """Tir possible (portée, motif, vue) d'une case atteignable depuis start avec mp PM sur un ennemi (case) ; rend (bool, pas min)."""
    z = reach(cells, byxy, start, mp, occ - {start})
    best = None
    for c, steps in z.items():
        o = (occ - {start}) | {c}
        for cid in DMG[model]:
            ch = CAT[str(cid)]
            for ec in enemies:
                if not range_ok(cells, c, ec, ch): continue
                if ch['los'] and not los(cells, byxy, c, ec, o): continue
                if best is None or steps < best: best = steps
    return best is not None, best

out = []
for f in data:
    if int(f['ver']) not in (33, 34, 35): continue
    p = f"{f['dir']}/{f['fid']}"
    fight = json.load(open(f"{p}/fight.json")); d = fight['data']
    L = json.load(open(f"{p}/logs.json")); meta = json.load(open(f"{p}/meta.json"))
    fv = L.get(str(meta['farmer_id'])) or {}
    ents = {l['id']: l for l in d['leeks']}
    cells, byxy = build(d['map'])
    cell = {i: l.get('cellPos') for i, l in ents.items()}
    alive = {i for i, l in ents.items() if not l.get('summon')}
    ourteam = f['ourteam']
    tn = 1; actor = None; turn_moves = collections.defaultdict(list); pending = None; shot_by = collections.Counter()
    death_turn = {}
    for idx, a in enumerate(d['actions']):
        if not isinstance(a, list) or not a: continue
        k = a[0]
        if k == 6: tn = a[1]
        elif k == 7: actor = a[1]; turn_moves[(tn, actor)].append(('start', cell.get(actor)))
        elif k == 10:
            cell[a[1]] = a[2]; turn_moves[(tn, a[1])].append(('move', a[2]))
        elif k == 5:
            alive.discard(a[1]); death_turn[a[1]] = tn
        elif k == 12:
            cid = TPL2CHIP.get(a[1])
            if cid in (77, 76): pending = (cid, cell.get(actor), idx)
            elif cid is not None and any(e['id'] == 1 for e in CAT[str(cid)]['effects']): shot_by[(tn, actor)] += 1
            eff = {e['id'] for e in CAT[str(cid)]['effects']} if cid is not None else set()
            if len(a) > 3 and a[3] and a[3] > 0 and actor is not None:
                if 10 in eff: cell[actor] = a[2]
                elif 11 in eff:
                    other = [i for i in alive if cell.get(i) == a[2]]
                    if other: cell[other[0]], cell[actor] = cell[actor], a[2]
        elif k == 16: shot_by[(tn, actor)] += 1
        elif k == 9:
            if len(a) > 4 and a[4] is not None and a[4] > 0:
                sid, scell = a[2], a[3]
                e = ents.get(sid)
                if e and e.get('farmer') == meta.get('farmer_id') and e['name'] in SUMMON_CHIP and pending is not None:
                    cid, from_cell, _ = pending
                    ch = CAT[str(cid)]
                    occ = {cell[i] for i in alive if cell.get(i) is not None}
                    enemy_leeks = [cell[i] for i in alive if ents[i]['team'] != ourteam and not ents[i].get('summon') and cell.get(i) is not None]
                    enemy_any = [cell[i] for i in alive if ents[i]['team'] != ourteam and cell.get(i) is not None and not str(ents[i]['name']).endswith('_chest')]
                    cands = []
                    fx = cells[from_cell]
                    for c, cc in cells.items():
                        if cc['obs'] or c in occ: continue
                        if not range_ok(cells, from_cell, c, ch): continue
                        if ch['los'] and not los(cells, byxy, from_cell, c, occ): continue
                        dl = min([md(cells, c, x) for x in enemy_leeks] or [99]); da = min([md(cells, c, x) for x in enemy_any] or [99])
                        ok, steps = shot_from(cells, byxy, c, e['mp'], occ | {c}, enemy_any, e['name'])
                        cands.append({'cell': c, 'dl': dl, 'da': da, 'shoot0': ok})
                    ch_c = next((x for x in cands if x['cell'] == scell), None)
                    d_sum_l = min([md(cells, from_cell, x) for x in enemy_leeks] or [99])
                    # case de début de tour de l'invocateur
                    st = turn_moves[(tn, actor)]
                    start_cell = st[0][1] if st else from_cell
                    d_start_l = min([md(cells, start_cell, x) for x in enemy_leeks] or [99])
                    out.append({'fid': f['fid'], 'ver': int(f['ver']), 'test': f['test'], 'model': e['name'], 'bulb': sid, 'turn': tn,
                                'summoner': actor, 'from': from_cell, 'cell': scell, 'd_sum_l': d_sum_l, 'd_start_l': d_start_l,
                                'chosen': ch_c, 'cands': cands, 'mp': e['mp']})
                pending = None
                alive.add(sid); cell[sid] = scell
    # vie du bulbe : tours de recon
    for b in [x for x in out if x['fid'] == f['fid']]:
        ts = sorted([t for t in f['turns'] if t['id'] == b['bulb']], key=lambda t: t['start'])
        labs = []
        for t in ts:
            lab, best = label(t)
            chest = {i for i, v in t.get('enemies0', {}).items() if str(v[5]).endswith('_chest')}
            poss = any(s[3] >= 5 and s[1] not in chest for s in t.get('shots', []))
            fired = any(c[0] in (2, 30, 31, 19, 7, 32) for c in t['cast'])
            labs.append((t['turn'], lab, poss, fired, t['d_leek'], t['best_reach_d'], t['d_leek_end'], t['MP'], t['mp_used'], t['d_owner0'], t['d_owner1']))
        b['life'] = labs
        b['died'] = death_turn.get(b['bulb'])
        b['fight_turns'] = tn
        b['summoner_shot'] = shot_by.get((b['turn'], b['summoner']), 0)
pickle.dump(out, open(f"{S}/dist/summons.pkl", "wb"))
print(len(out), "invocations")
