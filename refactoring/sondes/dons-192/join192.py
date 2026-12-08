"""Fiche 192 : ajoute aux paires de la 191 (pairs2.jsonl) ce que l'ennemi DONNE à son camp à chacun de ses tours j = 0, 1, … après ma
décision (mêmes fenêtres que les PV ôtés de la 191 : de son début de tour j au suivant), lu dans gifts.jsonl (gift192.mjs) :
  gs : PV qu'il se soigne (soin, vitalité, vol de vie, soin périodique qu'il s'est posé) ;
  go : PV qu'il soigne à un autre de son camp ;
  ga : dégâts de mon équipe (poireaux et bulbes) retenus par les boucliers qu'il a posés (sur lui ou un autre de son camp) ; gae : dont
       estimés (coup entièrement retenu) ;
  gb : surcroît des dégâts qu'un autre de son camp inflige à mon équipe grâce à sa force ou sa puissance posées ;
  iv : pour un poireau : ce que ses invocations ôtent à mon équipe (coups, poison) et donnent à leur camp (soins, boucliers, boosts) ;
       elles meurent avec lui (moteur `Entity.die`).
Vérifie l'alignement des débuts de tour avec la mesure de la 185 (meas185.jsonl) et recompte les PV ôtés de la 191 (yl + yb).
python3 -I join192.py <meas185.jsonl> <pairs2.jsonl> <gifts.jsonl> <sortie.jsonl>"""
import json, sys, collections, bisect

MEAS, PAIRS, GIFTS, OUT = sys.argv[1:5]
gifts = {}
for line in open(GIFTS):
    if line.strip():
        g = json.loads(line)
        gifts[g['fight']] = g
meas = {}
bad = checked = 0
for line in open(MEAS):
    u = json.loads(line)
    res = u['result']
    if 'unplayable' in res:
        continue
    g = gifts.get(u['fight'])
    T = [(e[1], e[2]) for e in res['events'] if e[0] == 'T']
    checked += 1
    if g is None or [tuple(t) for t in g['T']] != T:
        bad += 1
    meas[(u['fight'], u['leek'])] = res
print('mesures', checked, 'débuts de tour désalignés', bad)


def windows(after):
    return [(after[j], after[j + 1] if j + 1 < len(after) else 10 ** 9) for j in range(len(after))]


def per_window(items, wins):
    out = [0.0] * len(wins)
    los = [w[0] for w in wins]
    for at, v in items:
        k = bisect.bisect_right(los, at) - 1
        if 0 <= k < len(wins) and at < wins[k][1]:
            out[k] += v
    return [round(x, 1) for x in out]


out = open(OUT, 'w')
stats = collections.Counter()
cache = {}
for line in open(PAIRS):
    p = json.loads(line)
    res = meas[(p['fight'], p['planner'])]
    g = gifts[p['fight']]
    ents = {e['id']: e for e in res['entities']}
    mine = ents[p['planner']]['team']
    eid = p['e']
    eteam = ents[eid]['team']

    def ours(t):
        x = ents.get(t)
        return x is not None and x['team'] == mine and x['farmer'] != -1

    def camp(t):
        x = ents.get(t)
        return x is not None and x['team'] == eteam
    after = [at for at, who in g['T'] if who == eid and at > p['start']]
    wins = windows(after)
    key = (p['fight'], p['planner'], eid)
    if key not in cache:
        gs = [(x[0], x[3]) for x in g['H'] if x[1] == eid and x[2] == eid]
        go = [(x[0], x[3]) for x in g['H'] if x[1] == eid and x[2] != eid and camp(x[2])]
        ga = [(x[0], x[4]) for x in g['A'] if x[1] == eid and camp(x[2]) and ours(x[3])]
        gae = [(x[0], x[4]) for x in g['A'] if x[1] == eid and camp(x[2]) and ours(x[3]) and x[5] > 0]
        gb = [(x[0], x[4]) for x in g['B'] if x[1] == eid and x[2] != eid and camp(x[2]) and ours(x[3])]
        take = [(e[1], e[4]) for e in res['events'] if e[0] in ('H', 'P') and e[2] == eid and ours(e[3])]
        summons = {i for i, x in ents.items() if x['summon'] and x['owner'] == eid}
        iv = [(e[1], e[4]) for e in res['events'] if e[0] in ('H', 'P') and e[2] in summons and ours(e[3])]
        iv += [(x[0], x[3]) for x in g['H'] if x[1] in summons and camp(x[2])]
        iv += [(x[0], x[4]) for x in g['A'] if x[1] in summons and camp(x[2]) and ours(x[3])]
        iv += [(x[0], x[4]) for x in g['B'] if x[1] in summons and camp(x[2]) and ours(x[3])]

        cache[key] = (gs, go, ga, gae, gb, take, iv)
    gs, go, ga, gae, gb, take, iv = cache[key]
    p['gs'] = per_window(gs, wins)
    p['go'] = per_window(go, wins)
    p['ga'] = per_window(ga, wins)
    p['gae'] = per_window(gae, wins)
    p['gb'] = per_window(gb, wins)
    p['iv'] = per_window(iv, wins)
    # Dons avant ma décision (ses tours déjà joués) : trait « dons par tour » comme les dégâts par tour de la 191.
    p['gpast'] = round(sum(v for lst in (gs, go, ga, gb) for at, v in lst if at < p['start']), 1)
    p['ivpast'] = round(sum(v for at, v in iv if at < p['start']), 1)
    y = per_window(take, wins)
    ref = [a + b for a, b in zip(p['yl'], p['yb'])]
    stats['paires'] += 1
    if len(y) != len(ref) or any(abs(a - b) > 0.6 for a, b in zip(y, ref)):
        stats['PV ôtés différents de la 191'] += 1
    out.write(json.dumps(p) + '\n')
print(dict(stats))
