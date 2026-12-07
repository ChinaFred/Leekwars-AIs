import pickle, collections, statistics as st
S = "/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/strat-bulbes"
B = pickle.load(open(f"{S}/dist/summons.pkl", "rb"))
def grp(b): return (b['ver'], 'test' if b['test'] else 'classé', b['model'])
G = collections.defaultdict(list)
for b in B: G[grp(b)].append(b)
def med(x): return st.median(x) if x else float('nan')
for g in sorted(G):
    bs = G[g]
    n = len(bs)
    turns = [b['turn'] for b in bs]
    dsum = [b['d_sum_l'] for b in bs]; dcell = [b['chosen']['dl'] if b['chosen'] else None for b in bs]
    best = [min(c['dl'] for c in b['cands']) for b in bs]
    nochosen = sum(1 for b in bs if b['chosen'] is None)
    isbest = sum(1 for b in bs if b['chosen'] and b['chosen']['dl'] == min(c['dl'] for c in b['cands']))
    isbest_any = sum(1 for b in bs if b['chosen'] and b['chosen']['da'] == min(c['da'] for c in b['cands']))
    sh0 = sum(1 for b in bs if b['chosen'] and b['chosen']['shoot0'])
    sh0_any = sum(1 for b in bs if any(c['shoot0'] for c in b['cands']))
    # vie
    first = []; never = 0; died_before = 0; lifelen = []
    for b in bs:
        L = b['life']; lifelen.append(len(L))
        k = next((i for i, x in enumerate(L) if x[2]), None)
        if k is None:
            never += 1
            if b['died'] is not None: died_before += 1
        else: first.append(k)
    early = sum(1 for t in turns if t <= 2)
    print(g, 'invocations', n, '| tour du combat med', med(turns), 'T1-2:', early, '| dist poireau ennemi: invocateur med', med(dsum), 'bulbe med', med([x for x in dcell if x is not None]),
          'meilleure case med', med(best))
    print('    case = la plus proche d\'un poireau', isbest, '| la plus proche d\'un ennemi (invoc. comprises)', isbest_any, '| case non retrouvée', nochosen,
          '| tir possible au tour 0 depuis la case', sh0, 'depuis une case possible', sh0_any)
    print('    tours de vie', sum(lifelen), 'med', med(lifelen), '| 1er tour avec tir possible (âge) med', med(first), 'dist', dict(sorted(collections.Counter(min(x,6) for x in first).items())),
          '| jamais', never, 'dont mort', died_before, '| invocateur a tiré ce tour', sum(1 for b in bs if b['summoner_shot'] > 0))
