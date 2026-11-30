import json, os, re, pickle
from collections import Counter
from parse import steps_of, DATA
rows = pickle.load(open('turns.pkl', 'rb'))
pub = {r['fight']: r['pub'] for r in rows}
RECENT = ['201cbee', 'a627a9e', '91a3a43', '51a215f', '1290bf4', '5b54a62', 'bfae93f', 'eb34554', 'c7da0ca', '2f97ffa', '361a352']
n_chosen = 0; weak_chosen = 0; idle_vs_weak = []; idle_vs_any = 0; idle = 0
per_entity = Counter()
for fid in sorted(pub):
    if pub[fid] not in RECENT: continue
    try: logs = json.load(open(f'{DATA}/{fid}/logs.json'))
    except Exception: continue
    for farmer, node in logs.items():
        if not isinstance(node, dict): continue
        last_unchosen = {}
        for key in sorted(node, key=int):
            for e in node[key]:
                if not isinstance(e, list) or len(e) < 3: continue
                s = str(e[2]).strip(); ent = e[0]
                if s.startswith('[Book] unchosen with more damage'):
                    last_unchosen[ent] = s
                elif s.startswith('[Book] chosen'):
                    st = steps_of(s)
                    if not st: continue
                    c = st[0]; n_chosen += 1; per_entity[ent] += 1
                    if 0 < c['dmg'] < 6.25: weak_chosen += 1
                    if c['dmg'] == 0:
                        idle += 1
                        u = last_unchosen.get(ent, '')
                        if 'reason: lower score' in u:
                            idle_vs_any += 1
                            alt = steps_of(u)
                            if alt and 0 < alt[0]['dmg'] < 12.5:
                                idle_vs_weak.append((fid, ent, alt[0]['dmg'], alt[0]['danger'], alt[0]['s'], c['s'], c['danger'], u[:200]))
                    last_unchosen.pop(ent, None)
print('plans choisis (toutes entités, versions récentes) :', n_chosen, '| par entité :', dict(per_entity))
print('plans choisis avec 0 < dégâts < 6,25 :', weak_chosen)
print('plans sans tir :', idle, '| dont un tir NON létal écarté pour « score inférieur » :', idle_vs_any, '| dont tir écarté de moins de 12,5 dégâts :', len(idle_vs_weak))
for x in idle_vs_weak[:25]: print('  ', x[:7])
