import sys, pickle, json, collections
sys.path.insert(0,'/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/v33')
from gpdump import per_turn
from why import short
rows=pickle.load(open('/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/v33/index.pkl','rb'))
OURS={'Kassbi','Poireautecteur','GrosPoivreau','AIcoleek','PsyKeDiLeek'}
def run(leek, D, vers, folds=None, show=True):
    agg=collections.defaultdict(collections.Counter)
    for r in rows:
        if folds is not None:
            if r['fold'] not in folds: continue
        elif r['ver']!=vers or leek not in r['ours'] or any(n in OURS for n in r['theirs']) or '--' in r['fold']: continue
        g=('test' if r['test'] else 'classé','solo' if len(r['ours'])==1 else 'équipe')
        a=agg[g]; a['fights']+=1
        for t in per_turn(D, r['fold']):
            if not t['same']: continue
            s0=t['s0']; a['turns']+=1
            sup=s0.get('supports') or []; bo=s0.get('boosts') or []
            nodmg=not (s0['damage'] or 0)
            shot=t['nshots']>0
            if nodmg and (sup or bo) and shot:
                a['support_or_boost_noshot_with_shot']+=1
                a['tp_support_noshot_with_shot']+=s0['tp'] or 0
            if s0.get('retreat') and nodmg and shot:
                a['retreat_noshot_with_shot']+=1
                if sup:
                    credited = (s0.get('heal') or 0)>0 or (s0.get('castShield') or 0)>0 or (s0.get('allyHeal') or 0)>0 or (s0.get('allyBoost') or 0)>0 or (s0.get('allyGuard') or 0)>0
                    a['retreat_support_credited' if credited else 'retreat_support_credit0']+=1
                    if not credited and show: print('   recul+soutien crédité 0', r['fold'], 'T', t['turn'], short(s0), 'flee', s0.get('flee'), 'meilleur tir', round(t['best_shot']))
                else:
                    a['retreat_pure']+=1
                if s0.get('flee'): a['retreat_penalized_chosen']+=1
    for g in sorted(agg): print(leek, vers, g, dict(agg[g]))
if __name__=='__main__':
    run(sys.argv[1], sys.argv[2], int(sys.argv[3]))
