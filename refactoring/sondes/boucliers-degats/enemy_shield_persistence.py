#!/usr/bin/env python3
"""Boucliers ADVERSES vus au début de chaque tour de Kassbi (combats joués avec le livre) : valeur au tour t, t+1, t+2.
Mesure à quel point « le bouclier de la cible est le même aux tours simulés » est vrai."""
import json, os, re, sys, collections
ROOT = '/home/user/Leekwars-AIs/LWGarden/Data/fights'
only = sys.argv[1] if len(sys.argv) > 1 else None
tot = collections.Counter(); per_fight = {}
detail = []
for fid in sorted(os.listdir(ROOT)):
    if only and fid != only: continue
    try:
        f = json.load(open(f'{ROOT}/{fid}/fight.json')); m = json.load(open(f'{ROOT}/{fid}/meta.json')); logs = json.load(open(f'{ROOT}/{fid}/logs.json'))
    except Exception: continue
    if '[Book]' not in json.dumps(logs): continue
    leeks = {l['id']: l for l in f['data']['leeks']}
    me = [i for i, l in leeks.items() if l.get('farmer') == m['farmer_id'] and not l.get('summon') and l['name'] == 'Kassbi']
    if not me: continue
    me = me[0]; team = leeks[me]['team']
    acts = f['data']['actions']
    effects = {}   # logId -> dict
    alive = {i: True for i in leeks}
    teamof = {i: l['team'] for i, l in leeks.items()}
    snaps = []  # par tour de Kassbi : {enemy: (abs, rel, minTurnsAbs)}
    for a in acts:
        k = a[0]
        if k == 9 and len(a) >= 3:  # SUMMON [9, caster, id, cell, ...]
            teamof[a[2]] = teamof.get(a[1]); alive[a[2]] = True
        elif k == 5: alive[a[1]] = False
        elif k in (301, 302) and len(a) >= 8:
            effects[a[2]] = dict(caster=a[3], target=a[4], type=a[5], value=a[6], turns=a[7])
        elif k == 303: effects.pop(a[1], None)
        elif k == 14 and a[1] in effects: effects[a[1]]['value'] += a[2]
        elif k == 304 and a[1] in effects: effects[a[1]]['value'] = a[2]
        elif k == 7:
            who = a[1]
            for e in effects.values():
                if e['caster'] == who and e['type'] in (5, 6, 37, 54) and e['turns'] > 0: e['turns'] -= 1
            if who == me:
                snap = {}
                for i, l in leeks.items():
                    if teamof.get(i) == team or l.get('summon') or not alive.get(i, True): continue
                    ab = sum(e['value'] for e in effects.values() if e['target'] == i and e['type'] in (6, 37))
                    rl = sum(e['value'] for e in effects.values() if e['target'] == i and e['type'] in (5, 54))
                    mt = min([e['turns'] for e in effects.values() if e['target'] == i and e['type'] in (6, 37) and e['turns'] > 0] or [0])
                    snap[i] = (ab, rl, mt)
                snaps.append(snap)
    for t in range(len(snaps)):
        for i, (ab, rl, mt) in snaps[t].items():
            tot['tours_ennemi'] += 1
            if ab <= 0 and rl <= 0:
                tot['sans_bouclier'] += 1
                if t + 1 < len(snaps) and i in snaps[t + 1] and snaps[t + 1][i][0] > 0: tot['sans_puis_bouclier_absolu_t+1'] += 1
                continue
            if ab > 0:
                tot['absolu>0'] += 1
                if t + 1 < len(snaps) and i in snaps[t + 1]:
                    nxt = snaps[t + 1][i][0]
                    tot['absolu>0 avec t+1'] += 1
                    if nxt < ab - 0.5: tot['absolu baisse à t+1'] += 1
                    if nxt == 0: tot['absolu tombe à 0 à t+1'] += 1
                    if nxt > ab + 0.5: tot['absolu monte à t+1'] += 1
                    if abs(nxt - ab) <= 0.5: tot['absolu identique à t+1'] += 1
                    per_fight.setdefault(fid, collections.Counter())['drop' if nxt < ab - 0.5 else 'same_or_up'] += 1
                if t + 2 < len(snaps) and i in snaps[t + 2]:
                    tot['absolu>0 avec t+2'] += 1
                    if abs(snaps[t + 2][i][0] - ab) <= 0.5: tot['absolu identique à t+2'] += 1
                    if snaps[t + 2][i][0] < ab - 0.5: tot['absolu baisse à t+2'] += 1
        if only: detail.append((t + 1, {leeks[i]['name']: v for i, v in snaps[t].items()}))
for k, v in sorted(tot.items()): print(f'{k}: {v}')
if only:
    for d in detail: print(d)
else:
    worst = sorted(per_fight.items(), key=lambda kv: -kv[1]['drop'])[:8]
    print('combats avec le plus de tours où le bouclier absolu baisse au tour suivant :', [(k, dict(v)) for k, v in worst])
