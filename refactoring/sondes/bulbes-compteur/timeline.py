#!/usr/bin/env python3
"""Chronologie d'un combat : tours d'entité (actions 7/8) et lignes de journal, dans l'ordre des actions.
Usage : timeline.py <id> [tour_min tour_max] [--all] [--width N]"""
import json, sys, re
ROOT = '/home/user/Leekwars-AIs/LWGarden/Data/fights'
def load(fid):
    f = json.load(open(f'{ROOT}/{fid}/fight.json'))
    logs = json.load(open(f'{ROOT}/{fid}/logs.json'))
    farmer = next(iter(logs))
    return f, logs[farmer]
def timeline(fid):
    f, logs = load(fid)
    acts = f['data']['actions']
    names = {l['id']: (l['name'], l.get('summon', False), l.get('owner'), l.get('team')) for l in f['data']['leeks']}
    turn = 1; cur = None
    out = []
    for i, a in enumerate(acts):
        code = a[0]
        if code == 6: turn = a[1]
        if code == 7: cur = a[1]
        ev = None
        if code == 7: ev = ('START', a[1])
        elif code == 8: ev = ('END', a[1], a[2:])
        elif code == 1002: ev = ('AI_ERROR', a[1])
        elif code == 9: ev = ('SUMMON', a[1:])
        elif code == 5 or code == 11: ev = ('DEAD', a[1:])
        out.append((i, turn, cur, a, ev, logs.get(str(i), [])))
    return f, names, out
if __name__ == '__main__':
    fid = sys.argv[1]
    args = [x for x in sys.argv[2:] if not x.startswith('--')]
    tmin = int(args[0]) if args else 1
    tmax = int(args[1]) if len(args) > 1 else tmin if args else 999
    allp = '--all' in sys.argv
    width = 260
    for k, x in enumerate(sys.argv):
        if x == '--width': width = int(sys.argv[k+1])
    f, names, tl = timeline(fid)
    pat = re.compile(r'Operations:|ops|SEARCH CUT|TURN START|TURN END|\[Team\]|\[Reserve\]|\[Threat\]|does nothing|truncated|RAM', re.I)
    for i, turn, cur, a, ev, lg in tl:
        if turn < tmin or turn > tmax: continue
        if ev: print(f'--- a{i} T{turn} {ev} {names.get(ev[1] if not isinstance(ev[1], list) else ev[1][0], "")}')
        for e in lg:
            txt = e[2] if len(e) > 2 else ''
            if not isinstance(txt, str): txt = json.dumps(txt)
            if allp or pat.search(txt):
                print(f'    a{i} ent{e[0]} t{e[1]} | {txt[:width]}')
