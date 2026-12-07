"""Contact du bulbe décalé de 2 tours (mesuré) dans la valeur d'invocation : décisions d'invocation du chef changées (code actuel, états réels)."""
import json, os, re, sys, collections, pickle
sys.path.insert(0, "/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/strat-bulbes/tools")
from recon import build, md, CAT, TPL2CHIP
S = "/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/strat-bulbes"
O = f"{S}/dist/runs_moment"; F36 = "/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/fights36"
SUM = re.compile(r'summon:(\w+)@(\d+)')
DMG = re.compile(r' dmg ([\d.]+) ')
def snapshots(fid):
    d = json.load(open(f"{F36}/{fid}/fight.json"))['data']; ents = {l['id']: l for l in d['leeks']}
    cells, _ = build(d['map']); cell = {i: l.get('cellPos') for i, l in ents.items()}; alive = {i for i, l in ents.items() if not l.get('summon')}
    snap = {}; actor = None
    for idx, a in enumerate(d['actions']):
        if not isinstance(a, list) or not a: continue
        k = a[0]
        if k == 7: snap[idx] = (dict(cell), set(alive))
        elif k == 10: cell[a[1]] = a[2]
        elif k == 5: alive.discard(a[1])
        elif k == 9 and len(a) > 4 and a[4] and a[4] > 0: alive.add(a[2]); cell[a[2]] = a[3]
        elif k == 7: actor = a[1]
    team = {i: l['team'] for i, l in ents.items()}; summ = {i: bool(l.get('summon')) for i, l in ents.items()}
    return cells, snap, team, summ, ents
C = collections.Counter(); EX = []
for fn in sorted(os.listdir(O)):
    if not fn.endswith('_d0.jsonl'): continue
    fid = fn[:-9]
    d0 = {r['round']: r for r in map(json.loads, open(f"{O}/{fid}_d0.jsonl"))}
    p2 = f"{O}/{fid}_d2.jsonl"
    if not os.path.exists(p2): continue
    d2 = {r['round']: r for r in map(json.loads, open(p2))}
    cells, snap, team, summ, ents = snapshots(fid)
    me = next(i for i, l in ents.items() if l['name'] == 'GrosPoivreau' and not l.get('summon'))
    ver = '34' if fid.startswith('554878') else '35'
    for rnd, a in d0.items():
        b = d2.get(rnd)
        if b is None: continue
        ca, cb = a['sim']['chosen'] or '', b['sim']['chosen'] or ''
        sa, sb = SUM.search(ca), SUM.search(cb)
        C[(ver, 'tours')] += 1; C[(ver, 'unités d0')] += a['sim']['units']; C[(ver, 'unités d2')] += b['sim']['units']
        if sa: C[(ver, 'invocations d0')] += 1
        if sb: C[(ver, 'invocations d2')] += 1
        if ca == cb: continue
        C[(ver, 'décisions changées')] += 1
        st = snap.get(a['start'])
        def dist(cid):
            if st is None or cid is None: return None
            cl, al = st
            el = [cl[i] for i in al if team[i] != team[me] and not summ[i] and cl.get(i) is not None]
            return min(md(cells, int(cid), x) for x in el) if el else None
        kind = ('invocation retirée' if sa and not sb else 'invocation ajoutée' if sb and not sa else
                'autre bulbe ou autre case' if sa and sb and (sa.group(1), sa.group(2)) != (sb.group(1), sb.group(2)) else 'invocation identique, reste changé' if sa and sb else 'sans invocation, changé')
        C[(ver, kind)] += 1
        da = DMG.search(ca); db = DMG.search(cb)
        C[(ver, 'dégâts d0 (tours changés)')] += float(da.group(1)) if da else 0; C[(ver, 'dégâts d2 (tours changés)')] += float(db.group(1)) if db else 0
        EX.append((fid, rnd, kind, ca[15:140], cb[15:140], dist(sa.group(2)) if sa else None, dist(sb.group(2)) if sb else None))
for k in sorted(C): print(k, round(C[k], 1))
for e in EX: print(e)
