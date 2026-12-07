import sys, pickle
sys.path.insert(0,'/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/v33')
from gpmetrics import report
rows=pickle.load(open('/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/v33/index.pkl','rb'))
OURS={'Kassbi','Poireautecteur','GrosPoivreau','AIcoleek','PsyKeDiLeek'}
leek=sys.argv[1]; D=sys.argv[2]
groups={}
for r in rows:
    if r['ver']!=33 or leek not in r['ours'] or any(n in OURS for n in r['theirs']) or '--' in r['fold']: continue
    g=('test' if r['test'] else 'classé','solo' if len(r['ours'])==1 else 'équipe')
    groups.setdefault(g,[]).append(r['fold'])
for g,fs in sorted(groups.items()):
    report(str(g)+' v33', D, fs, True)
