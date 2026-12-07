import sys; sys.path.insert(0,'/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/v33/bulbes')
import json, glob, pickle, re, collections
from bsplit2 import label
data=pickle.load(open('/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/bulbes/v2930.pkl','rb'))
var=sys.argv[1]
base={}; vr={}
for p in glob.glob(f'/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/bulbes/replays/*.json'):
    fid=p.split('/')[-1].split('_')[0]; r=json.load(open(p))
    for k,v in r.get('all',{}).items(): base[(fid,int(k))]=v
for p in glob.glob(f'/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/bulbes/rep_{var}/*.json'):
    fid=p.split('/')[-1].split('_')[0]; r=json.load(open(p))
    if 'chosen' not in r: print('bad', p, str(r)[:200]); continue
    for k in r['chosen']: vr[(fid,int(k))]=(r['chosen'][k], r['real'][k])
def chips_of(line):
    if not line: return None
    m=re.search(r'\[Book\] chosen: \[\d+>\d+ (\S+)', line)
    first=m.group(1) if m else '?'
    dm=re.search(r'dmg ([\d.]+)', line); dmg=float(dm.group(1)) if dm else 0
    aids=re.findall(r'(protect|support|boost|heal):(\w+)', line)
    return first, dmg, aids
st=collections.defaultdict(collections.Counter); ex=[]
for f in data:
    for t in f['turns']:
        if not t['ours']: continue
        key=(f['fid'],t['start'])
        if key not in vr or not base.get(key): continue  # tours fidèles seulement
        new,real=vr[key]
        g=('test' if f['test'] else 'classé', t['model'])
        st[g]['tours fidèles']+=1
        if new==real: continue
        st[g]['changés']+=1
        lab,tags=label(t)
        c=chips_of(new); r=chips_of(real)
        idle=not t['cast']
        if idle:
            st[g]['inactif -> changé']+=1
            if c and (c[0]!='-' or c[2]):
                st[g]['inactif -> lance une puce']+=1
                st[g]['  dégâts prévus (somme)']+=c[1]
                ex.append((f['fid'],t['turn'],t['id'],t['model'],lab[:2],new[15:150]))
        else:
            st[g]['actif -> changé']+=1
            if c and c[0]=='-' and not c[2]: st[g]['actif -> plus rien']+=1
for g in sorted(st):
    print(g, dict(st[g]))
for e in ex[:25]: print(e)
