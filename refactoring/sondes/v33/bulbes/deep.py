import sys; sys.path.insert(0, "/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/bulbes")
import pickle, re, collections
from agg import classify, CAT
data = pickle.load(open(sys.argv[1], "rb"))
OBJ = re.compile(r"\[Team\] objective #\d+: (\S+?)(?::(\S+))? (?:#(\d+) value ([\d.]+))?")
CH = re.compile(r"\[Book\] chosen: \[(.*?)\]")
def feats(t):
    o = next((l for l in t['logs'] if l.startswith('[Team] objective')), None)
    c = next((l for l in t['logs'] if l.startswith('[Book] chosen')), None)
    la = next((l for l in t['logs'] if 'later aids' in l), None)
    ok = 'absent'
    if o:
        if 'none (no order)' in o: ok = 'none-order'
        elif 'none (no value)' in o: ok = 'none-value'
        else:
            m = OBJ.search(o); ok = m.group(1) + (':' + m.group(2) if m.group(2) else '')
    lethal = None; danger = None; score = None
    if c:
        m = re.search(r"lethal ([\d.]+)", c); lethal = float(m.group(1)) if m else 0.0
        m = re.search(r"danger ([\d.]+)", c); danger = float(m.group(1)) if m else None
        m = re.search(r" s (-?[\d.]+)", c); score = float(m.group(1)) if m else None
    return ok, lethal, danger, score, la, c, o
groups = collections.defaultdict(lambda: collections.defaultdict(collections.Counter))
for f in data:
    for t in f['turns']:
        if not t['ours']: continue
        g = ('test' if f['test'] else 'classé', f['ver'], t['model'])
        cl, tags = classify(t)
        ok, lethal, danger, score, la, c, o = feats(t)
        s = groups[g]
        s['class'][cl] += 1
        if cl.startswith('C'):
            # sous-cause
            sub = []
            if 'dmg_poireau' in tags: sub.append('dégâts poireau')
            if 'soin' in tags: sub.append('soin')
            if 'boost' in tags: sub.append('boost')
            if 'dmg_bulbe' in tags: sub.append('dégâts bulbe seul' if not sub else 'dégâts bulbe')
            if 'bouclier_allie' in tags: sub.append('casque allié')
            if 'bouclier_soi' in tags: sub.append('casque soi')
            s['sub'][' + '.join(sub)] += 1
            s['obj'][ok] += 1
            s['later'][('later ' + la.split('later aids: ')[1].split('>')[0]) if la else 'no later'] += 1
            s['lethal'][('lethal>0' if lethal else 'lethal 0')] += 1
for g in sorted(groups):
    s = groups[g]; n = sum(s['class'].values())
    if n < 20: continue
    print(g, n)
    for k in ('class', 'sub', 'obj', 'later', 'lethal'):
        print('  ', k, dict(s[k].most_common()))
