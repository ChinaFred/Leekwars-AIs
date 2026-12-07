"""Grille de poids (niveaux nommés) x fraction : effets sur les tours de bulbe fidèles."""
import json, os, re, sys, pickle, collections
sys.path.insert(0, "/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/strat-bulbes/tools")
from classify import label
import recon
CELLS={}
def cells(f):
    if f['fid'] not in CELLS: CELLS[f['fid']]=recon.build(json.load(open(f"{f['dir']}/{f['fid']}/fight.json"))['data']['map'])[0]
    return CELLS[f['fid']]
MAXR={'iced_bulb':8,'rocky_bulb':7,'puny_bulb':5}
def dmin(f,t,c):
    cs=cells(f); ds=[recon.md(cs,c,v[0]) for i,v in t['enemies0'].items() if not str(v[5]).endswith('_chest') and not v[1]]
    return min(ds) if ds else None
S="/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/strat-bulbes"
data=pickle.load(open(f'{S}/recon.pkl','rb')); FIGHT={f['fid']:f for f in data}
CH=re.compile(r'\[Book\] chosen: \[(\d+)>(\d+) (.*?) dmg ([\d.]+) heal ([\d.]+) danger ([\d.]+) s (-?[\d.]+)')
def key(line):
    if not line: return None
    m=CH.search(line)
    if not m: return line
    acts=re.sub(r'-?\d+\.\d+','',m.group(3)); acts=re.sub(r'phases \d+>\d+','',acts)
    return (int(m.group(1)),int(m.group(2)),' '.join(acts.split()),round(float(m.group(4)),1))
def facts(line):
    m=CH.search(line or '')
    if not m: return None
    acts=m.group(3)
    lt=re.search(r' lethal ([\d.]+)', line)
    return {'dmg':float(m.group(4)),'heal':float(m.group(5)),'lethal':float(lt.group(1)) if lt else None,
            'aid': ('ally heal' in acts or 'ally protect' in acts or 'ally boost' in acts or 'bandage' in acts and 'ally' in acts),
            'aidkind': (re.findall(r'ally (\w+):(\w+)', acts) or [None])[0], 'acts':acts}
models=sys.argv[1].split(',') if len(sys.argv)>1 else ['iced_bulb','rocky_bulb']
R=collections.defaultdict(lambda: collections.defaultdict(collections.Counter)); NOISE=collections.Counter(); NAMES=[]
for fn in sorted(os.listdir(f'{S}/runs_grid')):
    if not fn.endswith('.jsonl') or fn.startswith('test'): continue
    fid=fn.split('_')[0]; f=FIGHT[fid]
    T={(t['turn'],t['id']):t for t in f['turns'] if t['ours'] and t['model'] in models}
    for l in open(f'{S}/runs_grid/{fn}'):
        r=json.loads(l)
        if not r.get('bulb'): continue
        t=T.get((r['round'],r['entity']))
        if t is None: continue
        g=(int(f['ver']), t['model'])
        rk=key(r['realChosen']); bk=key(r['base']['chosen'])
        NOISE[(g,'n')]+=1
        if rk is None or rk!=bk: NOISE[(g,'non fidèle')]+=1; continue
        ctl=r['v']['ap-fa-im-f50']
        if key(ctl['chosen'])!=bk: NOISE[(g,'contrôle≠base')]+=1; continue
        lab,_=label(t)
        b=facts(r['base']['chosen'])
        for vn,v in r['v'].items():
            if vn not in NAMES: NAMES.append(vn)
            x=facts(v['chosen'])
            if x is None: R[g][vn]['sans plan']+=1; continue
            c=R[g][vn]; c['n']+=1
            c['dmg']+=x['dmg']; c['units']+=v['units']; c['ms']+=max(0,v['ms'])
            if x['dmg']>0: c['tirs']+=1
            if b['dmg']==0 and x['dmg']>0:
                c['inactif->tir']+=1
                if lab!='joué': c['inactif réel->tir']+=1
            if b['dmg']>0 and x['dmg']==0: c['tir->sans tir']+=1
            if x['lethal'] is not None: c['mortels']+=1; c['somme p mort']+=x['lethal']
            if x['aid']: c['aides alliés']+=1
            if b['aid'] and not x['aid']: c['aide perdue']+=1
            if not b['aid'] and x['aid']: c['aide gagnée']+=1
            c['soin']+=x['heal']
            if key(v['chosen'])!=bk: c['changés']+=1
            if lab.startswith('a:hors'):
                m0=CH.search(r['base']['chosen']); m1=CH.search(v['chosen'])
                d0=dmin(f,t,int(m0.group(2))); d1=dmin(f,t,int(m1.group(2)))
                if d0 is not None and d1 is not None:
                    reach=MAXR[t['model']]+t['MP']
                    c['hors: plus près']+=d1<d0; c['hors: plus loin']+=d1>d0
                    c['hors: entre en portée T+1']+= d0>reach and d1<=reach
                    c['hors: sort de portée T+1']+= d0<=reach and d1>reach
TOT=collections.defaultdict(collections.Counter)
for g in R:
    for vn,c in R[g].items(): TOT[vn].update(c)
R[('total',','.join(models))]=TOT
for g in sorted(R, key=str):
    print('\n',g, {k[1]:v for k,v in NOISE.items() if k[0]==g})
    base=R[g]['ap-fa-im-f50']
    print('   %-14s %5s %6s %8s %7s %9s %7s %8s %8s %6s %6s %6s %8s %8s %18s'%('variante','n','chgt','inact>tir','tirs','dégâts','mortels','p moy','Σp','aides','perdue','gagnée','unités%','ms','hors: près/loin/+/-'))
    for vn in NAMES:
        c=R[g][vn]
        if not c['n']: continue
        print('   %-14s %5d %6d %8d %7d %9.0f %7d %8.3f %8.2f %6d %6d %6d %8.0f %8d %18s'%(vn,c['n'],c['changés'],c['inactif->tir'],c['tirs'],c['dmg'],c['mortels'],c['somme p mort']/max(1,c['mortels']),c['somme p mort'],c['aides alliés'],c['aide perdue'],c['aide gagnée'],c['units']/max(1,base['units'])*100,c['ms'],'%d/%d/%d/%d'%(c['hors: plus près'],c['hors: plus loin'],c['hors: entre en portée T+1'],c['hors: sort de portée T+1'])))
