import pickle, sys, collections, json
CAT = json.load(open("/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/carte/chips.json"))["chips"]
TH = 5
def classify(t):
    if t['ready'] is None: return 'inconnu', set()
    if t['cast']: return 'joué', set()
    if not t['ready']: return 'A rien de prêt', set()
    tags = set()
    for kind, cid, tgt, tsum, est, steps in t['opts']:
        if kind == 'damage':
            if tsum: tags.add('dmg_bulbe' if est >= TH else 'dmg_bulbe_0')
            else: tags.add('dmg_poireau' if est >= TH else 'dmg_poireau_0')
        elif kind == 'heal': tags.add('soin')
        elif kind == 'boost': tags.add('boost' if est <= 12 else 'boost_loin')
        elif kind == 'shield': tags.add('bouclier_allie' if est <= 12 else 'bouclier_allie_loin')
        elif kind == 'shield_self': tags.add('bouclier_soi' if est <= 12 else 'bouclier_soi_loin')
    useful = tags & {'dmg_poireau', 'soin', 'boost'}
    weak = tags & {'dmg_bulbe', 'bouclier_allie', 'bouclier_soi'}
    if useful: return 'C action utile possible', tags
    if weak: return 'C2 action faible possible (bulbe ennemi / bouclier)', tags
    return 'B prêt mais hors portée/vue/valeur', tags
if __name__ == '__main__':
    data = pickle.load(open(sys.argv[1], 'rb'))
    stats = collections.defaultdict(collections.Counter); fights = collections.defaultdict(set)
    for f in data:
        for t in f['turns']:
            side = 'nous' if t['ours'] else 'ennemi'
            g = ('test' if f['test'] else 'classé', side, f['account'] if t['ours'] else '-', t['model'])
            c, tags = classify(t)
            stats[g][c] += 1; stats[g]['_n'] += 1; fights[g].add(f['fid'])
            for x in tags: stats[g]['tag:' + x] += 1
    for g in sorted(stats):
        s = stats[g]
        if s['_n'] < 20: continue
        n = s['_n']
        print(g, 'tours', n, 'combats', len(fights[g]))
        for k in sorted(s):
            if k == '_n' or k.startswith('tag:'): continue
            print('   %-55s %4d  %4.0f %%' % (k, s[k], 100 * s[k] / n))
        print('   tags :', ', '.join('%s %d' % (k[4:], v) for k, v in sorted(s.items()) if k.startswith('tag:')))
