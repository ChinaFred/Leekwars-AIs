"""Tours où le tour 1 retenu « tue » le dernier ennemi d'après le livre (dmg plafonné = PV) : l'ennemi est-il mort pendant ce tour ?"""
import pickle, json, collections, re
DATA = '/home/user/Leekwars-AIs/LWGarden/Data'
rows = pickle.load(open('blocks.pkl', 'rb'))
for r in rows: r['beams'] = [b for b in r['beams'] if b is not None and all(s is not None for s in b['steps'])]
rows = [r for r in rows if r['beams'] and r.get('planning') and len(r['foes']) == 1 and not r['nothing']]
cache = {}
def fight(fid):
    if fid not in cache: cache[fid] = json.load(open(f'{DATA}/fights/{fid}/fight.json'))['data']['actions']
    return cache[fid]
stats = collections.Counter(); fails = []
for r in rows:
    foe, L = next(iter(r['foes'].items()))
    c = r['chosen'] or r['beams'][0]['steps'][0]
    if c['dmg'] < L - 0.051: continue
    w = r['weights']
    full = w.get('attack', 1) * c['dmg'] + w.get('kill', .5) * c['dmg'] + w.get('selfHeal', .5) * c['heal']
    won = abs(full - c['s']) < 0.11            # aucune exposition retranchée
    kind = 'won' if (won and c['danger'] > 0) else ('danger0' if c['danger'] == 0 else 'sans_marge')
    acts = fight(r['fight'])
    # fin de mon tour : première action END_TURN (8) de mon entité après idx
    died = False; dealt = 0; end = None
    for i in range(r['idx'], len(acts)):
        a = acts[i]
        if a[0] == 5 and a[1] == foe: died = True
        if a[0] in (101,) and a[1] == foe: dealt += a[2]
        if a[0] == 8 and a[1] == r['entity']: end = i; break
        if a[0] == 7 and a[1] != r['entity'] and i > r['idx']: end = i; break
    stats[(kind, 'mort' if died else 'SURVIT')] += 1
    if not died:
        # dégâts subis ensuite jusqu'à mon prochain tour
        taken = 0
        for i in range(end or r['idx'], len(acts)):
            a = acts[i]
            if a[0] == 7 and a[1] == r['entity']: break
            if a[0] in (101, 108, 109, 110, 111) and a[1] == r['entity']: taken += a[2]
        fails.append((r['fight'], r['version'], r['outcome'], r['turn'], r['leek'], kind, L, c['body'][:70], dealt, taken, r['my_life']))
print('tour 1 retenu qui tue (en moyenne) le dernier ennemi, recherches propres:', sum(stats.values()))
for k, v in sorted(stats.items()): print('  ', k, v)
print('échecs :')
for f in fails: print('  ', f)
