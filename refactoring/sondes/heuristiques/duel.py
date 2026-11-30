"""Rejoue StandoffTracker (BookStandoff.ts) sur l'archive : (a) tous les ennemis vivants (code actuel), (b) ennemis non invoqués seulement."""
import json, pickle, re, os
from collections import Counter, defaultdict
rows=pickle.load(open('rows.pkl','rb'))
hist={(t['fight'],t['name'],t['hist']['turn']):t for t in rows if t['hist']}
W=6; F=0.15
class Tracker:
    def __init__(s): s.h=[]; s.streak=0
    def observe(s,turn,life,enemies,dealt):
        s.h.append(dict(turn=turn,life=life,el=sum(max(0,l) for l,m in enemies),em=sum(max(0,m) for l,m in enemies),dealt=max(0,dealt)))
        if len(s.h)>W: s.h.pop(0)
        s.streak = s.streak+1 if s.blocked() else 0
    def blocked(s):
        if len(s.h)<W: return False
        f,l=s.h[0],s.h[-1]; d=sum(o['dealt'] for o in s.h[1:])
        return l['life']>=f['life'] and f['em']>0 and d>=F*f['em'] and f['el']-l['el']<F*f['em']
DMG={101,108,109,110,111}
def run(fid):
    base=f'/home/user/Leekwars-AIs/LWGarden/Data/fights/{fid}'
    f=json.load(open(base+'/fight.json')); d=f['data']; meta=json.load(open(base+'/meta.json'))
    leeks={l['id']:dict(l) for l in d['leeks']}
    mes=[i for i,l in leeks.items() if l.get('farmer')==meta['farmer_id'] and not l.get('summon') and l['name']=='Kassbi']
    if not mes: return None
    me=mes[0]; team=leeks[me]['team']
    life={i:l['life'] for i,l in leeks.items()}; mx=dict(life); alive={i for i,l in leeks.items() if not l.get('summon')}
    A,B=Tracker(),Tracker(); out=[]; tn=1; prev_dealt=0
    for a in d['actions']:
        k=a[0]
        if k==6: tn=a[1]
        elif k==9: alive.add(a[2])
        elif k==5: alive.discard(a[1])
        elif k in DMG: life[a[1]]=life.get(a[1],0)-a[2]
        elif k==103: life[a[1]]=life.get(a[1],0)+a[2]
        elif k==104: life[a[1]]+=a[2]; mx[a[1]]+=a[2]
        elif k==107: mx[a[1]]-=a[2]
        elif k==7 and a[1]==me:
            en=[i for i in alive if leeks[i]['team']!=team and life.get(i,0)>0]
            h=hist.get((fid,'Kassbi',tn))
            ph=hist.get((fid,'Kassbi',tn-1))
            dealt=ph['hist']['dealt'] if ph else 0
            A.observe(tn,life[me],[(life[i],mx[i]) for i in en],dealt)
            B.observe(tn,life[me],[(life[i],mx[i]) for i in en if not leeks[i].get('summon')],dealt)
            logged=bool(h and any(l.startswith('[Book] profile') and 'duel +' in l for l in h['lines']))
            booked=bool(h and any(l.startswith('[Book] profile') for l in h['lines']))
            out.append((tn,A.streak>0,B.streak>0,logged,booked,life[me]/mx[me],sum(1 for i in en if leeks[i].get('summon'))))
    return out
tot=Counter(); per=defaultdict(Counter)
for fid in sorted({t['fight'] for t in rows}):
    r=run(fid)
    if not r: continue
    for tn,a,b,logged,booked,ratio,ns in r:
        if not booked: continue
        tot['tours_livre']+=1
        if logged: tot['duel_journal']+=1
        if a: tot['duel_rejoue_tous']+=1
        if a and logged: tot['accord']+=1
        if b: tot['duel_rejoue_sans_invoc']+=1
        if logged and not b: tot['faux_duel(journal oui, sans invocations non)']+=1; per[fid]['faux']+=1
        if logged and b: per[fid]['vrai']+=1
        if b and not logged and ratio>=0.5: tot['duel_manque(sans invoc oui, journal non, PV>=50%)']+=1
print(dict(tot)); print({k:dict(v) for k,v in per.items()})
