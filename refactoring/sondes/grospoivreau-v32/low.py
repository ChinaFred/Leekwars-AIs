import sys, json
sys.path.insert(0, '/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/gp32')
from why import load_all, analyse, short
RANKED = [55449633, 55449841, 55449885, 55449964]
TEST = [55449543, 55449552, 55449631, 55449635, 55449714, 55449746, 55449750, 55449763, 55449775, 55449785]
def fl(fid):
    f = json.load(open(f"/home/user/Leekwars-AIs/LWGarden/Data/hq-fights/{fid}/fight.json"))['data']
    gp = [l for l in f['leeks'] if l['name'] == 'GrosPoivreau'][0]
    e=[l for l in f['leeks'] if l['team'] != gp['team'] and not l['summon']][0]
    return e['life'], e['id']
for name, group in (('classés v32', RANKED), ('tests v32', TEST)):
    print('==', name)
    for fid in group:
        T = load_all(f"/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/gp32/dumps/{fid}.jsonl")
        mx, fidd = fl(fid)
        for turn in sorted(T):
            r = analyse(T, turn)
            if r is None: continue
            c0 = r['chosen']
            el = [e for e in (c0.get('enemyLife') or []) if e[1] > 0 and e[0] == fidd]
            if not el or min(e[1] for e in el) > 0.4 * mx: continue
            foe = min(e[1] for e in el)
            bs = r['best_shot_step']
            # best damage achievable at k0 among all candidates
            sink = T[turn].get((0, 'sink'), [])
            maxd = max((s['damage'] or 0) for s in sink) if sink else 0
            killable = any(s.get('kills') for s in sink)
            d = r.get('diff')
            why = '' if d is None else ', '.join(f"{k} {v:+.0f}" for k, v in sorted(d.items(), key=lambda kv: kv[1])[:3])
            print(f"{fid} T{turn:2} foe {foe:.0f}/{mx} life {c0['startLife']:.0f} chosen {short(c0)} | dégâts max au tour {maxd:.0f}, tue au tour: {killable} | meilleur tir {short(bs) if bs else '-'} | {why}")
