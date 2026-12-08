"""Fiche 191 (dérivé de ana185.py, fiche 185 : mises à mort séparées par sorte de cible : poireau, invocation, dernier poireau) : banc à plusieurs côtés (bench185.mjs). Compare A et B sur les tours fidèles (aucun écart d'appels avant, poireau et bulbes) sans
doute sur l'état : mises à mort prévues au tour joué (sûres : `kills`/`won` ; tentatives : chance P), lancers des bulbes sur les poireaux ennemis
et les invocations, dégâts prévus, chance de mort, tours changés ; coût (ops modélisées par tour de poireau : pic par combat, médiane des pics,
moyenne) et lignes COUPURE, sur tous les tours.
  python3 -I ana185.py <sortie.jsonl>... A B [--liste] [--versions 33,34]"""
import json, sys, collections, statistics

args = [a for a in sys.argv[1:] if not a.startswith('--')]
LIST = '--liste' in sys.argv
VERS = None
if '--versions' in sys.argv:
    VERS = set(int(v) for v in sys.argv[sys.argv.index('--versions') + 1].split(','))
    args = [a for a in args if a != sys.argv[sys.argv.index('--versions') + 1]]
SA, SB = args[-2], args[-1]
paths = args[:-2]


def walk(t):
    pos = dict(t['positions'])
    out = []
    for call in t['calls']:
        if call.startswith('move>'):
            here = next((c for c, e in pos.items() if e['id'] == t['entity']), None)
            if here is not None:
                pos[call[5:]] = pos.pop(here)
            continue
        if '@' in call and not call.startswith('summon'):
            out.append((call, pos.get(call.split('@', 1)[1])))
    return out


def planned(t):
    """(cible, sorte) de la mise à mort prévue de l'étape choisie : 'sûre', 'P', ou None."""
    h = t.get('hook')
    if h is None:
        return None
    if h['won'] or h['kills']:
        return 'sure'
    if h['chance'] is not None:
        return 'P'
    return None


def kind(t):
    """Sorte de la cible de la mise à mort prévue : 'dernier' (gagne, ou dernier ennemi), 'invocation', 'poireau'."""
    h = t.get('hook') or {}
    if h.get('won') or h.get('last'):
        return 'dernier'
    target = h.get('target')
    for _, e in t.get('positions') or []:
        if e.get('id') == target:
            return 'invocation' if e.get('summon') else 'poireau'
    return 'poireau'


def dmg(t):
    h = t.get('hook')
    if h is None:
        return 0.0
    if h['chance'] is not None and h['follow'] is None and h['life'] is not None:
        return h['chance'] * h['life'] + (1 - h['chance']) * h['damage']
    return h['damage']


st = collections.Counter()
peaks = collections.defaultdict(list)
opsall = collections.defaultdict(list)
cuts = collections.Counter()
listing = []
units = {}
for path in paths:
    for line in open(path):
        u = json.loads(line)
        key = (u['fight'], u['leek'])
        if key in units:
            units[key]['sides'].update(u['sides'])
        else:
            units[key] = u
