import json, os, re, sys
D = "/home/user/Leekwars-AIs/LWGarden/Data/hq-fights"
MAPW = 18
def pos(cell):
    row = cell // (2*MAPW-1); col = cell - row*(2*MAPW-1)
    x, y = (2*col, 2*row) if col < MAPW else (2*(col-MAPW)+1, 2*row+1)
    return ((x+y)//2, (y-x)//2)
def dist(a, b):
    (x1,y1),(x2,y2) = pos(a), pos(b); return abs(x1-x2)+abs(y1-y2)
DMG = (101, 108, 109, 110, 111)
def turns(fid, me='GrosPoivreau'):
    p = os.path.join(D, str(fid))
    f = json.load(open(os.path.join(p, 'fight.json'))); d = f['data']
    logs = {}
    lp = os.path.join(p, 'logs.json')
    if os.path.exists(lp):
        L = json.load(open(lp))
        for farmer, byact in L.items():
            for k, arr in byact.items():
                logs.setdefault(int(k), []).extend(arr)
    ent = {l['id']: dict(l) for l in d['leeks']}
    life = {i: l['life'] for i, l in ent.items()}
    maxl = {i: l['life'] for i, l in ent.items()}
    cell = {i: l['cellPos'] for i, l in ent.items()}
    gid = [i for i, l in ent.items() if l['name'] == me and not l['summon']][0]
    team = ent[gid]['team']
    foes = [i for i, l in ent.items() if l['team'] != team and not l['summon']]
    rows = []; cur = None; turn = 1; rec = None
    for idx, a in enumerate(d['actions']):
        t = a[0]
        if t == 6: turn = a[1]
        elif t == 7:
            cur = a[1]
            if cur == gid:
                foe = min((x for x in foes if life[x] > 0), key=lambda x: dist(cell[gid], cell[x]), default=foes[0])
                rec = dict(fid=fid, turn=turn, hp=life[gid], maxhp=maxl[gid], foe=ent[foe]['name'], foehp=life[foe], foemax=maxl[foe],
                           d0=dist(cell[gid], cell[foe]), logs=[], taken_after=0, foe_heal_after=0, dealt=0, foe_cell0=cell[foe], foe_id=foe)
                rows.append(rec)
            elif rec is not None and cur in foes:
                pass
        elif t == 9:
            sid = a[2]; c = a[3]
            if sid not in ent:
                ent[sid] = dict(name='summon', team=None, summon=True)
            cell[sid] = c
            life.setdefault(sid, 0)
        elif t == 10:
            cell[a[1]] = a[2]
            if rec is not None and cur == gid: rec['acted'] = True
        elif t in DMG:
            tgt, amt = a[1], a[2]
            life[tgt] = life.get(tgt, 0) - amt
            if rec is not None:
                if tgt == gid and (cur != gid or t in (110, 111)):
                    tgt_rec = rec
                    if cur == gid and t in (110, 111) and len(rows) >= 2 and rows[-1] is rec and not rec.get('acted'):
                        tgt_rec = rows[-2]
                    tgt_rec['taken_after'] += amt
                if cur == gid and tgt in foes: rec['dealt'] += amt
        elif t == 103:
            tgt, amt = a[1], a[2]
            life[tgt] = life.get(tgt, 0) + amt
            if rec is not None and tgt in foes and cur != gid: rec['foe_heal_after'] += amt
        elif t == 104:
            tgt, amt = a[1], a[2]
            life[tgt] = life.get(tgt, 0) + amt; maxl[tgt] = maxl.get(tgt, 0) + amt
        elif t in (12, 16, 13) and rec is not None and cur == gid:
            rec['acted'] = True
            if t == 16 or t == 12: pass
            continue_flag = True
        elif t == 8 and cur == gid and rec is not None:
            foe = rec['foe_id']
            rec['d1'] = dist(cell[gid], cell[foe])
        if idx in logs and cur == gid and rec is not None:
            for e in logs[idx]:
                if isinstance(e, list) and len(e) >= 3 and e[0] == 0 or (isinstance(e, list) and len(e)>=3):
                    rec['logs'].append(e[2] if len(e) >= 3 else str(e))
    return rows, f
def grab(logs, prefix):
    return [l for l in logs if isinstance(l, str) and l.startswith(prefix)]
def summarize(r):
    h = grab(r['logs'], '[History]')
    m = re.match(r'\[History\] T\d+ TP (-?\d+)/(-?\d+) MP (-?\d+)/(-?\d+) dealt (-?\d+) taken (-?\d+) passive (\d+) \|\s?(.*)', h[-1]) if h else None
    r['tpu'], r['tpa'], r['mpu'], r['mpa'] = (int(m.group(i)) for i in (1,2,3,4)) if m else (None,)*4
    r['acts'] = m.group(8) if m else ''
    ch = grab(r['logs'], '[Book] chosen')
    r['chosen'] = ch[-1] if ch else ''
    un = grab(r['logs'], '[Book] unchosen')
    r['unchosen'] = un[-1] if un else ''
    dg = grab(r['logs'], '[Book] danger by enemy')
    r['danger'] = dg[-1] if dg else ''
    bm = grab(r['logs'], '[Book] beam')
    r['beam'] = bm[0] if bm else ''
    return r
if __name__ == '__main__':
    fid = sys.argv[1]
    rows, f = turns(fid)
    for r in rows:
        summarize(r)
        print(f"T{r['turn']:2} hp {r['hp']}/{r['maxhp']} {r['foe']} {r['foehp']}/{r['foemax']} d {r['d0']}->{r.get('d1')} TP {r['tpu']}/{r['tpa']} MP {r['mpu']}/{r['mpa']} dealt {r['dealt']} takenAfter {r['taken_after']} foeHealAfter {r['foe_heal_after']} | {r['acts']}")
        if len(sys.argv) > 2:
            print('   ', r['chosen'][:300]); print('   ', r['unchosen'][:300]); print('   ', r['danger'][:200])
