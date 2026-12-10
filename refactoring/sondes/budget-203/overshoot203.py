"""Fiche 203 : dépassement du plafond de la carte de danger dans les journaux réels (ligne `SEARCH CUT [carte de danger] cause=operations ceiling
ops=X/M`) : X − 0,60 M, par poireau et par maximum ; tours du poireau (et de ses bulbes, à part). python3 -I overshoot203.py <dossier>..."""
import json, os, re, sys, collections
rows = collections.defaultdict(list)
for d in sys.argv[1:]:
    for f in sorted(os.listdir(d)):
        p = os.path.join(d, f, 'logs.json')
        if not f.isdigit() or not os.path.exists(p): continue
        try: logs = json.load(open(p))
        except Exception: continue
        if not isinstance(logs, dict): continue
        for farmer, actions in logs.items():
            if not isinstance(actions, dict): continue
            names = {}
            for k in sorted(actions, key=int):
                for e in actions[k]:
                    if len(e) < 3 or not isinstance(e[2], str): continue
                    m = re.match(r'Profil (\w+?)_', e[2])
                    if m: names[e[0]] = m.group(1)
                    m = re.match(r'SEARCH CUT \[carte de danger\] cause=operations ceiling ops=(\d+)/(\d+) paires=(\d+)/\d+ cases=(\d+)/(\d+)', e[2])
                    if m:
                        who = names.get(e[0], 'bulbe')
                        x, mx = int(m.group(1)), int(m.group(2))
                        rows[(who, mx)].append((x - 0.6 * mx, int(m.group(4)), int(m.group(5)), f))
for k in sorted(rows):
    xs = sorted(r[0] for r in rows[k])
    n = len(xs)
    q = lambda p: xs[min(n - 1, int(p * n))]
    print(k, 'coupures', n, 'dépassement méd %.0f p90 %.0f max %.0f' % (q(0.5), q(0.9), xs[-1]), 'cases 0 :', sum(1 for r in rows[k] if r[1] == 0),
          'pire', max(rows[k])[3])
