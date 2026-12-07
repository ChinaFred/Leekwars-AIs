"""pair.py <out> <dirX> <tagX> <dirY> <tagY> : dossier <out> de liens <unit>-A.json -> X, <unit>-B.json -> Y (pour analyse.py)."""
import glob, os, sys
out, dx, tx, dy, ty = sys.argv[1:6]
os.makedirs(out, exist_ok=True)
n = 0
for fx in sorted(glob.glob(os.path.join(dx, f'*-{tx}.json'))):
    unit = os.path.basename(fx)[:-len(tx) - 6]
    fy = os.path.join(dy, f'{unit}-{ty}.json')
    if not os.path.exists(fy):
        continue
    for src, tag in ((fx, 'A'), (fy, 'B')):
        dst = os.path.join(out, f'{unit}-{tag}.json')
        if os.path.lexists(dst):
            os.remove(dst)
        os.symlink(os.path.abspath(src), dst)
    n += 1
print(out, n, 'paires')
