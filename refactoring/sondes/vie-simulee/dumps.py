"""Fiche 176 : vie prévue au tour 2 (rejeu instrumenté du stratège, build joué) contre vie réelle au tour suivant, règle actuelle (0,8 x E) et
perte attendue du score (taux x E). Soins simulés compris (bulbes, allié soigneur), ce que le banc de `fit.py` ne voit pas.
python3 dumps.py rows.jsonl <dossier de dumps>..."""
import json, sys, re, os, statistics as st, collections
S = '/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad'
ctx = {}
for l in open(sys.argv[1]):
    r = json.loads(l)
    ctx[r['fold']] = (r['version'], r['test'], r['solo'])
def load(path):
    T = {}
    for line in open(path):
        d = json.loads(line)
        if d['level'] == 99 and d['kind'] == 'final': T[d['turn']] = d['data']
    return T
def same(path):
    out = {}
    if not os.path.exists(path): return out
    for line in open(path):
        m = re.match(r'=== start (\d+) round (\d+) (SAME|DIFF)', line)
        if m: out[int(m.group(2))] = m.group(3) == 'SAME'
    return out
groups = collections.defaultdict(list)
for d in sys.argv[2:]:
    for f in sorted(os.listdir(d)):
        if not f.endswith('.jsonl'): continue
        fold = f[:-6]
        if fold not in ctx: continue
        T = load(os.path.join(d, f)); sm = same(os.path.join(d, fold + '.replay.txt'))
        for t in sorted(T):
            if not sm.get(t, False): continue
            fin = T[t]
            if not fin or len(fin[0]['steps']) < 2 or (t + 1) not in T or not T[t + 1] or not T[t + 1][0]['steps']: continue
            s0, s1 = fin[0]['steps'][0], fin[0]['steps'][1]
            if (s0['exposed'] or 0) < 100 or s0.get('won'): continue
            rate = s0['rate'] if s0.get('rate') is not None else 0.5
            pred = s1['startLife']; actual = T[t + 1][0]['steps'][0]['startLife']
            alt = pred + (0.8 - rate) * s0['exposed']
            v, test, solo = ctx[fold]
            groups[(v, 'test' if test else 'classé', 'seul' if solo else 'équipe')].append((pred - actual, alt - actual, fold, t, s0['exposed'], rate))
print(f"{'groupe':28} {'n':>4} | 0,8 x E : biais, médiane, |err|, trop bas | taux x E : biais, médiane, |err|, trop bas")
for g in sorted(groups):
    rows = groups[g]
    a = [r[0] for r in rows]; b = [r[1] for r in rows]
    print(f"{str(g):28} {len(rows):4d} | {st.mean(a):+6.0f} {st.median(a):+6.0f} {st.mean(abs(x) for x in a):5.0f} {sum(x < 0 for x in a):3d}/{len(a)}"
          f" | {st.mean(b):+6.0f} {st.median(b):+6.0f} {st.mean(abs(x) for x in b):5.0f} {sum(x < 0 for x in b):3d}/{len(b)}")
