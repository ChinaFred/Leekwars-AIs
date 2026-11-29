import json,os,collections,sys
root='/home/user/Leekwars-AIs/LWGarden/Data/fights'
MY_FARMER=98285
tot=0; moved=0; fights=0
order_checks=[]
bulb_after=collections.Counter()
for f in sorted(os.listdir(root)):
    fp=os.path.join(root,f,'fight.json')
    if not os.path.exists(fp): continue
    d=json.load(open(fp)); d=d.get('fight',d)
    data=d.get('data') or {}
    leeks={l['id']:l for l in data.get('leeks',[])}
    if not leeks: continue
    mine=[l for l in leeks.values() if l.get('farmer')==MY_FARMER and not l.get('summon')]
    if not mine: continue
    myteam=mine[0]['team']
    fights+=1
    cur=None; curmoved=False
    first_round=[]; rnd=1
    prev=None
    for a in data['actions']:
        k=a[0]
        if k==6: rnd=a[1]
        if k==7:
            cur=a[1]; curmoved=False
            if rnd==1: first_round.append(cur)
            # bulb right after summoner ?
            l=leeks.get(cur)
        elif k==10 and cur is not None and a[1]==cur: curmoved=True
        elif k==8 and cur is not None:
            l=leeks.get(cur)
            if l and l['team']!=myteam and not l.get('summon'):
                tot+=1; moved+=curmoved
            cur=None
    if len([l for l in leeks.values() if not l.get('summon')])>2:
        order_checks.append((f,[(i,leeks[i]['name'],leeks[i]['team'],leeks[i].get('frequency'),bool(leeks[i].get('summon'))) for i in first_round]))
print('combats',fights,'tours ennemis (poireaux)',tot,'avec deplacement',moved, round(100*moved/tot,1))
for f,o in order_checks: print(f); [print('   ',x) for x in o]
