"""Fiche 187 : écart par fonction entre deux sorties de lineana.py --fn (texte). python3 -I fncmp.py <a.txt> <b.txt> [N]"""
import re, sys
def load(path):
    d = {}
    for line in open(path):
        m = re.match(r'\s+([\d.]+) M\s+[\d.]+ %\s+(\S+)', line)
        if m:
            d[m.group(2)] = float(m.group(1))
    return d
a, b = load(sys.argv[1]), load(sys.argv[2])
n = int(sys.argv[3]) if len(sys.argv) > 3 else 30
rows = sorted(set(a) | set(b), key=lambda k: -(b.get(k, 0) - a.get(k, 0)))
print(f'somme A {sum(a.values()):.1f} M, B {sum(b.values()):.1f} M')
for k in rows[:n]:
    print(f'{b.get(k, 0) - a.get(k, 0):+8.2f} M  A {a.get(k, 0):8.2f}  B {b.get(k, 0):8.2f}  {k}')
print('...')
for k in rows[-8:]:
    print(f'{b.get(k, 0) - a.get(k, 0):+8.2f} M  A {a.get(k, 0):8.2f}  B {b.get(k, 0):8.2f}  {k}')
