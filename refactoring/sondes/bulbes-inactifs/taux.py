"""Tours de nos bulbes par version : inactifs (aucune puce ni arme), dégâts, effets sur soi. python3 -I bulbs.py <dossier>... """
import json, os, re, sys, collections
VER = re.compile(r'Version : (\d+) \(')
S = collections.defaultdict(lambda: collections.Counter())
FIGHTS = collections.defaultdict(set)
for D in sys.argv[1:]:
    for f in os.listdir(D):
        p = f'{D}/{f}'
        try:
            o = json.load(open(f'{p}/fight.json')); meta = json.load(open(f'{p}/meta.json'))
            logs = open(f'{p}/logs.json', encoding='utf-8').read()
        except Exception:
            continue
        m = VER.search(logs)
        if not m: continue
        v = int(m.group(1))
        if v < 32: continue
        d = o.get('data') or {}
        farmer = meta.get('farmer_id')
        ents = {l['id']: l for l in d.get('leeks', [])}
        ours = {i for i, l in ents.items() if l.get('farmer') == farmer}
        if not ours: continue
        team = ents[next(iter(ours))]['team']
        test = bool(meta.get('test')) or o.get('context') == 0
        ctx = 'test' if test else 'classé'
        # entités invoquées en cours de combat : action 9 [9, lanceur, id, case, type]
        cur = None
        for a in d.get('actions', []):
            t = a[0]
            if t == 9 and a[2] not in ents:
                caster = ents.get(a[1])
                ents[a[2]] = {'id': a[2], 'name': f'bulb{a[4] if len(a) > 4 else "?"}', 'summon': True, 'team': caster['team'] if caster else None, 'farmer': caster.get('farmer') if caster else None}
            if t == 7:
                e = ents.get(a[1])
                cur = a[1] if e and e.get('summon') and e.get('farmer') == farmer else None
                if cur is not None:
                    key = (v, ctx, e.get('name'))
                    S[key]['tours'] += 1; FIGHTS[key].add(f)
                    st = {'use': 0, 'dmg': 0, 'self': 0, 'ally': 0, 'heal': 0, 'move': 0}
                continue
            if cur is None: continue
            if t in (12, 16): st['use'] += 1
            elif t == 10: st['move'] += 1
            elif t == 101 and ents.get(a[1], {}).get('team') != team: st['dmg'] += a[2]
            elif t == 103 and ents.get(a[1], {}).get('team') == team: st['heal'] += a[2]
            elif t in (301, 302, 303) and len(a) > 4 and a[3] == cur:
                if a[4] == cur: st['self'] += 1
                elif ents.get(a[4], {}).get('team') == team: st['ally'] += 1
            if t == 8 and a[1] == cur:
                c = S[(v, ctx, ents[cur].get('name'))]
                c['inactif'] += st['use'] == 0
                c['inactif_sans_bouger'] += st['use'] == 0 and st['move'] == 0
                c['tir'] += st['dmg'] > 0
                c['degats'] += st['dmg']
                c['soin'] += st['heal']
                c['sur_soi'] += st['self'] > 0
                c['sur_allie'] += st['ally'] > 0
                cur = None
rows = collections.defaultdict(collections.Counter); nf = collections.defaultdict(set)
for (v, ctx, name), c in S.items():
    rows[(v, ctx)].update(c); nf[(v, ctx)] |= FIGHTS[(v, ctx, name)]
print('version contexte combats tours inactifs% (sans bouger%) tours-avec-dégâts% dégâts/tour soin/tour effet-sur-soi% effet-sur-allié%')
for k in sorted(rows):
    c = rows[k]; n = c['tours'] or 1
    print(k[0], k[1], len(nf[k]), c['tours'], f"{100*c['inactif']/n:.0f}", f"({100*c['inactif_sans_bouger']/n:.0f})", f"{100*c['tir']/n:.0f}",
          f"{c['degats']/n:.0f}", f"{c['soin']/n:.0f}", f"{100*c['sur_soi']/n:.0f}", f"{100*c['sur_allie']/n:.0f}")
if '--types' in sys.argv[0:0] or os.environ.get('TYPES'):
    for (v, ctx, name), c in sorted(S.items()):
        n = c['tours'] or 1
        print(v, ctx, name, c['tours'], f"inactif {100*c['inactif']/n:.0f}%", f"dégâts/tour {c['degats']/n:.0f}", f"soi {100*c['sur_soi']/n:.0f}%")
