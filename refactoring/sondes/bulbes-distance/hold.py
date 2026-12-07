"""Tours hors de portée avec pas perdus : quel terme retient le bulbe (première variante à un seul terme qui le rapproche)."""
import sys, collections
sys.argv = [sys.argv[0]] + sys.argv[1:]
exec(open('/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/strat-bulbes/dist/walk.py').read().split("VARS = [")[0])
ORDER = [('mort (survie)', ['kami', 'teme']), ('ordre du chef', ['noorder']), ('zones de soutien', ['noneedy']), ('collatéral', ['nocoll']), ('sortie du chef', ['noexit']),
         ('fraction 0,5 (PV simulés, collatéral)', ['f005']), ('profondeur', ['depth1', 'depth2']), ('poids du progrès', ['prog2', 'prog3'])]
C = collections.defaultdict(collections.Counter); EX = collections.defaultdict(list); DZ = collections.defaultdict(collections.Counter)
for r in recs:
    f, t = r['f'], r['t']
    if key(r['realChosen']) is None or key(r['realChosen']) != key(r['base']['chosen']): continue
    lab, _ = label(t)
    if lab != 'a:hors de portée': continue
    b = parse(r['base']['chosen'])
    if b is None: continue
    bd = dl(f, t, b['end'])
    lost = bd - t['best_reach_d']
    g = (int(f['ver']), 'test' if f['test'] else 'classé', t['model'])
    DZ[g]['base danger 0' if b['danger'] == 0 else ('base mortelle' if b['p'] > 0 else 'base exposée non mortelle')] += 1
    if lost <= 0: continue
    C[g]['n'] += 1; C[g]['cases'] += lost
    found = None
    for name, vs in ORDER:
        for vn in vs:
            p = parse((r['v'].get(vn) or {}).get('chosen'))
            if p is None: continue
            vd = dl(f, t, p['end'])
            if vd is not None and vd < bd: found = name; break
        if found: break
    C[g][found or 'aucune variante'] += 1
    k = parse((r['v'].get('kami') or {}).get('chosen'))
    C[g]['kami mortelle' if k and k['p'] > 0 else 'kami sûre'] += 1
    EX[(g, found or 'aucune variante')].append((f['fid'], 'T%d' % r['round'], '#%d' % r['entity'], 'âge', r['age'], 'perdus', lost, (r['obj'] or '')[10:50], r['base']['chosen'][15:90]))
for g in sorted(C):
    print(g, dict(DZ[g]), '| avec pas perdus:', dict(C[g]))
if '-v' in sys.argv:
    for k in sorted(EX):
        if k[0][0] < 34 or k[0][1] != 'classé': continue
        print('\n==', k)
        for e in EX[k][:6]: print('  ', e)
