import sys; sys.path.insert(0,'/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/v33/bulbes')
import json, glob, collections, re, pickle
from bsplit2 import label
data=pickle.load(open('/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/bulbes/v2930.pkl','rb'))
R={}
for p in glob.glob('/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/bulbes/replays/*.json'):
    fid=p.split('/')[-1].split('_')[0]
    r=json.load(open(p))
    for k,v in r.get('full',{}).items(): R[(fid,int(k))]=v
def first_steps(lines):
    out=[]
    for l in lines:
        if l.startswith('[Book] beam'):
            m=re.match(r'\[Book\] beam (-?[\d.]+): \[(.*?)\]', l)
            if m: out.append((float(m.group(1)), m.group(2)))
    return out
def book_view(v):
    lines=v['lines']
    un=next((l for l in lines if l.startswith('[Book] unchosen')),'')
    fs=first_steps(lines)
    chips_t1=[s for sc,s in fs if not re.match(r'\d+>\d+ - ', s)]
    aid_t1=[s for sc,s in fs if 'protect:' in s or 'support:' in s or 'boost' in s or 'heal:' in s]
    reason=None
    if 'reason: lethal' in un: reason='tir écarté : létal'
    elif 'not kept in the beam' in un or 'chain total' in un: reason='tir écarté : score (faisceau)'
    elif chips_t1: reason='puce au tour 1 dans le faisceau, moins bien notée'
    else: reason='aucun tir possible au tour 1 (livre)'
    excl=next((l for l in lines if l.startswith('[Book] enemy bulbs')),'')
    return reason, un, fs, excl
if __name__=='__main__':
    st=collections.defaultdict(collections.Counter)
    for f in data:
        for t in f['turns']:
            if not t['ours'] or t['cast'] or t['ready'] is None: continue
            v=R.get((f['fid'],t['start']))
            if v is None: continue
            lab,tags=label(t)
            reason,un,fs,excl=book_view(v)
            g=('test' if f['test'] else 'classé', t['model'])
            st[g][(lab[:2], reason)]+=1
            if 'dmg_bulbe' in tags: st[g][('bulbe ennemi touchable', 'exclu des cibles' if 'not targeted' in excl else 'cible admise')]+=1
    for g in sorted(st):
        print(g)
        for k,v in sorted(st[g].items()): print('   ',k,v)
