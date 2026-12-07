"""Outils : journaux d'un combat par entité et par tour, état reconstruit."""
import json, collections, re
D="/home/user/Leekwars-AIs/LWGarden/Data/hq-fights"
def load(fold):
    f=json.load(open(f"{D}/{fold}/fight.json")); L=json.load(open(f"{D}/{fold}/logs.json"))
    meta=json.load(open(f"{D}/{fold}/meta.json"))
    return f,L,meta
def entities(f):
    ents={l['id']:dict(l) for l in f['data']['leeks']}
    return ents
def turn_index(f):
    """action idx -> (turn, actor)"""
    A=f['data']['actions']; out={}; tn=1; actor=None
    for i,a in enumerate(A):
        if a and a[0]==6: tn=a[1]
        elif a and a[0]==7: actor=a[1]
        out[i]=(tn,actor)
    return out
def logs_by_turn(f,L):
    """(turn, entity) -> [texts] ; utilise l'entité du log."""
    ti=turn_index(f); out=collections.defaultdict(list)
    for fk,fv in L.items():
        if not isinstance(fv,dict): continue
        for k,ents in fv.items():
            k=int(k)
            tn,actor=ti.get(k,(None,None))
            for e in ents:
                if isinstance(e,list) and len(e)>2 and isinstance(e[2],str):
                    out[(tn,e[0])].append(e[2])
    return out
def logs_by_actor(f,L):
    """(turn, acteur du tour en cours à l'index d'action) -> [texts]"""
    ti=turn_index(f); out=collections.defaultdict(list)
    for fk,fv in L.items():
        if not isinstance(fv,dict): continue
        for k,ents in fv.items():
            tn,actor=ti.get(int(k),(None,None))
            for e in ents:
                if isinstance(e,list) and len(e)>2 and isinstance(e[2],str):
                    out[(tn,actor)].append(e[2])
    return out
