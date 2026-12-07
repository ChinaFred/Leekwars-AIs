import sys, pickle, json, collections
sys.path.insert(0,'/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/v33/bulbes')
from bsplit2 import label
D="/home/user/Leekwars-AIs/LWGarden/Data/hq-fights"
IDX=pickle.load(open('/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/v33/index.pkl','rb'))
IDX={r['fold']:r for r in IDX}
OURS={'Kassbi','Poireautecteur','GrosPoivreau','AIcoleek','PsyKeDiLeek'}
CAT = json.load(open("/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/carte/chips.json"))["chips"]
def kind(cid):
    if cid is None: return '?'
    ids={e['id'] for e in CAT[str(cid)]['effects']}
    return 'dmg' if 1 in ids else 'other'
st=collections.defaultdict(collections.Counter)
perfight=collections.defaultdict(list)
for v in sys.argv[1:]:
    data=pickle.load(open(f'r{v}.pkl','rb'))
    for f in data:
        r=IDX[f['fid']]
        if any(n in OURS for n in r['theirs']): continue
        g=(('test' if f['test'] else 'classé'), '+'.join(sorted(r['ours'])), 'v33' if v=='33' else 'v29-32')
        ents=f['ents']; ot=f['ourteam']
        fight=json.load(open(f"{D}/{f['fid']}/fight.json"))
        deaths=[a for a in fight['data']['actions'] if a and a[0]==5]
        # summons in fight (ents only contains initial leeks? check summon actions)
        summons={}
        for a in fight['data']['actions']:
            if a and a[0]==9: summons[a[2]]=(a[1],)  # [9, caster, id, cell, result]
        def team(i):
            if i in ents: return ents[i]['team']
            return None
        # enemy summons present?
        enemy_summ=[t for t in f['turns'] if not t['ours'] and t['team']!=ot]
        has_enemy_bulbs = len(enemy_summ)>0
        c=st[g]; c['fights']+=1
        if has_enemy_bulbs: c['fights_enemy_bulbs']+=1
        idle_t=0
        for t in f['turns']:
            if t['ours']:
                c['our_bulb_turns']+=1
                if t['ready'] is None: continue
                lab,tags=label(t)
                if lab!='joué' and 'dmg_bulbe' in tags: c['idle_enemybulb_touchable']+=1; idle_t+=1
                for ch in t['cast']:
                    tg=ch[4]
                    if tg is None: continue
                    if not tg[0]:
                        if tg[1]: c['casts_on_enemy_bulb']+=1
                        else: c['casts_on_enemy_leek']+=1
            else:
                pass
        # damage by enemy summons on our summons / on our leeks
        for (idx, actor, k, tgt, amt) in f['dmg']:
            if k!=101: continue
            a=ents.get(actor); b=ents.get(tgt)
            if a is None or b is None: continue
            if a['summon'] and a['team']!=ot and b['team']==ot:
                if b['summon']: c['dmg_enemybulb_on_ourbulb']+=amt
                else: c['dmg_enemybulb_on_ourleek']+=amt
            if a['summon'] and a['team']==ot and b['team']!=ot:
                if b['summon']: c['dmg_ourbulb_on_enemybulb']+=amt
                else: c['dmg_ourbulb_on_enemyleek']+=amt
        for d in deaths:
            dead=ents.get(d[1]); killer=ents.get(d[2]) if len(d)>2 else None
            if dead and killer and dead['summon'] and dead['team']==ot and killer['summon'] and killer['team']!=ot:
                c['ourbulb_killed_by_enemybulb']+=1
            if dead and killer and dead['summon'] and dead['team']!=ot and killer['team']==ot:
                c['enemybulb_killed_by_us']+=1
                if killer['summon']: c['enemybulb_killed_by_ourbulb']+=1
        perfight[g].append((f['fid'], idle_t))
keys=['fights','fights_enemy_bulbs','our_bulb_turns','idle_enemybulb_touchable','casts_on_enemy_bulb','casts_on_enemy_leek','dmg_ourbulb_on_enemybulb','dmg_ourbulb_on_enemyleek','dmg_enemybulb_on_ourbulb','dmg_enemybulb_on_ourleek','ourbulb_killed_by_enemybulb','enemybulb_killed_by_us','enemybulb_killed_by_ourbulb']
for g in sorted(st):
    print(g, ' '.join(f"{k}={st[g][k]}" for k in keys))
pickle.dump(perfight, open('perfight324_'+'_'.join(sys.argv[1:])+'.pkl','wb'))
