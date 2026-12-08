"""Fiche 189 : coût réel de chaque parent d'un niveau (k >= 1) contre ce que la garde suppose (le plus cher déjà développé), sur une sortie de
banc avec les crochets de diag189.py. python3 -I ana189.py <sortie.jsonl> <côté> [poireau|bulbe|tous]"""
import json, sys, collections, statistics
path, side = sys.argv[1], sys.argv[2]
who = sys.argv[3] if len(sys.argv) > 3 else 'poireau'


def levels(ev):
    """Niveaux d'un tour : liste de (k, parents) ; parent = dict(pre, post|None, would, cut)."""
    out = []
    cur = None
    for e in ev:
        if e[0] == 'p':
            if cur is None or cur[0] != e[1] or e[2] == 0:
                cur = (e[1], [])
                out.append(cur)
            cur[1].append({'pre': e, 'post': None, 'would': False, 'cut': None})
        elif e[0] == 'w':
            cur[1][-1]['would'] = True
        elif e[0] == 'q':
            cur[1][-1]['post'] = e
        elif e[0] == 'c':
            if cur is not None and cur[0] == e[1] and cur[1] and cur[1][-1]['post'] is None:
                cur[1][-1]['cut'] = e
    return out


st = collections.Counter()
ratios = []          # coût du parent i / plus cher déjà développé (i >= 1, parents complets)
fit_first = collections.Counter()
unused = []          # reste laissé quand la garde arrête (premier déclenchement du tour)
miss = []
rows = []
for line in open(path):
    u = json.loads(line)
    s = u['sides'].get(side)
    if s is None or 'turns' not in s:
        continue
    for t in s['turns']:
        if (who == 'poireau' and t['bulb']) or (who == 'bulbe' and not t['bulb']):
            continue
        ev = t.get('g189')
        if not ev:
            continue
        first = True
        for k, parents in levels(ev):
            st[f'niveaux k={k}'] += 1
            for i, p in enumerate(parents):
                pre, post = p['pre'], p['post']
                if post is not None:
                    z = post[6] or [0, 0, 0, 0]
                    rows.append((u['fight'], t['round'], k, i, post[3], z[0], z[1], z[2], post[4], post[5], pre[3], pre[4]))
                if i >= 1 and post is not None and pre[3] > 0:
                    ratios.append(post[3] / pre[3])
                if p['would'] and first:
                    first = False
                    R = pre[4]
                    unused.append(R)
                    if post is not None:
                        fit_first['tient (complet)'] += 1
                        miss.append((u['fight'], t['round'], u['name'], k, i, R, pre[3], post[3]))
                    elif p['cut'] is not None:
                        fit_first['coupé (ne tenait pas)'] += 1
                    else:
                        fit_first['autre'] += 1
print(f'{side} {path} ({who})')
for k in sorted(st):
    print(f'  {k} {st[k]}')
if ratios:
    q = statistics.quantiles(ratios, n=20)
    print(f'  coût du parent i>=1 / plus cher déjà vu : n {len(ratios)}, médiane {statistics.median(ratios):.3f}, P5 {q[0]:.3f}, P25 {q[4]:.3f}, P75 {q[14]:.3f}, P95 {q[18]:.3f}, max {max(ratios):.3f}, part > 1 : {sum(r > 1 for r in ratios) / len(ratios):.3f}')
print('  premier déclenchement de la garde dans le tour, le parent suivant :', dict(fit_first))
if unused:
    print(f'  reste laissé à l\'arrêt : n {len(unused)}, médiane {statistics.median(unused) / 1e6:.3f} M, moyenne {statistics.mean(unused) / 1e6:.3f} M, somme {sum(unused) / 1e6:.1f} M')
if miss:
    fr = [m[7] / m[5] for m in miss]
    print(f'  parents qui tenaient : coût / reste médiane {statistics.median(fr):.3f} ; coût / plus cher médiane {statistics.median([m[7] / m[6] for m in miss]):.3f}')
json.dump(rows, open(path + '.rows.json', 'w'))
print(f'  {len(rows)} parents complets écrits dans {path}.rows.json')
