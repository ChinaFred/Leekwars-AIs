# Posture : rejoue assessStance avec l'attribution du dépôt (aucune frappe instantanée comptée dès 2 ennemis vivants)
# et avec la vérité des actions (qui a réellement blessé Kassbi), puis compare le déplacement simulé (moverByStance).
from lib import *
import collections
W=18
def xy(cell):
    rows=2*W-1; column=cell%rows; line=cell//rows
    y=line-(column%W); x=(cell-(W-1)*y)//W
    return x,y
def man(a,b):
    (x1,y1),(x2,y2)=xy(a),xy(b); return abs(x1-x2)+abs(y1-y2)
ATTACK={1,13}; HEAL={2}; SHIELD={5,6}
def durable_types(item): return {e['id'] for e in item['effects']} if any(e['turns']!=0 for e in item['effects']) else set()
def assess(recs):
    recent=recs[-5:]
    fled=sum(r['fled'] for r in recent); healed=sum(r['healed'] for r in recent); sh=sum(r['shielded'] for r in recent)
    att=sum(r['attacked'] for r in recent); app=sum(r['approached'] for r in recent)
    d=fled+healed+sh; a=att+app; tot=d+a; score=0 if tot==0 else (a-d)/tot
    st='mixed'
    if len(recent)<2 or tot==0: st='unknown'
    elif score>=0.34: st='aggressive'
    elif score<=-0.34: st='defensive'
    last=recent[-1] if recent else None
    approaching= last is None or last['approached']; retreating= last is not None and last['fled']
    mover='retreat' if st=='defensive' and retreating else ('advance' if approaching else 'stay')
    return st,mover
tot=collections.Counter(); fights=set(); fightsM=set(); ex=[]
for fid in fight_ids():
    P=parse(fid)
    if not P.kassbi: continue
    k=P.kassbi[0]; team=P.myteam
    pos={l['id']:l['cellPos'] for l in P.leeks.values() if not l.get('summon')}
    life={l['id']:l['life'] for l in P.leeks.values()}
    alive={l['id'] for l in P.leeks.values() if not l.get('summon')}
    cur=None
    before={}   # ent -> (cell, life, mycell)
    hit_by=collections.Counter()  # dégâts instantanés sur Kassbi par ennemi depuis ma fin de tour
    uses=collections.defaultdict(set)
    recsA=collections.defaultdict(list); recsB=collections.defaultdict(list)
    pending=False
    def my_turn():
        enemies=[e for e in alive if P.leeks[e]['team']!=team and P.leeks[e].get('type',0) in (0,1,None)]
        n=len(enemies); total=sum(hit_by.values())
        for e in enemies:
            if e not in before or e not in pos or k not in pos: continue
            bc,bl,mc=before[e]
            dd=man(pos[e],mc)-man(bc,mc)
            types=uses[e]
            base=dict(fled=dd>=1, approached=dd<=-1, healed=(life[e]-bl>0) or bool(types&HEAL), shielded=bool(types&SHIELD))
            durAtt=bool(types&ATTACK)
            a=dict(base, attacked=durAtt or (n<=1 and total>0))
            b=dict(base, attacked=durAtt or hit_by[e]>0)
            recsA[e].append(a); recsB[e].append(b)
            sa,ma=assess(recsA[e]); sb,mb=assess(recsB[e])
            if n>=2:
                tot['tours-ennemi observés avec >=2 ennemis vivants']+=1
                if hit_by[e]>0 and not durAtt: tot['... où cet ennemi m a frappé sans que ce soit compté']+=1
                if not P.leeks[e].get('summon'):
                    tot['(poireaux) tours-ennemi avec >=2 vivants']+=1
                    if hit_by[e]>0 and not durAtt: tot['(poireaux) frappe non comptée']+=1
            tot['tours-ennemi observés (tous)']+=1
            if sa!=sb: tot['posture différente (dépôt vs vérité)']+=1; fights.add(fid)
            if ma!=mb:
                tot['déplacement simulé différent']+=1; fightsM.add(fid); tot[f'   {ma} -> {mb}']+=1
                if len(ex)<10: ex.append((fid,P.leeks[e]['name'],sa,ma,sb,mb))
        hit_by.clear(); uses.clear()
    for a in P.actions:
        t=a[0]
        if pending and t in (8,9,10,12,13,16,203):
            pending=False; my_turn()
        if t==7:
            cur=a[1]
            if cur==k: pending=True
        elif t==8:
            if a[1]==k:
                before={e:(pos[e],life[e],pos[k]) for e in alive if e in pos and P.leeks[e]['team']!=team}
                hit_by.clear(); uses.clear()
        elif t==10: pos[a[1]]=a[2]
        elif t==9: alive.add(a[2]); pos[a[2]]=a[3]
        elif t==5: alive.discard(a[1])
        elif t in (101,107,108,109,110,111):
            life[a[1]]=life.get(a[1],0)-a[2]
            if a[1]==k and t==101 and cur is not None and cur in P.leeks and P.leeks[cur]['team']!=team: hit_by[cur]+=a[2]
        elif t in (103,104): life[a[1]]=life.get(a[1],0)+a[2]
        elif t==12 and cur is not None and a[3]>=1:
            chip=CHIP_BY_TPL.get(a[1])
            if chip: uses[cur]|=durable_types(chip)
        elif t==301 and cur is not None:
            uses[cur].add(a[5])
for kk,v in tot.items(): print(v,kk)
print('combats avec posture différente', len(fights), '; avec déplacement simulé différent', len(fightsM))
print(ex)
