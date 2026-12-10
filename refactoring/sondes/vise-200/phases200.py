"""Fiche 200 (hors dépôt) : somme des ops du faisceau par phase (`[Book] ops` : prepare, cand, retreat, support, summon, rest par niveau) d'un
poireau dans deux bancs, sur les tours communs ; tours où la puce est prête (`--chip`, appel `<puce>@` dans l'un des côtés) à part.
python3 -I phases200.py <réf.jsonl>:<côté> <nouveau.jsonl>:<côté> <poireau>"""
import collections, json, re, sys
(pa, sa), (pb, sb) = (a.rsplit(':', 1) for a in sys.argv[1:3])
leek = sys.argv[3]
LINE = re.compile(r'\[Book\] ops: prepare (\d+), beam (\d+).*?levels (.*?), tables')
LEVEL = re.compile(r'(\d):(\d+)n/(\d+)!? \(cand (\d+), retreat (\d+), support (\d+)(?:, summon (\d+))?, rest (\d+)')
def load(path, side):
    out = {}
    for line in open(path):
        u = json.loads(line)
        if u['name'] != leek: continue
        for t in u['sides'][side]['turns']:
            if t['bulb']: continue
            phases = collections.Counter()
            for l in t['search']:
                m = LINE.search(l)
                if not m: continue
                phases['prepare'] += int(m.group(1))
                for lv in LEVEL.finditer(m.group(3)):
                    k = lv.group(1)
                    phases[f'L{k} nodes'] += int(lv.group(2)); phases[f'L{k}'] += int(lv.group(3))
                    for name, g in (('cand', 4), ('retreat', 5), ('support', 6), ('summon', 7), ('rest', 8)):
                        phases[f'L{k} {name}'] += int(lv.group(g) or 0)
            out[(u['fight'], t['round'])] = (t['ops'] or 0, t['cuts'], phases)
    return out
A, B = load(pa, sa), load(pb, sb)
common = sorted(set(A) & set(B))
total = {sa: collections.Counter(), sb: collections.Counter()}
for k in common:
    for side, src in ((sa, A), (sb, B)):
        ops, cuts, phases = src[k]
        total[side]['turn ops'] += ops; total[side]['cut lines'] += cuts; total[side].update(phases)
print(f'{len(common)} tours communs')
for key in sorted(set(total[sa]) | set(total[sb])):
    a, b = total[sa][key], total[sb][key]
    print(f'  {key:14s} {a / len(common):12.0f} {b / len(common):12.0f}  {100 * (b - a) / a if a else 0:+6.1f} %')
