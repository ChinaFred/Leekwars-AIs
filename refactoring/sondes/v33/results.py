import pickle, collections, statistics, json
rows=pickle.load(open('index.pkl','rb'))
OURS={'Kassbi','Poireautecteur','GrosPoivreau','AIcoleek','PsyKeDiLeek'}
def cat(r):
    if any(n in OURS for n in r['theirs']): return None
    t='test' if r['test'] else 'classé'
    kind={0:'solo',1:'éleveur',2:'équipe'}.get(r['type'],str(r['type']))
    return f"{t} {kind} {'+'.join(sorted(r['ours']))}"
agg=collections.defaultdict(list)
for r in rows:
    if r['ver'] in (26,27,28,29,30,31,32,33):
        c=cat(r)
        if c: agg[(c, r['ver'])].append(r)
print(f"{'catégorie':55} ver  n   V  D  N  score  attendu  écart/combat  gap_méd")
for k in sorted(agg):
    rs=agg[k]; c=collections.Counter(r['res'] for r in rs)
    score=c['V']+0.5*c['N']
    exp=0; ne=0; gaps=[]
    for r in rs:
        if r['tal_us'] is not None and r['tal_them'] is not None:
            exp+=1/(1+10**((r['tal_them']-r['tal_us'])/400)); ne+=1; gaps.append(r['tal_them']-r['tal_us'])
    print(f"{k[0]:55} {k[1]:3} {len(rs):3} {c['V']:3}{c['D']:3}{c['N']:3} {score:6.1f} {exp:7.1f}({ne})  {(score-exp)/max(1,len(rs)):+.3f}  {statistics.median(gaps) if gaps else '-'}")
