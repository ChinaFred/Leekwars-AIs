import pickle
from collections import Counter
rows = pickle.load(open('turns.pkl', 'rb'))
for fid in (55082502, 55082504):
    T = [t for t in rows if t['fight'] == fid and t['leek'] == 'Kassbi']
    print(fid, 'tours', len(T), 'issue', T[0]['outcome'], 'version', T[0]['pub'], 'infligé', sum(t['dealt'] for t in T), 'subi', sum(t['taken'] for t in T), 'PV', T[0]['life0'], '->', T[-1].get('life1'))
    items = Counter(); d0 = Counter(); d1 = Counter(); passive = 0; nothing = 0
    for t in T:
        lg = t.get('log')
        if not lg: continue
        if lg['chosen']: items[lg['chosen']['items']] += 1
        d0[t['d0']] += 1; d1[t.get('d1')] += 1
        if 'passive approach' in (lg['planning'] or ''): passive += 1
        if lg['nothing']: nothing += 1
    print('  combos choisis :', items.most_common(8))
    print('  distance au début du tour :', sorted(d0.items()))
    print('  distance en fin de tour :', sorted(d1.items()))
    print('  approche passive :', passive, '| « does nothing » :', nothing)
    for t in T[2:8]:
        lg = t['log']
        print('   T%d d0 %s d1 %s chosen %s | threat %s | stance %s' % (t['turn'], t['d0'], t.get('d1'), lg['chosen'] and (lg['chosen']['items'], lg['chosen']['dmg'], lg['chosen']['danger']), lg['threat'], (lg['stance'] or '')[:110]))
        for b in lg['beams'][:2]: print('       ', b['raw'][:260])
