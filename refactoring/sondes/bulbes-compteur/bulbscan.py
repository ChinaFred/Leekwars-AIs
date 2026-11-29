#!/usr/bin/env python3
"""Tous les combats archivés : tours de bulbes à nous, lectures absolues du compteur, erreurs d'IA pendant un tour de bulbe."""
import json, os, re, sys
ROOT = '/home/user/Leekwars-AIs/LWGarden/Data/fights'
RE_ABS = re.compile(r'ops=(\d+)/(\d+)')
RE_CUR = re.compile(r'"current":(\d+),"relative":(\d+)')
RE_OPS = re.compile(r'Operations: (\d+)/(\d+)')
RE_BOOK = re.compile(r'\[Book\] ops: prepare (\d+), beam (\d+)')
RE_PLAN = re.compile(r'\[Book\] planning ops: (\d+)')
def scan(fid):
    p = f'{ROOT}/{fid}'
    try:
        f = json.load(open(f'{p}/fight.json')); logs = json.load(open(f'{p}/logs.json'))
    except Exception as e:
        return None
    if not logs: return None
    farmer = next(iter(logs)); logs = logs[farmer]
    if not isinstance(logs, dict): return None
    leeks = {l['id']: l for l in f['data']['leeks']}
    mine = {i for i, l in leeks.items() if str(l.get('farmer')) == str(farmer)}
    bulbs = {i for i in mine if leeks[i].get('summon')}
    if not bulbs: return None
    acts = f['data']['actions']
    turns = []  # (turn, entity, start, end, error)
    turn = 1; cur = None; start = None; err = False
    for i, a in enumerate(acts):
        if a[0] == 6: turn = a[1]
        elif a[0] == 7: cur = a[1]; start = i; err = False
        elif a[0] == 1002 and cur is not None and a[1] == cur: err = True
        elif a[0] == 8 and cur is not None and a[1] == cur:
            turns.append((turn, cur, start, i, err)); cur = None
    return f, logs, leeks, mine, bulbs, turns
def lines(logs, s, e):
    out = []
    for i in range(s, e + 1):
        for ent in logs.get(str(i), []):
            t = ent[2] if len(ent) > 2 else ''
            if isinstance(t, str): out.append((i, ent[0], t))
    return out
if __name__ == '__main__':
    tot_bulb_turns = 0; err_bulb = 0; rows = []
    fights = sorted(os.listdir(ROOT))
    for fid in fights:
        r = scan(fid)
        if r is None: continue
        f, logs, leeks, mine, bulbs, turns = r
        nb = sum(1 for t in turns if t[1] in bulbs)
        ne = sum(1 for t in turns if t[1] in bulbs and t[4])
        tot_bulb_turns += nb; err_bulb += ne
        ver = ''
        for ent in logs.get('1', []):
            if isinstance(ent[2], str) and ent[2].startswith('Version'): ver = ent[2][10:17]
        print(f'{fid} version {ver} bulbes {sorted(bulbs)} tours de bulbe {nb} erreurs IA pendant un tour de bulbe {ne}  data.ops {f["data"].get("ops")}')
        last_chief = None
        for (turn, ent, s, e, err) in turns:
            ls = lines(logs, s, e)
            if ent in mine and ent not in bulbs:
                for (_, _, t) in ls:
                    m = RE_OPS.search(t)
                    if m: last_chief = (turn, int(m.group(1)), int(m.group(2)))
                rank = 0
            elif ent in bulbs:
                rank += 1
                book = sum(int(m.group(1)) + int(m.group(2)) for (_, _, t) in ls for m in [RE_BOOK.search(t)] if m)
                absr = [(int(m.group(1)), int(m.group(2)), t[:60]) for (_, _, t) in ls for m in [RE_ABS.search(t)] if m]
                cur = [(int(m.group(1)), int(m.group(2))) for (_, _, t) in ls for m in [RE_CUR.search(t)] if m]
                asis = any('executed as is' in t for (_, _, t) in ls)
                rows.append(dict(fid=fid, turn=turn, bulb=ent, rank=rank, chief=last_chief, book=book, abs=absr, cur=cur, asis=asis, nlines=len(ls), err=err))
    print('TOTAL tours de bulbe', tot_bulb_turns, 'dont avec erreur IA (1002) du bulbe', err_bulb)
    json.dump(rows, open('bulb_rows.json', 'w'))
    print('tours de bulbe avec lecture absolue :', sum(1 for r in rows if r['abs'] or r['cur']))
    for r in rows:
        if r['abs'] or r['cur']:
            print(r['fid'], 'T', r['turn'], 'bulbe', r['bulb'], 'rang', r['rank'], 'chef fin', r['chief'][1] if r['chief'] and r['chief'][0] == r['turn'] else None, 'livre', r['book'], 'cur/rel', r['cur'], 'abs', [(a, b) for a, b, _ in r['abs']], 'as-is' if r['asis'] else '')
