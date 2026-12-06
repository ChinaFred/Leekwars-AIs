import sys; sys.path.insert(0, "/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/bulbes")
import pickle, sys, json, re
from agg import classify, CAT
data = pickle.load(open(sys.argv[1], "rb"))
fids = set(sys.argv[2].split(",")) if len(sys.argv) > 2 and sys.argv[2] else None
only_idle = len(sys.argv) > 3 and sys.argv[3] == 'idle'
for f in data:
    if fids and f['fid'] not in fids: continue
    for t in f['turns']:
        if not t['ours']: continue
        if only_idle and t['cast']: continue
        c, tags = classify(t)
        print(f"{f['fid']} T{t['turn']} #{t['id']} {t['model']} TP{t['TP']} MP{t['MP']} used{t['mp_used']} dL{t['d_leek']} dA{t['d_any']} cds{ {CAT[str(k)]['name']:v for k,v in t['cds'].items()} } -> {c} {sorted(tags)}")
        print("    cast:", [(CAT[str(x[0])]['name'] if x[0] in [int(k) for k in CAT] else x[0], x[2]) for x in t['cast']])
        print("    opts:", [(k, CAT[str(cid)]['name'], tg, 'B' if ts else 'L', round(est,1), st) for k,cid,tg,ts,est,st in t['opts']][:8])
        for l in t['logs']:
            if l.startswith('[Team] objective') or l.startswith('[Book] chosen') or l.startswith('[Bulb] exit') or 'later aids' in l: print("    |", l[:300])
