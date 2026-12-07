"""Fiche 183 : lecture des sorties de cmp183.mjs (A = build de départ, B = fiche 183), par version."""
import json, sys, collections, statistics as st

rows = [json.loads(l) for f in sys.argv[1:] for l in open(f) if l.strip()]
by = collections.defaultdict(list)
for r in rows:
    by[r['version']].append(r)


def summons(t):
    return [c for c in t['calls'] if '_bulb@' in c]


def report(name, rs):
    c = collections.Counter()
    dmg_changed = [0.0, 0.0]
    ops = {'A': [], 'B': []}
    bops = {'A': [], 'B': []}
    units = [0, 0]
    bunits = [0, 0]
    per_model = collections.defaultdict(collections.Counter)
    unplay = 0
    for r in rs:
        if 'unplayable' in r['a'] or 'unplayable' in r['b']:
            unplay += 1
            continue
        A = {(t['entity'], t['start']): t for t in r['a']['turns']}
        B = {(t['entity'], t['start']): t for t in r['b']['turns']}
        for key in sorted(set(A) | set(B)):
            a, b = A.get(key), B.get(key)
            if a is None or b is None:
                c['only A' if b is None else 'only B'] += 1
                continue
            if a['error'] or b['error']:
                c['errors A' if a['error'] else 'errors B'] += 1
            if not a['bulb']:
                c['leek turns'] += 1
                units[0] += a['units']; units[1] += b['units']
                if a.get('ops') is not None: ops['A'].append(a['ops']); ops['B'].append(b['ops'])
                c['cut A'] += a.get('cut', 0); c['cut B'] += b.get('cut', 0)
                sa, sb = summons(a), summons(b)
                c['summons A'] += len(sa); c['summons B'] += len(sb)
                if sa and not sb: c['summon removed'] += 1
                elif sb and not sa: c['summon added'] += 1
                elif sa and sb and sa != sb:
                    if [x.split('@')[0] for x in sa] == [x.split('@')[0] for x in sb]: c['summon moved'] += 1
                    else: c['summon other bulb'] += 1
                wa = ' won' in (a['chosen'] or '') or 'kill' in (a['chosen'] or '')
                wb = ' won' in (b['chosen'] or '') or 'kill' in (b['chosen'] or '')
                if wa and not wb: c['kill lost'] += 1
                if wb and not wa: c['kill gained'] += 1
                if a['chosen'] != b['chosen'] or a['calls'] != b['calls']:
                    c['leek changed'] += 1
                    dmg_changed[0] += a['dmg'] or 0; dmg_changed[1] += b['dmg'] or 0
                continue
            m = per_model[b.get('name') or '?']
            m['turns'] += 1
            c['bulb turns'] += 1
            bunits[0] += a['units']; bunits[1] += b['units']
            if a.get('ops') is not None: bops['A'].append(a['ops']); bops['B'].append(b['ops'])
            c['bulb cut A'] += a.get('cut', 0); c['bulb cut B'] += b.get('cut', 0)
            if a['chosen'] != b['chosen'] or a['calls'] != b['calls']:
                m['changed'] += 1
            if 'dist' in a and 'dist' in b:
                if b['dist'] < a['dist']: m['closer'] += 1
                elif b['dist'] > a['dist']: m['farther'] += 1
                if not (a['dmg'] or 0) > 0:
                    m['out A'] += 1
                    if b['dist'] < a['dist']: m['out closer'] += 1
                    elif b['dist'] > a['dist']: m['out farther'] += 1
                m['shotNext A'] += bool(a.get('shotNext')); m['shotNext B'] += bool(b.get('shotNext'))
            m['p A'] += a['lethal'] or 0; m['p B'] += b['lethal'] or 0
            m['shots A'] += (a['dmg'] or 0) > 0; m['shots B'] += (b['dmg'] or 0) > 0
            m['dmg A'] += a['dmg'] or 0; m['dmg B'] += b['dmg'] or 0
            m['idle A'] += (a['dmg'] or 0) == 0 and not a.get('shotNext'); m['idle B'] += (b['dmg'] or 0) == 0 and not b.get('shotNext')
    print(f"== {name} : {len(rs)} poireaux invocateurs (non rejouables {unplay})")
    print("   " + ", ".join(f"{k} {v}" for k, v in sorted(c.items())))
    print(f"   dégâts prévus du poireau sur ses tours changés : {dmg_changed[0]:.0f} -> {dmg_changed[1]:.0f} ; unités poireau {units[0]} -> {units[1]}, bulbes {bunits[0]} -> {bunits[1]}")
    for k, v in ops.items():
        if v: print(f"   ops poireau {k} : somme {sum(v)}, médiane {st.median(v):.0f}, max {max(v)}")
    for k, v in bops.items():
        if v: print(f"   ops bulbe {k} : somme {sum(v)}, médiane {st.median(v):.0f}, max {max(v)}")
    for model, m in sorted(per_model.items()):
        print(f"   {model}: " + ", ".join(f"{k} {round(v, 2)}" for k, v in m.items()))


for v in sorted(by):
    report(v, by[v])
report('total', rows)
