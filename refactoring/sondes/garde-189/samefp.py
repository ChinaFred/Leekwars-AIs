"""Fiche 189 : tours de poireau sans ligne de coupure dans les deux côtés dont les ops ou le choix diffèrent.
python3 -I samefp.py <a.jsonl> <côté a> <b.jsonl> <côté b> [exemples]"""
import json, sys
pa, sa, pb, sb = sys.argv[1:5]
show = int(sys.argv[5]) if len(sys.argv) > 5 else 10


def load(path, side):
    d = {}
    for line in open(path):
        u = json.loads(line)
        s = u['sides'].get(side)
        if s is None or 'turns' not in s:
            continue
        for i, t in enumerate(s['turns']):
            d[(u['fight'], u['leek'], i)] = t
    return d


a, b = load(pa, sa), load(pb, sb)
same = diff_ops = diff_choice = 0
examples = []
for k in sorted(set(a) & set(b)):
    ta, tb = a[k], b[k]
    if ta['bulb'] or ta['ops'] is None or tb['ops'] is None:
        continue
    cut = lambda t: any('CUT' in l or 'COUPURE' in l for l in t.get('search') or [])
    if cut(ta) or cut(tb):
        continue
    same += 1
    if ta['ops'] != tb['ops']:
        diff_ops += 1
        if len(examples) < show:
            examples.append((k, ta['ops'], tb['ops'], ta['chosen'] == tb['chosen']))
    if ta['chosen'] != tb['chosen']:
        diff_choice += 1
print(f'tours sans coupure des deux côtés {same}, ops différentes {diff_ops}, choix différents {diff_choice}')
for e in examples:
    print('  ', e)
