"""Fiche 203 : résumé des lignes de turns203.py --rows par (version, maximum) : tours, niveau 1 coupé, profondeur, plan none, PT 0 utilisés,
tours à plus de 95 % du maximum, tours avec une COUPURE. python3 -I sum203.py <rows.txt>"""
import re, sys, collections
rows = collections.defaultdict(list)
for l in open(sys.argv[1]):
    p = l.split()
    m = re.search(r'ops (\S+) / (\S+) TP (\S+) / (\S+)', l)
    if not m: continue
    rows[(p[1], m.group(2))].append(l)
def num(x):
    try: return int(x)
    except ValueError: return None
for k in sorted(rows):
    rs = rows[k]
    n = len(rs)
    l1 = sum(1 for r in rs if ' ! cand' in r)
    none = sum(1 for r in rs if ' none ' in r)
    d = collections.Counter(re.search(r' d (\S+) ', r).group(1) for r in rs)
    tp0 = sum(1 for r in rs if re.search(r'TP 0 /', r))
    def ops(r):
        return num(re.search(r'ops (\S+) /', r).group(1))
    over = sum(1 for r in rs if ops(r) is not None and ops(r) > 0.95 * int(k[1]))
    cut = sum(1 for r in rs if re.search(r'TP \S+ / \S+ \S', r))
    print(k, 'tours', n, 'niv1 coupé', l1, 'none', none, 'prof', dict(sorted(d.items())), 'PT 0', tp0, 'ops > 95 %', over, 'tours avec COUPURE', cut)
