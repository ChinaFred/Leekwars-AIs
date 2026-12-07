"""Version, type et résultat des combats copiés : python3 -I versions39.py <dossier>"""
import json, os, re, sys, collections
R = sys.argv[1]
rows = []
for f in sorted(os.listdir(R)):
    d = os.path.join(R, f)
    if not os.path.isdir(d): continue
    raw = open(os.path.join(d, 'logs.json'), encoding='utf-8').read() if os.path.exists(os.path.join(d, 'logs.json')) else ''
    m = re.search(r'Version : (\d+) \(', raw)
    meta = json.load(open(os.path.join(d, 'meta.json')))
    fight = json.load(open(os.path.join(d, 'fight.json')))
    data = fight.get('data', fight)
    leeks = data.get('leeks') or []
    rep = fight.get('report') or {}
    rows.append((f, m.group(1) if m else '?', meta.get('test'), fight.get('type'), fight.get('context'), fight.get('winner'), meta.get('farmer_id') is not None))
c = collections.Counter((r[1], r[2]) for r in rows)
for k in sorted(c): print('version', k[0], 'test' if k[1] else 'réel', c[k])
print(rows[:3])
