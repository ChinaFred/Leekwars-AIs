"""Reconstruction des tours de bulbe : puces prêtes, PT, cibles atteignables après déplacement (portée, vue)."""
import json, os, re, sys, math, collections, pickle
DIRS = ["/home/user/Leekwars-AIs/LWGarden/Data/hq-fights", "/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/fights36"]
CAT = json.load(open("/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/carte/chips.json"))["chips"]
ITEMS = json.load(open("/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/items-cache/items.json"))
TEMPL = {v["name"]: v for v in ITEMS["summons"]["summon_templates"].values()}
TPL2CHIP = {v["template"]: int(k) for k, v in CAT.items()}
DMG = (101, 108, 109, 110, 111)

# ---- grille (copie de grid.py, vérifiée contre Map.verifyLoS du moteur) ----
def build(m):
    width = m['width']; height = m['height']; rows = width * 2 - 1
    cells = {}; byxy = {}
    n = rows * height - (width - 1)
    for i in range(n):
        column = i % rows; line = i // rows
        y = line - (column % width)
        x = (i - (width - 1) * y) // width - width + 1
        east = not (line + 1 == height and column >= width) and column + 1 != width
        south = not (line + 1 == height and column >= width) and column != 0
        cells[i] = {'id': i, 'x': x, 'y': y, 'obs': False, 'east': east, 'south': south}
        byxy[(x, y)] = i
    for k, size in (m.get('obstacles') or {}).items():
        a = cells.get(int(k))
        if a is None: continue
        if size in (1, True): a['obs'] = True; continue
        if size != 2: a['obs'] = True; continue
        e = cells.get(a['id'] + width) if a['east'] else None
        s = cells.get(a['id'] + width - 1) if a['south'] else None
        se = cells.get(s['id'] + width) if (s and s['east']) else None
        if e is None or s is None or se is None: continue
        for c in (a, e, s, se): c['obs'] = True
    return cells, byxy

def md(cells, a, b): return abs(cells[a]['x'] - cells[b]['x']) + abs(cells[a]['y'] - cells[b]['y'])

