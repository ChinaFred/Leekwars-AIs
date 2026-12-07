import sys, json, pickle, subprocess, os, concurrent.futures
S='/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/v33'
D='/home/user/Leekwars-AIs/LWGarden/Data/hq-fights'
rows=pickle.load(open(f'{S}/index.pkl','rb'))
OURS={'Kassbi','Poireautecteur','GrosPoivreau','AIcoleek','PsyKeDiLeek'}
dist=sys.argv[1]; outdir=sys.argv[2]; vers=set(int(x) for x in sys.argv[3].split(','))
os.makedirs(outdir, exist_ok=True)
jobs=[]
for r in rows:
    if r['ver'] not in vers or any(n in OURS for n in r['theirs']) or '--' in r['fold']: continue
    for name in ('GrosPoivreau','Kassbi'):
        if name in r['ours']:
            f=json.load(open(f"{D}/{r['fold']}/fight.json"))
            lid=[l['id'] for l in f['data']['leeks'] if l['name']==name and not l.get('summon')][0]
            jobs.append((r['fold'], lid, name))
def run(j):
    fold,lid,name=j
    out=f"{outdir}/{fold}_{name}.jsonl"
    with open(out,'w') as fh:
        subprocess.run(['timeout','1500','node',f'{S}/rep2.mjs',dist,fold,str(lid),name],stdout=fh,stderr=subprocess.DEVNULL)
    return fold,name
with concurrent.futures.ThreadPoolExecutor(8) as ex:
    for res in ex.map(run, jobs): pass
print(len(jobs))
