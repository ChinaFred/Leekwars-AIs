"""Fiche 191, aperçu des paires (build191.py) : python3 -I desc191.py pairs.jsonl"""
import json, sys, collections, statistics as st
H = 3
P = [json.loads(l) for l in open(sys.argv[1])]
print('paires', len(P), 'combats', len({p['fight'] for p in P}), 'versions', sorted({p['v'] for p in P}))


def beyond(p):
    return sum(p['yl'][H:]) + sum(p['yb'][H:])


def inside(p):
    return sum(p['yl'][:H]) + sum(p['yb'][:H])


cat = collections.Counter()
for p in P:
    kind = 'invocation' if p['esummon'] else ('dernier poireau' if p['last_leek'] else 'poireau')
    surv = 'passe l\'horizon' if p['after'] > H else ('tué à mon tour' if p['killed_now'] else 'meurt dans l\'horizon' if p['death'] is not None and p['after'] <= H and (p['death'] < p['last_event']) else 'fin de combat dans l\'horizon')
    cat[(kind, surv)] += 1
for k in sorted(cat):
    print(f'{k[0]:16s} {k[1]:30s} {cat[k]:6d}')
print()
for kind in ('poireau', 'dernier poireau', 'invocation'):
    rows = [p for p in P if ('invocation' if p['esummon'] else ('dernier poireau' if p['last_leek'] else 'poireau')) == kind and p['after'] > H]
    if not rows:
        continue
    ys = [beyond(p) for p in rows]
    yi = [inside(p) for p in rows]
    tb = [p['after'] - H for p in rows]
    print(f'{kind:16s} passe l\'horizon {len(rows):6d} : au-delà moyenne {st.mean(ys):7.1f} médiane {st.median(ys):6.1f} ; dans l\'horizon {st.mean(yi):6.1f} ; '
          f'tours au-delà moyenne {st.mean(tb):5.1f} ; par tour au-delà {sum(ys) / max(1, sum(tb)):6.1f} ; PV moyens {st.mean(p["life"] for p in rows):6.0f}')
# Morts de nos mains : traits au tour où on les tue.
print()
kills = [p for p in P if p['killed_now']]
for kind in (False, True):
    ks = [p for p in kills if p['esummon'] == kind]
    if ks:
        print(('invocation' if kind else 'poireau'), 'tuées à mon tour', len(ks), 'PV moyens', round(st.mean(p['life'] for p in ks)), 'part sur moi', round(st.mean(p['self'] for p in ks), 1),
              'alliés', round(st.mean(p['mates'] for p in ks), 1), 'bulbes', round(st.mean(p['bulbs'] for p in ks), 1), 'dernier', sum(p['last_leek'] for p in ks))
for kind in (False, True):
    ks = [p for p in P if p['esummon'] == kind and not p['killed_now']]
    print(('invocation' if kind else 'poireau'), 'non tuées', len(ks), 'PV moyens', round(st.mean(p['life'] for p in ks)), 'part sur moi', round(st.mean(p['self'] for p in ks), 1),
          'alliés', round(st.mean(p['mates'] for p in ks), 1), 'bulbes', round(st.mean(p['bulbs'] for p in ks), 1))
