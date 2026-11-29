#!/usr/bin/env python3
"""Tours (toute l'archive) où Kassbi porte un bouclier absolu pendant la phase adverse : coups directs reçus, absorption réelle minimale (bouclier × coups > 0)
contre le crédit du modèle (une seule déduction). Affiche aussi le danger journalisé du plan quand il existe."""
import json, os, re, collections
ROOT = '/home/user/Leekwars-AIs/LWGarden/Data/fights'
DANGER = re.compile(r'"danger": ?([0-9.]+)')
CHOSEN = re.compile(r'\[Book\] chosen: \[[^\]]*? danger ([0-9.]+) s ')
rows = []
for fid in sorted(os.listdir(ROOT)):
    try:
        f = json.load(open(f'{ROOT}/{fid}/fight.json')); m = json.load(open(f'{ROOT}/{fid}/meta.json'))
    except Exception: continue
    try: logs = json.load(open(f'{ROOT}/{fid}/logs.json'))
    except Exception: logs = {}
    lg = logs.get(str(m['farmer_id'])) or {}
    leeks = {l['id']: l for l in f['data']['leeks']}
    me = [i for i, l in leeks.items() if l.get('farmer') == m['farmer_id'] and not l.get('summon') and l['name'] == 'Kassbi']
    if not me or len([l for l in leeks.values() if not l.get('summon')]) > 2: continue   # duels seulement
    me = me[0]
    acts = f['data']['actions']
    effects = {}; turn_idx = 0; in_enemy = False; cur = None; start_i = None
    for i, a in enumerate(acts):
        k = a[0]
        if k in (301, 302) and len(a) >= 8: effects[a[2]] = dict(target=a[4], type=a[5], value=a[6])
        elif k == 303: effects.pop(a[1], None)
        elif k == 14 and a[1] in effects: effects[a[1]]['value'] += a[2]
        elif k == 7 and a[1] == me:
            if cur and cur['hits']: rows.append(cur)
            turn_idx += 1; cur = None; start_i = i
        elif k == 8 and a[1] == me:
            ab = sum(e['value'] for e in effects.values() if e['target'] == me and e['type'] in (6, 37))
            danger = None
            for j in range(start_i, i + 1):
                for e in lg.get(str(j), []):
                    if len(e) > 2 and e[0] == me and isinstance(e[2], str):
                        mm = CHOSEN.search(e[2]) or (DANGER.search(e[2]) if e[2].startswith('[Tactical] plan') else None)
                        if mm: danger = float(mm.group(1))
            cur = dict(fid=fid, turn=turn_idx, shield=ab, hits=[], danger=danger) if ab > 0 else None
        elif k == 101 and a[1] == me and cur is not None:
            ab = sum(e['value'] for e in effects.values() if e['target'] == me and e['type'] in (6, 37))
            cur['hits'].append((a[2], ab))
    if cur and cur['hits']: rows.append(cur)
print('tours de Kassbi (duels) frappé avec un bouclier absolu actif :', len(rows), 'dans', len({r['fid'] for r in rows}), 'combats')
multi = [r for r in rows if len(r['hits']) >= 3]
print('dont 3 coups ou plus :', len(multi))
tot_model = tot_real = 0
for r in rows:
    real = sum(min(s, 10**9) if h > 0 else 0 for h, s in r['hits'])     # absorption certaine : le bouclier entier sur chaque coup qui a passé
    tot_model += r['shield']; tot_real += real
print(f'absorption créditée par le modèle (1 déduction par tour) : {tot_model} ; absorption réelle minimale (coups passés × bouclier) : {tot_real} ; rapport {tot_real / tot_model:.2f}')
for r in sorted(multi, key=lambda r: -len(r['hits']))[:12]:
    passed = [h for h, s in r['hits']]
    print(f"  {r['fid']} T{r['turn']}: bouclier {r['shield']}, danger journalisé {r['danger']}, coups reçus {passed} (total {sum(passed)}), absorption réelle >= {sum(s for h, s in r['hits'] if h > 0)} (+ les coups à 0), modèle : {r['shield']}")
