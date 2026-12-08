"""Fiche 177 relancée sur la v40 : tours repères (combat:tour) d'une sortie de banc à plusieurs côtés : plan choisi par côté, dégâts prévus au
tour joué, mise à mort (sûre ou P), et fidélité (aucun écart d'appels entre côtés aux tours d'avant).
python3 -I lmturns.py <sortie.jsonl> <côtés, ex. V40,K,Kc> <combat:tour> ..."""
import json, sys
path, sides = sys.argv[1], sys.argv[2].split(',')
want = [tuple(map(int, a.split(':'))) for a in sys.argv[3:]]
units = {}
for line in open(path):
    u = json.loads(line)
    units.setdefault(int(u['fight']), []).append(u)


def dmg(t):
    h = t.get('hook')
    if h is None:
        return 0.0
    if h['chance'] is not None and h['follow'] is None and h['life'] is not None:
        return h['chance'] * h['life'] + (1 - h['chance']) * h['damage']
    return h['damage']


def kill(t):
    h = t.get('hook') or {}
    if h.get('won') or h.get('kills'):
        return f"TUE #{h['target']}" + (f" et #{h['follow']['target']}" if h.get('follow') else '')
    if h.get('chance') is not None:
        return f"P={h['chance']:.2f} sur #{h['target']}"
    return '-'


for fight, rnd in want:
    for u in units.get(fight, []):
        turns = {s: [t for t in u['sides'][s]['turns'] if not t['bulb']] for s in sides if 'turns' in u['sides'].get(s, {})}
        at = {s: next((t for t in ts if t['round'] == rnd), None) for s, ts in turns.items()}
        if any(t is None for t in at.values()):
            continue
        ref = sides[0]
        before = {s: sum(1 for a, b in zip(turns[ref], turns[s]) if a['round'] < rnd and a['calls'] != b['calls']) for s in sides}
        print(f"{fight} T{rnd} {u['name']} (v{u['version']})")
        for s in sides:
            t = at[s]
            print(f"  {s:4s} écarts avant {before[s]} | {kill(t):18s} dégâts {dmg(t):7.1f} | {(t['chosen'] or '-')[15:170]}")
