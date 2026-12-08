"""Fiche 189 : moindres carrés du coût d'un parent (k >= 1) en log : log coût = a + b log cases + c log variantes + d log vivants (+ e premier
parent du niveau). Validation croisée par version (ajusté sans la version, erreur sur elle). python3 -I fit189.py <sortie.jsonl> <côté>"""
import json, sys, math, collections
import numpy as np
path, side = sys.argv[1], sys.argv[2]
rows = []
for line in open(path):
    u = json.loads(line)
    s = u['sides'].get(side)
    if s is None or 'turns' not in s:
        continue
    for t in s['turns']:
        if t['bulb'] or not t.get('g189'):
            continue
        first = None
        for e in t['g189']:
            if e[0] == 'p':
                first = e[2] == 0
            if e[0] == 'q' and e[6] is not None and e[3] > 0:
                cells, var, alive, k = e[6]
                if alive == 0:
                    continue
                rows.append((u['version'], e[1], first, e[3], cells, var, alive, e[4], e[5]))
print(len(rows), 'parents')
V = sorted(set(r[0] for r in rows))


def design(rs, cols):
    X = []
    for r in rs:
        ver, k, first, cost, cells, var, alive, sink, nxt = r
        f = {'1': 1.0, 'cells': math.log(cells), 'var': math.log(var), 'alive': math.log(alive), 'first': 1.0 if first else 0.0, 'k2': 1.0 if k == 2 else 0.0}
        X.append([f[c] for c in cols])
    return np.array(X), np.array([math.log(r[3]) for r in rs])


for cols in (['1', 'cells'], ['1', 'cells', 'var'], ['1', 'cells', 'var', 'alive'], ['1', 'cells', 'var', 'alive', 'first'], ['1', 'cells', 'var', 'alive', 'first', 'k2']):
    X, y = design(rows, cols)
    coef, *_ = np.linalg.lstsq(X, y, rcond=None)
    res = y - X @ coef
    cv = []
    for v in V:
        tr = [r for r in rows if r[0] != v]
        te = [r for r in rows if r[0] == v]
        if not te:
            continue
        Xt, yt = design(tr, cols)
        c, *_ = np.linalg.lstsq(Xt, yt, rcond=None)
        Xe, ye = design(te, cols)
        cv.append((v, len(te), float(np.sqrt(np.mean((ye - Xe @ c) ** 2)))))
    print(cols, 'coef', np.round(coef, 3), 'rmse', round(float(np.sqrt(np.mean(res ** 2))), 3), 'cv', [(v, n, round(e, 3)) for v, n, e in cv])
