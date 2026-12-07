"""Tours hors de portée/vue avec pas perdus : ordre, zones de marche, variantes existantes (runs/)."""
import json, os, re, sys, pickle, collections
sys.path.insert(0, "/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/strat-bulbes/tools")
from classify import label
from parse import key, endcell, dmg
import recon
S = "/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/strat-bulbes"
RUNS = sys.argv[1] if len(sys.argv) > 1 else f"{S}/runs"
data = pickle.load(open(f'{S}/recon.pkl', 'rb'))
FIGHT = {f['fid']: f for f in data}
cellsof = {}
def cells(f):
    if f['fid'] not in cellsof:
        d = json.load(open(f"{f['dir']}/{f['fid']}/fight.json"))['data']['map']; cellsof[f['fid']] = recon.build(d)[0]
    return cellsof[f['fid']]
def dl(f, t, c):
    if c is None: return None
    cs = cells(f); ds = [recon.md(cs, c, v[0]) for i, v in t['enemies0'].items() if not v[1]]
    return min(ds) if ds else None
recs = []
for fn in sorted(os.listdir(RUNS)):
    if not fn.endswith('.jsonl') or fn.startswith('test'): continue
    fid = fn[:-6]; f = FIGHT.get(fid)
    if f is None: continue
    T = {(t['turn'], t['id']): t for t in f['turns'] if t['ours'] and t['model'] in ('iced_bulb', 'rocky_bulb')}
    for l in open(f'{RUNS}/{fn}'):
        r = json.loads(l)
        if not r.get('bulb'): continue
        t = T.get((r['round'], r['entity']))
        if t is None: continue
        r['t'] = t; r['f'] = f; recs.append(r)
C = collections.defaultdict(collections.Counter); EX = []
for r in recs:
    f = r['f']; t = r['t']; lab, _ = label(t)
    if not lab.startswith('a:hors'): continue
    rk = key(r['realChosen']); bk = key(r['base']['chosen'])
    if rk is None or rk != bk: continue
    g = (int(f['ver']), t['model'], lab)
    c = C[g]; c['n'] += 1
    lost = (t['d_leek_end'] - t['best_reach_d']) if t['d_leek_end'] is not None and t['best_reach_d'] is not None else 0
    obj = (r['obj'] or '').split(': ', 1)[-1]
    okind = obj.split(' ')[0].split(':')[0] if obj else 'none'
    if obj.startswith('none'): okind = obj
    c['ordre ' + okind] += 1
    if lost > 0:
        c['perte'] += 1; c['perte ordre ' + okind] += 1; c['pas perdus'] += lost
        b0 = dl(f, t, endcell(r['base']['chosen']))
        for vn, vv in r['v'].items():
            if vn == 'same': continue
            e = endcell(vv['chosen']); d = dl(f, t, e)
            if d is None or b0 is None: continue
            if d < b0: c[f'perte | {vn} plus près'] += 1; c[f'perte | {vn} gain'] += b0 - d
            elif d > b0: c[f'perte | {vn} plus loin'] += 1
        zl = next((x for x in r.get('baseLines', []) if x.startswith('[Book] walk zones')), '')
        EX.append((f['fid'], r['round'], r['entity'], t['model'], lab, lost, obj, zl[18:300], r['base']['chosen'][15:90]))
for g in sorted(C):
    c = C[g]
    print(g, {k: c[k] for k in sorted(c) if not k.startswith('perte |')})
    print('    variantes sur les tours avec perte:', {k[8:]: c[k] for k in sorted(c) if k.startswith('perte |')})
if '-v' in sys.argv:
    for e in EX: print(e)
