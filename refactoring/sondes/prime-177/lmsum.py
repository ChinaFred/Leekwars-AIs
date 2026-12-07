"""Résumé des tours repères : python3 lmsum.py <liste> <variante>..."""
import re, sys, os
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'lm')
for line in open(sys.argv[1]):
    fid, name, rnd = line.split()
    print(f'== {fid} T{rnd} {name}')
    real = None
    for v in sys.argv[2:]:
        p = os.path.join(D, f'{fid}-{rnd}-{name}-{v}.txt')
        if not os.path.exists(p): continue
        t = open(p).read()
        before = ''.join('=' if re.match(r'T\d+ =', l) else 'x' for l in t.splitlines() if re.match(r'T\d+ [=≠]', l))
        prof = re.search(r'depth (\d+), (\d+) plans, (\d+) work units[^\n]*?(skipped [^\n,]*)?\n', t)
        beam = re.search(r'\[Book\] beam (-?[\d.]+)', t)
        ch = re.search(r'\[Book\] chosen[^:]*: \[([^\]]*)\]', t)
        bm = re.search(r'\[Book\] beam [^\n]*', t)
        r = re.search(r'réel : \[([^\]]*)\]', t)
        if r: real = r.group(1)
        err = 'ERREUR' in t
        print(f'  {v:3s} avant {before:14s} d{prof.group(1) if prof else "?"} w{prof.group(3) if prof else "?"} '
              f'total {beam.group(1) if beam else "-"}{" ERR" if err else ""}\n        chosen {ch.group(1)[:160] if ch else "-"}')
        if os.environ.get('BEAM'): print('        ' + (bm.group(0)[:900] if bm else '-'))
    if real: print(f'  réel   {real[:160]}')
