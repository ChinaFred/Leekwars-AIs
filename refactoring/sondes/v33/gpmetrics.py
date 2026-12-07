import sys, json, pickle, collections, statistics
sys.path.insert(0,'/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/v33')
from gpdump import per_turn
from why import sterms, short
TW=[1,0.6,0.4]
KEYS=['att','kill','loss','heal','prog','summ','guard','death','flee']
def stepdiff(sn, cn):
    out=collections.defaultdict(float)
    for sign,ch in ((1,sn),(-1,cn)):
        for i,s in enumerate(ch['steps']):
            t=sterms(s)
            for k in KEYS: out[(k,min(i,2))]+=sign*TW[min(i,2)]*t[k]
    return out
def report(name, dumpdir, folds, verbose=False):
    rows=[]
    for f in folds: rows+=per_turn(dumpdir,f)
    rs=[r for r in rows if r['same']]
    # 176 calibration
    cal=[r for r in rs if 'pred2' in r and (r['s0']['exposed'] or 0)>=100 and not r['s0'].get('won')]
    errs=[r['pred2']-r['actual2'] for r in cal]
    print(f"== {name}: {len(folds)} combats, {len(rows)} tours rejoués, {len(rs)} identiques")
    if errs:
        print(f"   176 vie prévue T2 − réelle (exposé>=100, {len(errs)} tours) : moyenne {statistics.mean(errs):+.0f}, médiane {statistics.median(errs):+.0f}, trop basse {sum(e<0 for e in errs)}/{len(errs)}, erreur abs moy {statistics.mean(abs(e) for e in errs):.0f}")
        lost=sum(r['base']-r['actual2'] for r in cal); expo=sum(r['s0']['exposed'] for r in cal)
        print(f"      PV réellement perdus / exposé = {lost/expo:.2f}")
    # comparable shot chains
    comp=[r for r in rs if 'why' in r]
    flips=collections.Counter(); flipsum=collections.defaultdict(float); ex=collections.defaultdict(list)
    for r in comp:
        a=r['why']; sn=a['shot_chain']; cn=a['chosen_chain']
        delta=sn['score']-cn['score']
        if delta>=0: continue
        d=stepdiff(sn,cn)
        tot=collections.defaultdict(float)
        for (k,i),v in d.items(): tot[k]+=v
        # death at simulated turns only
        death_sim=d[('death',1)]+d[('death',2)]
        if death_sim<0 and delta-death_sim>0: flips['death_sim']+=1; flipsum['death_sim']+=death_sim; ex['death_sim'].append((r['fold'],r['turn'],round(sn['steps'][0]['damage']),round(cn['steps'][0]['damage'] or 0),round(death_sim)))
        if tot['death']<0 and delta-tot['death']>0: flips['death_all']+=1
        if tot['kill']<0 and delta-tot['kill']>0:
            neg=sorted(((v,k) for k,v in tot.items() if v<0))
            dom = neg and neg[0][1]=='kill'
            flips['kill']+=1
            if dom: flips['kill_dominant']+=1; ex['kill'].append((r['fold'],r['turn'],round(sn['steps'][0]['damage']),round(cn['steps'][0]['damage'] or 0),round(tot['kill'])))
        if tot['loss']<0 and delta-tot['loss']>0: flips['loss']+=1
        if tot['flee']<0 and delta-tot['flee']>0: flips['flee']+=1
        flips['comparable_shot_lost']+=1
    print(f"   tours avec enchaînement plus offensif comparable et écarté : {flips['comparable_shot_lost']} ; basculés par coût de mort aux tours simulés 2-3 : {flips['death_sim']} ({flipsum['death_sim']:.0f}) ; par coût de mort total : {flips['death_all']} ; par la prime kill : {flips['kill']} (dominante {flips['kill_dominant']}) ; par la perte attendue : {flips['loss']}")
    if verbose:
        for k in ex: print('     ',k, ex[k])
    return rows
if __name__=='__main__':
    pass
