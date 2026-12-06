import sys
sys.path.insert(0, '/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/gp32')
from why import load_all, analyse, sterms
from collections import defaultdict
TW = [1, 0.6, 0.4]
RANKED = [55449633, 55449841, 55449885, 55449964]
TEST = [55449543, 55449552, 55449631, 55449635, 55449714, 55449746, 55449750, 55449763, 55449775, 55449785]
for name, group in (('classés v32', RANKED), ('tests v32', TEST)):
    acc = defaultdict(float); n = 0
    lifegap = []
    for fid in group:
        T = load_all(f"/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/gp32/dumps/{fid}.jsonl")
        for turn in sorted(T):
            r = analyse(T, turn)
            if r is None or r.get('level') is None: continue
            n += 1
            for tag, ch, sign in (('tir', r['shot_chain'], 1), ('choisi', r['chosen_chain'], -1)):
                for i, s in enumerate(ch['steps']):
                    t = sterms(s)
                    for k in ('att', 'loss', 'death', 'heal', 'kill'):
                        acc[(k, i)] += sign * TW[min(i, 2)] * t[k]
            # life at k1 in both chains
            if len(r['shot_chain']['steps']) > 1 and len(r['chosen_chain']['steps']) > 1:
                lifegap.append((fid, turn, round(r['shot_chain']['steps'][1]['startLife']), round(r['chosen_chain']['steps'][1]['startLife'])))
    print(f"== {name}: {n} tours comparés ; écart tir − choisi par terme et par tour simulé (pondéré)")
    for k in ('att', 'kill', 'heal', 'loss', 'death'):
        print(f"   {k:6} " + "  ".join(f"k{i}: {acc[(k, i)]:+7.0f}" for i in range(3)))
    print("   vie simulée au tour 2 (chaîne qui tire / chaîne choisie):", lifegap)
