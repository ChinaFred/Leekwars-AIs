import json,re,sys
fid=sys.argv[1]
root='/home/user/Leekwars-AIs/LWGarden/Data/fights/'
tpl=json.load(open('chip_templates.json'))
d=json.load(open(root+fid+'/fight.json')); d=d.get('fight',d)
acts=d['data']['actions']
logs=json.load(open(root+fid+'/logs.json'))
loglines={}
for farmer,a in logs.items():
    for idx,lines in a.items():
        loglines.setdefault(int(idx),[]).extend([l[2] for l in lines if len(l)>2 and isinstance(l[2],str)])
leeks={l['id']:l for l in d['data']['leeks']}
mine=[i for i,l in leeks.items() if l.get('farmer')==98285]
rnd=1; cur=None
# cooldown restant par (entité, puce) : fixé au lancer = cooldown ; -1 au début de chaque tour de l'entité
CD={'protein':3,'bandage':1,'pebble':1,'helmet':3,'motivation':6,'spark':0,'puny_bulb':4}
cd={}
for i,a in enumerate(acts):
    k=a[0]
    if k==6: rnd=a[1]
    elif k==7:
        cur=a[1]
        for key in list(cd):
            if key[0]==cur and cd[key]>0: cd[key]-=1
        if cur in mine: print(f'--- T{rnd} action {i} tour de #{cur} {leeks[cur]["name"]}  cooldowns {dict((f"#{e}:{c}",v) for (e,c),v in cd.items() if v>0 and e in mine)}')
    elif k==12 and cur in mine:
        name=tpl.get(str(a[1]),str(a[1]))
        print(f'      action {i} #{cur} lance {name} sur case {a[2]} résultat {a[3]}')
        if CD.get(name,0)>0: cd[(cur,name)]=CD[name]
    elif k==10 and cur in mine: print(f'      action {i} #{cur} se déplace vers {a[2]}')
    elif k==16 and cur in mine: print(f'      action {i} #{cur} tire')
    for t in loglines.get(i,[]):
        if re.search(r'\[Team\] (plan sent|plan for|leader plan)|\[Book\] chosen',t) and cur in mine:
            print('         LOG',t[:150])
