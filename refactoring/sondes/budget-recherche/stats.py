import json, os, collections, statistics as st
here = os.path.dirname(os.path.abspath(__file__))
T = json.load(open(os.path.join(here, 'turns.json'))); F = json.load(open(os.path.join(here, 'fights.json')))
PUBS = sorted(json.load(open('/home/user/Leekwars-AIs/LWGarden/Data/publications.json')), key=lambda r: r['published_at'])
ORDER = [p['id'] for p in PUBS]
def q(v, p):
    v = sorted(v)
    if not v: return float('nan')
    i = (len(v) - 1) * p; lo = int(i); hi = min(lo + 1, len(v) - 1)
    return v[lo] + (v[hi] - v[lo]) * (i - lo)
def d(v, f='{:.3f}'):
    return 'n=%d p10=%s med=%s p90=%s max=%s moy=%s' % (len(v), f.format(q(v,.1)), f.format(q(v,.5)), f.format(q(v,.9)), f.format(max(v)) if v else '-', f.format(sum(v)/len(v)) if v else '-')
# --- combats par version et par poireau
print('== combats par version et poireau (versions depuis 51a215f)')
i0 = ORDER.index('51a215f')
recent_ids = ORDER[i0:]
cnt = collections.Counter((f['version'], tuple(f['leeks']), tuple(f['cores'])) for f in F if f['version'] in recent_ids)
for k in sorted(cnt, key=lambda k: (ORDER.index(k[0]), k[1])): print(' ', k, cnt[k])
print(' nb poireaux à nous par combat:', collections.Counter(f['n_my_leeks'] for f in F), ' nb poireaux total:', collections.Counter(f['n_leeks'] for f in F))
print(' contextes:', collections.Counter((f['context'], f['type']) for f in F))
i95 = ORDER.index('eb34554')
since95 = [f for f in F if f['version'] in ORDER[i95:]]
print(' depuis eb34554 (95 %):', len(since95), collections.Counter(tuple(f['leeks']) for f in since95))
def book(t):
    bs = [b for b in t['books'] if not b['after_planning']]
    return bs[0] if bs else None
