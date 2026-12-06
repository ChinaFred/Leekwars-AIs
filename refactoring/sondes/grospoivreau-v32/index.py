import json, os, re, sys
D = "/home/user/Leekwars-AIs/LWGarden/Data/hq-fights"
out = []
for fid in sorted(os.listdir(D)):
    p = os.path.join(D, fid)
    try:
        f = json.load(open(os.path.join(p, 'fight.json')))
    except Exception as e:
        continue
    d = f.get('data', {})
    leeks = d.get('leeks', [])
    names1 = [l['name'] for l in f.get('leeks1', [])]
    names2 = [l['name'] for l in f.get('leeks2', [])]
    allnames = names1 + names2
    if 'GrosPoivreau' not in allnames:
        # test fights: our code played by robots? keep if any name
        pass
    ver = None
    lp = os.path.join(p, 'logs.json')
    if os.path.exists(lp):
        try:
            txt = open(lp).read()
            m = re.search(r'Version : (\d+)', txt)
            ver = m.group(1) if m else None
            prof = re.search(r'Profil (\w+) :', txt)
            prof = prof.group(1) if prof else None
        except Exception:
            prof = None
    else:
        prof = None
    out.append(dict(id=fid, ctx=f.get('context'), type=f.get('type'), winner=f.get('winner'), t1=names1, t2=names2, ver=ver, prof=prof, logs=os.path.exists(lp)))
json.dump(out, open('/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/gp32/index.json', 'w'))
for o in out:
    if 'GrosPoivreau' in o['t1'] + o['t2'] or (o['ver'] and int(o['ver']) >= 29):
        print(o['id'], o['ctx'], o['type'], o['winner'], o['t1'], o['t2'], o['ver'], o['prof'], o['logs'])
