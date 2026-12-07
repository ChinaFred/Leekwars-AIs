import sys, pickle, json, collections
sys.path.insert(0,'/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/v33')
from why import load_all, short
from gpdump import same_rounds
rows=pickle.load(open('/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/v33/index.pkl','rb'))
TT=pickle.load(open('/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/v33/turns.pkl','rb'))
taken={(t['fold'],t['leek'],t['turn']):t.get('taken') for t in TT}
OURS={'Kassbi','Poireautecteur','GrosPoivreau','AIcoleek','PsyKeDiLeek'}
def credited(s): return (s.get('heal') or 0)>0 or (s.get('castShield') or 0)>0 or (s.get('allyHeal') or 0)>0 or (s.get('allyBoost') or 0)>0 or (s.get('allyGuard') or 0)>0 or ((s.get('summon') or {}).get('total') or 0)>0
for leek, D in (('GrosPoivreau','dumps'),('Kassbi','dumps_k'),('Poireautecteur','dumps_p'),('PsyKeDiLeek','dumps_psy'),('AIcoleek','dumps_ai')):
    c=collections.Counter()
    for r in rows:
        if r['ver']!=33 or leek not in r['ours'] or any(n in OURS for n in r['theirs']) or '--' in r['fold']: continue
        try: T=load_all(f'{D}/{r["fold"]}.jsonl')
        except FileNotFoundError: continue
        same=same_rounds(f'{D}/{r["fold"]}.replay.txt')
        for t in sorted(T):
            if not same.get(t): continue
            sink=T[t].get((0,'sink'),[]); fin=T[t].get((99,'final'))
            if not fin or not fin[0]['steps']: continue
            s0=fin[0]['steps'][0]
            pen=[s for s in sink if (s.get('flee') or 0)>0 and (s.get('supports') or []) and not credited(s)]
            if not pen: continue
            c['turns_with_penalized_useless_support']+=1
            kind='tir' if (s0['damage'] or 0)>0 else ('recul' if s0.get('retreat') else 'sans tir, sans recul')
            c['chosen:'+kind]+=1
            if kind!='tir':
                tk=taken.get((r['fold'],leek,t))
                print(leek, r['fold'], 'T',t, kind, short(s0), 'exposed', round(s0['exposed'] or 0), 'subi ensuite', tk, '| écarté:', short(max(pen,key=lambda s:s['score'])), 'pénalité', round(max(pen,key=lambda s:s['score'])['flee']))
    print('==',leek, dict(c))
