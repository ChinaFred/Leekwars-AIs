import json, os, re, sys, pickle, collections
sys.path.insert(0, "/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/strat-bulbes/tools")
from classify import DMG_CHIPS
from parse import key, dmg
S="/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/strat-bulbes"
data=pickle.load(open(f'{S}/recon.pkl','rb')); FIGHT={f['fid']:f for f in data}
D=sys.argv[1]
C=collections.Counter(); EX=[]
for fn in sorted(os.listdir(D)):
    if not fn.endswith('.jsonl'): continue
    fid=fn[:-6]; f=FIGHT.get(fid)
    if f is None: continue
    T={(t['turn'],t['id']):t for t in f['turns'] if t['ours'] and t['model'] in ('iced_bulb','rocky_bulb')}
    for l in open(f'{D}/{fn}'):
        r=json.loads(l)
        if not r.get('bulb'): continue
        t=T.get((r['round'],r['entity']))
        if t is None or not r.get('probe'): continue
        m=re.search(r'@@BASE order (\S+)(?: #(\d+))? others ([\d,]*)', r['probe'])
        if not m or m.group(1)!='attack': continue
        ordered=int(m.group(2)); others={int(x) for x in m.group(3).split(',') if x}
        touch={s[1] for s in t.get('shots',[]) if s[3]>=5 and not str(t['enemies0'][s[1]][5]).endswith('_chest')}
        shot=any(c[0] in DMG_CHIPS for c in t['cast'])
        g=(f['ver'],t['model'])
        C[(g,'ordres de tir')]+=1
        if ordered in touch: C[(g,'cible ordonnée touchable')]+=1; C[(g,'cible ordonnée touchable, tir' if shot else 'cible ordonnée touchable, sans tir')]+=1; continue
        if not touch: C[(g,'rien de touchable')]+=1; continue
        inc = touch & (others|{ordered})
        k='ordonnée hors de portée, autre touchable '+('comptée' if inc else 'NON comptée (invocation hors orderTargets)')
        C[(g,k)]+=1; C[(g,k+(' -> tir' if shot else ' -> sans tir'))]+=1
        if not shot: EX.append((g,fid,r['round'],r['entity'],ordered,sorted(touch),sorted(others)))
for k in sorted(C): print(k,C[k])
for e in EX: print(e)
