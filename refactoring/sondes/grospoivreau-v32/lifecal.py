import sys, json
sys.path.insert(0, '/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/gp32')
from why import load_all
RANKED = [55449633, 55449841, 55449885, 55449964]
TEST = [55449543, 55449552, 55449631, 55449635, 55449714, 55449746, 55449750, 55449763, 55449775, 55449785]
for name, group in (('classés v32', RANKED), ('tests v32', TEST)):
    rows = []
    for fid in group:
        T = load_all(f"{'/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/gp32'}/dumps/{fid}.jsonl")
        turns = sorted(T)
        for i, t in enumerate(turns):
            fin = T[t].get((99, 'final'))
            if not fin or len(fin[0]['steps']) < 2: continue
            s0, s1 = fin[0]['steps'][0], fin[0]['steps'][1]
            if (s0['exposed'] or 0) < 100 or s0.get('won'): continue
            nxt = [u for u in turns if u > t]
            if not nxt: continue
            u = nxt[0]
            fu = T[u].get((99, 'final'))
            if not fu: continue
            actual = fu[0]['steps'][0]['startLife']
            pred = s1['startLife']
            exp_loss = (s0['rate'] if s0.get('rate') is not None else 0.5) * s0['exposed']
            base = s0['startLife'] + (s0.get('restored') or 0)
            rows.append((fid, t, round(base), round(s0['exposed']), round(pred), round(actual), round(base - exp_loss)))
    print(f"== {name}: {len(rows)} tours exposés (≥100) avec tour suivant")
    print("   (combat, tour, PV après mes soins, exposé, PV prévus au tour 2, PV réels au tour suivant, PV prévus avec la perte attendue)")
    for r in rows: print("  ", r)
    if rows:
        import statistics
        err08 = [r[4] - r[5] for r in rows]; errexp = [r[6] - r[5] for r in rows]
        lost_real = sum(r[2] - r[5] for r in rows); exp_sum = sum(r[3] for r in rows)
        print(f"   erreur moyenne PV prévus − réels : 0,8 × exposé {statistics.mean(err08):+.0f} (médiane {statistics.median(err08):+.0f}) ; perte attendue {statistics.mean(errexp):+.0f} (médiane {statistics.median(errexp):+.0f})")
        print(f"   PV réellement perdus / exposé = {lost_real/exp_sum:.2f} ; tours où le réel est sous la prévision 0,8 : {sum(1 for e in err08 if e > 0)}/{len(rows)}")
