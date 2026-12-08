"""Fiche 194 : premier tour de poireau où les appels diffèrent entre deux côtés d'un banc, par (combat, poireau). Les tours suivants
portent la mémoire du tour changé (fractions de perte apprises sur l'exposition annoncée, etc.) : seul le premier écart juge l'exactitude.
Classe ce premier écart : forme de la recherche différente ou niveau coupé (le point de coupure suit les ops : écart de budget), ou même forme sans coupure (écart à expliquer).
python3 -I firstdiff.py <banc.jsonl> <A> <B>"""
import json, re, sys
path, A, B = sys.argv[1:4]


def shape(t):
    for l in t['search']:
        m = re.match(r'\[Book\] ops: prepare (\d+), beam (\d+) .*?, levels (.*), tables', l)
        if m:
            return tuple(re.findall(r'(\d+):(\d+)n/\d+(!?)', m.group(3)))
    return None


def skipped(t):
    return tuple(sorted(re.sub(r'\d{3,}', 'N', l) for l in t['search'] if 'skipped' in l or 'SEARCH CUT' in l))


counts = {'budget': 0, 'même forme': 0, 'aucun': 0}
for line in open(path):
    u = json.loads(line)
    a, b = u['sides'].get(A), u['sides'].get(B)
    if not a or not b or 'turns' not in a or 'turns' not in b:
        continue
    ta = [t for t in a['turns'] if not t['bulb']]
    tb = [t for t in b['turns'] if not t['bulb']]
    first = next(((x, y) for x, y in zip(ta, tb) if x['calls'] != y['calls']), None)
    if first is None:
        counts['aucun'] += 1
        continue
    x, y = first
    same = shape(x) == shape(y) and x['cuts'] == y['cuts'] and not any(c == '!' for _, _, c in (shape(x) or ()))
    kind = 'même forme' if same else 'budget'
    counts[kind] += 1
    print(f"{u['fight']} {u['name']} T{x['round']} {kind}: {A} {shape(x)} c{x['cuts']} {','.join(x['calls'])[:50]} | {B} {shape(y)} c{y['cuts']} {','.join(y['calls'])[:50]}")
print(counts)
