"""Résumé des tours repères : python3 lmsum.py <variante>..."""
import re, sys, os
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'lm')
for line in open(os.path.join(D, 'list.txt')):
    fid, name, rnd = line.split()
    print(f'== {fid} T{rnd} {name}')
    for v in sys.argv[1:]:
        p = os.path.join(D, f'{fid}-{rnd}-{v}.txt')
        if not os.path.exists(p): continue
        t = open(p).read()
        before = ''.join('=' if re.match(r'T\d+ =', l) else 'x' for l in t.splitlines() if re.match(r'T\d+ [=≠]', l))
        prof = re.search(r'depth (\d+), (\d+) plans, (\d+) work units[^\n]*?(skipped [^\n,]*)?\n', t)
        beam = re.search(r'\[Book\] beam (-?[\d.]+)', t)
        ch = re.search(r'\[Book\] chosen[^:]*: \[([^\]]*)\]', t)
        real = re.search(r'réel : \[([^\]]*)\]', t)
        kids = re.search(r'enfants \(S\) (\d+)', t)
        err = 'ERREUR' in t
        print(f'  {v:3s} avant {before:12s} d{prof.group(1) if prof else "?"} w{prof.group(3) if prof else "?"} kids {kids.group(1) if kids else "?"} '
              f'total {beam.group(1) if beam else "-"} {prof.group(4) or "" if prof else ""}{" ERR" if err else ""}\n        chosen {ch.group(1)[:110] if ch else "-"}')
    if real: print(f'  réel   {real.group(1)[:110]}')
