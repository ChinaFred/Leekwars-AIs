"""probe.py <dir...> : lignes [Probe327] des tours de bulbe (fichiers *-B.json)."""
import collections, glob, json, os, re, sys
PROBE = re.compile(r"^\[Probe327\] zone (\S+) out (\S+) chief (\S+) start (\S+)")
S = collections.Counter()
rows = []
for folder in sys.argv[1:]:
    for f in sorted(glob.glob(os.path.join(folder, '*-B.json'))):
        d = json.load(open(f))
        if 'turns' not in d:
            continue
        unit = os.path.basename(f)[:-7]
        for t in d['turns']:
            if not t['bulb']:
                continue
            S['tours de bulbe'] += 1
            m = next((PROBE.match(line) for line in t['lines'] if PROBE.match(line)), None)
            if m is None:
                S['sans sonde (pas d\'ordre)'] += 1
                continue
            zone, out, chief, start = m.groups()
            S['avec sonde'] += 1
            if out != '-':
                S['tours avec une invocation écartée'] += 1
            if zone != '-':
                S['invocation écartée comptée sur une case de la zone'] += 1
                rows.append(f"{unit} T{t['round']} #{t['entity']}: zone {zone} out {out}")
            S[f'case du chef dans sa carte : {chief}'] += 1
            S[f'case de départ dans la carte du bulbe : {start}'] += 1
for key in sorted(S):
    print(f'{key:55s} {S[key]}')
for row in rows:
    print(row)
