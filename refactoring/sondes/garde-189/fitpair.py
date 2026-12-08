"""Fiche 189 : moindres carrés DANS un niveau : log(c_i / c_j) = b log(cases_i/cases_j) + c log(var_i/var_j) + d log(viv_i/viv_j) + e (premier_i - premier_j),
paires (i, j) de parents complets d'un même niveau (k >= 1), j < i. Validation croisée par version. python3 -I fitpair.py <sortie.jsonl> <côté>"""
import json, sys, math
import numpy as np
path, side = sys.argv[1], sys.argv[2]
pairs = []
for line in open(path):
    u = json.loads(line)
    s = u['sides'].get(side)
    if s is None or 'turns' not in s:
        continue
    for t in s['turns']:
        if t['bulb'] or not t.get('g189'):
            continue
        lv = []
        first = None
        for e in t['g189']:
            if e[0] == 'p':
                first = e[2] == 0
                if first:
                    lv = []
            if e[0] == 'q' and e[6] is not None and e[3] > 0 and e[6][2] > 0:
                lv.append((first, e[3], e[6][0], e[6][1], e[6][2]))
                i = len(lv) - 1
                for j in range(i):
                    a, b = lv[i], lv[j]
                    pairs.append((u['version'], math.log(a[1] / b[1]), math.log(a[2] / b[2]), math.log(a[3] / b[3]), math.log(a[4] / b[4]), float(a[0]) - float(b[0])))
print(len(pairs), 'paires')
V = sorted(set(p[0] for p in pairs))
NAMES = ['cases', 'var', 'vivants', 'premier']


def fit(ps, cols):
    X = np.array([[p[2 + c] for c in cols] for p in ps])
    y = np.array([p[1] for p in ps])
    c, *_ = np.linalg.lstsq(X, y, rcond=None)
    return c, X, y


for cols in ([0], [0, 1], [0, 1, 2], [0, 1, 2, 3]):
    c, X, y = fit(pairs, cols)
    r = y - X @ c
    cv = []
    for v in V:
        tr = [p for p in pairs if p[0] != v]
        te = [p for p in pairs if p[0] == v]
        if not te:
            continue
        ct, _, _ = fit(tr, cols)
        Xe = np.array([[p[2 + k] for k in cols] for p in te])
        ye = np.array([p[1] for p in te])
        cv.append((v, len(te), round(float(np.sqrt(np.mean((ye - Xe @ ct) ** 2))), 3), [round(float(x), 2) for x in ct]))
    print([NAMES[k] for k in cols], 'coef', np.round(c, 3), 'rmse', round(float(np.sqrt(np.mean(r ** 2))), 3), 'rmse sans modèle', round(float(np.sqrt(np.mean(y ** 2))), 3))
    for row in cv:
        print('    cv', row)
