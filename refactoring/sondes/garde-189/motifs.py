"""Fiche 189 : lignes SEARCH CUT par motif (cause et profondeur), tours de poireau et de bulbe. python3 -I motifs.py <sortie>:<côté> ..."""
import json, re, sys, collections
for spec in sys.argv[1:]:
    path, side = spec.rsplit(':', 1)
    c = collections.Counter()
    tot = 0
    for line in open(path):
        u = json.loads(line)
        s = u['sides'].get(side)
        if s is None or 'turns' not in s:
            continue
        for t in s['turns']:
            tot += t.get('cuts') or 0
            for l in t.get('search') or []:
                m = re.match(r'SEARCH CUT \[([^\]]*)\] cause=(.*?)( ops=| profondeur=|$)', l)
                if not m:
                    continue
                cause = re.sub(r'\(\d+ > \d+\)', '', m.group(2)).strip()
                cause = re.sub(r' reste .*', '', cause)
                cause = re.sub(r'\(chips \d+ > \d+\)', '', cause).strip()
                d = re.search(r'profondeur=(\d+)', l)
                c[(('bulbe ' if t['bulb'] else '') + m.group(1), cause, d.group(1) if d else '-')] += 1
    print(f'{side} {path} lignes COUPURE+SEARCH CUT {tot}')
    for k, n in sorted(c.items(), key=lambda kv: -kv[1]):
        print(f'   {n:5d}  {k}')
