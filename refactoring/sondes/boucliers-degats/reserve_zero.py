#!/usr/bin/env python3
"""Tours où le plan B ([Reserve] attack: n > 0) a tiré : dégâts par action d'après la ligne [History] ; tirs à 0 dégât."""
import json, os, re, collections
ROOT = '/home/user/Leekwars-AIs/LWGarden/Data/fights'
tot = collections.Counter(); rows = []
for fid in sorted(os.listdir(ROOT)):
    try: logs = json.load(open(f'{ROOT}/{fid}/logs.json')); m = json.load(open(f'{ROOT}/{fid}/meta.json'))
    except Exception: continue
    lg = logs.get(str(m['farmer_id'])) or {}
    # regrouper les lignes par entité dans l'ordre ; un tour = de « BOOK TURN START » (ou début) jusqu'à la ligne [History]
    lines = []
    for k in sorted(lg, key=lambda x: int(x)):
        for e in lg[k]:
            if len(e) > 2 and isinstance(e[2], str): lines.append((e[0], e[2]))
    cur = collections.defaultdict(list)
    for ent, text in lines:
        cur[ent].append(text)
        if text.startswith('[History] T'):
            block = cur[ent]; cur[ent] = []
            res = [t for t in block if t.startswith('[Reserve] attack:')]
            if not res: continue
            n = int(re.search(r'attack: (\d+)', res[0]).group(1))
            if n <= 0: continue
            passive = any('passive approach' in t and 'book search skipped' in t for t in block)
            acts = text.split('|', 1)[1] if '|' in text else ''
            shots = []
            for part in acts.split(';'):
                p = part.strip().split(':')
                if len(p) == 3 and p[0] not in ('move', 'equip') and p[2] not in ('-', ''):
                    try: shots.append((p[0], int(p[2])))
                    except ValueError: pass
            if not shots: continue
            tot['tours plan B qui tirent'] += 1
            tot['tirs'] += len(shots)
            z = sum(1 for s in shots if s[1] == 0)
            tot['tirs à 0 dégât'] += z
            if z == len(shots): tot['tours entièrement à 0 dégât'] += 1
            if z: tot['tours avec au moins un tir à 0'] += 1; rows.append((fid, text[:60], shots, 'après marche passive' if passive else 'repli'))
            if passive: tot['dont après marche passive'] += 1
for k, v in tot.items(): print(k, ':', v)
for r in rows: print(r)
