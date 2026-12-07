"""Fiche 176 : lecture du banc avant / après (bench176.mjs). python3 analyse.py <items.json> <sortie.jsonl>... [--liste]"""
import json, re, sys, collections, statistics
items = json.load(open(sys.argv[1]))
COST = {c['name']: c['cost'] for c in items['chips']['chips'].values()}
LIST = '--liste' in sys.argv
rows, units, heads = [], [], []
for path in [a for a in sys.argv[2:] if not a.startswith('--')]:
    for line in open(path):
        d = json.loads(line)
        if d['kind'] == 'head': heads.append(d); continue
        units.append(d)
        for r in d.get('rows', []):
            r['fight'] = d['fight']; r['leek'] = d['leek']; rows.append(r)
STEP = re.compile(r'\[(\d+)>(\d+) (.*?) dmg ([\d.]+) heal ([\d.]+) danger ([\d.e+-]+) s (-?[\d.]+)([^\]]*)\]')
def first(line):
    m = STEP.search(line or '')
    if m is None: return None
    body = m.group(3)
    sup = re.search(r'support:(\S+)', body)
    return dict(dmg=float(m.group(4)), heal=float(m.group(5)), danger=float(m.group(6)), s=float(m.group(7)), lethal='lethal' in m.group(8),
                sups=sup.group(1).split('+') if sup else [], body=body, cells=f'{m.group(1)}>{m.group(2)}')
def rejected(side):
    """Tir plus fort écarté par les tours simulés : plan non retenu non létal, de meilleur score d'étape, au total d'enchaînement plus bas."""
    u = side.get('unchosen') or ''
    if 'reason:' not in u: return None
    alt = first(u.split(' reason:')[0]); ch = first(side.get('chosen'))
    reason = u.split(' reason: ')[1]
    if alt is None or ch is None or alt['lethal'] or reason.startswith('lethal'): return None
    if not (alt['s'] > ch['s']): return None
    if not ('chain total' in reason or 'not kept in the beam' in reason): return None
    return alt['dmg'] - ch['dmg']
def report(sel, label):
    changed = [r for r in sel if r['keyChanged'] or r['actionsChanged']]
    faithful = [r for r in sel if r['faithful']]
    print(f"{label} : {len(sel)} états ; tour 1 changé {len(changed)} ({100 * len(changed) / max(1, len(sel)):.1f} %), à mémoire fidèle "
          f"{sum(1 for r in faithful if r['keyChanged'] or r['actionsChanged'])}/{len(faithful)}")
    def side(key):
        out = collections.Counter()
        for r in sel:
            f = first((r[key] or {}).get('chosen'))
            if f is None: continue
            out['dmg'] += f['dmg']
            care = sum(COST.get(s, 0) for s in f['sups'])
            out['PT soin+bouclier'] += care
            if f['dmg'] == 0 and care > 0: out['PT soin+bouclier sans tir'] += care; out['tours soin+bouclier sans tir'] += 1
            if f['dmg'] == 0: out['tours sans tir'] += 1
            out['tours létaux retenus'] += f['lethal']
            x = rejected(r[key] or {})
            if x is not None: out['tir plus fort écarté par les tours simulés'] += 1; out['  dégâts de plus écartés'] += x
        return out
    A, B = side('a'), side('b')
    for k in ['dmg', 'tours sans tir', 'PT soin+bouclier', 'PT soin+bouclier sans tir', 'tours soin+bouclier sans tir', 'tours létaux retenus',
              'tir plus fort écarté par les tours simulés', '  dégâts de plus écartés']:
        print(f'    {k} : {A[k]:.1f} -> {B[k]:.1f}' if isinstance(A[k], float) else f'    {k} : {A[k]} -> {B[k]}')
    d = lambda r, key: (first(r[key]['chosen']) or {})
    more = sum(1 for r in changed if d(r, 'b').get('dmg', 0) > d(r, 'a').get('dmg', 0) + 0.05)
    less = sum(1 for r in changed if d(r, 'b').get('dmg', 0) < d(r, 'a').get('dmg', 0) - 0.05)
    added = sum(d(r, 'b').get('dmg', 0) - d(r, 'a').get('dmg', 0) for r in changed)
    dd = [d(r, 'b').get('danger', 0) - d(r, 'a').get('danger', 0) for r in changed]
    print(f'    tours changés : plus de dégâts {more}, moins {less}, dégâts ajoutés au tour 1 {added:+.1f} ; danger de la case finale {sum(dd):+.1f}'
          f' (plus exposé {sum(1 for x in dd if x > 0.05)}, moins {sum(1 for x in dd if x < -0.05)})')
    works = [(r['before']['work'], r['after']['work']) for r in sel if r['before'].get('work') is not None and r['after'].get('work') is not None]
    if works: print(f"    unités de travail : médiane {statistics.median(w[0] for w in works)} -> {statistics.median(w[1] for w in works)} ; somme {sum(w[0] for w in works)} -> {sum(w[1] for w in works)}")
    print('    tours changés par poireau :', dict(collections.Counter(r['leek'] for r in changed)), '; états :', dict(collections.Counter(r['leek'] for r in sel)))
    if LIST:
        fmt = lambda f: '-' if not f else f"{f['cells']} {f['body'][:70]} dmg {f['dmg']} danger {f['danger']:.0f}{' LÉTAL' if f['lethal'] else ''}"
        for r in changed:
            print(f"      {r['fight']}:{r['round']} {r['leek']}{'' if r['faithful'] else ' (après divergence)'} : {fmt(d(r, 'a'))}  =>  {fmt(d(r, 'b'))}")
excl = collections.Counter(c for u in units for c in u['excluded'])
print(f"versions jouées {[h['played'] for h in heads]} : {sum(h['fights'] for h in heads)} combats, {len(units)} poireaux, tours {sum(u['turns'] for u in units)}, validés {sum(u['valid'] for u in units)}")
print('  exclus :', ', '.join(f'{k} {v}' for k, v in excl.most_common(5)), '; non rejouables :', sum(1 for u in units if u.get('unplayable')))
report([r for r in rows if r.get('valid', True)], 'BANC (tours validés)')
report([r for r in rows if r.get('valid') is False], 'Tours non validés, état de départ certain (équipe surtout)')
bulbs = [dict(b, fight=u['fight']) for u in units for b in u.get('bulbs', [])]
bch = [b for b in bulbs if b['changed']]
bf = [b for b in bulbs if b['faithful']]
print(f"Bulbes : {len(bulbs)} tours (état de départ certain, non validés), changés {len(bch)} ; à mémoire fidèle {sum(1 for b in bf if b['changed'])}/{len(bf)}")
if bulbs:
    g = lambda b, k, f: (first(b[k]) or {}).get(f, 0)
    print(f"    dégâts du tour 1 {sum(g(b, 'a', 'dmg') for b in bulbs):.1f} -> {sum(g(b, 'b', 'dmg') for b in bulbs):.1f} ; danger des cases finales "
          f"{sum(g(b, 'a', 'danger') for b in bulbs):.0f} -> {sum(g(b, 'b', 'danger') for b in bulbs):.0f} ; soutiens lancés "
          f"{sum(len((first(b['a']) or {}).get('sups', [])) for b in bulbs)} -> {sum(len((first(b['b']) or {}).get('sups', [])) for b in bulbs)}")
