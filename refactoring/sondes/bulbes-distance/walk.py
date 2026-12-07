"""Marche du bulbe : variantes rejouées (dist/runs) sur les tours fidèles ; distance au poireau ennemi, tir possible au tour suivant (déduit), mort, coût."""
import json, os, re, sys, pickle, collections
sys.path.insert(0, "/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/strat-bulbes/tools")
from classify import label
from parse import key
import recon
from recon import build, los, reach, range_ok, md, CAT, dmg_estimate
S = "/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/strat-bulbes"
RUNS = f"{S}/dist/runs"
data = pickle.load(open(f'{S}/recon.pkl', 'rb')); FIGHT = {f['fid']: f for f in data}
CH = re.compile(r'\[Book\] chosen: \[(\d+)>(\d+) (.*?) dmg ([\d.]+) heal [\d.]+ danger ([\d.]+) s (-?[\d.]+)(?: lethal ([\d.]+))?')
DMGC = {2, 30, 31, 19, 7, 32}
def parse(line):
    m = CH.search(line or '')
    if not m: return None
    return {'shot': int(m.group(1)), 'end': int(m.group(2)), 'acts': m.group(3), 'dmg': float(m.group(4)), 'danger': float(m.group(5)), 's': float(m.group(6)),
            'p': float(m.group(7)) if m.group(7) else 0.0, 'aid': 'ally ' in m.group(3)}
geo = {}
def G(f):
    if f['fid'] not in geo: geo[f['fid']] = build(json.load(open(f"{f['dir']}/{f['fid']}/fight.json"))['data']['map'])
    return geo[f['fid']]
def dl(f, t, c):
    cs, _ = G(f); ds = [md(cs, c, v[0]) for v in t['enemies0'].values() if not v[1]]
    return min(ds) if ds else None
def can_shoot(f, tn, me, c):
    """Tour suivant tn du même bulbe, parti de la case c : tir >= 5 nets possible (portée, motif, vue, puces prêtes, PT) ?"""
    cs, bx = G(f)
    occ = {v[0] for i, v in tn['enemies0'].items()} | {v[0] for i, v in tn['allies0'].items() if i != me}
    if c in occ: return None
    z = reach(cs, bx, c, tn['MP'], occ)
    for cid in tn['ready']:
        if cid not in DMGC: continue
        ch = CAT[str(cid)]
        for eid, v in tn['enemies0'].items():
            if str(v[5]).endswith('_chest'): continue
            if dmg_estimate(ch, tn['str'], v[3], v[4]) < 5: continue
            for cc in z:
                if not range_ok(cs, cc, v[0], ch): continue
                if ch['los'] and not los(cs, bx, cc, v[0], occ | {cc}): continue
                return True
    return False
recs = []
for fn in sorted(os.listdir(RUNS)):
    if not fn.endswith('.jsonl'): continue
    fid = fn[:-6]; f = FIGHT.get(fid)
    if f is None: continue
    bulbs = collections.defaultdict(list)
    for t in f['turns']:
        if t['ours'] and t['model'] in ('iced_bulb', 'rocky_bulb'): bulbs[t['id']].append(t)
    nxt = {}
    for b, ts in bulbs.items():
        ts.sort(key=lambda t: t['start'])
        for i, t in enumerate(ts): nxt[(t['turn'], t['id'])] = (t, ts[i + 1] if i + 1 < len(ts) else None, i)
    for l in open(f'{RUNS}/{fn}'):
        r = json.loads(l)
        if not r.get('bulb'): continue
        x = nxt.get((r['round'], r['entity']))
        if x is None: continue
        r['t'], r['tn'], r['age'] = x; r['f'] = f; recs.append(r)
