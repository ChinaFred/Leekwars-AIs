import json, sys
sys.path.insert(0, '/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/gp32')
from decomp import terms, fmt
TW = [1, 0.6, 0.4]
KEYS = ['att', 'kill', 'loss', 'heal', 'prog', 'summ', 'guard', 'death', 'flee']
def sterms(s):
    t = terms(s)
    flee = s.get('flee') or 0
    t['flee'] = -flee
    t['death'] = t['rest'] + flee
    del t['rest']
    return t
def chain_terms(n):
    agg = {k: 0.0 for k in KEYS}
    acc = 0
    for i, s in enumerate(n['steps']):
        t = sterms(s)
        for k in KEYS: agg[k] += TW[min(i, 2)] * t[k]
        acc += TW[min(i, 2)] * s['score']
    agg['futur'] = n['score'] - acc  # keep worlds, next summon, beyond
    return agg
def k0key(s):
    return (s['cells'], s['combo'], tuple(s.get('supports') or []), (s.get('summon') or {}).get('chip'), s.get('leap'), tuple(s.get('boosts') or []))
def load_all(path):
    T = {}
    for line in open(path):
        d = json.loads(line)
        T.setdefault(d['turn'], {})[(d['level'], d['kind'])] = d['data']
    return T
def analyse(T, turn):
    D = T[turn]
    final = D.get((99, 'final'))
    if not final: return None
    chosen = final[0]
    c0 = chosen['steps'][0]
    sink = D.get((0, 'sink'), [])
    shots = [s for s in sink if (s['damage'] or 0) > (c0['damage'] or 0) + 1]
    best_shot_step = max(shots, key=lambda s: s['score'], default=None)
    levels = sorted(l for (l, k) in D if k == 'next')
    res = dict(turn=turn, chosen=c0, chosen_total=chosen['score'], best_shot_step=best_shot_step, depth=len(levels))
    if best_shot_step is None: return res
    # deepest level containing a chain whose k0 deals more damage than chosen k0
    found = None
    for L in reversed(levels):
        nodes = D[(L, 'next')]
        sh = [n for n in nodes if (n['steps'][0]['damage'] or 0) > (c0['damage'] or 0) + 1]
        ch = [n for n in nodes if k0key(n['steps'][0]) == k0key(c0)]
        if sh and ch:
            found = (L, max(sh, key=lambda n: n['score']), max(ch, key=lambda n: n['score']))
            break
    if found is None:
        res['level'] = None
        return res
    L, sn, cn = found
    ta, tb = chain_terms(cn), chain_terms(sn)
    res.update(level=L, shot_chain=sn, chosen_chain=cn, diff={k: tb[k] - ta[k] for k in ta}, ta=ta, tb=tb)
    return res
def short(s):
    sup = '+'.join(s.get('supports') or [])
    return f"[{s['cells']} {s['combo'] or '-'}{' sup:'+sup if sup else ''}{' summon:'+s['summon']['chip'] if s.get('summon') else ''}{' leap' if s.get('leap') else ''}] dmg {s['damage']:.0f} tp {s['tp']} s {s['score']:.1f}{' L'+format(s['death'],'.2f') if s.get('lethal') else ''}"
if __name__ == '__main__':
    for path in sys.argv[1:]:
        T = load_all(path)
        fid = path.split('/')[-1].split('.')[0]
        for turn in sorted(T):
            r = analyse(T, turn)
            if r is None: continue
            c0 = r['chosen']
            line = f"{fid} T{turn:2} chosen {short(c0)} total {r['chosen_total']:.1f}"
            if r['best_shot_step'] is None:
                print(line + " | aucun tir de plus"); continue
            line += f" | meilleur tir {short(r['best_shot_step'])}"
            if r.get('level') is None:
                print(line + " | (pas de chaîne comparable)"); continue
            d = r['diff']
            top = sorted(((k, v) for k, v in d.items()), key=lambda kv: kv[1])
            print(line + f"\n      niveau {r['level']+1}: chaîne tir {r['shot_chain']['score']:.1f} vs choisie {r['chosen_chain']['score']:.1f} ; écart par terme (tir − choisi): " + ", ".join(f"{k} {v:+.0f}" for k, v in top if abs(v) >= 5))
