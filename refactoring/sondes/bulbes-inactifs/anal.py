"""Analyse des rejeux de variantes : fidélité, (b) par cause, effet des variantes sur tous les tours."""
import json, os, re, sys, pickle, collections
sys.path.insert(0, "/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/strat-bulbes/tools")
from classify import label, DMG_CHIPS
import recon
S="/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/strat-bulbes"
data=pickle.load(open(f'{S}/recon.pkl','rb'))
FIGHT={f['fid']:f for f in data}
CH=re.compile(r'\[Book\] chosen: \[(\d+)>(\d+) (.*?) dmg ([\d.]+) heal [\d.]+ danger ([\d.]+) s (-?[\d.]+)')
def key(line):
    if not line: return None
    m=CH.search(line)
    if not m: return line
    acts=re.sub(r'-?\d+\.\d+','',m.group(3)); acts=re.sub(r'phases \d+>\d+','',acts)
    return (int(m.group(1)),int(m.group(2)),' '.join(acts.split()),round(float(m.group(4)),1))
def dmg(line):
    m=CH.search(line or ''); return float(m.group(4)) if m else 0.0
def endcell(line):
    m=CH.search(line or ''); return int(m.group(2)) if m else None
VARS=['same','f005','atk','f005atk','nosurv','nocoll','noorder','touch','calm']
recs=[]
for fn in sorted(os.listdir(f'{S}/runs')):
    if not fn.endswith('.jsonl') or fn.startswith('test'): continue
    fid=fn[:-6]; f=FIGHT[fid]
    T={(t['turn'],t['id']):t for t in f['turns'] if t['ours'] and t['model'] in ('iced_bulb','rocky_bulb')}
    for l in open(f'{S}/runs/{fn}'):
        r=json.loads(l)
        if not r.get('bulb'): continue
        t=T.get((r['round'],r['entity']))
        if t is None: continue
        r['t']=t; r['f']=f; recs.append(r)
print('tours de bulbe rejoués', len(recs))
# cartes pour distances
cellsof={}
def cells(f):
    if f['fid'] not in cellsof:
        d=json.load(open(f"{f['dir']}/{f['fid']}/fight.json"))['data']['map']; cellsof[f['fid']]=recon.build(d)[0]
    return cellsof[f['fid']]
def dist_enemy(f,t,c):
    cs=cells(f)
    ds=[recon.md(cs,c,v[0]) for i,v in t['enemies0'].items() if not str(v[5]).endswith('_chest')]
    return min(ds) if ds else None
out=collections.defaultdict(collections.Counter); EX=collections.defaultdict(list)
for r in recs:
    f=r['f']; t=r['t']; v=int(f['ver']); lab,best=label(t)
    g=(v,t['model'])
    c=out[g]; c['n']+=1
    rk=key(r['realChosen']); bk=key(r['base']['chosen'])
    fid_ok = rk is not None and rk==bk
    c['fidèle' if fid_ok else ('sans journal' if rk is None else 'non fidèle')]+=1
    if r['v']['same']['chosen'] and key(r['v']['same']['chosen'])!=bk: c['same≠base (bruit)']+=1
    if not fid_ok: continue
    cat = 'joué' if lab=='joué' else lab
    c['F '+cat]+=1
    for vn in VARS[1:]:
        vk=key(r['v'][vn]['chosen'])
        if vk!=bk:
            c[f'F {cat} | {vn} change']+=1
            if dmg(r['v'][vn]['chosen'])>0 and dmg(r['base']['chosen'])==0: c[f'F {cat} | {vn} tire']+=1
            if lab.startswith('a:hors'):
                d0=dist_enemy(f,t,endcell(r['base']['chosen'])); d1=dist_enemy(f,t,endcell(r['v'][vn]['chosen']))
                if d0 is not None and d1 is not None:
                    c[f'F {cat} | {vn} plus près']+= d1<d0; c[f'F {cat} | {vn} plus loin']+= d1>d0
    if lab=='b:tir possible':
        EX[g].append((f['fid'],r['round'],r['entity'],r['base']['chosen'][15:80],(r['base']['unchosen'] or '')[34:400],{vn:(dmg(r['v'][vn]['chosen']),endcell(r['v'][vn]['chosen'])) for vn in VARS}, r['obj'], best))
for g in sorted(out):
    c=out[g]; print('\n',g, {k:c[k] for k in ('n','fidèle','non fidèle','sans journal','same≠base (bruit)')})
    for k in sorted(c):
        if k.startswith('F '): print('   ',k,c[k])
print('\n=== tours (b) fidèles ===')
for g in sorted(EX):
    for e in EX[g]: print(g, e[0], 'T%d'%e[1], '#%d'%e[2], e[6], '\n     base:', e[3], '\n     unchosen:', e[4], '\n     variantes (dmg, case):', e[5], '\n     meilleur tir recon:', e[7])
