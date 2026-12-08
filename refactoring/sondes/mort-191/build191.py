"""Fiche 191, extraction : ce qu'un ennemi vivant ôte ensuite à mon équipe, au-delà de l'horizon du faisceau.

Entrée : la mesure de la fiche 185 (meas.jsonl de drive185.mjs + meas185.mjs : à chaque tour de nos planificateurs, part de chaque ennemi sur
la case de chacune de nos entités, PV des ennemis, fraction apprise ; événements du combat : débuts de tour, coups par attaquant, poison
réparti sur ses lanceurs, morts).
Sortie : une ligne JSON par paire (tour de décision d'un de nos POIREAUX, ennemi vivant), avec
  - les traits du tour de décision : part de l'ennemi sur ma case, sur celles de mes poireaux alliés, de nos bulbes ; ses PV ; ses dégâts
    par tour mesurés sur mon équipe avant ce tour ; nombre d'ennemis vivants (poireaux, invocations) ; manche ;
  - ce qu'il ôte ensuite à mon équipe à chacun de ses tours j = 0, 1, … après ma décision (coups pendant son tour, poison qui tombe jusqu'à
    son tour suivant), séparé en poireaux (moi, alliés) et bulbes ; tours j < 3 : dans l'horizon ; j >= 3 : au-delà ;
  - ce qui lui arrive : tué pendant mon tour, mort plus tard (index), vivant au début de son tour j = 3 (il a passé l'horizon) ;
  - fin du combat : dernier poireau ennemi, issue (mon équipe gagne, perd, nul).
python3 -I build191.py <meas.jsonl> <sortie.jsonl>
"""
import json, sys, collections, bisect

SRC, OUT = sys.argv[1], sys.argv[2]
H = 3
out = open(OUT, 'w')
stats = collections.Counter()
for line in open(SRC):
    u = json.loads(line)
    res = u['result']
    if 'unplayable' in res:
        stats['injouable'] += 1
        continue
    ents = {e['id']: e for e in res['entities']}
    if u['leek'] not in ents:
        stats['sans poireau'] += 1
        continue
    mine = ents[u['leek']]['team']
    events = res['events']
    turns = collections.defaultdict(list)      # entité -> index des débuts de tour
    order = []                                  # (index, entité) de tous les débuts de tour
    deaths = {}
    hits = collections.defaultdict(list)        # attaquant -> [(index, cible, valeur)]
    for e in events:
        if e[0] == 'T':
            turns[e[2]].append(e[1])
            order.append((e[1], e[2]))
        elif e[0] == 'D':
            deaths.setdefault(e[2], e[1])
        elif e[0] in ('H', 'P'):
            hits[e[2]].append((e[1], e[3], e[4]))
    starts = [a for a, _ in order]
    last_event = events[-1][1] if events else 0
    # Issue : équipes qui ont encore un poireau (non invoqué, pas un coffre) vivant à la fin.
    teams_alive = {ents[i]['team'] for i in ents if not ents[i]['summon'] and ents[i]['farmer'] != -1 and i not in deaths}
    enemy_teams = {ents[i]['team'] for i in ents if ents[i]['team'] != mine and ents[i]['farmer'] != -1}
    if mine in teams_alive and not (teams_alive & enemy_teams):
        outcome = 'win'
    elif mine not in teams_alive:
        outcome = 'loss'
    else:
        outcome = 'draw'

    def killer_of(eid):
        """Entité dont c'est le tour quand `eid` meurt."""
        at = deaths.get(eid)
        if at is None:
            return None
        k = bisect.bisect_right(starts, at) - 1
        return order[k][1] if k >= 0 else None

    def our(tid):
        e = ents.get(tid)
        return e is not None and e['team'] == mine and e['farmer'] != -1

    for row in res['rows']:
        d = row['dump']
        if row['bulb']:
            continue
        if d is None or row['causes'] or row['error']:
            stats['tour écarté'] += 1
            continue
        start = row['start']
        end = next((t for t in starts if t > start), 10 ** 9)
        self_parts = {e: x for e, x in d['self']}
        leek_parts = collections.Counter()
        bulb_parts = collections.Counter()
        n_mates = n_bulbs = 0
        mates_life = 0
        for f in d['friends']:
            if f['summoned']:
                n_bulbs += 1
                for e, x in f['parts']:
                    bulb_parts[e] += x
            else:
                n_mates += 1
                mates_life += f['life']
                for e, x in f['parts']:
                    leek_parts[e] += x
        alive = d['enemies']
        n_leeks = sum(1 for e, _ in alive if not ents.get(e, {}).get('summon', False))
        n_summons = len(alive) - n_leeks
        lives = {e: l for e, l in alive}
        for eid, life in alive:
            ent = ents.get(eid)
            if ent is None:
                stats['ennemi inconnu'] += 1
                continue
            after = [t for t in turns.get(eid, []) if t > start]
            before = [t for t in turns.get(eid, []) if t < start]
            got = hits.get(eid, [])
            ys_leek, ys_bulb = [], []
            for j in range(len(after)):
                lo = after[j]
                hi = after[j + 1] if j + 1 < len(after) else 10 ** 9
                yl = yb = 0.0
                for at, tid, v in got:
                    if lo <= at < hi and our(tid):
                        if ents[tid]['summon']:
                            yb += v
                        else:
                            yl += v
                ys_leek.append(round(yl, 1))
                ys_bulb.append(round(yb, 1))
            # Dégâts mesurés par tour sur mon équipe avant ma décision (ses tours déjà joués).
            past = sum(v for at, tid, v in got if at < start and our(tid))
            past3 = 0.0
            if before:
                lo3 = before[-3] if len(before) >= 3 else before[0]
                past3 = sum(v for at, tid, v in got if lo3 <= at < start and our(tid))
            death = deaths.get(eid)
            killed_now = death is not None and start < death < end
            last_enemy_leek = (not ent['summon']) and n_leeks == 1
            # Invocation dont l'invocateur est le dernier poireau ennemi : sa mort ne finit pas le combat.
            out.write(json.dumps({
                'v': u['version'], 'fight': u['fight'], 'test': u['test'], 'team': u['team'], 'planner': u['leek'], 'name': u['name'],
                'start': start, 'round': row['round'], 'e': eid, 'esummon': ent['summon'], 'ename': ent['name'],
                'life': life, 'self': self_parts.get(eid, 0.0), 'mates': leek_parts.get(eid, 0.0), 'bulbs': bulb_parts.get(eid, 0.0),
                'tot_self': sum(self_parts.values()), 'tot_mates': sum(leek_parts.values()), 'tot_bulbs': sum(bulb_parts.values()),
                'rate': d['rates'].get(str(eid)), 'nturns_before': len(before), 'past': past, 'past3': past3,
                'n_leeks': n_leeks, 'n_summons': n_summons, 'n_mates': n_mates, 'n_bulbs': n_bulbs, 'mates_life': mates_life,
                'yl': ys_leek, 'yb': ys_bulb, 'after': len(after), 'killed_now': killed_now,
                'death': death, 'killer': killer_of(eid), 'killer_ours': (killer_of(eid) is not None and our(killer_of(eid))),
                'last_leek': last_enemy_leek, 'outcome': outcome, 'last_event': last_event,
            }) + '\n')
            stats['paires'] += 1
print(dict(stats))
