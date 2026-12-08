"""Fiche 186 : somme des profils par fonction (ops inclusives, appels) sur les tours de poireau d'un côté, et structure de la recherche
(niveaux atteints, nœuds et ops par niveau, niveaux sautés). python3 -I profana.py <fichier.jsonl> <côté> [<fichier.jsonl> <côté>]"""
import json, re, sys, collections

def load(path, side):
    prof = collections.defaultdict(lambda: [0, 0])
    total = 0
    turns = 0
    levels = collections.defaultdict(lambda: [0, 0, 0])  # niveau -> [tours, nœuds, ops]
    skipped = collections.Counter()
    depth = collections.Counter()
    for line in open(path):
        u = json.loads(line)
        s = u['sides'].get(side)
        if s is None or 'turns' not in s:
            continue
        for t in s['turns']:
            if t['bulb'] or t['ops'] is None:
                continue
            turns += 1
            total += t['ops']
            for k, v in (t.get('prof') or {}).items():
                prof[k][0] += v[0]
                prof[k][1] += v[1]
            for l in t.get('search') or []:
                m = re.match(r'\[Book\] ops: prepare (\d+), beam (\d+) .*?, levels (.*), tables', l)
                if m and 'first' not in t:
                    t['first'] = 1
                    for lv in re.finditer(r'(\d+):(\d+)n/(\d+)(!?)', m.group(3)):
                        L = int(lv.group(1))
                        levels[L][0] += 1; levels[L][1] += int(lv.group(2)); levels[L][2] += int(lv.group(3))
                m = re.match(r'\[Book\] profile .*?: depth (\d+)', l)
                if m and 'pfirst' not in t:
                    t['pfirst'] = 1
                    depth[int(m.group(1))] += 1
                    sk = re.search(r'skipped level (\d+): ([a-z ]+)', l)
                    if sk:
                        skipped[(int(sk.group(1)), sk.group(2).strip())] += 1
    return prof, total, turns, levels, skipped, depth

args = sys.argv[1:]
sides = [(args[i], args[i + 1]) for i in range(0, len(args), 2)]
data = [load(p, s) for p, s in sides]
for (p, s), (prof, total, turns, levels, skipped, depth) in zip(sides, data):
    print(f'== {s}: tours de poireau {turns}, ops {total / 1e6:.1f} M (moyenne {total / max(turns, 1) / 1e6:.3f} M)')
    for L in sorted(levels):
        n, nodes, ops = levels[L]
        print(f'   niveau {L}: tours {n}, nœuds {nodes}, ops {ops / 1e6:.1f} M ({ops / max(nodes, 1) / 1e6:.3f} M/nœud)')
    print('   profondeur', dict(sorted(depth.items())), 'sauts', dict(skipped.most_common(8)))
names = sorted(set().union(*[d[0].keys() for d in data]), key=lambda k: -max(d[0][k][0] for d in data))
print(f"{'fonction':24s}" + ''.join(f'{s:>22s}' for _, s in sides))
for k in names:
    print(f'{k:24s}' + ''.join(f"{d[0][k][0] / 1e6:10.1f} M {d[0][k][1]:9d}" for d in data) +
          ''.join(f"  {100 * d[0][k][0] / d[1]:5.2f} %" for d in data))
