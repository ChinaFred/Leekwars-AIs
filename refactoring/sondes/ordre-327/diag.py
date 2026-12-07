"""diag.py <dirA> <tagA> <dirB> <tagB> : tours de bulbe où les lancers sur poireaux ennemis diffèrent."""
import glob, json, os, re, sys
sys.path.insert(0, '/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/f327/tools')
sys.argv, ARGS = sys.argv[:1], sys.argv[1:]
from analyse import uses, objective, chosen  # noqa
W = 18
R = 2 * W - 1


def xy(i):
    i = int(i)
    col = i % R
    line = i // R
    y = line - (col % W)
    x = (i - (W - 1) * y) // W - W + 1
    return x, y


def dist(a, b):
    (ax, ay), (bx, by) = xy(a), xy(b)
    return abs(ax - bx) + abs(ay - by)


da, ta, db, tb = ARGS[:4]
tot = [0, 0]
for fa in sorted(glob.glob(os.path.join(da, f'*-{ta}.json'))):
    unit = os.path.basename(fa)[:-len(ta) - 6]
    fb = os.path.join(db, f'{unit}-{tb}.json')
    if not os.path.exists(fb):
        continue
    a, b = json.load(open(fa)), json.load(open(fb))
    if 'turns' not in a or 'turns' not in b:
        continue
    kb = {(t['start'], t['entity']): t for t in b['turns']}
    for x in a['turns']:
        y = kb.get((x['start'], x['entity']))
        if y is None or not x['bulb']:
            continue
        la = sum(1 for u in uses(x) if u[1] == 'poireau ennemi')
        lb = sum(1 for u in uses(y) if u[1] == 'poireau ennemi')
        tot[0] += la
        tot[1] += lb
        if la == lb:
            continue
        me = next(c for c, e in x['positions'].items() if e['id'] == x['entity'])
        byid = {e['id']: (c, e) for c, e in x['positions'].items()}

        def od(o):
            m = re.search(r'#(\d+)', o or '')
            if not m or int(m.group(1)) not in byid:
                return ''
            c, e = byid[int(m.group(1))]
            return f"[{e['name']} d={dist(me, c)}]"
        oa, ob = objective(x), objective(y)
        print(f"{unit} T{x['round']} #{x['entity']} @{me}: {la}->{lb} | {oa}{od(oa)} {uses(x)} -> {ob}{od(ob)} {uses(y)}")
print('total lancers poireaux', tot)
