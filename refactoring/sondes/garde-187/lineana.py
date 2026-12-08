"""Fiche 187 : profil par ligne (run187.mjs, LINES=1). Somme des événements JavaScript par ligne du dist instrumenté, × 0,6 = ops modélisées
(hors fonctions du jeu). python3 -I lineana.py <sortie.jsonl> <côté> <dist> [--top N] [--file motif] [--fn] [--cmp autre.jsonl côté dist]"""
import json, re, sys, collections, os

def load(path, side):
    acc = collections.Counter()
    total = 0
    turns = 0
    for line in open(path):
        u = json.loads(line)
        s = u['sides'].get(side)
        if s is None or 'lines' not in s:
            continue
        for k, v in s['lines'].items():
            acc[int(k)] += v
        for t in s['turns']:
            if not t['bulb'] and t['ops'] is not None:
                total += t['ops']; turns += 1
    return acc, total, turns

def sources(dist):
    files = json.load(open(os.path.join(dist, 'files.json')))
    return files

args = sys.argv[1:]
path, side, dist = args[0], args[1], args[2]
top = int(args[args.index('--top') + 1]) if '--top' in args else 60
pat = args[args.index('--file') + 1] if '--file' in args else None
acc, total, turns = load(path, side)
files = sources(dist)
cache = {}
def text(site):
    fi, ln = divmod(site, 5000)
    rel = files[fi]
    if rel not in cache:
        cache[rel] = open(os.path.join(dist.replace('dist-hl', 'dist-h'), rel)).read().split('\n')
    lines = cache[rel]
    return rel, ln, lines[ln - 1].strip() if ln - 1 < len(lines) else '?'

def fnof(site):
    fi, ln = divmod(site, 5000)
    rel, _, _ = text(site)
    lines = cache[rel]
    for i in range(ln - 1, -1, -1):
        m = re.match(r'^(?:export )?(?:async )?function\*? ?(\w+)', lines[i])
        if m: return rel.split('/')[-1] + ':' + m.group(1)
        m = re.match(r'^\s*(?:export )?(?:const|let) (\w+) = .*=>', lines[i])
        if m and not lines[i].startswith(' ') : return rel.split('/')[-1] + ':' + m.group(1)
    return rel.split('/')[-1] + ':?'

js = sum(acc.values())
print(f'tours de poireau {turns}, ops {total/1e6:.1f} M, JS {0.6*js/1e6:.1f} M ({100*0.6*js/total:.1f} %)')
if '--fn' in args:
    fn = collections.Counter()
    for site, v in acc.items():
        fn[fnof(site)] += v
    for name, v in fn.most_common(top):
        print(f'{0.6*v/1e6:9.2f} M {100*0.6*v/total:6.2f} %  {name}')
else:
    items = [(s, v) for s, v in acc.items() if pat is None or pat in text(s)[0]]
    items.sort(key=lambda x: -x[1])
    for site, v in items[:top]:
        rel, ln, t = text(site)
        print(f'{0.6*v/1e6:9.2f} M {100*0.6*v/total:6.2f} %  {rel.split("/")[-1]}:{ln}  {t[:150]}')
