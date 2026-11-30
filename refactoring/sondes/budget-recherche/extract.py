"""Extraction indépendante (vérificateur budget-recherche) : un enregistrement par tour de NOTRE poireau (hors bulbes).
Lecture seule sur le dépôt. Sortie : turns.json dans ce dossier."""
import json, os, re, sys, bisect
DATA = '/home/user/Leekwars-AIs/LWGarden/Data'
PUBS = sorted(json.load(open(os.path.join(DATA, 'publications.json'))), key=lambda r: r['published_at'])
def version_of(date):
    sel = None
    for r in PUBS:
        if r['published_at'] <= date: sel = r
    return sel
OPS = re.compile(r'^Operations: (\d+)/(\d+)')
BOOKOPS = re.compile(r'^\[Book\] ops: prepare (-?\d+), beam (-?\d+)')
LEVEL = re.compile(r'(\d+):(\d+)n/(-?\d+)(!?)')
PROFILE = re.compile(r'^\[Book\] profile .*?: depth (\d+), (\d+) plans, (\d+) work units, (\d+) tables(.*)$')
CUT = re.compile(r'^SEARCH CUT \[([^\]]*)\] cause=(.*?)(?: ops=(\d+)/(\d+))?(?: (profondeur=.*|repli=.*))?$')
PLANNING = re.compile(r'^\[Book\] planning ops: (-?\d+), (.*)$')
BEAM = re.compile(r'^\[Book\] beam (-?[\d.]+): (.*)$')
out = []
fights = []
for name in sorted(os.listdir(os.path.join(DATA, 'fights'))):
    p = os.path.join(DATA, 'fights', name)
    try:
        meta = json.load(open(os.path.join(p, 'meta.json'))); fight = json.load(open(os.path.join(p, 'fight.json'))); logs = json.load(open(os.path.join(p, 'logs.json')))
    except Exception as e:
        print('skip', name, e, file=sys.stderr); continue
    data = fight.get('data') or {}
    leeks = {l['id']: l for l in data.get('leeks') or []}
    farmer = meta.get('farmer_id')
    mine = {i for i, l in leeks.items() if l.get('farmer') == farmer}
    v = version_of(meta['date'])
    acts = data.get('actions') or []
    # segments de tour : action 7 = début du tour d'une entité, 6 = nouveau tour de jeu
    starts = []; turn_no = 1
    for idx, a in enumerate(acts):
        if not isinstance(a, list) or not a: continue
        if a[0] == 6 and len(a) > 1: turn_no = a[1]
        elif a[0] == 7 and len(a) > 1: starts.append((idx, a[1], turn_no))
    idxs = [s[0] for s in starts]
    by = {}
    flat = logs.get(str(farmer)) if isinstance(logs, dict) else None
    for far, fl in (logs.items() if isinstance(logs, dict) else []):
        if not isinstance(fl, dict): continue
        for key, entries in fl.items():
            try: ki = int(key)
            except Exception: continue
            for e in entries if isinstance(entries, list) else []:
                if isinstance(e, list) and len(e) > 2 and isinstance(e[2], str):
                    pos = bisect.bisect_right(idxs, ki) - 1
                    if pos < 0: continue
                    by.setdefault(pos, []).append((e[0], e[2]))
    mynames = sorted({leeks[i]['name'] for i in mine if not leeks[i].get('summon')})
    fights.append({'fight': int(name), 'date': meta['date'], 'version': v['id'] if v else None, 'leeks': mynames,
                   'n_my_leeks': sum(1 for i in mine if not leeks[i].get('summon')), 'cores': [leeks[i].get('cores') for i in mine if not leeks[i].get('summon')],
                   'context': fight.get('context'), 'type': fight.get('type'), 'n_leeks': sum(1 for l in leeks.values() if not l.get('summon'))})
    for pos, (idx, actor, tno) in enumerate(starts):
        if actor not in mine: continue
        l = leeks[actor]
        rec = {'fight': int(name), 'date': meta['date'], 'version': v['id'] if v else None, 'actor': actor, 'name': l.get('name'), 'summon': bool(l.get('summon')),
               'level': l.get('level'), 'cores': l.get('cores'), 'turn': tno, 'ops': None, 'max': None, 'books': [], 'cuts': [], 'planning': None, 'lines': 0}
        cur_beams = []
        pending = None
        for ent, text in by.get(pos, []):
            if ent != actor: continue
            rec['lines'] += 1
            t = text.strip('\n')
            m = OPS.match(t)
            if m: rec['ops'] = int(m.group(1)); rec['max'] = int(m.group(2)); continue
            m = CUT.match(t)
            if m: rec['cuts'].append({'origin': m.group(1), 'cause': m.group(2), 'ops': int(m.group(3)) if m.group(3) else None, 'detail': m.group(5) or '', 'nbooks': len(rec['books'])}); continue
            m = PROFILE.match(t)
            if m: pending = {'depth': int(m.group(1)), 'plans': int(m.group(2)), 'work': int(m.group(3)), 'tables': int(m.group(4)), 'tail': m.group(5)}; continue
            m = BOOKOPS.match(t)
            if m:
                b = {'prepare': int(m.group(1)), 'beam': int(m.group(2)), 'levels': [], 'beams': [], 'after_planning': rec['planning'] is not None}
                if 'levels' in t:
                    for lm in LEVEL.finditer(t.split('levels', 1)[1]):
                        b['levels'].append({'k': int(lm.group(1)), 'nodes': int(lm.group(2)), 'ops': int(lm.group(3)), 'cut': lm.group(4) == '!'})
                if pending: b.update(pending); pending = None
                rec['books'].append(b); continue
            m = BEAM.match(t)
            if m and rec['books']: rec['books'][-1]['beams'].append(m.group(2)); continue
            m = PLANNING.match(t)
            if m: rec['planning'] = int(m.group(1)); rec['planning_kind'] = m.group(2); continue
        out.append(rec)
here = os.path.dirname(os.path.abspath(__file__))
json.dump(out, open(os.path.join(here, 'turns.json'), 'w'))
json.dump(fights, open(os.path.join(here, 'fights.json'), 'w'))
print(len(out), 'tours,', len(fights), 'combats')
