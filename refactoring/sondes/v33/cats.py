import pickle, collections
rows=pickle.load(open('/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/v33/index.pkl','rb'))
def cat(r):
    t='test' if r['test'] else 'classé'
    ours=tuple(sorted(r['ours']))
    internal = any(n in ('Kassbi','Poireautecteur','GrosPoivreau','AIcoleek','PsyKeDiLeek','Kassbinette') for n in r['theirs'])
    kind={0:'solo',1:'éleveur',2:'équipe'}.get(r['type'],str(r['type']))
    return (t, kind, r['account'], ours, 'INTERNE' if internal else '')
def summary(vers):
    agg=collections.defaultdict(lambda: collections.Counter())
    for r in rows:
        if r['ver'] in vers:
            agg[(r['ver'],)+cat(r)][r['res']]+=1
    for k in sorted(agg, key=str): print(k, dict(agg[k]))
summary({29,30,31,32,33})
