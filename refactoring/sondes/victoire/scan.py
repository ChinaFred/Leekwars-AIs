"""Recompte indépendant : tours où un enchaînement terminal au tour 1 (tous les ennemis morts) est dans le faisceau journalisé
et n'est pas retenu ; puis tours où une étape qui tue le dernier ennemi existait (unchosen with more damage) sans être retenue."""
import json, os, re, sys, pickle
sys.path.insert(0, '/home/user/Leekwars-AIs/LWGarden/src')
import FightArchive
DATA = '/home/user/Leekwars-AIs/LWGarden/Data'
pubs = FightArchive.load_publications(DATA)
STEP = re.compile(r'\[([^\[\]]*)\]')
NUM = r'(-?[\d.]+(?:e-?\d+)?)'
STEP_FIELDS = re.compile(r'^(\d+)>(\d+) (.*?) dmg ' + NUM + r' heal ' + NUM + r' danger ' + NUM + r' s ' + NUM + r'(?: \((.*)\))?$')
def parse_step(body):
    m = STEP_FIELDS.match(body)
    if not m: return None
    return dict(shot=int(m.group(1)), final=int(m.group(2)), actions=m.group(3), dmg=float(m.group(4)), heal=float(m.group(5)),
                danger=float(m.group(6)), s=float(m.group(7)), note=m.group(8), body=body)
def parse_beam(text):
    m = re.match(r'^\[Book\] beam ' + NUM + r': (.*)$', text)
    if not m: return None
    steps = [parse_step(b) for b in STEP.findall(m.group(2))]
    return dict(score=float(m.group(1)), steps=steps, raw=text)
def weights_of(text):
    w = {}
    for key in ('attack', 'kill', 'defense', 'shield', 'selfHeal', 'allyHeal', 'allyBoost', 'progress', 'survival'):
        m = re.search(key + r' ' + NUM, text)
        if m: w[key] = float(m.group(1).rstrip('.'))
    d = re.search(r': depth (\d+), (\d+) plans', text)
    return w, (int(d.group(1)) if d else None)

def life_tracker(fight):
    """Rend, pour chaque indice d'action, les PV de chaque entité AVANT l'action."""
    data = fight['data']
    leeks = {l['id']: l for l in data['leeks']}
    life = {i: l['life'] for i, l in leeks.items()}
    alive = {i for i, l in leeks.items() if not l.get('summon')}
    snaps = []
    turn = 1; turns = []
    for a in data['actions']:
        snaps.append((dict(life), set(alive)))
        turns.append(turn)
        k = a[0]
        if k == 6: turn = a[1]
        elif k in (101, 108, 109, 110, 111): life[a[1]] = life.get(a[1], 0) - a[2]
        elif k == 103: life[a[1]] = life.get(a[1], 0) + a[2]
        elif k == 104: life[a[1]] = life.get(a[1], 0) + a[2]
        elif k == 9: alive.add(a[2]); 
        elif k == 5: alive.discard(a[1]); life[a[1]] = 0
    return leeks, snaps, turns

rows = []
for meta in FightArchive.list_archived_fights(DATA):
    fid = meta['fight_id']
    try:
        logs = json.load(open(f'{DATA}/fights/{fid}/logs.json'))
        fight = json.load(open(f'{DATA}/fights/{fid}/fight.json'))
    except Exception as e:
        continue
    farmer = meta.get('farmer_id')
    rec = FightArchive.version_for_fight(pubs, meta.get('account'), meta.get('date'))
    ver = rec['id'] if rec else '?'
    outcome = FightArchive.fight_outcome(fight, farmer)
    leeks, snaps, turns = life_tracker(fight)
    mine = {i for i, l in leeks.items() if l.get('farmer') == farmer}
    my_teams = {leeks[i]['team'] for i in mine}
    actions = fight['data']['actions']
    for fkey, v in logs.items():
        if not isinstance(v, dict): continue
        # aplatis en (index, entity, text)
        flat = []
        for idx in sorted(v, key=int):
            for e in v[idx]:
                if isinstance(e, list) and len(e) > 2 and isinstance(e[2], str): flat.append((int(idx), e[0], e[2]))
        # blocs de recherche
        i = 0
        while i < len(flat):
            idx, ent, text = flat[i]
            if text.startswith('[Book] profile'):
                w, depth = weights_of(text)
                block = dict(fight=fid, version=ver, outcome=outcome, idx=idx, entity=ent, weights=w, depth=depth, beams=[], chosen=None, nothing=False,
                             unchosen=None, after=None, heal_line=None, leek=leeks.get(ent, {}).get('name'), turn=turns[min(idx, len(turns) - 1)])
                # ligne de soin ennemi juste avant
                if i > 0 and flat[i - 1][2].startswith('[Book] enemy heal'): block['heal_line'] = flat[i - 1][2]
                j = i + 1
                while j < len(flat) and flat[j][2].startswith('[Book]') and not flat[j][2].startswith('[Book] profile') and not flat[j][2].startswith('[Book] enemy heal'):
                    t = flat[j][2]
                    if t.startswith('[Book] beam'): block['beams'].append(parse_beam(t))
                    elif t.startswith('[Book] chosen'):
                        m = STEP.search(t[len('[Book] chosen'):]); block['chosen'] = parse_step(m.group(1)) if m else None; block['chosen_raw'] = t
                    elif t.startswith('[Book] best sequence does nothing'): block['nothing'] = True
                    elif t.startswith('[Book] unchosen'): block['unchosen'] = t
                    elif t.startswith('[Book] planning ops'): block['planning'] = t
                    j += 1
                block['after'] = flat[j][2] if j < len(flat) else None
                # PV des ennemis au moment de la recherche
                life, alive = snaps[min(idx, len(snaps) - 1)]
                foes = {e: life[e] for e in alive if leeks[e]['team'] not in my_teams and life.get(e, 0) > 0}
                block['foes'] = foes
                block['foe_names'] = {e: leeks[e]['name'] for e in foes}
                block['foe_summon'] = {e: bool(leeks[e].get('summon')) for e in foes}
                block['my_life'] = life.get(ent)
                block['my_max'] = leeks.get(ent, {}).get('life')
                rows.append(block)
                i = j
            else:
                i += 1
pickle.dump(rows, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'blocks.pkl'), 'wb'))
print('combats avec recherche du livre:', len({r['fight'] for r in rows}), 'recherches:', len(rows))
print('dont profondeur >= 2:', sum(1 for r in rows if (r['depth'] or 0) >= 2))
