"""Fiche 203 : tours d'un poireau dans un banc (un ou plusieurs fichiers jsonl:côté) : ops, plan, niveau 1, appels, étape choisie.
python3 -I show203.py <fichier>:<côté> ... [--fight F] [--round R] [--prof N]"""
import json, re, sys
args = sys.argv[1:]
fight = args[args.index('--fight') + 1] if '--fight' in args else None
rnd = int(args[args.index('--round') + 1]) if '--round' in args else None
prof = int(args[args.index('--prof') + 1]) if '--prof' in args else 0
specs = [a for i, a in enumerate(args) if ':' in a and not a.startswith('--')]
for spec in specs:
    path, side = spec.rsplit(':', 1)
    for line in open(path):
        u = json.loads(line)
        if fight and u['fight'] != fight: continue
        d = u['sides'].get(side)
        if d is None or 'turns' not in d: continue
        for t in d['turns']:
            if t['bulb']: continue
            if rnd is not None and t['round'] != rnd: continue
            plan = next((re.sub(r'^\[Book\] planning ops: ', '', s) for s in t['search'] if s.startswith('[Book] planning ops')), '')
            ops = next((s for s in t['search'] if s.startswith('[Book] ops')), '')
            m = re.search(r'levels 1:(\d+)n/(\d+)(!?) \(cand (\d+)', ops)
            l1 = f"l1 {m.group(2)}{m.group(3)} cand {m.group(4)}" if m else 'l1 -'
            prof_line = next((s for s in t['search'] if s.startswith('[Book] profile')), '')
            dm = re.search(r'depth (\d+)', prof_line)
            print(spec.split('/')[-1], u['fight'], 'R%d' % t['round'], 'ops', t['ops'], plan, l1, 'd', dm.group(1) if dm else '-', 'cuts', t['cuts'],
                  'diverged', t['diverged'], 'calls', t['calls'][:6])
            if t.get('chosen'): print('     ', t['chosen'][:300])
            if prof and t.get('prof'):
                for k, v in sorted(t['prof'].items(), key=lambda kv: -kv[1][0])[:prof]:
                    print('        %-32s %9d %6d' % (k, v[0], v[1]))
