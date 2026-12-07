import os, re, json, collections, sys
DIRS = ["/home/user/Leekwars-AIs/LWGarden/Data/hq-fights", "/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/fights36"]
R = re.compile(r"^Version : (\d+) \((\w+)\)")
out = []
for D in DIRS:
    for fid in sorted(os.listdir(D)):
        p = f"{D}/{fid}"
        try:
            L = json.load(open(f"{p}/logs.json"))
            meta = json.load(open(f"{p}/meta.json"))
        except Exception: continue
        fv = L.get(str(meta.get('farmer_id'))) or {}
        v = None; commit = None
        for k, ents in fv.items():
            for e in ents:
                if isinstance(e, list) and len(e) > 2 and isinstance(e[2], str):
                    m = R.match(e[2])
                    if m: v, commit = m.group(1), m.group(2); break
            if v: break
        fight = json.load(open(f"{p}/fight.json"))
        d = fight.get('data') or {}
        me = meta.get('farmer_id')
        ours = [l for l in d.get('leeks', []) if l.get('farmer') == me]
        bulbs = sorted({l['name'] for l in ours if l.get('summon')})
        leeks = sorted({l['name'] for l in ours if not l.get('summon')})
        out.append({'dir': D, 'fid': fid, 'ver': v, 'commit': commit, 'test': bool(meta.get('test')) or fight.get('context') == 0,
                    'type': fight.get('type'), 'leeks': leeks, 'bulbs': bulbs, 'account': meta.get('account')})
json.dump(out, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "index.json"), "w"))
c = collections.Counter((r['ver'], r['test']) for r in out)
for k in sorted(c, key=lambda x: (int(x[0]) if x[0] else -1, x[1])): print(k, c[k])
b = collections.Counter((r['ver'], tuple(r['leeks']), tuple(r['bulbs'])) for r in out if r['bulbs'])
for k in sorted(b, key=lambda x: (int(x[0]) if x[0] else -1)): print(k, b[k])
