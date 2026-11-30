# Recompte : puces ennemies relancées dès la fin de leur recharge (tour où la mémoire du dépôt les croit encore en recharge).
from lib import *
import collections
DMG=1; POISON=13; BS=3; RBS=38; BTP=8; RBTP=32
def kind(chip):
    types=[e['id'] for e in chip['effects']]
    k=set()
    if DMG in types: k.add('damage')
    if POISON in types and DMG not in types: k.add('poison')
    if BS in types or RBS in types: k.add('strength')
    if BTP in types or RBTP in types: k.add('tp')
    return k
def durable(chip):
    return any(e['turns']!=0 for e in chip['effects'])
tot=collections.Counter(); perchip=collections.defaultdict(collections.Counter); fights_with=collections.defaultdict(set)
examples=[]
nf=0
for fid in fight_ids():
    P=parse(fid)
    if P.myteam is None: continue
    nf+=1
    uses=collections.defaultdict(list) # (ent, tpl) -> rounds
    lastround=collections.defaultdict(int)
    for t in P.turns:
        e=t['ent']; lastround[e]=max(lastround[e],t['round'])
        if e not in P.leeks or P.leeks[e]['team']==P.myteam: continue
        for i,a in t['acts']:
            if a[0]==12 and a[3]>=1:
                uses[(e,a[1])].append(t['round'])
    for (e,tpl),rounds in uses.items():
        chip=CHIP_BY_TPL.get(tpl)
        if chip is None: tot['unknown chip']+=1; continue
        C=chip['cooldown']; k=kind(chip); name=chip['name']
        fights_with[name].add(fid)
        if C<1: continue
        inmap=bool(k)
        det=durable(chip)
        rs=sorted(set(rounds))
        for j,r in enumerate(rs):
            perchip[name]['uses']+=1
            nxt=rs[j+1] if j+1<len(rs) else None
            # tour R+C joué par l'ennemi ?
            played=lastround[e]>=r+C
            if inmap and det:
                tot['usages détectables d une puce de la carte (cooldown>=1)']+=1
                if played: tot['... dont l ennemi a joué le tour R+C (carte la croit en recharge, moteur prête)']+=1; perchip[name]['tour R+C joué']+=1
                if nxt is not None and nxt-r==C:
                    tot['... dont relancée exactement à R+C']+=1; perchip[name]['relancée à R+C']+=1
                    examples.append((fid,P.leeks[e]['name'],name,r,nxt))
            elif inmap and not det:
                # jamais détectée : toujours comptée prête ; tours où elle est réellement en recharge
                wrong=sum(1 for d in range(1,C) if lastround[e]>=r+d)
                tot['puce instantanée de la carte (jamais suivie) : tours ennemis où elle est comptée prête à tort']+=wrong
                perchip[name]['comptée prête à tort (tours)']+=wrong
print('combats',nf)
for k,v in tot.items(): print(v,k)
print()
for name,c in sorted(perchip.items(), key=lambda kv:-kv[1]['uses']):
    chip=[x for x in CHIPS.values() if x['name']==name][0]
    k=kind(chip)
    if not k: continue
    print(f"{name:20s} cd {chip['cooldown']} {sorted(k)} durable={durable(chip)} combats={len(fights_with[name])} ", dict(c))
print()
import itertools
ex=collections.Counter((e[0],e[2]) for e in examples)
print('relances à R+C par combat/puce (extrait):', sorted(ex.items(), key=lambda kv:-kv[1])[:25])
print('combats distincts avec au moins une relance à R+C:', len(set(e[0] for e in examples)))
