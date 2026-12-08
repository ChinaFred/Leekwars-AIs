"""Fiche 191 : ajoute aux paires (build191.py) les PV relus au rejeu (lives191.mjs) : PV de l'ennemi au début de ses tours j = 0 et j = 3
après ma décision (bord de l'horizon), ses PV max, PV de mon équipe et des ennemis au début de mon tour. Vérifie l'alignement des index.
python3 -I join191.py <meas.jsonl> <pairs.jsonl> <lives.jsonl> <sortie.jsonl>"""
import json, sys, collections, bisect
MEAS, PAIRS, LIVES, OUT = sys.argv[1:5]
H = 3
lives = {}
for line in open(LIVES):
    if line.strip():
        u = json.loads(line)
        lives[u['fight']] = {t[0]: t for t in u['turns']}
# Alignement : chaque début de tour de la mesure doit être un début de tour du rejeu, même entité.
bad = checked = 0
teams = {}
starts_of = {}
for line in open(MEAS):
    u = json.loads(line)
    res = u['result']
    if 'unplayable' in res:
        continue
    L = lives.get(u['fight'], {})
    ents = {e['id']: e for e in res['entities']}
    teams[(u['fight'], u['leek'])] = ents
    T = collections.defaultdict(list)
    for e in res['events']:
        if e[0] == 'T':
            checked += 1
            t = L.get(e[1])
            if t is None or t[1] != e[2]:
                bad += 1
            T[e[2]].append(e[1])
    starts_of[(u['fight'], u['leek'])] = T
print('débuts de tour vérifiés', checked, 'désalignés', bad)
out = open(OUT, 'w')
miss = collections.Counter()
for line in open(PAIRS):
    p = json.loads(line)
    L = lives.get(p['fight'], {})
    ents = teams[(p['fight'], p['planner'])]
    mine = ents[p['planner']]['team']
    T = starts_of[(p['fight'], p['planner'])]
    after = [t for t in T.get(p['e'], []) if t > p['start']]
    def life_at(idx, eid):
        t = L.get(idx)
        if t is None or str(eid) not in t[3]:
            return None
        return t[3][str(eid)]
    lj0 = life_at(after[0], p['e']) if len(after) > 0 else None
    lj3 = life_at(after[H], p['e']) if len(after) > H else None
    me = L.get(p['start'])
    p['life_j0'] = lj0[0] if lj0 else None
    p['life_h'] = lj3[0] if lj3 else None
    p['max_life'] = lj0[1] if lj0 else (lj3[1] if lj3 else None)
    # Poireaux ennemis vivants au bord de l'horizon (début de son tour j = 3) : 1 = il est le dernier, sa mort finit le combat.
    if len(after) > H and L.get(after[H]) is not None:
        th = L[after[H]][3]
        p['n_leeks_h'] = sum(1 for k in th if ents.get(int(k)) is not None and ents[int(k)]['team'] != mine and ents[int(k)]['farmer'] != -1
                             and not ents[int(k)]['summon'])
        p['ours_life_h'] = sum(l for k, (l, m) in th.items() if ents.get(int(k)) is not None and ents[int(k)]['team'] == mine)
    else:
        p['n_leeks_h'] = None
        p['ours_life_h'] = None
    if me is not None:
        ours = enemy = 0
        for k, (l, m) in me[3].items():
            e = ents.get(int(k))
            if e is None or e['farmer'] == -1:
                continue
            if e['team'] == mine:
                ours += l
            else:
                enemy += l
        p['ours_life'] = ours
        p['enemy_life'] = enemy
        p['life_check'] = me[3].get(str(p['e']), [None])[0]
    else:
        miss['décision absente'] += 1
    out.write(json.dumps(p) + '\n')
print(dict(miss))
