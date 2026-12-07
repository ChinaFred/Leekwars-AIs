import sys, pickle, json, collections
sys.path.insert(0,'/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/v33')
from gpdump import per_turn
from why import short
rows=pickle.load(open('/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/v33/index.pkl','rb'))
OURS={'Kassbi','Poireautecteur','GrosPoivreau','AIcoleek','PsyKeDiLeek'}
leek=sys.argv[1]; D=sys.argv[2]; vers=int(sys.argv[3]) if len(sys.argv)>3 else 33
H='/home/user/Leekwars-AIs/LWGarden/Data/hq-fights'
for r in rows:
    if r['ver']!=vers or leek not in r['ours'] or any(n in OURS for n in r['theirs']) or '--' in r['fold']: continue
    f=json.load(open(f"{H}/{r['fold']}/fight.json"))
    leeks={l['id'] for l in f['data']['leeks'] if not l.get('summon')}
    for t in per_turn(D, r['fold']):
        if not t['same'] or not t['kill_avail']: continue
        s0=t['s0']; bk=t['best_kill']
        # leek kill? enemyLife lists [id, life, regained]; a leek dies if its life <= damage... approximate with killed vs enemy life
        el={e[0]:e[1] for e in (bk.get('enemyLife') or [])}
        leekkill=any(i in leeks and life<= (bk.get('killed') or bk.get('damage') or 0)+1 for i,life in el.items())
        if s0.get('kills'): continue
        print(r['fold'], 'test' if r['test'] else 'classé', len(r['ours']), 'T',t['turn'], 'kill-leek?' if leekkill else 'kill-bulb?', '| tue:', short(bk), '| choisi:', short(s0), 'retreat' if s0.get('retreat') else '')
