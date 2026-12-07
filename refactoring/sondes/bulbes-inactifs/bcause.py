"""Cause de chaque tour (b) : python3 bcause.py <dossier des rejeux> <versions>"""
import json, os, re, sys, pickle, collections
sys.path.insert(0, "/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/strat-bulbes/tools")
from classify import label
from parse import key, dmg
S="/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/strat-bulbes"
data=pickle.load(open(f'{S}/recon.pkl','rb')); FIGHT={f['fid']:f for f in data}
D=sys.argv[1]; vers=sys.argv[2].split(',')
REC={}
for fn in os.listdir(D):
    if not fn.endswith('.jsonl'): continue
    for l in open(f'{D}/{fn}'):
        r=json.loads(l)
        if r.get('bulb'): REC[(fn[:-6],r['round'],r['entity'])]=r
C=collections.Counter(); rows=[]
for f in data:
    if f['test'] or f['ver'] not in vers: continue
    for t in f['turns']:
        if not t['ours'] or t['model'] not in ('iced_bulb','rocky_bulb'): continue
        lab,best=label(t)
        if lab!='b:tir possible': continue
        g=(f['ver'],t['model'])
        r=REC.get((f['fid'],t['turn'],t['id']))
        tgt=t['enemies0'][best[1]]
        if r is None: cause='non rejoué (bulbe absent du rejeu)'
        elif key(r['realChosen']) is None: cause='non rejoué (journal du tour absent)'
        elif key(r['realChosen'])!=key(r['base']['chosen']): cause='rejeu non fidèle'
        else:
            others=set()
            m=re.search(r'others ([\d,]*)', r.get('probe') or '')
            if m and m.group(1): others={int(x) for x in m.group(1).split(',')}
            om=re.search(r'objective #\d+: (\w+)(?: #(\d+))?', r['obj'] or '')
            ordered=int(om.group(2)) if om and om.group(2) else None
            counted=others|({ordered} if ordered else set())
            sh=lambda vn: dmg(r['v'][vn]['chosen'])>0
            touchable_counted=[s for s in t['shots'] if s[3]>=5 and (s[1] in counted or not s[2]) and not str(t['enemies0'][s[1]][5]).endswith('_chest')]
            if sh('nocoll') or sh('nosurv') or sh('calm') or sh('f005'):
                parts=[n for n in ('f005','nocoll','nosurv','atk','f005atk') if sh(n)]
                cause='peur ('+('collatéral' if sh('nocoll') else 'mort' if sh('nosurv') else 'fraction')+') ; tire avec : '+','.join(parts)
            elif sh('touch'): cause='cible touchable hors des cibles comptées (invocation), tire si ordonnée'
            elif not touchable_counted: cause='cible touchable hors des cibles comptées (invocation), ne tire pas même ordonnée' if best[2] else 'autre'
            else: cause='non expliqué (cible comptée, aucune variante ne tire)'
        C[(g,cause)]+=1
        rows.append((g,f['fid'],t['turn'],t['id'],tgt[5],round(best[3]),best[4],cause))
for k in sorted(C): print(k, C[k])
for x in rows: print(x)
