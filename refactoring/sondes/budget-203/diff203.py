"""Fiche 203 : tours de poireau changés entre deux côtés d'un banc (appels différents), avec ops, plan, coupure de la carte et étape choisie.
python3 -I diff203.py <banc.jsonl> <côté A> <côté B> [--full banc40.jsonl:côté]"""
import json, re, sys
path, a, b = sys.argv[1:4]
full = {}
if '--full' in sys.argv:
    fp, fs = sys.argv[sys.argv.index('--full') + 1].rsplit(':', 1)
    for line in open(fp):
        u = json.loads(line)
        d = u['sides'].get(fs)
        if d and 'turns' in d:
            for t in d['turns']:
                if not t['bulb']: full[(u['fight'], t['entity'], t['round'])] = t
def brief(t):
    plan = next((s[15:] for s in t['search'] if s.startswith('[Book] planning ops')), '-')
    cut = next((re.search(r'ops=(\d+)/\d+ paires=(\d+)/\d+ cases=(\d+/\d+)', s).groups() for s in t['search']
                if s.startswith('SEARCH CUT [carte de danger] cause=operations ceiling')), None)
    return f"ops {t['ops']} plan {plan} carte {cut} appels {[c for c in t['calls'] if c != 'say']}"
for line in open(path):
    u = json.loads(line)
    A, B = u['sides'].get(a), u['sides'].get(b)
    if not A or not B or 'turns' not in A or 'turns' not in B: continue
    other = {(t['entity'], t['round']): t for t in B['turns'] if not t['bulb']}
    for t in A['turns']:
        if t['bulb']: continue
        o = other.get((t['entity'], t['round']))
        if o is None or o['calls'] == t['calls']: continue
        print(u['fight'], 'v%d' % u['version'], 'équipe' if u['team'] else 'seul', 'R%d' % t['round'])
        print('   ', a, brief(t))
        print('   ', b, brief(o))
        f = full.get((u['fight'], t['entity'], t['round']))
        if f is not None: print('    40M', [c for c in f['calls'] if c != 'say'])
