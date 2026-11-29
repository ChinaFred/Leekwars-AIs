#!/usr/bin/env python3
"""Protéines lancées par nos bulbes : cible, puis PT utilisés et dégâts infligés par le chef à ses 2 tours suivants ; PV du chef au lancer."""
import json
ROOT = '/home/user/Leekwars-AIs/LWGarden/Data/fights'
for fid in ['55084838','55084846','55084855','55084887','55084891','55084979']:
    f = json.load(open(f'{ROOT}/{fid}/fight.json')); acts = f['data']['actions']
    leeks = {l['id']: l for l in f['data']['leeks']}
    farmer = leeks[0]['farmer']
    bulbs = {i for i, l in leeks.items() if l.get('summon') and l.get('farmer') == farmer}
    enemies = {i for i, l in leeks.items() if l['team'] != leeks[0]['team']}
    life = {i: l['life'] for i, l in leeks.items()}
    turn = 1; cur = None
    # par tour du chef : PT utilises (maxTP - tp restant de l'action 8 ne suffit pas : boosts) -> on compte les couts via actions 8 [8, id, tp, mp]
    chief = {}  # turn -> dict(dmg, tp_left)
    prot = []
    for i, a in enumerate(acts):
        c = a[0]
        if c == 6: turn = a[1]
        elif c == 7: cur = a[1]
        elif c == 101:
            life[a[1]] = life.get(a[1], 0) - a[2]
            if cur == 0 and a[1] in enemies: chief.setdefault(turn, dict(dmg=0, tp_left=None))['dmg'] += a[2]
        elif c == 103: life[a[1]] = life.get(a[1], 0) + a[2]
        elif c == 8 and a[1] == 0: chief.setdefault(turn, dict(dmg=0, tp_left=None))['tp_left'] = a[2]
        elif c == 302 and a[1] == 8 and len(a) >= 8 and a[3] in bulbs:
            prot.append(dict(turn=turn, caster=a[3], target=a[4], value=a[6], chief_life=life.get(0)))
    if not prot: continue
    print(fid, 'proteines de bulbe', len(prot), 'dont sur le chef', sum(1 for p in prot if p['target'] == 0))
    for p in prot:
        nxt = [(t, chief.get(t, {}).get('dmg', 0), chief.get(t, {}).get('tp_left')) for t in (p['turn'] + 1, p['turn'] + 2)]
        print(f"   T{p['turn']} bulbe #{p['caster']} -> #{p['target']} (+{p['value']} force) chef {p['chief_life']}/{leeks[0]['life']} PV ; tours suivants du chef (tour, degats, PT restants) : {nxt}")
