"""Vérificateur tours-simules : relevé indépendant, par tour, depuis fight.json (actions) et logs.json (journal de l'IA).
Produit turns.pkl : une ligne par tour de mes poireaux (hors invocations)."""
import json, os, re, pickle, sys

DATA = '/home/user/Leekwars-AIs/LWGarden/Data/fights'
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'turns.pkl')
DMG = (101, 107, 108, 109, 110, 111)
STEP = re.compile(r"\[(\d+)>(\d+) (.*?) ?dmg (-?[\d.]+) heal (-?[\d.]+) danger (-?[\d.e+-]+) s (-?[\d.]+)(?: \(flee no shot -([\d.]+)\))?\]")
HIST = re.compile(r"\[History\] T(\d+) TP (-?\d+)/(-?\d+) MP (-?\d+)/(-?\d+) dealt (-?\d+) taken (-?\d+) passive (\d+)")
THREAT = re.compile(r"\[Threat\] (\d+)/(\d+) cells, danger max ([\d.]+) min ([\d.]+)")
MAPW = 18


def pos(cell):
    row, column = divmod(cell, 2 * MAPW - 1)
    x, y = (2 * column, 2 * row) if column < MAPW else (2 * (column - MAPW) + 1, 2 * row + 1)
    return (x + y) // 2, (y - x) // 2


def dist(a, b):
    (x1, y1), (x2, y2) = pos(a), pos(b)
    return abs(x1 - x2) + abs(y1 - y2)


def steps_of(text):
    out = []
    for m in STEP.finditer(text):
        body = m.group(3)
        out.append({'shot': int(m.group(1)), 'final': int(m.group(2)), 'body': body, 'dmg': float(m.group(4)), 'heal': float(m.group(5)),
                    'danger': float(m.group(6)), 's': float(m.group(7)), 'lethal': ' lethal' in ' ' + body,
                    'items': body.split(' ')[0] if body else '-'})
    return out


def log_blocks(logs, farmer):
    """Blocs de journal par entité : un bloc par tour (de TURN START à la ligne Operations)."""
    per = {}
    node = logs.get(str(farmer)) if isinstance(logs, dict) else None
    if not isinstance(node, dict):
        return per
    for key in sorted(node, key=lambda k: int(k)):
        for entry in node[key]:
            if not isinstance(entry, list) or len(entry) < 3:
                continue
            entity, text = entry[0], str(entry[2])
            blocks = per.setdefault(entity, [])
            if 'TURN START' in text or not blocks:
                blocks.append({'at': int(key), 'lines': []})
            blocks[-1]['lines'].append(text)
    return per


def parse_block(block):
    t = {'chosen': None, 'beams': [], 'hist': None, 'threat': None, 'planning': None, 'version': None, 'unchosen': None, 'passive': False,
         'nothing': False, 'depth': None, 'cut': [], 'stance': None, 'ops': None, 'work': None, 'levels': None, 'leader_plan': False}
    own = True
    for line in block['lines']:
        s = line.strip()
        if s.startswith('Version :'):
            t['version'] = s[len('Version :'):].strip().split(' ')[0]
        if s.startswith('[Book] planning ops'):
            if t['planning'] is None:
                t['planning'] = s
            own = False
            continue
        m = HIST.search(s)
        if m:
            t['hist'] = {'turn': int(m.group(1)), 'tp_used': int(m.group(2)), 'tp_avail': int(m.group(3)), 'mp_used': int(m.group(4)),
                         'mp_avail': int(m.group(5)), 'dealt': int(m.group(6)), 'taken': int(m.group(7)), 'passive': int(m.group(8))}
        m = re.search(r"Operations: (\d+)/(\d+)", s)
        if m:
            t['ops'] = int(m.group(1)) / int(m.group(2))
        if not own:
            continue
        if s.startswith('[Book] chosen'):
            st = steps_of(s)
            t['chosen'] = st[0] if st else None
        elif s.startswith('[Book] beam '):
            m = re.match(r"\[Book\] beam (-?[\d.]+):", s)
            if m:
                t['beams'].append({'score': float(m.group(1)), 'steps': steps_of(s), 'raw': s})
        elif s.startswith('[Book] unchosen'):
            t['unchosen'] = s
        elif s.startswith('[Threat]'):
            m = THREAT.search(s)
            if m:
                t['threat'] = {'cells': int(m.group(1)), 'max': float(m.group(3)), 'min': float(m.group(4))}
        elif s.startswith('[Book] profile'):
            m = re.search(r"depth (\d+), (\d+) plans, (\d+) work units", s)
            if m:
                t['depth'] = int(m.group(1)); t['work'] = int(m.group(3))
        elif s.startswith('[Book] ops:'):
            t['levels'] = s
        elif s.startswith('SEARCH CUT'):
            t['cut'].append(s)
        elif 'stance' in s and s.startswith('[EnemyMemory]'):
            t['stance'] = s
        if 'does nothing this turn' in s:
            t['nothing'] = True
        if 'passive approach' in s.lower():
            t['passive'] = True
    return t


