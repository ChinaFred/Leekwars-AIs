import pickle, collections, re, sys
T=pickle.load(open('/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/v33/turns.pkl','rb'))
R=re.compile(r'\[Book\] unchosen with more damage: \[(.*?)\] reason: (.*)$')
SS=re.compile(r' s (-?[\d.]+)')
D=re.compile(r'dmg ([\d.]+)')
OURS={'Kassbi','Poireautecteur','GrosPoivreau','AIcoleek','PsyKeDiLeek'}
c=collections.defaultdict(collections.Counter); ex=collections.defaultdict(list)
for t in T:
    if any(n in OURS for n in t['theirs']) or 'tp_used' not in t: continue
    g=(t['ver'],'test' if t['test'] else 'classé',t['leek'])
    c[g]['turns']+=1
    if t['tp_used']==0:
        c[g]['0PT']+=1
        if t['mp_used']==0: c[g]['0PT_0PM']+=1
        m=R.search(t.get('unchosen',''))
        if m:
            s=float(SS.search(m.group(1)).group(1)); d=float(D.search(m.group(1)).group(1))
            lethal=m.group(2).startswith('lethal')
            if s>0 and not lethal and d>0:
                c[g]['0PT_shot_pos']+=1; c[g]['dmg']+=d
                ex[g].append((t['fold'],t['turn'],round(d),round(s),m.group(2)[:30]))
for g in sorted(c): print(g, dict(c[g]))
for g in ex:
    if g[0]==33: print(g, collections.Counter(e[0] for e in ex[g]).most_common(8))
