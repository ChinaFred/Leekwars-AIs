import json, os, sys
G = '/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/gp32'
RANKED = [55449633, 55449841, 55449885, 55449964]
TEST = [55449543, 55449552, 55449631, 55449635, 55449714, 55449746, 55449750, 55449763, 55449775, 55449785]
HEALS = {'cure', 'vaccine', 'regeneration', 'drip', 'antidote'}
def k0s(v, fid):
    p = f"{G}/vout/{v}/{fid}.jsonl"
    out = {}
    if not os.path.exists(p): return out
    for line in open(p):
        d = json.loads(line)
        if d['kind'] != 'final' or not d['data']: continue
        out[d['turn']] = d['data'][0]['steps'][0]
    return out
def maxlife(fid):
    f = json.load(open(f"/home/user/Leekwars-AIs/LWGarden/Data/hq-fights/{fid}/fight.json"))['data']
    gp = [l for l in f['leeks'] if l['name'] == 'GrosPoivreau'][0]
    foe = [l for l in f['leeks'] if l['team'] != gp['team'] and not l['summon']][0]
    return gp['life'], foe['life']
def metrics(v, fids):
    m = dict(n=0, shots=0, dmg=0.0, tp=0, hs_nodmg=0, hs_full=0, low_nodmg=0, low=0, lethal=0, loss=0.0, heal_tp=0, idle=0)
    for fid in fids:
        ml, fl = maxlife(fid)
        for t, s in k0s(v, fid).items():
            m['n'] += 1
            d = s['damage'] or 0
            m['dmg'] += d; m['tp'] += s['tp'] or 0
            if d > 0: m['shots'] += 1
            sup = s.get('supports') or []
            if sup and d == 0:
                m['hs_nodmg'] += 1
                if s['startLife'] >= ml - 0.5: m['hs_full'] += 1
            if (s['tp'] or 0) == 0: m['idle'] += 1
            el = s.get('enemyLife') or []
            if el and min(e[1] for e in el) <= 0.4 * fl:
                m['low'] += 1
                if d == 0: m['low_nodmg'] += 1
            if s.get('lethal'): m['lethal'] += 1
            m['loss'] += (s['rate'] if s.get('rate') is not None else 0.5) * (s['exposed'] or 0)
    return m
vs = sys.argv[1:] or ['base', 'p_def_leger', 'p_surv_temeraire', 'p_att_acharne', 'p_kill_prio', 'p_heal_indiff', 'p_testoff', 'c_hit_learned', 'c_hit_05', 'c_flee_value', 'c_both']
for name, fids in (('classés v32', RANKED), ('tests v32', TEST)):
    print(f"== {name}")
    print(f"{'variante':18} tours tirs  dégâts  PT(planif) soin/boucl-sans-tir (PV pleins) ennemi<=40%:sans-tir/tours  0PT  k0-mortels  perte-attendue")
    for v in vs:
        m = metrics(v, fids)
        print(f"{v:18} {m['n']:5} {m['shots']:4} {m['dmg']:7.0f} {m['tp']:6}/{14*m['n']:<5} {m['hs_nodmg']:6} ({m['hs_full']:2})  {m['low_nodmg']:3}/{m['low']:<3} {m['idle']:4} {m['lethal']:6} {m['loss']:9.0f}")
