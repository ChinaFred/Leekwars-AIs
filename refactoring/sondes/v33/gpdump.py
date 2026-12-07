import sys, json, re, pickle, collections, statistics, os
sys.path.insert(0,'/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/v33')
from why import load_all, analyse, sterms, short
TW=[1,0.6,0.4]
def same_rounds(path):
    out={}
    for line in open(path):
        m=re.match(r'=== start (\d+) round (\d+) (SAME|DIFF)', line)
        if m: out[int(m.group(2))]=m.group(3)=='SAME'
    return out
def per_turn(dumpdir, fold):
    T=load_all(f'{dumpdir}/{fold}.jsonl')
    same=same_rounds(f'{dumpdir}/{fold}.replay.txt')
    turns=sorted(T)
    res=[]
    for i,t in enumerate(turns):
        D=T[t]; fin=D.get((99,'final'))
        if not fin or not fin[0]['steps']: continue
        c=fin[0]; s0=c['steps'][0]
        sink=D.get((0,'sink'),[])
        shots=[s for s in sink if (s['damage'] or 0)>0 and not s.get('lethal')]
        kills=[s for s in sink if s.get('kills') and not s.get('lethal')]
        r=dict(fold=fold, turn=t, same=same.get(t,False), s0=s0, chain=c, nshots=len(shots),
               best_shot=max((s['damage'] for s in shots), default=0), kill_avail=len(kills)>0,
               best_kill=max(kills, key=lambda s:s['score'], default=None))
        # life calibration
        if len(c['steps'])>1 and i+1<len(turns):
            u=turns[i+1]; fu=T[u].get((99,'final'))
            if fu and fu[0]['steps'] and u==t+1:
                r['pred2']=c['steps'][1]['startLife']; r['actual2']=fu[0]['steps'][0]['startLife']
                r['base']=s0['startLife']+(s0.get('restored') or 0)
        a=analyse(T,t)
        if a and a.get('level') is not None:
            r['why']=a
        res.append(r)
    return res
