import sys, json, io, contextlib
sys.path.insert(0, '/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/gp32')
G = '/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/gp32'
RANKED = [55449841, 55449885]
TEST = [55449543, 55449746, 55449750, 55449763]
def load(v, fid):
    out = {}
    for line in open(f'{G}/vout/{v}/{fid}.jsonl'):
        d = json.loads(line)
        if d['kind'] != 'final' or not d['data']: continue
        rs = tuple(sorted(set(round(s['rate'], 3) for n in d['data'] for s in n['steps'] if s.get('rate') is not None)))
        out[d['turn']] = (d['data'][0]['steps'][0], rs)
    return out
def short(s):
    sup = '+'.join(s.get('supports') or [])
    kind = (s['combo'] or '') + ('+' + sup if sup else '') + ('+' + s['summon']['chip'] if s.get('summon') else '')
    return f"{kind or 'attente'} {s['damage']:.0f}d {s['tp']}PT"
HS = {'cure','vaccine','regeneration','drip','helmet','armor'}
for v in sys.argv[1:]:
    for name, group in (('classés', RANKED), ('tests', TEST)):
        n = ch = 0; dd = 0.0; hs_b = hs_v = 0; first = []
        for fid in group:
            a, b = load('base', fid), load(v, fid)
            for t in sorted(a):
                if t not in b: continue
                if a[t][1] != b[t][1]: break   # learned rate diverged: stop (contaminated)
                n += 1
                sa, sb = a[t][0], b[t][0]
                if short(sa) != short(sb) or sa['cells'] != sb['cells']:
                    if short(sa) != short(sb):
                        ch += 1; dd += (sb['damage'] or 0) - (sa['damage'] or 0); first.append(f"{fid}T{t}:{short(sa)}->{short(sb)}")
                if set(sa.get('supports') or []) & HS and not sa['damage']: hs_b += 1
                if set(sb.get('supports') or []) & HS and not sb['damage']: hs_v += 1
        print(f"{v:16} {name:8} tours propres {n:3} | changés {ch:2} | Δ dégâts planifiés {dd:+6.0f} | soin/boucl sans tir {hs_b}->{hs_v} | {'; '.join(first)}")