def grp(name, sel):
    turns = [t for t in T if not t['summon'] and sel(t)]
    withops = [t for t in turns if t['ops'] and t['max']]
    print('\n==', name, ': tours', len(turns), 'avec Operations', len(withops), 'combats', len({t['fight'] for t in turns}), 'max ops', collections.Counter(t['max'] for t in withops))
    if not withops: return
    fr = [t['ops'] / t['max'] for t in withops]
    print('  ops/max :', d(fr))
    for th in (.3, .4, .5, .7, .95): print('   < %.0f %% : %.1f %%' % (th*100, 100*sum(1 for x in fr if x < th)/len(fr)))
    print('  marge sous 95 %% : moyenne %.3f du max (%.0f ops) ; consommé moyen %.3f ; ratio marge/consommé %.2f' % (
        sum(max(0, .95 - x) for x in fr)/len(fr), sum(max(0, .95*t['max'] - t['ops']) for t in withops)/len(withops), sum(fr)/len(fr),
        sum(max(0, .95 - x) for x in fr)/sum(fr)))
    wb = [(t, book(t)) for t in withops if book(t)]
    print('  tours avec livre :', len(wb))
    dep = collections.Counter(b.get('depth') for t, b in wb); print('  profondeur :', dict(dep))
    full = [(t, b) for t, b in wb if b.get('depth') == 3 and len(b['levels']) == 3 and all(not l['cut'] for l in b['levels']) and b['levels'][1]['nodes'] == 5 and b['levels'][2]['nodes'] == 5]
    print('  recherche complète (prof 3, 5n aux niveaux 2 et 3, pas de coupe) : %d (%.1f %%) ; dont < 50 %% ops : %.1f %% de tous les tours avec ops' % (len(full), 100*len(full)/len(wb), 100*sum(1 for t, b in full if t['ops']/t['max'] < .5)/len(withops)))
    beamfr = [b['beam']/t['max'] for t, b in full]
    print('  faisceau complet / max :', d(beamfr), ' | ops :', d([b['beam'] for t, b in full], '{:.0f}'))
    room = [max(0, .95*t['max'] - t['ops'])/b['beam'] for t, b in full if b['beam'] > 0]
    print('  marge / faisceau complet :', d(room, '{:.2f}'))
    # coût par noeud
    r32 = []; r21 = []; n2 = []; n3 = []; n1 = []
    for t, b in wb:
        L = {l['k']: l for l in b['levels']}
        if 1 in L and 2 in L and not L[2]['cut'] and L[1]['ops'] > 0 and L[2]['nodes'] > 0:
            r21.append((L[2]['ops']/L[2]['nodes'])/L[1]['ops']); n1.append(L[1]['ops']); n2.append(L[2]['ops']/L[2]['nodes'])
        if 2 in L and 3 in L and not L[3]['cut'] and not L[2]['cut'] and L[2]['ops'] > 0 and L[3]['nodes'] > 0:
            r32.append((L[3]['ops']/L[3]['nodes'])/(L[2]['ops']/L[2]['nodes'])); n3.append(L[3]['ops']/L[3]['nodes'])
    if r21: print('  noeud niv2 / racine :', d(r21, '{:.2f}'), ' >0,55 : %.0f %%  >1 : %.0f %%' % (100*sum(1 for x in r21 if x > .55)/len(r21), 100*sum(1 for x in r21 if x > 1)/len(r21)))
    if r32: print('  noeud niv3 / noeud niv2 :', d(r32, '{:.2f}'), ' >0,55 : %.0f %%  >1 : %.0f %%' % (100*sum(1 for x in r32 if x > .55)/len(r32), 100*sum(1 for x in r32 if x > 1)/len(r32)))
    if n1: print('  ops racine :', d(n1, '{:.0f}'), '\n  ops par noeud niv2 :', d(n2, '{:.0f}'), '\n  ops par noeud niv3 :', d(n3, '{:.0f}') if n3 else '')
    # coupes
    cuts = collections.Counter()
    for t, b in wb:
        for c in t['cuts']:
            if c['origin'] == 'livre': cuts[c['cause'].split(' (')[0] if c['cause'].startswith('beam nodes') else c['cause']] += 1
    print('  SEARCH CUT [livre] par cause :', dict(cuts))
    print('  tours avec au moins un SEARCH CUT (toute origine) : %d (%.1f %%)' % (sum(1 for t in withops if t['cuts']), 100*sum(1 for t in withops if t['cuts'])/len(withops)))
    lc = [(t, b, l) for t, b in wb for l in b['levels'] if l['cut']]
    print('  niveaux coupés (!) : %d, ops perdues %.2f M ; dont niveau>=2 : %d (%.2f M)' % (len(lc), sum(l['ops'] for t, b, l in lc)/1e6, sum(1 for t, b, l in lc if l['k'] >= 2), sum(l['ops'] for t, b, l in lc if l['k'] >= 2)/1e6))
    # profondeur 2 : causes
    d2 = [(t, b) for t, b in wb if b.get('depth') == 2]
    cc = collections.Counter()
    for t, b in d2:
        causes = [c['cause'] for c in t['cuts'] if c['origin'] == 'livre' and c['nbooks'] == 0]
        cc[tuple(sorted(set(causes))) or (b.get('tail', '').strip(),)] += 1
    print('  profondeur 2 :', len(d2), dict(cc))
    df = [(t, b) for t, b in d2 if any(c['cause'] == 'deepen fraction' for c in t['cuts'])]
    if df:
        print('   deepen fraction : n=%d, fin de tour ops/max : %s' % (len(df), d([t['ops']/t['max'] for t, b in df])))
        beam_under = sum(1 for t, b in df if b['beam']/t['max'] < .30)
        print('   dont faisceau seul < 30 %% du max (prepare fait franchir) : %d ; prepare de ces tours : %s' % (beam_under, [b['prepare'] for t, b in df if b['beam']/t['max'] < .30]))
        for ratio in (0.84, 0.91, 1.0, 1.41):
            ok = 0
            for t, b in df:
                L = {l['k']: l for l in b['levels']}
                est = t['ops'] + ratio * L[2]['ops'] * (5 / L[2]['nodes'])
                if est < .95 * t['max']: ok += 1
            print('   niveau 3 estimé à %.2f x niveau 2 : %d / %d tiendraient sous 95 %%' % (ratio, ok, len(df)))
        print('   versions :', collections.Counter(t['version'] for t, b in df))
    # unanimité du faisceau final
    un = collections.Counter(); l3share = []
    for t, b in wb:
        if b.get('depth') != 3 or len(b['beams']) < 2: continue
        firsts = set()
        for line in b['beams']:
            firsts.add(line[:line.index(']') + 1])
        un['tours prof 3 avec >= 2 lignes beam'] += 1
        if len(firsts) == 1:
            un['faisceau final unanime sur le tour 1'] += 1
            L = {l['k']: l for l in b['levels']}
            if 3 in L: l3share.append(L[3]['ops']/t['ops'])
    print('  unanimité :', dict(un), ('part du niveau 3 dans le tour quand unanime : ' + d(l3share)) if l3share else '')
    # parts
    tot = sum(t['ops'] for t, b in wb)
    print('  parts du tour (somme) : prepare %.1f %% faisceau %.1f %% (niv1 %.1f niv2 %.1f niv3 %.1f)' % (
        100*sum(b['prepare'] for t, b in wb)/tot, 100*sum(b['beam'] for t, b in wb)/tot,
        *[100*sum(l['ops'] for t, b in wb for l in b['levels'] if l['k'] == k)/tot for k in (1, 2, 3)]))
    return wb
K = lambda t: t['name'] == 'Kassbi'
recentA = ORDER[i0:ORDER.index('c7da0ca') + 1]
grp('Kassbi 51a215f..c7da0ca (échantillon « récent » de l auditeur)', lambda t: K(t) and t['version'] in recentA)
grp('Kassbi 51a215f..2f97ffa', lambda t: K(t) and t['version'] in ORDER[i0:])
grp('Kassbi avant 95 % (51a215f..bfae93f)', lambda t: K(t) and t['version'] in ORDER[i0:i95])
grp('Kassbi depuis 95 % (eb34554..)', lambda t: K(t) and t['version'] in ORDER[i95:])
grp('Autres poireaux depuis 51a215f', lambda t: not K(t) and t['version'] in ORDER[i0:])
grp('Livre avant 51a215f (8a79845..91a3a43), tous poireaux', lambda t: t['version'] in ORDER[:i0])
grp('Toutes versions avec livre', lambda t: t['version'] is not None)
