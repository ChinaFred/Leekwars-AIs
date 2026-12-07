"""objflip.py <cmpdir...> : changements de sorte d'objectif entre A et B (tours de bulbe), et tours aux actions changées par sorte."""
import collections, glob, json, os, re, sys
sys.path.insert(0, '/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/f327/tools')
ARGS = sys.argv[1:]
sys.argv = sys.argv[:1]
from analyse import objective  # noqa


def kind(o):
    if o is None:
        return 'aucun'
    if o.startswith('none'):
        return o
    m = re.match(r'(\w+)', o)
    return m.group(1)


flips = collections.Counter()
acted = collections.Counter()
for folder in ARGS:
    for fa in sorted(glob.glob(os.path.join(folder, '*-A.json'))):
        a, b = json.load(open(fa)), json.load(open(fa[:-6] + 'B.json'))
        if 'turns' not in a or 'turns' not in b:
            continue
        kb = {(t['start'], t['entity']): t for t in b['turns']}
        for x in a['turns']:
            y = kb.get((x['start'], x['entity']))
            if y is None or not x['bulb']:
                continue
            oa, ob = objective(x), objective(y)
            if oa == ob:
                continue
            same_target = oa is not None and ob is not None and re.sub(r' value .*', '', oa) == re.sub(r' value .*', '', ob)
            key = f"{kind(oa)} -> {kind(ob)}{' (même cible)' if same_target else ''}"
            flips[key] += 1
            if x['calls'] != y['calls']:
                acted[key] += 1
for key, n in flips.most_common():
    print(f'{n:5d} {key} ; actions changées {acted[key]}')

from analyse import uses, chosen  # noqa
eff = collections.defaultdict(collections.Counter)
dmg = collections.defaultdict(float)
for folder in ARGS:
    for fa in sorted(glob.glob(os.path.join(folder, '*-A.json'))):
        a, b = json.load(open(fa)), json.load(open(fa[:-6] + 'B.json'))
        if 'turns' not in a or 'turns' not in b:
            continue
        kb = {(t['start'], t['entity']): t for t in b['turns']}
        for x in a['turns']:
            y = kb.get((x['start'], x['entity']))
            if y is None or not x['bulb'] or x['calls'] == y['calls']:
                continue
            key = f"{kind(objective(x))} -> {kind(objective(y))}"
            for t, sign in ((x, -1), (y, 1)):
                for _, k, _ in uses(t):
                    eff[key][k] += sign
            dmg[key] += chosen(y)[1] - chosen(x)[1]
print()
for key in eff:
    print(key, dict(eff[key]), 'dégâts prévus %+.1f' % dmg[key])
