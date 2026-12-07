import sys, json, pickle, subprocess, os, concurrent.futures
S='/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/v33'
D='/home/user/Leekwars-AIs/LWGarden/Data/hq-fights'
rows=pickle.load(open(f'{S}/index.pkl','rb'))
dist=sys.argv[1]; outdir=sys.argv[2]; name=sys.argv[3]; vers=set(int(x) for x in sys.argv[4].split(','))
os.makedirs(outdir, exist_ok=True)
jobs=[]
for r in rows:
    if r['ver'] in vers and name in r['ours'] and not any(n in ('Kassbi','Poireautecteur','GrosPoivreau','AIcoleek','PsyKeDiLeek') for n in r['theirs']):
        if '--' in r['fold']: continue
        f=json.load(open(f"{D}/{r['fold']}/fight.json"))
        lid=[l['id'] for l in f['data']['leeks'] if l['name']==name and not l.get('summon')][0]
        jobs.append((r['fold'], lid))
def run(j):
    fold,lid=j
    env=dict(os.environ, BEAM_DUMP=f"{outdir}/{fold}.jsonl", BEAM_ME=str(lid))
    if os.path.exists(f"{outdir}/{fold}.jsonl"): os.remove(f"{outdir}/{fold}.jsonl")
    with open(f"{outdir}/{fold}.replay.txt","w") as fh:
        subprocess.run(['timeout','1500','node',f'{S}/replay.mjs',dist,fold,str(lid),name,'-'],env=env,stdout=fh,stderr=subprocess.STDOUT)
    t=open(f"{outdir}/{fold}.replay.txt").read()
    return fold, lid, t.count(' SAME '), t.count(' DIFF '), 'UNPLAYABLE' in t
with concurrent.futures.ThreadPoolExecutor(6) as ex:
    for res in ex.map(run, jobs): print(*res, flush=True)
