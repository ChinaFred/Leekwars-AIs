import pickle, re, json
from collections import Counter, defaultdict
rows=pickle.load(open('rows.pkl','rb'))
pa=[t for t in rows if any('book search skipped' in l for l in t['lines'])]
tot=Counter()
for t in pa:
    h=t['hist']
    res=any(l.startswith('[Reserve]') for l in t['lines'])
    att=[l for l in t['lines'] if l.startswith('[Reserve] attack')]
    plan=[l for l in t['lines'] if l.startswith('[Tactical] plan {')]
    walk=None
    for l in t['lines']:
        m=re.search(r'"walkAfter":\s*(\d+)',l)
        if m: walk=int(m[1])
    kind='tir(planB)' if res else 'marche seule'
    tot[kind]+=1
    if h:
        tot[kind+':tp']+=h['tp']; tot[kind+':tp_used']+=h['tp_used']; tot[kind+':dealt']+=h['dealt']
        if h['dealt']==0: tot[kind+':zero']+=1
        tot[kind+':taken']+=h['taken']
    print(t['fight'],t['name'],t['version'],'T',h and h['turn'],kind,'TP',h and (h['tp_used'],h['tp']),'MP',h and (h['mp_used'],h['mp']),'dealt',h and h['dealt'],'passive',h and h['passive'],'|',(h and h['actions'] or '')[:90])
print(dict(tot))
# comparaison : tours d'attaque du livre (plan found, dealt>0)
bk=[t for t in rows if any(l.startswith('[Book] planning ops') and 'plan found' in l for l in t['lines']) and t['hist']]
att=[t for t in bk if t['hist']['dealt']>0]
print('livre: tours plan found',len(bk),'avec degats',len(att),'moyenne dealt',sum(t['hist']['dealt'] for t in att)/max(1,len(att)))
for name in ('Kassbi','Poireautecteur'):
    a=[t for t in att if t['name']==name]
    p=[t for t in pa if t['name']==name and t['hist'] and any(l.startswith('[Reserve]') for l in t['lines'])]
    print(name,'livre dealt moyen (tours à dégâts)',round(sum(t['hist']['dealt'] for t in a)/max(1,len(a)),1),'n',len(a),'| passive+planB dealt moyen',round(sum(t['hist']['dealt'] for t in p)/max(1,len(p)),1),'n',len(p))