VARS = ['kami', 'teme', 'f005', 'teme_f005', 'nocoll', 'noexit', 'noorder', 'noneedy', 'prog2', 'prog3', 'depth1', 'depth2', 'ofnote']
def ctx(f): return 'test' if f['test'] else 'classé'
A = collections.defaultdict(collections.Counter); EX = collections.defaultdict(list)
for r in recs:
    f, t, tn = r['f'], r['t'], r['tn']
    rk = key(r['realChosen']); bk = key(r['base']['chosen'])
    g = (int(f['ver']), ctx(f), t['model'])
    A[g]['tours'] += 1
    if rk is None or rk != bk: continue
    A[g]['fidèles'] += 1
    lab, _ = label(t)
    b = parse(r['base']['chosen'])
    if b is None: continue
    cat = 'hp' if lab == 'a:hors de portée' else ('hv' if lab == 'a:hors de vue' else 'autre')
    c = A[g]
    c[f'{cat} n'] += 1
    c['all units base'] += r['base']['units']
    c['all dmg base'] += b['dmg']; c['all p base'] += b['p']; c['all aid base'] += b['aid']; c['all shots base'] += b['dmg'] > 0
    bd = dl(f, t, b['end'])
    lost = (bd - t['best_reach_d']) if (bd is not None and t['best_reach_d'] is not None) else 0
    if cat != 'autre':
        c[f'{cat} lost'] += lost > 0; c[f'{cat} lost cells'] += max(0, lost)
        bs = can_shoot(f, tn, t['id'], b['end']) if tn is not None else None
        c[f'{cat} next base shot'] += bs is True; c[f'{cat} next known'] += bs is not None
    for vn in VARS:
        vv = r['v'].get(vn) or {}
        p = parse(vv.get('chosen'))
        if p is None: c[f'{vn} missing'] += 1; continue
        c[f'all units {vn}'] += vv.get('units', 0)
        c[f'all dmg {vn}'] += p['dmg']; c[f'all p {vn}'] += p['p']; c[f'all aid {vn}'] += p['aid']; c[f'all shots {vn}'] += p['dmg'] > 0
        c[f'all changed {vn}'] += key(vv.get('chosen')) != bk
        if cat == 'autre': continue
        vd = dl(f, t, p['end'])
        if vd is None or bd is None: continue
        if vd < bd: c[f'{cat} closer {vn}'] += 1; c[f'{cat} gain {vn}'] += bd - vd
        elif vd > bd: c[f'{cat} farther {vn}'] += 1; c[f'{cat} gain {vn}'] -= vd - bd
        c[f'{cat} p {vn}'] += p['p']; c[f'{cat} p base'] += b['p'] if vn == 'kami' else 0
        if lost > 0 and vd < bd: c[f'{cat} lostfix {vn}'] += 1
        if tn is not None:
            vs = can_shoot(f, tn, t['id'], p['end']) if p['end'] != b['end'] else bs
            if vs is True and bs is False: c[f'{cat} newshot {vn}'] += 1
            if vs is False and bs is True: c[f'{cat} lostshot {vn}'] += 1
        if lost > 0 and vn in ('kami', 'nocoll', 'noexit', 'noorder', 'noneedy', 'depth1', 'f005', 'prog3') and vd < bd:
            EX[(g, vn)].append((f['fid'], r['round'], r['entity'], r['age'], lost, bd, vd, (r['obj'] or '')[10:60], r['base']['chosen'][15:95], vv['chosen'][15:95]))
pickle.dump(recs and None, open(f"{S}/dist/walk.done", "wb"))
for g in sorted(A):
    c = A[g]
    print(f"\n{g} tours {c['tours']} fidèles {c['fidèles']}")
    for cat in ('hp', 'hv'):
        n = c[f'{cat} n']
        if not n: continue
        print(f"  {'hors de portée' if cat == 'hp' else 'hors de vue'}: {n} tours, pas perdus dans {c[f'{cat} lost']} ({c[f'{cat} lost cells']} cases) ; tir possible au tour suivant (base) {c[f'{cat} next base shot']}/{c[f'{cat} next known']} ; Σp base {c[f'{cat} p base']:.2f}")
        for vn in VARS:
            print(f"     {vn:10s} plus près {c[f'{cat} closer {vn}']:3d} plus loin {c[f'{cat} farther {vn}']:3d} gain net {c[f'{cat} gain {vn}']:4d} cases | corrige perte {c[f'{cat} lostfix {vn}']:3d} | tirs gagnés au tour suivant {c[f'{cat} newshot {vn}']:3d} perdus {c[f'{cat} lostshot {vn}']:3d} | Σp {c[f'{cat} p {vn}']:.2f}")
    print(f"  tous tours fidèles : tirs {c['all shots base']} dégâts {c['all dmg base']:.0f} aides {c['all aid base']} Σp {c['all p base']:.2f} unités {c['all units base']}")
    for vn in VARS:
        u = c[f'all units {vn}'] / max(1, c['all units base'])
        print(f"     {vn:10s} changés {c[f'all changed {vn}']:3d} tirs {c[f'all shots {vn}']:3d} dégâts {c[f'all dmg {vn}']:6.0f} aides {c[f'all aid {vn}']:3d} Σp {c[f'all p {vn}']:6.2f} unités {100*u:4.0f} %")
if '-v' in sys.argv:
    for k in sorted(EX):
        print('\n==', k)
        for e in EX[k][:8]: print('  ', e)
