from lib import *
import re, collections
c=collections.Counter(); stale=collections.defaultdict(int); reach_max=[]; trunc=0
armed_lt=[]; 
for fid in fight_ids():
    d=logs(fid)
    if not d: continue
    for fk,fv in d.items():
        if not isinstance(fv,dict): continue
        for k in sorted(fv,key=lambda x:int(x)):
            for line in fv[k]:
                if len(line)<3: continue
                s=str(line[2])
                if 'stale/inconsistent enemy count' in s: c['stale count lines']+=1; stale[fid]+=1
                if 'danger unknown' in s: c['danger unknown lines']+=1
                if s.startswith('[Reachable]'):
                    c['reachable lines']+=1
                    for m in re.finditer(r'(me|ally#\d+|enemy#\d+):(\d+)(\+?) \((\d+) MP\)', s):
                        n=int(m.group(2)); 
                        if m.group(3)=='+': trunc+=1
                        reach_max.append((n,int(m.group(4)),fid,m.group(1)))
                if s.startswith('[Threat]'):
                    c['threat lines']+=1
                    m=re.search(r'(\d+) armed enemies',s)
                    if m: 
                        pass
                if 'truncated data' in s: c['truncated data']+=1
print(dict(c)); print('stale par combat', dict(stale))
reach_max.sort(reverse=True); print('plus grandes zones', reach_max[:8], 'tronquées', trunc)
