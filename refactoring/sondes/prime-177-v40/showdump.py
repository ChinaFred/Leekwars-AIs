"""Fiche 177 relancée sur la v40 : affiche les faisceaux finaux vidés (beamdump.py, dumpturn.mjs), nœud par nœud et terme par terme.
python3 -I showdump.py <vidage.jsonl> [tour] [nœuds max]"""
import json, sys
TW = [1, 0.6, 0.4]
path = sys.argv[1]
want = int(sys.argv[2]) if len(sys.argv) > 2 and sys.argv[2] != '-' else None
top = int(sys.argv[3]) if len(sys.argv) > 3 else 6
ORDER = ['attack', 'kill', 'defense', 'shield', 'heal', 'allyHeal', 'allyBoost', 'allyGuard', 'spared', 'progress']


def step_line(s):
    t = s['terms']
    terms = ' '.join(f"{k[:5]} {t[k]:+.1f}" for k in ORDER if abs(t.get(k, 0)) >= 0.05)
    win = '' if s.get('win') is None else f" P={s['win']['p']:.2f} gagné {s['win']['score']:.1f}{' dernier' if s['win']['last'] else ''}"
    follow = '' if s.get('f') is None else f" > {s['f']}"
    extra = ''
    for k in ('death', 'collateral', 'flee'):
        if s.get(k):
            extra += f" {k} {s[k]:.1f}"
    if s.get('summon'):
        extra += f" invoc {s['summon']:.1f}"
    kills = f" TUE({s.get('killed') if s.get('killed') is not None else s['damage']:.0f})" if s['kills'] else ''
    return (f"    k{s['k']} vie {s['alive']:.2f} {s['cells']} #{s['t']}({s['tlife'] if s['tlife'] is None else round(s['tlife'])}) {s['combo'] or '-'}{follow}{kills}"
            f"{' W' if s['won'] else ''}{' LÉTAL' if s['lethal'] else ''} | {terms} | objectif {t['total']:.1f}{extra}{win} -> étape {s['score']:.1f} (gardé {s['kept']:.1f}) × {TW[min(s['k'], 2)]} × vie = {TW[min(s['k'], 2)] * s['alive'] * s['kept']:.1f}")


for line in open(path):
    r = json.loads(line)
    if want is not None and r['turn'] != want:
        continue
    print(f"T{r['turn']} #{r['me']} {r['objective'][:150]}")
    for i, n in enumerate(r['nodes'][:top]):
        steps = n['steps']
        part = sum(TW[min(s['k'], 2)] * s['alive'] * s['kept'] for s in steps)
        print(f"  nœud {i} score {n['score']:.1f} (étapes pesées {part:.1f}, reste {n['score'] - part:+.1f} : au-delà {n.get('beyond') or 0:.1f}, invocation suivante {n.get('nextSummon') or 0:.1f}, alliés/invocation)")
        for s in steps:
            print(step_line(s))
