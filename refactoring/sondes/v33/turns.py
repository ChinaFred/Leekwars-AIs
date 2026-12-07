"""Table des tours de nos poireaux (v29 à v33) : ligne [History], plan choisi, lignes utiles."""
import sys, json, re, pickle, collections
sys.path.insert(0,'/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/v33')
from fl import load, entities, logs_by_actor
rows=pickle.load(open('/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/v33/index.pkl','rb'))
HIST=re.compile(r'^\[History\] T(\d+) TP (-?\d+)/(-?\d+) MP (-?\d+)/(-?\d+) dealt (-?\d+) taken (-?\d+) passive (\d+)(?: \|(?: (.*))?)?\s*$')
OURS={'Kassbi','Poireautecteur','GrosPoivreau','AIcoleek','PsyKeDiLeek'}
out=[]
for r in rows:
    if r['ver'] not in (29,30,31,32,33): continue
    f,L,meta=load(r['fold']); E=entities(f)
    lb=logs_by_actor(f,L)
    farmer=meta['farmer_id']
    for (tn,actor),lines in lb.items():
        e=E.get(actor)
        if e is None or e.get('summon') or e['name'] not in r['ours']: continue
        h=None
        for x in lines:
            m=HIST.match(x)
            if m: h=m
        rec=dict(fold=r['fold'], ver=r['ver'], test=r['test'], ours=tuple(sorted(r['ours'])), theirs=tuple(r['theirs']), res=r['res'],
                 leek=e['name'], turn=tn, actor=actor, maxlife=e['life'])
        if h:
            rec.update(tp_used=int(h.group(2)), tp_av=int(h.group(3)), mp_used=int(h.group(4)), mp_av=int(h.group(5)), dealt=int(h.group(6)),
                       taken=int(h.group(7)), passive=int(h.group(8)), acts=h.group(9) or '')
        for x in lines:
            if x.startswith('[Book] chosen:'): rec['chosen']=x
            elif x.startswith('[Book] unchosen with more damage:'): rec['unchosen']=x
            elif x.startswith('[Book] unchosen'): rec.setdefault('unchosen_other',[]).append(x)
            elif x.startswith('[Tactical] plan {'): rec['plan']=x
            elif x.startswith('[Book] danger by enemy at'): rec['dangerline']=x
            elif x.startswith('COUPURE'): rec.setdefault('coupure',[]).append(x)
            elif x.startswith('[Book] beam '): rec.setdefault('beams',[]).append(x)
            elif x.startswith('[Book] turn-2 forecast'): rec.setdefault('forecast',[]).append(x)
            elif x.startswith('Operations:') or ' Operations: ' in x: rec['opsline']=x
        rec['nlines']=len(lines)
        out.append(rec)
pickle.dump(out, open('/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/v33/turns.pkl','wb'))
c=collections.Counter((x['ver'],x['test'],x['leek'],'tp_used' in x) for x in out)
for k in sorted(c): print(k,c[k])
