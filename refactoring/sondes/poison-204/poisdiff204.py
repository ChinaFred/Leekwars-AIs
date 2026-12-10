"""Fiche 204 : tours de poireau empoisonnés (étape choisie avec « poison », « cleanse » ou antidote d'un côté) aux appels identiques : écart
d'ops N − B, profondeur et coupures de chaque côté ; somme des écarts à profondeur égale et sinon. python3 -I poisdiff204.py <banc.jsonl>"""
import json, sys
rows = []


def depth(t):
    for l in t['search']:
        if l.startswith('[Book] profile ') and ': depth ' in l:
            return int(l.split(': depth ')[1].split(',')[0])
    return None


for line in open(sys.argv[1]):
    u = json.loads(line)
    sb, sn = u['sides'].get('B'), u['sides'].get('N')
    if not sb or not sn or 'turns' not in sb or 'turns' not in sn: continue
    nt = {(t['entity'], t['round']): t for t in sn['turns'] if not t['bulb']}
    for b in sb['turns']:
        if b['bulb'] or b['ops'] is None: continue
        n = nt.get((b['entity'], b['round']))
        if n is None or n['ops'] is None or b['calls'] != n['calls']: continue
        cb, cn = b.get('chosen') or '', n.get('chosen') or ''
        if not (' poison ' in cb or ' poison ' in cn or 'antidote' in cb or 'antidote' in cn or 'cleanse' in cb): continue
        rows.append((n['ops'] - b['ops'], b['ops'], depth(b), depth(n), b['cuts'], n['cuts'], u['fight'], b['round'], u['name']))
same = [r for r in rows if r[2] == r[3]]
other = [r for r in rows if r[2] != r[3]]
print('tours', len(rows), 'Σ écart', sum(r[0] for r in rows), '| profondeur égale', len(same), 'Σ', sum(r[0] for r in same), 'Σ B', sum(r[1] for r in same),
      '| profondeur changée', len(other), 'Σ', sum(r[0] for r in other))
for r in sorted(other): print('  profondeur', r)
for r in sorted(rows, key=lambda r: -abs(r[0]))[:8]: print('  ', r)
print('coupures changées :', [r for r in rows if r[4] != r[5]])
