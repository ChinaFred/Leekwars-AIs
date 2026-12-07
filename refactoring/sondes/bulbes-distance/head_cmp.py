"""Code actuel (runs_head) contre la version jouée (runs), sur les tours fidèles de la version ; puis variantes du code actuel."""
import sys, json, os, collections
src = open('/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/strat-bulbes/dist/walk.py').read().split("recs = []")[0]
exec(src)
def load(d):
    out = {}
    for fn in sorted(os.listdir(d)):
        if not fn.endswith('.jsonl'): continue
        fid = fn[:-6]
        for l in open(f'{d}/{fn}'):
            r = json.loads(l)
            if r.get('bulb'): out[(fid, r['round'], r['entity'])] = r
    return out
V = load(f"{S}/dist/runs"); H = load(f"{S}/dist/runs_head")
nxt = {}
for f in data:
    bulbs = collections.defaultdict(list)
    for t in f['turns']:
        if t['ours'] and t['model'] in ('iced_bulb', 'rocky_bulb'): bulbs[t['id']].append(t)
    for b, ts in bulbs.items():
        ts.sort(key=lambda t: t['start'])
        for i, t in enumerate(ts): nxt[(f['fid'], t['turn'], t['id'])] = (t, ts[i + 1] if i + 1 < len(ts) else None, i)
VARS = ['base', 'kami', 'teme', 'f005', 'teme_f005', 'nocoll', 'noexit', 'noorder', 'noneedy', 'prog2', 'prog3', 'depth1', 'depth2', 'ofnote']
C = collections.defaultdict(collections.Counter)
for k, rv in V.items():
    rh = H.get(k)
    if rh is None or k not in nxt: continue
    f = FIGHT[k[0]]; t, tn, age = nxt[k]
    if int(f['ver']) not in (34, 35): continue
    if key(rv['realChosen']) is None or key(rv['realChosen']) != key(rv['base']['chosen']): continue
    g = (int(f['ver']), t['model']); c = C[g]
    lab, _ = label(t)
    cat = 'hp' if lab == 'a:hors de portée' else 'hv' if lab == 'a:hors de vue' else 'autre'
    vb = parse(rv['base']['chosen'])
    if vb is None: continue
    vbd = dl(f, t, vb['end'])
    vs = can_shoot(f, tn, t['id'], vb['end']) if (tn is not None and cat != 'autre') else None
    c['n'] += 1; c[f'{cat} n'] += 1
    c['v35 dmg'] += vb['dmg']; c['v35 shots'] += vb['dmg'] > 0; c['v35 aid'] += vb['aid']; c['v35 p'] += vb['p']; c['v35 units'] += rv['base']['units']
    if cat != 'autre': c[f'{cat} v35 next'] += vs is True; c[f'{cat} v35 p'] += vb['p']
    for vn in VARS:
        line = rh['base']['chosen'] if vn == 'base' else (rh['v'].get(vn) or {}).get('chosen')
        p = parse(line)
        if p is None: c[f'{vn} missing'] += 1; continue
        units = rh['base']['units'] if vn == 'base' else (rh['v'].get(vn) or {}).get('units', 0)
        c[f'{vn} dmg'] += p['dmg']; c[f'{vn} shots'] += p['dmg'] > 0; c[f'{vn} aid'] += p['aid']; c[f'{vn} p'] += p['p']; c[f'{vn} units'] += units
        c[f'{vn} changed'] += key(line) != key(rv['base']['chosen'])
        if cat == 'autre': continue
        d = dl(f, t, p['end'])
        if d < vbd: c[f'{cat} {vn} closer'] += 1; c[f'{cat} {vn} gain'] += vbd - d
        elif d > vbd: c[f'{cat} {vn} farther'] += 1; c[f'{cat} {vn} gain'] -= d - vbd
        c[f'{cat} {vn} p'] += p['p']
        if tn is not None:
            s = vs if p['end'] == vb['end'] else can_shoot(f, tn, t['id'], p['end'])
            c[f'{cat} {vn} next'] += s is True
for g in sorted(C):
    c = C[g]
    print(f"\n{g} tours fidèles (version) {c['n']} ; hors de portée {c['hp n']} ; hors de vue {c['hv n']}")
    print(f"  version jouée : tirs {c['v35 shots']} dégâts {c['v35 dmg']:.0f} aides {c['v35 aid']} Σp {c['v35 p']:.2f} unités {c['v35 units']} | hors de portée : tir possible au tour suivant {c['hp v35 next']} Σp {c['hp v35 p']:.2f}")
    for vn in VARS:
        print(f"  actuel {vn:9s} changés {c[f'{vn} changed']:3d} tirs {c[f'{vn} shots']:3d} dégâts {c[f'{vn} dmg']:6.0f} aides {c[f'{vn} aid']:3d} Σp {c[f'{vn} p']:6.2f} unités {100*c[f'{vn} units']/max(1,c['v35 units']):4.0f} % "
              f"| hors de portée (vs version) : plus près {c[f'hp {vn} closer']:3d} plus loin {c[f'hp {vn} farther']:3d} gain {c[f'hp {vn} gain']:4d} tir au tour suivant {c[f'hp {vn} next']:3d} Σp {c[f'hp {vn} p']:.2f}")
