"""Compare deux profils par fonction sur les mêmes poireaux : python3 -I profcmp.py <a.jsonl> <côté a> <b.jsonl> <côté b>"""
import json, sys
pa, sa, pb, sb = sys.argv[1:5]
B = [json.loads(l) for l in open(pb)]
keys = {(u['fight'], u['leek']) for u in B}
A = [u for u in (json.loads(l) for l in open(pa)) if (u['fight'], u['leek']) in keys]


def agg(units, side):
    P = {}
    tot = 0
    for u in units:
        for t in u['sides'][side]['turns']:
            if t['bulb'] or t['ops'] is None:
                continue
            tot += t['ops']
            for k, v in (t.get('prof') or {}).items():
                e = P.setdefault(k, [0, 0])
                e[0] += v[0]
                e[1] += v[1]
    return P, tot


PA, TA = agg(A, sa)
PB, TB = agg(B, sb)
print(f'{len(B)} poireaux ; total {sa} {TA / 1e6:.1f} M, {sb} {TB / 1e6:.1f} M ({(TB / TA - 1) * 100:+.2f} %)')
for k in sorted(set(PA) | set(PB), key=lambda k: -max(PA.get(k, [0])[0], PB.get(k, [0])[0]))[:45]:
    a = PA.get(k, [0, 0])
    b = PB.get(k, [0, 0])
    print(f'{k:22s} {sa} {a[0] / 1e6:8.2f} M {a[1]:8d}   {sb} {b[0] / 1e6:8.2f} M {b[1]:8d}   écart {(b[0] - a[0]) / 1e6:+7.2f} M ({100 * (b[0] - a[0]) / TA:+.2f} % du total)')
