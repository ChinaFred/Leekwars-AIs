"""Q2 : coût du tour des bulbes d'attaque (ligne [Bulb] ops) et coupures (COUPURE / SEARCH CUT) pendant leurs tours."""
import pickle, re, collections, statistics, sys
sys.path.insert(0, "/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/strat-bulbes/tools")
from classify import label
data=pickle.load(open('../recon.pkl','rb'))
OPS=re.compile(r'^\[Bulb\] #(\d+) ops: entry (\d+), end (\d+)/(\d+) \(([\d.]+) %\)')
C=collections.defaultdict(lambda: collections.defaultdict(list)); K=collections.defaultdict(collections.Counter); EX=collections.defaultdict(list)
for f in data:
    ctx='test' if f['test'] else 'classé'
    for t in f['turns']:
        if not t['ours'] or t['model'] not in ('iced_bulb','rocky_bulb'): continue
        g=(int(f['ver']),ctx,t['model'])
        lab,_=label(t)
        ops=[OPS.match(l) for l in t['logs']]; ops=[m for m in ops if m and int(m.group(1))==t['id']]
        cut=[l for l in t['logs'] if l.startswith('COUPURE')]
        k=K[g]; k['n']+=1
        if not ops: k['sans ligne ops']+=1; continue
        m=ops[-1]; entry,end,mx,pct=int(m.group(2)),int(m.group(3)),int(m.group(4)),float(m.group(5))
        own=(end-entry)/mx*100
        C[g]['pct'].append(pct); C[g]['own'].append(own)
        if pct>=90: k['>=90% du plafond']+=1
        if pct>=75: k['>=75%']+=1
        if cut:
            k['tours avec COUPURE']+=1
            if lab!='joué': k['COUPURE et inactif']+=1
            if lab=='b:tir possible': k['COUPURE et (b)']+=1
            for c in cut: k['cause '+c.split(':')[1].split('—')[0].strip()[:50]]+=1
            EX[g].append((f['fid'],t['turn'],t['id'],lab,pct))
for g in sorted(K):
    k=K[g]; c=C[g]
    if not c['pct']: continue
    print(g, 'tours',k['n'], 'fin de tour %% du plafond : médiane %.0f, p90 %.0f, max %.0f'%(statistics.median(c['pct']), sorted(c['pct'])[int(.9*len(c['pct']))], max(c['pct'])),
          '| part propre médiane %.1f%%, max %.1f%%'%(statistics.median(c['own']), max(c['own'])), dict((a,b) for a,b in k.items() if a!='n'))
    if EX[g]: print('    ex', EX[g][:6])
