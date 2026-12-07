import pickle, json, collections, sys
T=pickle.load(open('/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/v33/turns.pkl','rb'))
raw=json.load(open('/tmp/claude-0/cache/items.json'))
COST={c['name']:c['cost'] for c in raw['chips']['chips'].values()}
COST.update({w['name']:w['cost'] for w in raw['weapons']['weapons'].values()})
COST['equip']=1
HEAL={'cure','drip','vaccine','regeneration','antidote','bandage','remission'}
SHIELD={'helmet','armor','loam','shield','wall','fortress','rampart','armoring'}
BOOST={'protein','motivation','leather_boots','knowledge','whip','warm_up','steroid','prism','adrenaline','rage'}
SUMMON={'rocky_bulb','iced_bulb','puny_bulb','healer_bulb','metallic_bulb','fire_bulb','lightning_bulb'}
WEAP={w['name'] for w in raw['weapons']['weapons'].values()}
DMGCHIP={'stalactite','iceberg','rockfall','pebble','spark','flash','ice','rock','lightning','flame','venom','toxin','plague'}
def cat(n):
    if n in HEAL: return 'heal'
    if n in SHIELD: return 'shield'
    if n in BOOST: return 'boost'
    if n in SUMMON: return 'summon'
    if n in WEAP or n in DMGCHIP: return 'dmg'
    if n=='jump': return 'jump'
    if n=='equip': return 'equip'
    return 'other:'+n
def tpcat(t):
    out=collections.Counter()
    for part in (t.get('acts') or '').split('; '):
        if not part: continue
        b=part.split(':'); n=b[0]
        if n=='move': continue
        res=b[1] if len(b)>1 else '?'
        out[cat(n)]+=COST.get(n,0)
    return out
OURS_OPP={'Kassbi','Poireautecteur','GrosPoivreau','AIcoleek','PsyKeDiLeek'}
def group(t):
    if any(n in OURS_OPP for n in t['theirs']): return None
    return ('test' if t['test'] else 'classé', 'solo' if len(t['ours'])==1 else 'équipe')
if __name__=='__main__':
    leek=sys.argv[1]
    agg=collections.defaultdict(collections.Counter)
    for t in T:
        if t['leek']!=leek or 'tp_used' not in t: continue
        g=group(t)
        if g is None: continue
        g=g+(t['ver'],)
        c=tpcat(t); a=agg[g]
        a['turns']+=1; a['tpu']+=t['tp_used']; a['tpa']+=t['tp_av']
        for k,v in c.items(): a['tp_'+k]+=v
        dmg=c['dmg']>0
        if not dmg: a['tp_hs_noshot']+=c['heal']+c['shield']; a['tp_hsb_noshot']+=c['heal']+c['shield']+c['boost']
        if (c['heal']+c['shield'])>0 and not dmg: a['turns_hs_noshot']+=1
        if t['tp_used']==0: a['turns_0tp']+=1
        if t['tp_av']-t['tp_used']>=4: a['turns_lost4']+=1
        a['fights_set']+=0
        a['mpu']+=t['mp_used']; a['mpa']+=t['mp_av']
        a['dealt']+=max(0,t['dealt'])
    nf=collections.defaultdict(set)
    for t in T:
        if t['leek']==leek and 'tp_used' in t and group(t): nf[group(t)+(t['ver'],)].add(t['fold'])
    print(f"{'groupe':28} comb tours  PT%  soin+boucl%PTdép  dont sans tir  boost%  dégâts%  invoc%  saut%  tours0PT  tours>=4PTperdus  PM%")
    for g in sorted(agg):
        a=agg[g]
        print(f"{str(g):28} {len(nf[g]):4} {a['turns']:5} {100*a['tpu']/a['tpa']:4.0f}  {100*(a['tp_heal']+a['tp_shield'])/a['tpu']:6.0f}         {100*a['tp_hs_noshot']/a['tpu']:5.0f}      {100*a['tp_boost']/a['tpu']:4.0f}   {100*a['tp_dmg']/a['tpu']:5.0f}  {100*a['tp_summon']/a['tpu']:5.0f}  {100*a['tp_jump']/a['tpu']:4.0f}  {a['turns_0tp']:5}  {a['turns_lost4']:6}   {100*a['mpu']/a['mpa']:3.0f}")
