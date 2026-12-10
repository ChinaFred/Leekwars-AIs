"""Fiche 197 : liste les nœuds d'un niveau du faisceau vidé (beamdump.py), triés par score, avec les termes de chaque étape.
python3 -I levels197.py <vidage.jsonl> <tour> <niveau> [n]"""
import json, sys
TW = [1, 0.6, 0.4]
path, turn, depth = sys.argv[1], int(sys.argv[2]), sys.argv[3]
top = int(sys.argv[4]) if len(sys.argv) > 4 else 12
ORDER = ['attack', 'kill', 'defense', 'shield', 'heal', 'allyHeal', 'allyBoost', 'allyGuard', 'spared', 'progress']
for line in open(path):
    r = json.loads(line)
    if r['turn'] != turn:
        continue
    nodes = r['levels'].get(depth, [])
    nodes = sorted(nodes, key=lambda n: -n['score'])
    print(f"T{turn} niveau {depth}: {len(nodes)} nœuds")
    for i, n in enumerate(nodes[:top]):
        print(f" {i} score {n['score']:.1f}")
        for s in n['steps']:
            t = s['terms']
            terms = ' '.join(f"{k[:5]} {t[k]:+.1f}" for k in ORDER if abs(t.get(k, 0)) >= 0.05)
            win = '' if s.get('win') is None else f" P={s['win']['p']:.2f} tué {s['win']['score']:.1f}"
            ex = ''.join(f" {k} {s[k]:.1f}" for k in ('death', 'collateral', 'flee') if s.get(k))
            print(f"   k{s['k']} {s['cells']} #{s['t']}({s['tlife'] if s['tlife'] is None else round(s['tlife'])}) {s['combo'] or '-'}{' > ' + s['f'] if s.get('f') else ''}"
                  f"{' TUE(%.0f)' % (s['killed'] if s.get('killed') is not None else 0) if s['kills'] else ''} dmg {s['damage']:.1f} exp {s['exposed']:.0f} | {terms} | obj {t['total']:.1f}{ex}{win} -> {s['score']:.1f} gardé {s['kept']:.1f} ennemis {s['enemies']} vie {s['life']}")
