import sys, re
sys.path.insert(0,'.')
from loadlogs import *
from collections import Counter
c=Counter(); ex=[]
for fid,folder,meta in fights():
    block=None; w=None
    for idx,ent,text in lines_of(folder):
        for s in text.split('\n'):
            s=s.strip()
            if s.startswith('[Book] profile'):
                block={'beams':[],'ent':ent,'profile':s}
                m=re.search(r'allyBoost ([\d.]+)',s); w=float(m[1]) if m else None
            elif s.startswith('[Book] beam ') and block is not None:
                m=re.match(r'\[Book\] beam (-?[\d.]+): (\[.*?\])',s)
                if m: block['beams'].append((float(m[1]),m[2],s))
            elif s.startswith('[Book] chosen:') and block is not None:
                first=[b for b in block['beams'] if 'ally boost:' in b[1]]
                if first:
                    c['tours avec boost d allié candidat au tour 1']+=1
                    chosen_boost='ally boost:' in s
                    if chosen_boost: c['  boost d allié choisi']+=1
                    else:
                        c['  boost d allié non choisi']+=1
                        best=max(first); top=max(block['beams'])
                        m=re.search(r'ally boost:\S+ ([\d.]+)',best[1]); val=float(m[1]) if m else 0
                        flip = best[0]+val*(w or 1) > top[0]
                        if flip: c['    basculerait avec durée entière (valeur x2, durée 2)']+=1
                        if len(ex)<8: ex.append((fid,ent,round(top[0],1),top[1][:90],round(best[0],1),best[1][:90],val,w))
                block=None
for k,v in c.items(): print(v,k)
for e in ex: print(e)
