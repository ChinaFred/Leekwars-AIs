import pickle, statistics as st, sys
from collections import defaultdict
rows = pickle.load(open('turns.pkl', 'rb'))
def q(v, p):
    v = sorted(v)
    if not v: return float('nan')
    i = min(len(v) - 1, max(0, int(round(p * (len(v) - 1))))); return v[i]
RECENT = ['201cbee', 'a627a9e', '91a3a43', '51a215f', '1290bf4', '5b54a62', 'bfae93f', 'eb34554', 'c7da0ca', '2f97ffa']
def usable(t, who='Kassbi'):
    lg = t.get('log')
    if t['leek'] != who or not lg or lg['chosen'] is None: return False
    if 'plan found' not in (lg['planning'] or ''): return False
    if 'end' not in t: return False
    if t['enemy_turns'] == 0: return False          # aucun ennemi n'a joué après ce tour (victoire, fin du combat)
    if t['cell1'] != lg['chosen']['final']: return False  # la case finale réelle n'est pas celle du plan
    return True
def stats(name, S):
    pos = [t for t in S if t['log']['chosen']['danger'] > 0]
    if len(pos) < 3:
        print('%-40s n=%d' % (name, len(pos))); return
    r = [t['taken'] / t['log']['chosen']['danger'] for t in pos]
    sp = sum(t['log']['chosen']['danger'] for t in pos); stk = sum(t['taken'] for t in pos)
    print('%-40s n=%3d prévu %6.0f subi %6d agrégé %.2f | moy %.2f sd %.2f | med %.2f q25 %.2f q75 %.2f q90 %.2f | =0: %2.0f%% | >=0.9: %2.0f%% | >1: %2.0f%%' % (
        name, len(pos), sp, stk, stk / sp, st.mean(r), st.pstdev(r), st.median(r), q(r, .25), q(r, .75), q(r, .9),
        100 * sum(1 for x in r if x == 0) / len(r), 100 * sum(1 for x in r if x >= 0.9) / len(r), 100 * sum(1 for x in r if x > 1.0001) / len(r)))
    return r
for who in ('Kassbi',):
    allbook = [t for t in rows if t['leek'] == who and t.get('log') and t['log']['chosen'] is not None]
    print('tours avec plan du livre :', len(allbook), '| plan found:', sum(1 for t in allbook if 'plan found' in (t['log']['planning'] or '')))
    U = [t for t in rows if usable(t, who)]
    print('utilisables (plan trouvé, phase ennemie jouée, case finale = plan) :', len(U))
    R = [t for t in U if t['pub'] in RECENT]
    print('récents (versions %s) : %d tours, %d combats' % (','.join(RECENT), len(R), len({t['fight'] for t in R})))
    print()
    stats('TOUT (archive, livre)', U)
    stats('RÉCENTS', R)
    fired = lambda t: t['enemy_weapon'] > 0 or t['enemy_chip_hit'] > 0
    stats('  récents, ennemi a tiré (arme/puce qui blesse)', [t for t in R if fired(t)])
    stats('  récents, ennemi n\'a pas tiré', [t for t in R if not fired(t)])
    stats('  récents, m\'a touché (subi>0)', [t for t in R if t['taken'] > 0])
    stats('  récents, sans invocation ennemie', [t for t in R if t['enemy_summons'] == 0])
    stats('  récents, avec invocation ennemie', [t for t in R if t['enemy_summons'] > 0])
    stats('  récents, 1 ennemi seul (duel pur)', [t for t in R if t['enemy_summons'] == 0 and t['enemies'] == 1])
    stats('  récents, tour avec tir', [t for t in R if t['log']['chosen']['dmg'] > 0])
    stats('  récents, tour sans tir', [t for t in R if t['log']['chosen']['dmg'] == 0])
    for v in RECENT:
        stats('  version ' + v, [t for t in R if t['pub'] == v])
    print()
    pos = [t for t in R if t['log']['chosen']['danger'] > 0]
    nf = [t for t in pos if not fired(t)]; f = [t for t in pos if fired(t)]
    print('récents danger>0 : %d tours ; ennemi a tiré %d (%.0f%%), pas tiré %d' % (len(pos), len(f), 100 * len(f) / len(pos), len(nf)))
    print('   pas tiré : subi total', sum(t['taken'] for t in nf), '(dégâts indirects : retour, etc.)')
    # par tranche de danger relatif aux PV
    for lo, hi in ((0, .25), (.25, .5), (.5, 1), (1, 99)):
        stats('  danger/PV dans [%.2f,%.2f)' % (lo, hi), [t for t in R if lo <= t['log']['chosen']['danger'] / max(1, t['life1']) < hi])
    # poison non compté dans subi
    print('poison subi pendant la phase adverse (hors ratio):', sum(t['taken_poison'] for t in pos), '| poison au début de mon tour suivant: voir start_poison')
    # dispersion par combat
    by = defaultdict(list)
    for t in pos: by[t['fight']].append(t)
    agg = [(sum(t['taken'] for t in ts) / sum(t['log']['chosen']['danger'] for t in ts), len(ts), f) for f, ts in by.items() if len(ts) >= 3]
    ra = [a for a, n, f in agg]
    print('par combat (>=3 tours à danger>0) : %d combats, ratio agrégé : moy %.2f sd %.2f med %.2f min %.2f max %.2f' % (len(agg), st.mean(ra), st.pstdev(ra), st.median(ra), min(ra), max(ra)))
    print('   répartition :', ' '.join('%s:%d' % (b, sum(1 for a in ra if lo <= a < hi)) for b, lo, hi in (('<0.1', 0, .1), ('0.1-0.3', .1, .3), ('0.3-0.6', .3, .6), ('0.6-0.9', .6, .9), ('>=0.9', .9, 99))))
    # tours à danger 0 qui ont coûté des PV
    zero = [t for t in R if t['log']['chosen']['danger'] == 0]
    print('récents danger=0 : %d tours, dont subi>0 : %d (total %d PV)' % (len(zero), sum(1 for t in zero if t['taken'] > 0), sum(t['taken'] for t in zero)))
    # espérance de perte totale : sum taken / sum danger sur TOUS les tours (danger 0 compris)
    print('perte totale / danger total (tous tours récents) : %.3f' % (sum(t['taken'] for t in R) / max(1, sum(t['log']['chosen']['danger'] for t in R))))
    # exclus par le filtre « case finale réelle = plan »
    X = [t for t in rows if t['leek'] == who and t.get('log') and t['log']['chosen'] is not None and 'plan found' in (t['log']['planning'] or '') and 'end' in t and t['enemy_turns'] > 0 and t['cell1'] != t['log']['chosen']['final'] and t['pub'] in RECENT]
    print('récents exclus (case finale réelle différente du plan) :', len(X))
    # histogramme
    r = [t['taken'] / t['log']['chosen']['danger'] for t in pos]
    edges = [0, 1e-9, .1, .25, .5, .75, .9, 1.0001, 1.3, 99]
    print('histogramme subi/danger :', ' | '.join('%s %d' % (lab, sum(1 for x in r if lo <= x < hi)) for lab, lo, hi in zip(['=0', '0-0.1', '0.1-0.25', '0.25-0.5', '0.5-0.75', '0.75-0.9', '0.9-1', '1-1.3', '>1.3'], edges, edges[1:])))
