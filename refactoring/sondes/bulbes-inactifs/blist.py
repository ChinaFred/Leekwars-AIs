import pickle, sys, re
sys.path.insert(0, "/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/strat-bulbes/tools")
from classify import label
data=pickle.load(open('../recon.pkl','rb'))
NAMES={2:'ice',30:'stalactite',31:'iceberg',19:'pebble',7:'rock',32:'rockfall'}
vers=sys.argv[1].split(',')
for f in data:
    if f['test'] or f['ver'] not in vers: continue
    for t in f['turns']:
        if not t['ours'] or t['model'] not in ('iced_bulb','rocky_bulb'): continue
        lab,best=label(t)
        if lab!='b:tir possible': continue
        obj=[l for l in t['logs'] if l.startswith('[Team] objective #%d'%t['id'])]
        ch=[l for l in t['logs'] if l.startswith('[Book] chosen')]
        e=t['enemies0'][best[1]]
        print(f['ver'], f['fid'], 'T%d'%t['turn'], '#%d'%t['id'], t['model'][:4], 'TP',t['TP'],'MP',t['MP'], 'best', NAMES[best[0]], '->#%d %s'%(best[1], e[5]), 'est %.0f'%best[3], 'pas',best[4], 'PV cible', e[2], '|', obj[0].split(': ',1)[1] if obj else '-', '|', ch[-1][15:90] if ch else '-')
