"""Fiche 189 : affiche les parents de niveaux (k >= 1) d'une sortie de banc avec crochets 189 : coût, reste, traits.
python3 -I levels.py <sortie.jsonl> <côté> [nombre] [filtre: over|cut|all]"""
import json, sys
path, side = sys.argv[1], sys.argv[2]
count = int(sys.argv[3]) if len(sys.argv) > 3 else 20
mode = sys.argv[4] if len(sys.argv) > 4 else 'over'


def levels(ev):
    out = []
    cur = None
    for e in ev:
        if e[0] == 'p':
            if cur is None or cur[0] != e[1] or e[2] == 0:
                cur = (e[1], [])
                out.append(cur)
            cur[1].append({'pre': e, 'post': None, 'cut': None})
        elif e[0] == 'q':
            cur[1][-1]['post'] = e
        elif e[0] == 'c':
            if cur is not None and cur[0] == e[1] and cur[1] and cur[1][-1]['post'] is None:
                cur[1][-1]['cut'] = e
    return out


shown = 0
for line in open(path):
    u = json.loads(line)
    s = u['sides'].get(side)
    if s is None or 'turns' not in s:
        continue
    for t in s['turns']:
        if t['bulb'] or not t.get('g189'):
            continue
        for k, parents in levels(t['g189']):
            if len(parents[0]['pre']) < 7:
                continue
            costs = [p['post'][3] for p in parents if p['post'] is not None]
            over = any(costs[i] > max(costs[:i]) for i in range(1, len(costs)))
            cut = any(p['cut'] is not None for p in parents)
            if (mode == 'over' and not over) or (mode == 'cut' and not cut):
                continue
            print(f"{u['fight']} T{t['round']} {u['name']} niveau {k + 1}")
            for i, p in enumerate(parents):
                pre, post, c = p['pre'], p['post'], p['cut']
                mp, tp, alive, cell, steps = pre[6]
                if post is not None:
                    z = post[6] or [None] * 4
                    print(f"   {i}: coût {post[3]:>9d} reste {pre[4]:>9d} plus cher {pre[3]:>9d} | pm {mp} pt {tp} vivants {alive} case {cell} | zone {z[0]} var {z[1]} vivants {z[2]} puits {post[4]} enfants {post[5]}")
                elif c is not None:
                    z = c[5] if len(c) > 5 and c[5] else [None] * 4
                    print(f"   {i}: COUPÉ reste {pre[4]:>9d} plus cher {pre[3]:>9d} | pm {mp} pt {tp} vivants {alive} case {cell} | zone {z[0]} var {z[1]}")
            shown += 1
            if shown >= count:
                sys.exit(0)
