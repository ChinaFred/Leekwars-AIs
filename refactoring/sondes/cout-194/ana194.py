"""Fiche 194 : profil par fonction (prof194.py) et structure de la recherche des tours de poireau d'un banc, par groupe
(poireau, seul/équipe, tentative au tour joué). python3 -I ana194.py <banc.jsonl> <côté> [--leek Kassbi] [--top 30]"""
import json, re, sys, collections
args = sys.argv[1:]
path, side = args[0], args[1]
leek = args[args.index('--leek') + 1] if '--leek' in args else None
top = int(args[args.index('--top') + 1]) if '--top' in args else 30
groups = collections.defaultdict(lambda: {'n': 0, 'ops': 0, 'prof': collections.Counter(), 'prep': [], 'l1': [], 'l1c': [], 'l1r': [], 'skip2': 0, 'cut': 0, 'd': collections.Counter()})
def med(a):
    a = sorted(a); return a[len(a) // 2] if a else 0
for line in open(path):
    u = json.loads(line)
    if leek and u['name'] != leek: continue
    s = u['sides'].get(side)
    if not s or 'turns' not in s: continue
    for t in s['turns']:
        if t['bulb'] or t['ops'] is None: continue
        h = t.get('hook') or {}
        attempt = h.get('chance') is not None
        g = groups[(u['name'] if leek else 'tous', 'équipe' if u['team'] else 'seul', 'tentative' if attempt else 'sans')]
        g['n'] += 1; g['ops'] += t['ops']
        for k, v in (t.get('prof') or {}).items(): g['prof'][k] += v[0]
        first = True
        for l in t['search']:
            m = re.match(r'\[Book\] ops: prepare (\d+), beam (\d+) .*?, levels (.*), tables', l)
            if m and first:
                first = False
                g['prep'].append(int(m.group(1)))
                lv = re.search(r'1:(\d+)n/(\d+)!? \(cand (\d+), retreat (\d+)', m.group(3))
                if lv: g['l1'].append(int(lv.group(2))); g['l1c'].append(int(lv.group(3))); g['l1r'].append(int(lv.group(4)))
            m = re.match(r'\[Book\] profile .*?: depth (\d+)', l)
            if m:
                g['d'][int(m.group(1))] += 1
                if 'skipped level 2: remaining ops' in l: g['skip2'] += 1
        g['cut'] += t['cuts']
for key in sorted(groups):
    g = groups[key]
    n = g['n']
    print(f"== {key}: tours {n}, ops moyennes {g['ops'] / max(n, 1) / 1e6:.3f} M, prepare médian {med(g['prep']) / 1e3:.0f} k, niveau 1 médian "
          f"{med(g['l1']) / 1e3:.0f} k (cand {med(g['l1c']) / 1e3:.0f} k, retreat {med(g['l1r']) / 1e3:.0f} k), niveau 2 sauté {g['skip2']}, lignes de coupure {g['cut']}")
    tot = g['ops']
    for k, v in g['prof'].most_common(top):
        print(f"   {k:24s} {v / max(n, 1) / 1e3:9.1f} k/tour {100 * v / max(tot, 1):5.1f} %")
