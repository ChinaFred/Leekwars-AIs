"""Fiche 204 : tours de poireau dont la marque létale ou la chance de mort de l'étape choisie (crochet du banc) diffère entre B et N, avec
la chance de victoire ou de mise à mort. python3 -I lethdiff204.py <banc.jsonl>"""
import json, sys
tot = [0.0, 0.0]
for line in open(sys.argv[1]):
    u = json.loads(line)
    sb, sn = u['sides'].get('B'), u['sides'].get('N')
    if not sb or not sn or 'turns' not in sb or 'turns' not in sn: continue
    nt = {(t['entity'], t['round']): t for t in sn['turns'] if not t['bulb']}
    for b in sb['turns']:
        if b['bulb']: continue
        n = nt.get((b['entity'], b['round']))
        if n is None or b['hook'] is None or n['hook'] is None: continue
        hb, hn = b['hook'], n['hook']
        db, dn = (hb['death'] or 0) if hb['lethal'] else 0, (hn['death'] or 0) if hn['lethal'] else 0
        if abs(db - dn) < 1e-9: continue
        tot[0] += db; tot[1] += dn
        print(u['fight'], b['round'], u['name'], f"mort {db:.2f} -> {dn:.2f}", '|', (b.get('chosen') or '')[15:150], '|', (n.get('chosen') or '')[15:150])
print('Σ chance de mort sur ces tours', [round(x, 2) for x in tot])