if True:
    for u in units.values():
        if VERS is not None and u['version'] not in VERS:
            continue
        sa, sb = u['sides'].get(SA), u['sides'].get(SB)
        if sa is None or sb is None or 'unplayable' in sa or 'unplayable' in sb:
            st['unités non rejouables'] += 1
            continue
        st['unités'] += 1
        for label, side in ((SA, sa), (SB, sb)):
            leek_ops = [t['ops'] for t in side['turns'] if not t['bulb'] and t['ops'] is not None]
            if leek_ops:
                peaks[label].append(max(leek_ops))
                opsall[label].extend(leek_ops)
            cuts[label] += sum(t['cuts'] for t in side['turns'])
        A = {(t['entity'], t['start']): t for t in sa['turns']}
        B = {(t['entity'], t['start']): t for t in sb['turns']}
        keys = sorted(set(A) & set(B), key=lambda k: k[1])
        split = next((k[1] for k in keys if A[k]['calls'] != B[k]['calls'] or A[k]['error'] or B[k]['error']), float('inf'))
        for key in keys:
            a, b = A[key], B[key]
            if a['causes'] or b['causes'] or a['error'] or b['error']:
                continue
            who = 'bulbe' if a['bulb'] else 'poireau'
            st[f'{who} tours'] += 1
            if key[1] > split:
                st[f'{who} non fidèles'] += 1
                continue
            st[f'{who} fidèles'] += 1
            ka, kb = planned(a), planned(b)
            if ka is not None: st[f'{who} tue A ({kind(a)}, {ka})'] += 1
            if kb is not None: st[f'{who} tue B ({kind(b)}, {kb})'] += 1
            if ka == 'sure': st[f'{who} tue sûr A'] += 1
            if kb == 'sure': st[f'{who} tue sûr B'] += 1
            if ka == 'P': st[f'{who} tente P A'] += 1
            if kb == 'P': st[f'{who} tente P B'] += 1
            st[f'{who} dégâts A'] += dmg(a)
            st[f'{who} dégâts B'] += dmg(b)
            st[f'{who} Σ chance de mort A'] += (a.get('hook') or {}).get('death', 0) or 0
            st[f'{who} Σ chance de mort B'] += (b.get('hook') or {}).get('death', 0) or 0
            if a['bulb']:
                for label, t in (('A', a), ('B', b)):
                    for call, e in walk(t):
                        if e is None or e['team'] == t['team']:
                            continue
                        st[f'bulbe lancers sur poireaux {label}' if not e['summon'] else f'bulbe lancers sur invocations {label}'] += 1
            for label, t, k in (('A', a, ka), ('B', b, kb)):
                if k is not None:
                    h = t.get('hook') or {}
                    st[f'{who} espérance {label} ({kind(t)})'] += 1.0 if k == 'sure' else float(h.get('chance') or 0)
            changed = a['calls'] != b['calls']
            if not changed:
                continue
            st[f'{who} changés'] += 1
            tag = ''
            if ka is not None and kb is None:
                st[f'{who} mise à mort perdue'] += 1; st[f'{who} mise à mort perdue ({kind(a)}, {ka})'] += 1; tag = f' MISE À MORT PERDUE ({kind(a)})'
            if kb is not None and ka is None:
                st[f'{who} mise à mort gagnée'] += 1; st[f'{who} mise à mort gagnée ({kind(b)}, {kb})'] += 1; tag = f' mise à mort gagnée ({kind(b)})'
            if ka is not None and kb is not None and (kind(a), (a.get('hook') or {}).get('target')) != (kind(b), (b.get('hook') or {}).get('target')):
                st[f'{who} autre cible tuée ({kind(a)} -> {kind(b)})'] += 1; tag += f' autre cible ({kind(a)} -> {kind(b)})'
            if ka == 'sure' and kb == 'P':
                st[f'{who} sûre -> P'] += 1; tag += ' sûre -> P'
            if ka == 'P' and kb == 'sure':
                st[f'{who} P -> sûre'] += 1; tag += ' P -> sûre'
            def desc(t):
                h = t.get('hook') or {}
                p = '' if h.get('chance') is None else f" P={h['chance']:.2f}{' dernier' if h.get('last') else ''}"
                sp = '' if not h.get('spared') else f" équipe {h['spared']:.1f}"
                return f"#{h.get('target')} PV {h.get('life')} dmg {h.get('damage', 0):.1f}{' K' if h.get('kills') else ''}{' W' if h.get('won') else ''}{p}{sp} | {(t.get('chosen') or '-')[15:130]}"
            listing.append(f"v{u['version']} {u['fight']}:T{a['round']} {u['name']} #{key[0]} {'équipe' if u['team'] else ''}{tag}\n    A {desc(a)}\n    B {desc(b)}")
print(f'A = {SA}, B = {SB}')
for k in sorted(st):
    v = st[k]
    print(f'  {k:40s} {v:.1f}' if isinstance(v, float) else f'  {k:40s} {v}')
for label in (SA, SB):
    p = peaks[label]
    if p:
        print(f'  coût {label}: tours de poireau {len(opsall[label])}, ops moyennes {statistics.mean(opsall[label]) / 1e6:.3f} M, pic max {max(p) / 1e6:.2f} M,'
              f' médiane des pics {statistics.median(p) / 1e6:.3f} M, lignes COUPURE {cuts[label]}')
if LIST:
    print()
    for line in listing:
        if '--kills' in sys.argv and 'MORT' not in line and 'mort' not in line and '->' not in line:
            continue
        print(line)
