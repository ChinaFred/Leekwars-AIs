import json, os, re, pickle, collections
D="/home/user/Leekwars-AIs/LWGarden/Data/hq-fights"
rows=pickle.load(open('index.pkl','rb'))
out=collections.defaultdict(collections.Counter)
for r in rows:
    if r['ver'] not in (29,30,31,32,33) or not r['test']: continue
    L=json.load(open(f"{D}/{r['fold']}/logs.json"))
    f=json.load(open(f"{D}/{r['fold']}/fight.json"))
    names={l['id']:l['name'] for l in f['data']['leeks']}
    seen={}
    for fk,fv in L.items():
        for k,ents in fv.items():
            for e in ents:
                if isinstance(e,list) and len(e)>2 and isinstance(e[2],str):
                    m=re.match(r'Profil (\S+) :', e[2])
                    if m: seen[names.get(e[0],e[0])]=m.group(1)
                    m=re.match(r'Version : (\d+)', e[2])
                    if m: seen.setdefault('_v_'+str(names.get(e[0],e[0])), m.group(1))
    out[r['ver']][tuple(sorted((k,v) for k,v in seen.items() if not k.startswith('_v_')))]+=1
for v in out:
    for k,c in out[v].items(): print(v,c,k)
