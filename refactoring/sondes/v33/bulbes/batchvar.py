import sys; sys.path.insert(0,'/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/v33/bulbes')
import pickle, json, subprocess, os, concurrent.futures as cf
B='/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/v33/bulbes'
data=pickle.load(open(sys.argv[1],'rb')); var=sys.argv[2]; outdir=f'{B}/rep_{var}'; os.makedirs(outdir, exist_ok=True)
jobs=[]
for f in data:
    owners={t['owner'] for t in f['turns'] if t['ours'] and t['owner'] is not None}
    for owner in owners:
        jobs.append((f['fid'], owner, f['ents'][owner]['name'], f"{B}/build{f['ver']}/{var}"))
def run(j):
    fid, owner, name, build = j
    path=f"{outdir}/{fid}_{owner}.json"
    if os.path.exists(path): return path
    r=subprocess.run(['node', f'{B}/replay_json.mjs', build, fid, str(owner), name, ''], capture_output=True, text=True, timeout=900)
    open(path,'w').write(r.stdout or json.dumps({'error': r.stderr[-500:]}))
    return path
with cf.ThreadPoolExecutor(max_workers=4) as ex:
    for p in ex.map(run, jobs): print(p, flush=True)
