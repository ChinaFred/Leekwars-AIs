import sys, json, pickle, collections
sys.path.insert(0,'.')
from fl import load, entities
rows=pickle.load(open('index.pkl','rb'))
T=pickle.load(open('turns.pkl','rb'))
sel=[r for r in rows if r['ver']==33 and 'PsyKeDiLeek' in r['ours'] and len(r['ours'])==1]
for r in sel:
    f,L,m=load(r['fold']); E=entities(f); A=f['data']['actions']
    psy=[i for i,e in E.items() if e['name']=='PsyKeDiLeek'][0]
    foe=[i for i,e in E.items() if e['team']!=E[psy]['team'] and not e.get('summon')][0]
    dmg=collections.Counter(); heal=collections.Counter(); actor=None; tn=0
    life={i:e['life'] for i,e in E.items()}
    for a in A:
        if a[0]==6: tn=a[1]
        elif a[0]==7: actor=a[1]
        elif a[0] in (101,108,109,110,111): dmg[(actor,a[1])]+=a[2]; life[a[1]]-=a[2]
        elif a[0]==103: heal[(actor,a[1])]+=a[2]; life[a[1]]+=a[2]
    tt=[t for t in T if t['fold']==r['fold'] and t['leek']=='PsyKeDiLeek']
    tpu=sum(t.get('tp_used',0) for t in tt); tpa=sum(t.get('tp_av',0) for t in tt)
    acts=collections.Counter()
    for t in tt:
        for x in (t.get('acts') or '').split('; '):
            if x: acts[x.split(':')[0]]+=1
    print(r['fold'], 'test' if r['test'] else 'CLASSÉ', r['res'], 'dur',r['duration'], 'vs', r['theirs'], E[foe]['life'],
          '| Psy→foe', dmg[(psy,foe)], 'foe→Psy', dmg[(foe,psy)], 'foe soigne foe', heal[(foe,foe)], 'Psy soigne Psy', heal[(psy,psy)],
          '| PT %d/%d'%(tpu,tpa), 'fin PV psy %d foe %d'%(life[psy],life[foe]), dict(acts.most_common(8)))
