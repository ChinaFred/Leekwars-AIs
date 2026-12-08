"""Fiche 188 : part du monde tué dans un profil (clés '[k]' : appels faits pendant le préfixe ou la fermeture d'un lecteur du monde tué).
python3 -I profk.py <profil.jsonl> <côté>"""
import json, sys
path, side = sys.argv[1:3]
P = {}
tot = 0
for line in open(path):
    u = json.loads(line)
    for t in u['sides'][side]['turns']:
        if t['bulb'] or t['ops'] is None:
            continue
        tot += t['ops']
        for k, v in (t.get('prof') or {}).items():
            e = P.setdefault(k, [0, 0])
            e[0] += v[0]
            e[1] += v[1]
print(f'total {tot / 1e6:.1f} M')
for k in sorted((k for k in P if '[k]' in k or 'killed' in k), key=lambda k: -P[k][0]):
    a = P[k]
    print(f'{k:26s} {a[0] / 1e6:8.2f} M {a[1]:8d}  {a[0] / max(1, a[1]):8.0f} par appel')
