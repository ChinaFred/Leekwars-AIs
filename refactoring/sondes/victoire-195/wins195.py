"""Fiche 195 : victoires tentées au tour joué (étape choisie : chance P sur le dernier ennemi, `hook.last`) par tranche de P, sur les tours fidèles
des poireaux (même règle que ana185.py), pour A et B ; tours changés où B tente et pas A (choix de A : sûr ou mortel), tentatives depuis une
case létale ; tours changés où B lance moins de soins que A.
  python3 -I wins195.py <sortie.jsonl>... A B [--liste]"""
import json, sys, collections

args = [a for a in sys.argv[1:] if not a.startswith('--')]
LIST = '--liste' in sys.argv
SA, SB = args[-2], args[-1]
paths = args[:-2]
EDGES = [0.0, 0.25, 0.5, 0.75, 0.9, 1.01]


def bucket(p):
    for lo, hi in zip(EDGES, EDGES[1:]):
        if lo <= p < hi:
            return f'[{lo:.2f}, {min(hi, 1):.2f}{"]" if hi > 1 else ")"}'
    return '?'


def attempt(t):
    h = t.get('hook') or {}
    return h.get('chance') is not None and h.get('last') is True


def heals(t):
    return sum(1 for c in t['calls'] if c.split('@')[0].split('>')[0] in ('cure', 'bandage', 'drip', 'vaccine', 'regeneration', 'remission', 'serum'))


units = {}
for path in paths:
    for line in open(path):
        u = json.loads(line)
        key = (u['fight'], u['leek'])
        if key in units:
            units[key]['sides'].update(u['sides'])
        else:
            units[key] = u
st = collections.Counter()
listing = []
for u in units.values():
    sa, sb = u['sides'].get(SA), u['sides'].get(SB)
    if sa is None or sb is None or 'unplayable' in sa or 'unplayable' in sb:
        continue
    A = {(t['entity'], t['start']): t for t in sa['turns']}
    B = {(t['entity'], t['start']): t for t in sb['turns']}
    keys = sorted(set(A) & set(B), key=lambda k: k[1])
    split = next((k[1] for k in keys if A[k]['calls'] != B[k]['calls'] or A[k]['error'] or B[k]['error']), float('inf'))
    for key in keys:
        a, b = A[key], B[key]
        if a['causes'] or b['causes'] or a['error'] or b['error'] or a['bulb'] or key[1] > split:
            continue
        st['tours fidèles'] += 1
        for label, t in (('A', a), ('B', b)):
            if attempt(t):
                h = t['hook']
                st[f'tente {label} {bucket(h["chance"])}'] += 1
                st[f'tente {label} Σ P'] += h['chance']
                if h.get('lethal'):
                    st[f'tente {label} depuis une case létale'] += 1
            st[f'soins lancés {label}'] += heals(t)
        if a['calls'] == b['calls']:
            continue
        st['changés'] += 1
        ha, hb = a.get('hook') or {}, b.get('hook') or {}
        tag = ''
        if attempt(b) and not attempt(a):
            st[f'B tente, A non {bucket(hb["chance"])}'] += 1
            tag = f' B TENTE P={hb["chance"]:.2f} (A : {"sûr" if not ha.get("lethal") else "mortel"}, mort A {ha.get("death") or 0:.2f} B {hb.get("death") or 0:.2f})'
        if attempt(a) and not attempt(b):
            st[f'A tente, B non {bucket(ha["chance"])}'] += 1
            tag = f' A TENTE P={ha["chance"]:.2f}'
        if heals(b) < heals(a):
            st['B soigne moins'] += 1
            tag += ' soin en moins'
        if heals(b) > heals(a):
            st['B soigne plus'] += 1
            tag += ' soin en plus'
        listing.append(f"v{u['version']} {u['fight']}:T{a['round']} {u['name']}{tag}\n    A {(a.get('chosen') or '-')[15:170]}\n    B {(b.get('chosen') or '-')[15:170]}")
print(f'A = {SA}, B = {SB}')
for k in sorted(st):
    v = st[k]
    print(f'  {k:45s} {v:.2f}' if isinstance(v, float) else f'  {k:45s} {v}')
if LIST:
    print()
    for line in listing:
        print(line)
