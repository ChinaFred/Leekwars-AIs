import pickle, collections, re, json
rows = pickle.load(open('blocks.pkl', 'rb'))
for r in rows: r['beams'] = [b for b in r['beams'] if b is not None and all(s is not None for s in b['steps'])]
rows = [r for r in rows if r['beams']]
print('recherches:', len(rows), '| avec ligne planning ops:', sum(1 for r in rows if r.get('planning')), '| suivies de [Team] plan sent:', sum(1 for r in rows if (r['after'] or '').startswith('[Team] plan')))
print('après (hors planning):', collections.Counter((r['after'] or '')[:22] for r in rows if not r.get('planning')).most_common(8))
STEP = re.compile(r'\[([^\[\]]*)\]')
NUM = r'(-?[\d.]+(?:e-?\d+)?)'
def unchosen_dmg(t):
    if not t or 'none' in t[:45]: return None
    m = re.search(r' dmg ' + NUM, t)
    return float(m.group(1)) if m else None
single = [r for r in rows if len(r['foes']) == 1]
print('recherches avec UN seul ennemi vivant (invocations comprises):', len(single), 'combats:', len({r['fight'] for r in single}))
hits = []
for r in single:
    L = next(iter(r['foes'].values()))
    firsts = [b['steps'][0] for b in r['beams']]
    best_first = firsts[0]
    chosen_dmg = 0.0 if r['nothing'] else (r['chosen']['dmg'] if r['chosen'] else best_first['dmg'])
    kill_in_beam = [s for s in firsts if s['dmg'] >= L - 0.051]
    u = unchosen_dmg(r['unchosen'])
    kill_unchosen = u is not None and u >= L - 0.051
    if chosen_dmg >= L - 0.051: continue
    if kill_in_beam or kill_unchosen:
        hits.append((r, L, chosen_dmg, kill_in_beam, kill_unchosen))
print('tours où une étape qui tue (en moyenne) le dernier ennemi existait et le tour 1 retenu ne le tue pas:', len(hits), 'combats:', len({h[0]['fight'] for h in hits}))
pickle.dump([(h[0]['fight'], h[0]['idx']) for h in hits], open('hits.pkl', 'wb'))
for r, L, cd, kb, ku in hits:
    w = r['weights']
    print(f"\n{r['fight']} {r['version']} {r['outcome']} T{r['turn']} {r['leek']} e{r['entity']} PV {r['my_life']}/{r['my_max']} ennemi {L} PV depth {r['depth']} | own={bool(r.get('planning'))}")
    print('   soin:', r['heal_line'])
    for b in r['beams']: print('   beam %.1f: %s' % (b['score'], ' '.join('[' + x['body'] + ']' for x in b['steps'])))
    print('   ', r['unchosen'])
    print('    choisi:', r['chosen'] and r['chosen']['body'], '| nothing:', r['nothing'])
