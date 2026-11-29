# PT/PM ennemis : valeur lue hors de son tour (action END_TURN = total après endTurn) contre valeur réelle au début de son tour suivant.
from lib import *
import collections
TPB={8,32}; MPB={7,31}; TPS={18}; MPS={17}; STR={3,38}
stats={k:collections.Counter() for k in ('tp','mp')}
err={k:{p:collections.Counter() for p in ('max','cur','cur-exp')} for k in ('tp','mp')}
fights_max_gt={'tp':set(),'mp':set()}
turns_total=0
strength=collections.Counter(); strength_f=set()
for fid in fight_ids():
    P=parse(fid)
    if P.myteam is None: continue
    per=collections.defaultdict(list)  # ent -> list of turn dicts
    for t in P.turns: per[t['ent']].append(t)
    for e,ts in per.items():
        L=P.leeks.get(e)
        if L is None or L['team']==P.myteam: continue
        base={'tp':L['tp'],'mp':L['mp']}
        # effets auto-lancés pendant chaque tour
        selfadd=[]  # par tour: {'tp':somme,'mp':somme}
        expiring=collections.defaultdict(lambda:{'tp':0,'mp':0,'str':0}) # index de tour d'expiration -> valeurs
        for k,t in enumerate(ts):
            add={'tp':0,'mp':0}
            for i,a in t['acts']:
                if a[0] in (301,302) and len(a)>=8:
                    _,item,eid,caster,target,etype,value,turns=a[:8]
                    if target==e and caster==e:
                        if etype in TPB: add['tp']+=value; 
                        if etype in MPB: add['mp']+=value
                        if turns>0:
                            if etype in TPB: expiring[k+turns]['tp']+=value
                            if etype in MPB: expiring[k+turns]['mp']+=value
                            if etype in STR: expiring[k+turns]['str']+=value
            selfadd.append(add)
        ends=[t['end'] for t in ts]
        for stat,ix in (('tp',0),('mp',1)):
            seen=base[stat]
            for k in range(len(ts)-1):
                if ends[k] is None or ends[k+1] is None: continue
                cur=ends[k][ix]
                seen=max(seen,cur)
                truth=ends[k+1][ix]-selfadd[k+1][stat]
                exp=expiring[k+1][stat] if (k+1) in expiring else 0
                stats[stat]['tours ennemis']+=1
                if seen>cur: stats[stat]['max vu > valeur courante']+=1; fights_max_gt[stat].add(fid)
                if seen>truth: stats[stat]['max vu > vérité']+=1
                if seen<truth: stats[stat]['max vu < vérité']+=1
                if cur>truth: stats[stat]['courante > vérité']+=1
                if cur<truth: stats[stat]['courante < vérité']+=1
                if cur-exp>truth: stats[stat]['courante-expirant > vérité']+=1
                if cur-exp<truth: stats[stat]['courante-expirant < vérité']+=1
                err[stat]['max'][seen-truth]+=1; err[stat]['cur'][cur-truth]+=1; err[stat]['cur-exp'][cur-exp-truth]+=1
        # force : tours de Kassbi où l'ennemi porte un buff de force auto-lancé qui expire au début de son prochain tour
        for k in range(len(ts)-1):
            strength['tours ennemis']+=1
            if (k+1) in expiring and expiring[k+1]['str']>0:
                strength['force lue contient un buff expirant']+=1; strength_f.add(fid)
for stat in ('tp','mp'):
    print(stat.upper(), dict(stats[stat]), 'combats avec max>courante:', len(fights_max_gt[stat]))
    for p in ('max','cur','cur-exp'):
        print('   erreur', p, sorted(err[stat][p].items()))
print('FORCE', dict(strength), 'combats', len(strength_f))
