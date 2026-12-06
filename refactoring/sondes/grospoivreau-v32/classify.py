import sys, re, json
sys.path.insert(0, '/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/gp32')
from turns import turns, summarize
COST = dict(cure=4, drip=5, vaccine=6, helmet=3, armor=6, stalactite=6, iceberg=7, rockfall=5, regeneration=8, rocky_bulb=10, iced_bulb=12,
            antidote=3, jump=4, pebble=2, loam=4, axe=6, destroyer=6, b_laser=5, equip=1, whip=4, warm_up=7, protein=3, shield=4, wall=3, fortress=6,
            motivation=4, leather_boots=3, solidification=6, knowledge=5, bandage=2, remission=5, flash=3, spark=3, ice=4, rock=5, lightning=4, flame=4)
HEAL = {'cure', 'drip', 'vaccine', 'regeneration', 'antidote', 'bandage', 'remission'}
SHIELD = {'helmet', 'armor', 'loam', 'shield', 'wall', 'fortress'}
DMG = {'stalactite', 'iceberg', 'rockfall', 'axe', 'destroyer', 'b_laser', 'pebble', 'spark', 'flash', 'ice', 'rock', 'lightning', 'flame', 'pistol', 'magnum', 'laser'}
SUMMON = {'rocky_bulb', 'iced_bulb', 'puny_bulb', 'healer_bulb', 'metallic_bulb', 'fire_bulb', 'lightning_bulb'}
GROUPS = {
 'classe_v32': [55449633, 55449841, 55449885, 55449964],
 'classe_v29': [55427100, 55427101, 55427102, 55427103, 55427105, 55427106, 55427107, 55427108, 55427109, 55427110, 55427737, 55427959, 55427989, 55429955, 55433837],
 'test_v32': [55449543, 55449552, 55449631, 55449635, 55449714, 55449746, 55449750, 55449763, 55449775, 55449785],
}
def parse_acts(acts):
    out = []
    for part in acts.split(';'):
        part = part.strip()
        if not part: continue
        bits = part.split(':')
        name = bits[0]
        res = bits[1] if len(bits) > 1 else '?'
        dmg = bits[2] if len(bits) > 2 else '-'
        if name == 'move': continue
        out.append((name, res, dmg))
    return out
def classify(r):
    acts = parse_acts(r['acts'])
    tp = dict(heal=0, shield=0, dmg=0, summon=0, jump=0, other=0)
    for name, res, dmg in acts:
        c = 1 if name == 'equip' else COST.get(name, 0)
        k = 'heal' if name in HEAL else 'shield' if name in SHIELD else 'dmg' if name in DMG else 'summon' if name in SUMMON else 'jump' if name == 'jump' else 'other'
        tp[k] += c
    return tp
def rows_of(group):
    out = []
    for fid in GROUPS[group]:
        rows, f = turns(fid)
        for r in rows:
            summarize(r)
            if r['tpa'] is None: continue
            r['tpcat'] = classify(r)
            out.append(r)
    return out
if __name__ == '__main__':
    for g in GROUPS:
        rs = rows_of(g)
        n = len(rs)
        tpa = sum(r['tpa'] for r in rs); tpu = sum(r['tpu'] for r in rs)
        lost = [r for r in rs if r['tpu'] < r['tpa']]
        big = [r for r in rs if r['tpa'] - r['tpu'] >= 4]
        zero = [r for r in rs if r['tpu'] == 0]
        hs = sum(r['tpcat']['heal'] + r['tpcat']['shield'] for r in rs)
        dmgtp = sum(r['tpcat']['dmg'] for r in rs)
        # B: heal/shield >0 and no damage item used
        B = [r for r in rs if (r['tpcat']['heal'] + r['tpcat']['shield']) > 0 and r['tpcat']['dmg'] == 0]
        B_full = [r for r in B if r['hp'] >= r['maxhp']]
        # C: enemy <= 40% and 0 damage dealt
        C = [r for r in rs if r['foehp'] <= 0.4 * r['foemax'] and r['dealt'] == 0]
        Cr = [r for r in rs if r['foehp'] <= 0.4 * r['foemax']]
        print(f"== {g}: {len(GROUPS[g])} combats, {n} tours GP, PT {tpu}/{tpa} ({100*tpu/tpa:.0f} %), PT soin+bouclier {hs} ({100*hs/tpa:.0f} % des PT dispo, {100*hs/max(1,tpu):.0f} % des PT dépensés), PT dégâts {dmgtp}")
        print(f"   A tours avec PT perdus: {len(lost)} ; >=4 PT perdus: {len(big)} ; 0 PT: {len(zero)} ; PT perdus total {tpa-tpu}")
        print(f"   B tours soin/bouclier sans tir: {len(B)} (dont à PV pleins: {len(B_full)})")
        print(f"   C tours ennemi <=40 %: {len(Cr)} ; sans dégât: {len(C)}")
