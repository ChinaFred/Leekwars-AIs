"""Fiche 204 : tours de poireau dont le nombre de lignes de coupure diffère entre B et N : appels identiques ou non, ops, profondeur,
étape choisie. python3 -I cutdiff204.py <banc.jsonl>"""
import json, sys


def depth(t):
    for l in t['search']:
        if l.startswith('[Book] profile ') and ': depth ' in l:
            return int(l.split(': depth ')[1].split(',')[0])
    return None


tot = [0, 0]
for line in open(sys.argv[1]):
    u = json.loads(line)
    sb, sn = u['sides'].get('B'), u['sides'].get('N')
    if not sb or not sn or 'turns' not in sb or 'turns' not in sn: continue
    nt = {(t['entity'], t['round'], t['bulb']): t for t in sn['turns']}
    for b in sb['turns']:
        n = nt.get((b['entity'], b['round'], b['bulb']))
        if n is None or b['cuts'] == n['cuts']: continue
        tot[0] += b['cuts']; tot[1] += n['cuts']
        print(u['fight'], b['round'], u['name'], 'bulbe' if b['bulb'] else '', 'mêmes appels' if b['calls'] == n['calls'] else 'changés',
              'coupures', b['cuts'], '->', n['cuts'], 'ops', b['ops'], '->', n['ops'], 'profondeur', depth(b), '->', depth(n),
              '|', (b.get('chosen') or '')[15:110], '|', (n.get('chosen') or '')[15:110])
print('Σ sur ces tours', tot)
