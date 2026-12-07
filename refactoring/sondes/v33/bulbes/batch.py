import sys; sys.path.insert(0,'/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/v33/bulbes')
import pickle, json, subprocess, os, concurrent.futures as cf
B='/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/v33/bulbes'
data=pickle.load(open(sys.argv[1],'rb'))
outdir=sys.argv[2]; os.makedirs(outdir, exist_ok=True)
jobs=[]
for f in data:
    owners={}
    for t in f['turns']:
        if t['ours']:
            owners.setdefault(t['owner'], []).append(t)
    for owner, ts in owners.items():
        if owner is None: continue
        name=f['ents'][owner]['name']
        idle=[str(t['start']) for t in ts if not t['cast']]
        build = f"{B}/build{f['ver']}/full"
        jobs.append((f['fid'], owner, name, build, ','.join(idle)))
def run(j):
    fid, owner, name, build, starts = j
    path=f"{outdir}/{fid}_{owner}.json"
    if os.path.exists(path): return path
    r=subprocess.run(['node', f'{B}/replay_json.mjs', build, fid, str(owner), name, starts], capture_output=True, text=True, timeout=900)
    open(path,'w').write(r.stdout or json.dumps({'error': r.stderr[-500:]}))
    return path
with cf.ThreadPoolExecutor(max_workers=int(sys.argv[3]) if len(sys.argv)>3 else 4) as ex:
    for p in ex.map(run, jobs): print(p, flush=True)
