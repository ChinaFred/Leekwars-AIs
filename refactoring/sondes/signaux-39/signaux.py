"""Signaux rouges en combat réel, par version et par équipe : python3 -I signaux.py <dossier>... (combats copiés de HQ)."""
import json, os, re, sys, collections
VER = re.compile(r'Version : (\d+) \(')
OPS = re.compile(r'Operations: (\d+)/(\d+)')
CUT = re.compile(r'COUPURE \[([a-z]+)\]')
ERR = re.compile(r'does not provide an export named|TypeError|ReferenceError|SyntaxError|RangeError')
rows = []
for D in sys.argv[1:]:
    for f in sorted(os.listdir(D)):
        p = os.path.join(D, f)
        try:
            o = json.load(open(f'{p}/fight.json')); meta = json.load(open(f'{p}/meta.json'))
            logs = open(f'{p}/logs.json', encoding='utf-8').read()
        except Exception:
            continue
        m = VER.search(logs)
        if not m: continue
        v = int(m.group(1)); d = o.get('data') or {}; farmer = meta.get('farmer_id')
        if v < int(os.environ.get('MINV', '0')): continue
        ents = {l['id']: dict(l) for l in d.get('leeks', [])}
        ours = {i for i, l in ents.items() if l.get('farmer') == farmer}
        if not ours: continue
        team = ents[next(iter(ours))]['team']
        group = ' + '.join(sorted(ents[i]['name'] for i in ours if not ents[i].get('summon')))
        r = collections.Counter(); r['combats'] = 1; r['victoire'] = int(o.get('winner') == team)
        cur = None; st = None
        for a in d.get('actions', []):
            t = a[0]
            if t == 9 and len(a) > 2:
                c = ents.get(a[1]) or {}
                if a[2] not in ents:
                    ents[a[2]] = {'id': a[2], 'summon': True, 'team': c.get('team'), 'farmer': c.get('farmer'), 'name': 'bulb'}
                if c.get('farmer') == farmer: r['invocations'] += 1
            if t == 7:
                e = ents.get(a[1]) or {}
                cur = a[1] if e.get('summon') and e.get('farmer') == farmer else None
                if cur is not None:
                    r['tours de bulbe'] += 1; st = collections.Counter()
                continue
            if t == 5 and len(a) > 2:
                dead, killer = ents.get(a[1]) or {}, ents.get(a[2]) or {}
                if dead.get('team') != team and killer.get('team') == team:
                    r['tués: poireaux' if not dead.get('summon') else 'tués: invocations'] += 1
                    if killer.get('summon'): r['tués par nos bulbes'] += 1
                if dead.get('team') == team and not dead.get('summon'): r['nos poireaux morts'] += 1
                if dead.get('team') == team and dead.get('summon'): r['nos bulbes morts'] += 1
            if cur is None: continue
            if t in (12, 16): st['use'] += 1
            elif t == 101:
                tgt = ents.get(a[1]) or {}
                if tgt.get('team') != team:
                    st['poireau' if not tgt.get('summon') else 'invoc'] += a[2]
            if t == 8 and a[1] == cur:
                r['bulbe inactif'] += st['use'] == 0
                r['bulbe touche un poireau'] += st['poireau'] > 0
                r['dégâts bulbes sur poireaux'] += st['poireau']
                r['bulbe touche une invocation'] += st['invoc'] > 0
                cur = None
        peaks = [int(a) for a, b in OPS.findall(logs)]
        r['pic ops (M)'] = max(peaks) / 1e6 if peaks else 0
        for k in CUT.findall(logs): r[f'COUPURE {k}'] += 1
        r['erreurs'] = len(ERR.findall(logs))
        r['tours (journal)'] = len(peaks)
        ctx = 'test' if (meta.get('test') or o.get('context') == 0) else 'réel'
        rows.append((v, group, ctx, f, r))
agg = collections.defaultdict(collections.Counter); pk = collections.defaultdict(list)
for v, g, ctx, f, r in rows:
    agg[(g, ctx, v)].update({k: x for k, x in r.items() if k != 'pic ops (M)'}); pk[(g, ctx, v)].append(r['pic ops (M)'])
keys = ['combats', 'victoire', 'invocations', 'tours de bulbe', 'bulbe inactif', 'bulbe touche un poireau', 'dégâts bulbes sur poireaux',
        'bulbe touche une invocation', 'tués: poireaux', 'tués: invocations', 'tués par nos bulbes', 'nos bulbes morts', 'tours (journal)',
        'COUPURE livre', 'COUPURE jeu', 'COUPURE repli', 'erreurs']
for k in sorted(agg):
    c = agg[k]; n = c['combats']; bt = c['tours de bulbe'] or 1; tj = c['tours (journal)'] or 1
    ps = sorted(pk[k]); med = ps[len(ps) // 2]
    print(f"{k[0]:<40} {k[1]:<5} v{k[2]} | {n} combats, {100*c['victoire']/n:.0f} % V | invoc/combat {c['invocations']/n:.1f} | tours bulbe {c['tours de bulbe']}"
          f" inactifs {100*c['bulbe inactif']/bt:.0f} % touche poireau {100*c['bulbe touche un poireau']/bt:.1f} % ({c['dégâts bulbes sur poireaux']/bt:.1f} PV/tour)"
          f" touche invoc {100*c['bulbe touche une invocation']/bt:.1f} % | tués/combat poireaux {c['tués: poireaux']/n:.2f} invoc {c['tués: invocations']/n:.2f}"
          f" (bulbes {c['tués par nos bulbes']}) bulbes morts {c['nos bulbes morts']/n:.1f} | pic ops méd {med:.2f} M max {ps[-1]:.2f} M"
          f" | COUPURE livre/tour {c['COUPURE livre']/tj:.2f} jeu {c['COUPURE jeu']} repli {c['COUPURE repli']} | erreurs {c['erreurs']}")
