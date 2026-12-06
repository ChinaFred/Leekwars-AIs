import sys, json
sys.path.insert(0, '/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/gp32')
from why import load_all, analyse
from collections import Counter, defaultdict
RANKED = [55449633, 55449841, 55449885, 55449964]
TEST = [55449543, 55449552, 55449631, 55449635, 55449714, 55449746, 55449750, 55449763, 55449775, 55449785]
HEAL = {'cure', 'vaccine', 'regeneration', 'drip', 'antidote'}
SHIELD = {'helmet', 'armor', 'loam'}
for name, group in (('classés v32', RANKED), ('tests v32', TEST)):
    cnt = Counter(); sums = defaultdict(float); rows = []
    tot = 0; noalt = 0; alt = 0; nochain = 0
    cat = Counter()
    for fid in group:
        T = load_all(f"{dumps}/{fid}.jsonl" if False else f"/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/gp32/dumps/{fid}.jsonl")
        for turn in sorted(T):
            r = analyse(T, turn)
            if r is None: continue
            tot += 1
            c0 = r['chosen']
            sup = set(c0.get('supports') or [])
            kind = 'tir' if (c0['damage'] or 0) > 0 else ('soin/bouclier' if sup & (HEAL | SHIELD) else ('invocation' if c0.get('summon') else ('attente' if (c0['tp'] or 0) == 0 else 'autre')))
            if r['best_shot_step'] is None: noalt += 1; cat[(kind, 'pas de tir plus fort possible')] += 1; continue
            if r.get('level') is None:
                nochain += 1
                bs = r['best_shot_step']
                cat[(kind, 'tir plus fort mortel au tour joué' if bs.get('lethal') else 'tir plus fort sans chaîne comparable')] += 1
                continue
            alt += 1
            d = r['diff']
            neg = {k: v for k, v in d.items() if k != 'att' and v < 0}
            top = min(neg, key=lambda k: neg[k]) if neg else 'att'
            cat[(kind, 'chaîne: ' + top)] += 1
            for k, v in d.items(): sums[k] += v
            rows.append((fid, turn, kind, top, round(d.get(top, 0))))
    print(f"== {name}: {tot} tours")
    for (kind, why), n in sorted(cat.items(), key=lambda x: (x[0][0], -x[1])): print(f"   {kind:14} {why:42} {n}")
    print("   somme des écarts (tir − choisi) sur les chaînes comparées:", {k: round(v) for k, v in sums.items()})