def walk(folder):
    fid = int(folder)
    base = os.path.join(DATA, folder)
    try:
        meta = json.load(open(os.path.join(base, 'meta.json')))
        fight = json.load(open(os.path.join(base, 'fight.json')))
    except Exception:
        return []
    logs = None
    try:
        logs = json.load(open(os.path.join(base, 'logs.json')))
    except Exception:
        pass
    data = fight.get('data') or {}
    leeks = {l['id']: dict(l) for l in data.get('leeks', [])}
    farmer = meta.get('farmer_id')
    mine = {i for i, l in leeks.items() if l.get('farmer') == farmer and not l.get('summon')}
    if not mine:
        return []
    my_team = {leeks[i]['team'] for i in mine}
    cells = {i: l.get('cellPos') for i, l in leeks.items()}
    life = {i: l.get('life') for i, l in leeks.items()}
    alive = set(leeks)
    winner = fight.get('winner')
    outcome = 'draw' if winner in (0, None) else ('win' if winner in my_team else 'loss')
    turns = []
    open_turn = {}  # leek -> turn record awaiting the enemy phase
    actor = None
    turn_no = 1
    cur = None
    last_use_enemy = None
    for idx, a in enumerate(data.get('actions', [])):
        if not isinstance(a, list) or not a:
            continue
        k = a[0]
        if k == 6:
            turn_no = a[1]
        elif k == 7:
            actor = a[1]
            last_use_enemy = None
            if actor in mine:
                prev = open_turn.get(actor)
                if prev is not None:
                    prev['next_start'] = idx
                    prev['closed'] = True
                enemies = [e for e in alive if leeks[e]['team'] not in my_team]
                near = min(((dist(cells[actor], cells[e]), e) for e in enemies if cells.get(e) is not None), default=(None, None))
                cur = {'fight': fid, 'turn': turn_no, 'leek': leeks[actor]['name'], 'id': actor, 'level': leeks[actor].get('level'), 'start': idx,
                       'cell0': cells[actor], 'life0': life[actor], 'd0': near[0], 'outcome': outcome,
                       'enemies': len([e for e in enemies if not leeks[e].get('summon')]), 'enemy_summons': len([e for e in enemies if leeks[e].get('summon')]),
                       'dealt': 0, 'taken': 0, 'taken_poison': 0, 'enemy_weapon': 0, 'enemy_chip_hit': 0, 'enemy_turns': 0, 'enemy_moves': 0,
                       'closed': False, 'died': False, 'uses': [], 'says_before_action': 0, 'acted': False, 'start_poison': 0}
                turns.append(cur)
                open_turn[actor] = cur
            else:
                cur = None
                if leeks.get(actor, {}).get('team') not in my_team:
                    for rec in open_turn.values():
                        if rec is not None and not rec['closed'] and 'end' in rec:
                            rec['enemy_turns'] += 1
        elif k == 203:
            if cur is not None and not cur['acted']:
                cur['says_before_action'] += 1
        elif k == 10:
            cells[a[1]] = a[2]
            if cur is not None and a[1] == actor:
                cur['acted'] = True
            if leeks.get(a[1], {}).get('team') not in my_team:
                for rec in open_turn.values():
                    if rec is not None and not rec['closed'] and 'end' in rec:
                        rec['enemy_moves'] += 1
        elif k == 9:
            # [9, caster, new id, cell, ...]
            try:
                new = a[2]
                if new not in leeks:
                    leeks[new] = {'id': new, 'team': leeks[a[1]]['team'], 'summon': True, 'name': 'summon', 'farmer': leeks[a[1]].get('farmer')}
                alive.add(new); cells[new] = a[3]
            except Exception:
                pass
            if cur is not None:
                cur['acted'] = True
        elif k == 5:
            alive.discard(a[1])
            if a[1] in mine and open_turn.get(a[1]) is not None:
                open_turn[a[1]]['died'] = True
        elif k in (12, 16):
            if cur is not None:
                cur['acted'] = True
                cur['uses'].append((k, a[1]))
            if actor is not None and leeks.get(actor, {}).get('team') not in my_team:
                last_use_enemy = k
                if k == 16:
                    for rec in open_turn.values():
                        if rec is not None and not rec['closed'] and 'end' in rec:
                            rec['enemy_weapon'] += 1
        elif k in DMG:
            target, amount = a[1], a[2]
            life[target] = (life.get(target) or 0) - amount
            if target in mine:
                rec = open_turn.get(target)
                if rec is not None:
                    if 'end' in rec and not rec['closed']:
                        if k == 110:
                            rec['taken_poison'] += amount
                        else:
                            rec['taken'] += amount
                    elif cur is rec and not rec['acted']:
                        rec['start_poison'] += amount
            if leeks.get(target, {}).get('team') in my_team and actor is not None and leeks.get(actor, {}).get('team') not in my_team:
                if last_use_enemy == 12:
                    for rec in open_turn.values():
                        if rec is not None and not rec['closed'] and 'end' in rec:
                            rec['enemy_chip_hit'] += 1
                    last_use_enemy = None
            if cur is not None and leeks.get(target, {}).get('team') not in my_team:
                cur['dealt'] += amount
        elif k == 103:
            life[a[1]] = (life.get(a[1]) or 0) + a[2]
        elif k == 8:
            if cur is not None and a[1] == actor:
                cur['end'] = idx
                cur['cell1'] = cells[actor]
                cur['life1'] = life[actor]
                cur['tp_total'] = a[2] if len(a) > 2 else None
                enemies = [e for e in alive if leeks[e]['team'] not in my_team]
                near = min(((dist(cells[actor], cells[e]), e) for e in enemies if cells.get(e) is not None), default=(None, None))
                cur['d1'] = near[0]
                cur['enemy_cell1'] = cells.get(near[1]) if near[1] is not None else None
    # journaux
    blocks = log_blocks(logs, farmer) if logs is not None else {}
    version = None
    for leek in mine:
        parsed = [parse_block(b) for b in blocks.get(leek, [])]
        by_turn = {}
        for p in parsed:
            if p['version']:
                version = p['version']
            if p['hist'] is not None:
                by_turn[p['hist']['turn']] = p
        # Le n-ième tour du poireau porte le numéro de tour de son historique (T n) : appariement par numéro de tour de combat.
        mine_turns = [t for t in turns if t['id'] == leek]
        for t in mine_turns:
            p = by_turn.get(t['turn'])
            t['log'] = p
    for t in turns:
        t['version'] = version
        t['date'] = meta.get('date')
    return turns


def main():
    rows = []
    folders = sorted(os.listdir(DATA), key=lambda f: int(f) if f.isdigit() else 0)
    for folder in folders:
        if folder.isdigit():
            rows.extend(walk(folder))
    pickle.dump(rows, open(OUT, 'wb'))
    print('fights', len({r['fight'] for r in rows}), 'turns', len(rows), 'with log', sum(1 for r in rows if r.get('log')))
    from collections import Counter
    print(Counter(r['leek'] for r in rows))
    print(Counter((r['version'], r['leek']) for r in rows if r.get('log')).most_common(60))


if __name__ == '__main__':
    main()
