import pickle, collections, sys
data=pickle.load(open(sys.argv[1],'rb'))
C=collections.defaultdict(collections.Counter)
for f in data:
    for t in f['turns']:
        if not t['ours'] or t['model'] not in ('iced_bulb','rocky_bulb'): continue
        g=(int(f['ver']), 'test' if f['test'] else 'classé', t['model'])
        c=C[g]; c['n']+=1; c['fights_'+f['fid']]=1
        if t['ready'] is None: c['unknown']+=1; continue
        if not t['cast']: c['idle']+=1
for g in sorted(C):
    c=C[g]; nf=sum(1 for k in c if k.startswith('fights_'))
    print(g, 'combats', nf, 'tours', c['n'], 'inactifs', c['idle'], '%.0f%%'%(100*c['idle']/c['n']), 'inconnu', c['unknown'])
