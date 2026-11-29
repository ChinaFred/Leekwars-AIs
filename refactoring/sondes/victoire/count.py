import pickle, collections
rows = pickle.load(open('blocks.pkl', 'rb'))
for r in rows: r['beams'] = [b for b in r['beams'] if b is not None and all(s is not None for s in b['steps'])]
print('recherches:', len(rows), 'avec lignes beam:', sum(1 for r in rows if r['beams']), 'combats avec beam:', len({r['fight'] for r in rows if r['beams']}))
print('par poireau:', collections.Counter(r['leek'] for r in rows if r['beams']))
bad = [b for r in rows for b in r['beams'] if b is None or any(s is None for s in b['steps'])]
print('lignes beam non analysées:', len(bad))
for b in bad[:5]: print('  ', b and b['raw'][:300])
deep = [r for r in rows if r['beams'] and (r['depth'] or 0) >= 2]
print('recherches profondeur>=2 avec beam:', len(deep), 'combats:', len({r['fight'] for r in deep}))
# terminal au tour 1 : ligne à une seule étape, profondeur >= 2
def terminal1(b): return len(b['steps']) == 1
T = [r for r in deep if any(terminal1(b) for b in r['beams'])]
print('recherches avec un enchaînement terminal au tour 1 dans le faisceau:', len(T), 'combats:', len({r['fight'] for r in T}))
own = [r for r in T]
notbest = [r for r in T if not terminal1(r['beams'][0])]
print('  dont le meilleur enchaînement N EST PAS terminal au tour 1:', len(notbest), 'combats:', len({r['fight'] for r in notbest}))
for r in notbest:
    w = r['weights']
    t = next(b for b in r['beams'] if terminal1(b)); s = t['steps'][0]
    exp_won = w.get('attack', 1) * s['dmg'] + w.get('kill', .5) * s['dmg'] + w.get('selfHeal', .5) * s['heal']
    sure = 'WON(certain)' if abs(exp_won - s['s']) < 0.11 and s['danger'] > 0 else ('ambigu(danger 0)' if s['danger'] == 0 else 'tue en moyenne, SANS marge')
    b0 = r['beams'][0]
    print(f"\n  {r['fight']} {r['version']} {r['outcome']} T{r['turn']} {r['leek']} (entité {r['entity']}) PV {r['my_life']}/{r['my_max']} ennemis {r['foes']} | {sure}")
    print('     soin ennemi:', r['heal_line'])
    print('     meilleur  %.1f: %s' % (b0['score'], ' '.join('[' + x['body'] + ']' for x in b0['steps'])))
    print('     terminal  %.1f: [%s]' % (t['score'], s['body']))
    print('     choisi:', r['chosen'] and r['chosen']['body'], '| nothing:', r['nothing'], '| après:', (r['after'] or '')[:110])