def los(cells, byxy, start, end, occ):
    s = cells[start]; t = cells[end]
    a = abs(s['y'] - t['y']); b = abs(s['x'] - t['x'])
    dx = -1 if s['x'] > t['x'] else 1
    dy = 1 if s['y'] < t['y'] else -1
    path = []
    if b == 0: path += [0, a + 1]
    else:
        d = a / b / 2; h = 0
        for i in range(b):
            y = 0.5 + (i * 2 + 1) * d
            path += [h, math.ceil(y - 0.00001) - h]
            h = math.floor(y + 0.00001)
        path += [h, a + 1 - h]
    for p in range(0, len(path), 2):
        for i in range(path[p + 1]):
            c = byxy.get((s['x'] + (p // 2) * dx, s['y'] + (path[p] + i) * dy))
            if c is None or cells[c]['obs']: return False
            if c in occ:
                if c == start: continue
                if c == end: return True
                return False
    return True

def reach(cells, byxy, frm, mp, occ):
    seen = {frm: 0}; q = collections.deque([frm])
    while q:
        c = q.popleft()
        if seen[c] >= mp: continue
        x, y = cells[c]['x'], cells[c]['y']
        for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            n = byxy.get((nx, ny))
            if n is None or n in seen or cells[n]['obs'] or n in occ: continue
            seen[n] = seen[c] + 1; q.append(n)
    return seen

def range_ok(cells, c, t, chip):
    dx = cells[c]['x'] - cells[t]['x']; dy = cells[c]['y'] - cells[t]['y']; d = abs(dx) + abs(dy)
    if d < chip['min_range'] or d > chip['max_range']: return False
    if c == t: return True
    lt = chip['launch_type']
    if (lt & 1) == 0 and (dx == 0 or dy == 0): return False
    if (lt & 2) == 0 and abs(dx) == abs(dy): return False
    if (lt & 4) == 0 and abs(dx) != abs(dy) and dx != 0 and dy != 0: return False
    return True

AREA_R = {1: 0, 3: 1, 4: 2, 5: 3}

def version_of(logs_text):
    m = re.search(r"Version : (\d+)", logs_text)
    return m.group(1) if m else None

def logs_by_index(L):
    by = collections.defaultdict(list)
    for fk, fv in (L or {}).items():
        if not isinstance(fv, dict): continue
        for k, ents in fv.items():
            for e in ents:
                if isinstance(e, list) and len(e) > 2: by[int(k)].append(e[2])
    return by

def dmg_estimate(chip, strength, rel, absd, power=1.0):
    tot = 0
    for e in chip['effects']:
        if e['id'] == 1:
            base = (e['value1'] + e['value2'] / 2) * (1 + max(0, strength) / 100) * power
            tot += max(0, base * (1 - rel / 100) - absd)
    return tot

def kind_of(chip):
    ids = {e['id'] for e in chip['effects']}
    if 1 in ids: return 'damage'
    if 2 in ids: return 'heal'
    if ids & {6, 5, 37, 54}: return 'shield'
    if ids & {3, 38, 4, 41, 8, 32, 7, 31}: return 'boost'
    return 'other'

def process(fid, D):
    p = f"{D}/{fid}"
    meta = json.load(open(f"{p}/meta.json")); ltext = open(f"{p}/logs.json").read()
    ver = version_of(ltext)
    fight = json.load(open(f"{p}/fight.json")); d = fight["data"]
    L = json.loads(ltext); lbi = logs_by_index(L)
    me = meta.get("farmer_id")
    ents = {l["id"]: dict(l) for l in d["leeks"]}
    ourteam = next(l["team"] for l in d["leeks"] if l.get("farmer") == me)
    cells, byxy = build(d["map"])
    cell = {i: l.get("cellPos") for i, l in ents.items()}
    life = {i: l["life"] for i, l in ents.items()}; maxl = dict(life)
    alive = {i for i, l in ents.items() if not l.get("summon")}
    effects = {}  # uid -> [target, type, value, caster, chipid]
    cds = collections.defaultdict(dict)  # bulb -> chipid -> remaining
    turns = []; cur = None; actor = None; tn = 1
    dmg_events = []; turn_starts = []
    def stat_sum(target, types):
        return sum(v[2] for v in effects.values() if v[0] == target and v[1] in types)
    A = d["actions"]
    for idx, a in enumerate(A):
        if not isinstance(a, list) or not a: continue
        k = a[0]
        if k == 6: tn = a[1]
        elif k == 7:
            if cur is not None: cur['end'] = cur.get('end', idx - 1)
            actor = a[1]; cur = None
            turn_starts.append((idx, actor, tn))
            e = ents.get(actor)
            if e and e.get("summon"):
                # recharge : décrémentée au début du tour de l'entité
                cd = cds[actor]
                for c in list(cd):
                    cd[c] -= 1
                    if cd[c] <= 0: del cd[c]
                cur = {'fid': fid, 'ver': ver, 'test': bool(meta.get('test')), 'account': meta.get('account'),
                       'turn': tn, 'id': actor, 'model': e['name'], 'ours': e.get('farmer') == me,
                       'owner': e.get('owner'), 'team': e['team'], 'start': idx,
                       'cell0': cell[actor], 'mp': e['mp'], 'tp': e['tp'], 'cds': dict(cd),
                       'str': e.get('strength', 0) + stat_sum(actor, (3, 38)) - stat_sum(actor, (19, 65)),
                       'state': {i: (cell[i], life[i], maxl[i], ents[i]['team'], bool(ents[i].get('summon')),
                                     stat_sum(i, (5, 54)), stat_sum(i, (6, 37)), ents[i]['name'], ents[i].get('owner'))
                                 for i in alive if cell.get(i) is not None},
                       'chips': [], 'moves': [], 'mp_used': 0,
                       'helmeted': sorted({v[0] for v in effects.values() if v[4] == 21})}
                turns.append(cur)
        elif k == 8:
            if cur is not None and a[1] == actor:
                cur['end'] = idx; cur['tp_end'] = a[2]; cur['mp_end'] = a[3]; cur['cell1'] = cell[actor]
        elif k == 9:
            if len(a) > 4 and a[4] is not None and a[4] > 0:
                alive.add(a[2]); cell[a[2]] = a[3]
                if a[2] in ents: life[a[2]] = ents[a[2]]['life']; maxl[a[2]] = ents[a[2]]['life']
        elif k == 10:
            cell[a[1]] = a[2]
            if cur is not None and a[1] == actor: cur['mp_used'] += len(a[3]); cur['moves'].append(a[2])
        elif k == 5:
            alive.discard(a[1])
        elif k == 12:
            chipid_any = TPL2CHIP.get(a[1])
            eff = {e['id'] for e in CAT[str(chipid_any)]['effects']} if chipid_any is not None else set()
            if len(a) > 3 and a[3] is not None and a[3] > 0 and actor is not None:
                if 10 in eff:
                    cell[actor] = a[2]
                elif 11 in eff:
                    other = [i for i in alive if cell.get(i) == a[2]]
                    if other:
                        cell[other[0]], cell[actor] = cell[actor], a[2]
            if cur is not None:
                chipid = TPL2CHIP.get(a[1])
                occ_at = [i for i in alive if cell.get(i) == a[2]]
                tgt = occ_at[0] if occ_at else None
                cur['chips'].append((chipid, a[2], a[3], tgt, None if tgt is None else (ents[tgt]['team'] == cur['team'], bool(ents[tgt].get('summon')))))
                if chipid is not None and CAT[str(chipid)]['cooldown'] > 0:
                    cds[actor][chipid] = CAT[str(chipid)]['cooldown']
        elif k == 16:
            if cur is not None: cur['chips'].append(('weapon', a[1] if len(a) > 1 else None, None))
        elif k in DMG:
            dmg_events.append((idx, actor, k, a[1], a[2]))
            t = a[1]; life[t] = life.get(t, 0) - a[2]
            if len(a) > 3 and a[3]: maxl[t] = maxl.get(t, 0) - a[3]
        elif k == 103:
            life[a[1]] = min(maxl.get(a[1], 0), life.get(a[1], 0) + a[2])
        elif k in (104, 112):
            life[a[1]] = life.get(a[1], 0) + a[2]; maxl[a[1]] = maxl.get(a[1], 0) + a[2]
        elif k == 107:
            maxl[a[1]] = maxl.get(a[1], 0) - a[2]
        elif k in (301, 302):
            effects[a[2]] = [a[4], a[5], a[6], a[3], a[1]]
        elif k == 303:
            effects.pop(a[1], None)
        elif k == 304:
            if a[1] in effects: effects[a[1]][2] = a[2]
    for t in turns:
        if 'end' not in t: t['end'] = t['start'] + 1
        t['logs'] = [x for i in range(t['start'], t['end'] + 1) for x in lbi.get(i, [])]
        # TP/PM disponibles : ceux de END_TURN (total, buffs compris)
        t['TP'] = t.get('tp_end', t['tp']); t['MP'] = t.get('mp_end', t['mp'])
        analyse_turn(t, cells, byxy)
    extra = {'dmg': dmg_events, 'starts': turn_starts, 'ents': {i: {'name': e['name'], 'team': e['team'], 'summon': bool(e.get('summon')), 'farmer': e.get('farmer'), 'resistance': e.get('resistance'), 'level': e.get('level'), 'owner': e.get('owner')} for i, e in ents.items()}, 'ourteam': ourteam}
    return turns, fight, meta, extra

def analyse_turn(t, cells, byxy):
    model = TEMPL.get(t['model'])
    if model is None:
        t['ready'] = None; t['opts'] = []; t['cast'] = [c for c in t['chips'] if c[0] != 'weapon']; t['d_leek'] = t['d_any'] = None
        return
    st = t['state']; me = t['id']; frm = t['cell0']
    occ = {v[0] for i, v in st.items()}
    z = reach(cells, byxy, frm, t['MP'], occ - {frm})
    t['reach'] = len(z)
    ready = []
    for cid in model['chips']:
        ch = CAT[str(cid)]
        if cid in t['cds']: continue
        if ch['cost'] > t['TP']: continue
        ready.append(cid)
    t['ready'] = ready
    t['owned'] = list(model['chips'])
    enemies = {i: v for i, v in st.items() if v[3] != t['team'] and v[1] > 0}
    allies = {i: v for i, v in st.items() if v[3] == t['team'] and v[1] > 0}
    opts = []  # (kind, chip, target, tsummon, est, steps)
    for cid in ready:
        ch = CAT[str(cid)]; kind = kind_of(ch); R = AREA_R.get(ch['area'], 0)
        if kind == 'damage':
            for eid, v in enemies.items():
                best = None
                tcell = v[0]
                cand_targets = [(tcell, 1.0)]
                if R > 0:
                    for c2, cc in cells.items():
                        if cc['obs'] or c2 == tcell: continue
                        dd = md(cells, c2, tcell)
                        if dd <= R: cand_targets.append((c2, max(0, 1 - 0.2 * dd)))
                for c, steps in z.items():
                    o = (occ - {frm}) | {c}
                    for tc, power in cand_targets:
                        if not range_ok(cells, c, tc, ch): continue
                        if ch['los'] and not los(cells, byxy, c, tc, o): continue
                        est = dmg_estimate(ch, t['str'], v[5], v[6], power)
                        if best is None or (est, -steps) > (best[0], -best[1]): best = (est, steps, c, tc)
                if best:
                    opts.append(('damage', cid, eid, v[4], best[0], best[1]))
                    t.setdefault('shots', []).append((cid, eid, v[4], best[0], best[1], best[2], best[3]))
        elif kind == 'heal':
            for aid, v in allies.items():
                miss = v[2] - v[1]
                if miss < 10: continue
                for c, steps in z.items():
                    o = (occ - {frm}) | {c}
                    tc = c if aid == me else v[0]
                    if not range_ok(cells, c, tc, ch): continue
                    if ch['los'] and not los(cells, byxy, c, tc, o): continue
                    opts.append(('heal', cid, aid, v[4], miss, steps)); break
        elif kind in ('boost', 'shield'):
            for aid, v in allies.items():
                if aid == me: continue  # self : séparé
                if v[4]: continue       # boost/bouclier sur un autre bulbe : ignoré
                if kind == 'shield' and cid == 21 and aid in t['helmeted']: continue  # casque déjà posé (non cumulable)
                for c, steps in z.items():
                    o = (occ - {frm}) | {c}
                    if not range_ok(cells, c, v[0], ch): continue
                    if ch['los'] and not los(cells, byxy, c, v[0], o): continue
                    # menace : ennemi poireau à <= 12 cases de l'allié
                    thr = min([md(cells, v[0], e[0]) for e in enemies.values() if not e[4]] or [99])
                    opts.append((kind, cid, aid, False, thr, steps)); break
            if kind == 'shield' and not (cid == 21 and me in t['helmeted']):
                thr = min([md(cells, frm, e[0]) for e in enemies.values()] or [99])
                opts.append(('shield_self', cid, me, True, thr, 0))
    t['opts'] = opts
    # diagnostic des puces de dégâts prêtes sur les poireaux ennemis : hors portée même après déplacement, à portée sans vue
    diag = {}
    for cid in ready:
        ch = CAT[str(cid)]
        if kind_of(ch) != 'damage': continue
        R = AREA_R.get(ch['area'], 0)
        for eid, v in enemies.items():
            dmin = min(md(cells, c, v[0]) for c in z)
            inr = any(range_ok(cells, c, v[0], ch) for c in z) or (R > 0 and any(ch['min_range'] <= md(cells, c, v[0]) <= ch['max_range'] + R for c in z))
            hit = any(o[0] == 'damage' and o[1] == cid and o[2] == eid for o in opts)
            st_ = 'hit' if hit else ('los' if inr else 'range')
            prev = diag.get(eid)
            order = {'hit': 2, 'los': 1, 'range': 0}
            if prev is None or order[st_] > order[prev[0]]: diag[eid] = (st_, dmin, v[5], v[6])
    t['diag'] = diag
    t['cast'] = [c for c in t['chips'] if c[0] != 'weapon']
    # distance initiale à l'ennemi poireau le plus proche
    t['d_leek'] = min([md(cells, frm, e[0]) for e in enemies.values() if not e[4]] or [None], key=lambda x: 99 if x is None else x)
    c1 = t.get('cell1', frm)
    t['d_leek_end'] = min([md(cells, c1, e[0]) for e in enemies.values() if not e[4]] or [None], key=lambda x: 99 if x is None else x)
    t['d_owner0'] = md(cells, frm, st[t['owner']][0]) if t.get('owner') in st else None
    t['d_owner1'] = md(cells, c1, st[t['owner']][0]) if t.get('owner') in st else None
    t['best_reach_d'] = min([min(md(cells, c, e[0]) for c in z) for e in enemies.values() if not e[4]] or [None], key=lambda x: 99 if x is None else x)
    t['d_any'] = min([md(cells, frm, e[0]) for e in enemies.values()] or [None], key=lambda x: 99 if x is None else x)
    t['d_any_end'] = min([md(cells, c1, e[0]) for e in enemies.values()] or [None], key=lambda x: 99 if x is None else x)
    t['best_reach_any'] = min([min(md(cells, c, e[0]) for c in z) for e in enemies.values()] or [None], key=lambda x: 99 if x is None else x)
    # distance de marche (BFS sans occupants) du bulbe à la case la plus proche de chaque ennemi : pas nécessaires
    t['enemies0'] = {i: (v[0], v[4], v[1], v[5], v[6], v[7]) for i, v in enemies.items()}
    t['allies0'] = {i: (v[0], v[4], v[1], v[2], v[7]) for i, v in allies.items()}

if __name__ == "__main__":
    want = set(sys.argv[1].split(","))
    out = []
    for D in DIRS:
        for fid in sorted(os.listdir(D)):
            try:
                ltext = open(f"{D}/{fid}/logs.json").read()
            except Exception: continue
            v = version_of(ltext)
            if v not in want: continue
            try:
                turns, fight, meta, extra = process(fid, D)
            except Exception as ex:
                import traceback; traceback.print_exc()
                print("ERR", fid, ex, file=sys.stderr); continue
            for t in turns: t.pop('state', None)
            test = bool(meta.get('test')) or fight.get('context') == 0
            out.append({'fid': fid, 'dir': D, 'ver': v, 'test': test, 'account': meta.get('account'), 'type': fight.get('type'),
                        'winner': fight.get('winner'), 'turns': turns, **extra})
    pickle.dump(out, open(sys.argv[2], "wb"))
    print(len(out), "combats,", sum(len(f['turns']) for f in out), "tours de bulbe")
