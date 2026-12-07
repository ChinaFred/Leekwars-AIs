import sys; sys.path.insert(0,'/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/v33/bulbes')
import pickle, collections, statistics
from bsplit2 import label
data=pickle.load(open(sys.argv[1],'rb'))
excl=set(sys.argv[2].split(','))
st=collections.defaultdict(list)
for f in data:
    if f['fid'] in excl: continue
    for t in f['turns']:
        if not t['ours'] or t['ready'] is None: continue
        lab,tags=label(t)
        if not lab.startswith('B1') and not lab.startswith('B2'): continue
        g=('test' if f['test'] else 'classé', t['model'], lab[:2])
        if t['d_leek'] is None: continue
        st[g].append((t['d_leek'], t['d_leek_end'], t['mp_used'], t['MP'], t['best_reach_d'], t['d_owner0'], t['d_owner1']))
for g,v in sorted(st.items()):
    d0=[x[0] for x in v]; d1=[x[1] for x in v]; used=[x[2] for x in v]; mp=[x[3] for x in v]
    closer=sum(1 for x in v if x[1]<x[0]); same=sum(1 for x in v if x[1]==x[0]); far=sum(1 for x in v if x[1]>x[0])
    full=sum(1 for x in v if x[2]>=x[3])
    gap=[x[4] for x in v]
    print(g, 'n',len(v),'dist début méd',statistics.median(d0),'fin méd',statistics.median(d1),'| rapproché %d, égal %d, éloigné %d | PM tous utilisés %d/%d | distance min atteignable méd %s'%(closer,same,far,full,len(v),statistics.median(gap)))
    print('     écart au chef début méd', statistics.median([x[5] for x in v if x[5] is not None]), 'fin méd', statistics.median([x[6] for x in v if x[6] is not None]))
