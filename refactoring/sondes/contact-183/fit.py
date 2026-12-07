"""Fiche 183 : contact prévu contre premier tir possible, moindres carrés, validation croisée par version.

Lit rows.pkl (contact_data.py). Pour chaque tour de bulbe à l'âge a : contact réel = premier âge a' >= a où un tir est possible, moins a ;
censuré (borne basse L) si le bulbe n'a plus de tour (mort, fin du combat). Contact prévu par une forme (paramètre λ) depuis sa case.
Erreur : sur ce que la valeur lit, W(c) = Σ_{k=c..3} S(k) (S = BULB_SURVIVAL), au carré ; censure : max(0, W(prévu) − W(L))².
"""
import sys, os, pickle, collections, math, statistics as st, itertools
HERE = os.path.dirname(os.path.abspath(__file__))
R = pickle.load(open(f"{HERE}/rows.pkl", "rb"))
S = [1, 0.88, 0.63, 0.63]
H = 4


def W(c):
    return sum(S[k] for k in range(min(c, H), H)) if c < H else 0.0


def seqs(rows):
    by = collections.defaultdict(list)
    for r in rows: by[(r['fid'], r['bulb'])].append(r)
    for k in by: by[k].sort(key=lambda r: r['age'])
    return by


def annotate(target):
    """Contact réel de chaque tour (ou censure)."""
    for key, ts in seqs(R).items():
        n = len(ts)
        poss = [t['poss_' + target] for t in ts]
        for i, t in enumerate(ts):
            j = next((j for j in range(i, n) if poss[j]), None)
            if j is not None: t['act_' + target] = (j - i, False)
            else: t['act_' + target] = (n - i, True)


def contact(t, target, form, lam, mu=1.0, delta=0):
    mpb = max(0, t['mp_base'])
    best = math.inf
    for (eid, ecell, mpe, summ, name) in t['enemies']:
        if target == 'leeks' and summ: continue
        if form == 'walk':
            w = t['walk'].get(eid)
            if w is None: continue
            gap = w - mpb
        elif form == 'walk_r':
            w = t['walk_r'].get(eid)
            if w is None: continue
            gap = w - mpb
        elif form == 'manhu':
            gap = t['manh'][eid] - t['maxd'] - mpb
            speed = mu * mpb + lam * max(0, mpe)
            c = ((0 if gap <= 0 else math.ceil(gap / speed - 1e-9)) + delta) if speed > 0 else math.inf
            best = min(best, c)
            continue
        elif form == 'hyba':
            w = t['walk'].get(eid)
            if w is not None and w <= mpb: return 0
            R = {'rocky_bulb': 2, 'iced_bulb': 2}.get(t['model'], 0)
            gap = t['manh'][eid] - t['maxd'] - R - mpb
            speed = mu * mpb + lam * max(0, mpe)
            c = (max(1, math.ceil(gap / speed - 1e-9)) + delta) if speed > 0 else math.inf
            best = min(best, c)
            continue
        elif form in ('hyb', 'hybe', 'hybna'):
            w = t['walk_na' if form == 'hybna' else 'walk'].get(eid)
            if w is not None and w <= mpb: return 0
            gap = (t['manh'][eid] if form in ('hyb', 'hybna') else (t['walk_e'][eid] if t['walk_e'][eid] is not None else 10**6)) - t['maxd'] - mpb
            speed = mu * mpb + lam * max(0, mpe)
            c = (max(1, math.ceil(gap / speed - 1e-9)) + delta) if speed > 0 else math.inf
            best = min(best, c)
            continue
        elif form == 'walk_e':
            w = t['walk_e'].get(eid)
            if w is None: continue
            gap = w - t['maxd'] - mpb
        else:
            gap = t['manh'][eid] - t['maxd'] - mpb
        speed = mu * mpb + lam * max(0, mpe)
        c = 0 if gap <= 0 else (math.ceil(gap / speed - 1e-9) + delta if speed > 0 else math.inf)
        best = min(best, c)
    return best


def loss(t, target, pred, kind='W'):
    a, cens = t['act_' + target]
    if kind == 'W':
        wp = W(pred) if pred != math.inf else 0.0
        wa = W(a)
        if cens: return max(0.0, wp - wa) ** 2
        return (wp - wa) ** 2
    p = min(pred, H); y = min(a, H)
    if cens: return max(0, y - p) ** 2
    return (p - y) ** 2


def sse(rows, target, form, lam, kind='W', mu=1.0, delta=0):
    return sum(loss(t, target, contact(t, target, form, lam, mu, delta), kind) for t in rows)


LAMS = [round(x * 0.05, 2) for x in range(0, 41)]


def cv(rows, target, form, kind='W', base=('manh', 1.0), grid=LAMS, fold='ver'):
    """Validation croisée par version : λ ajusté sur les autres versions, erreur sur la version laissée."""
    vers = sorted({t[fold] for t in rows}, key=lambda v: (int(v) if str(v).isdigit() else 0, str(v)))
    tot_cv = tot_base = 0; wins = 0; lams = []; per = []
    cache = {}
    for v in vers:
        train = [t for t in rows if t[fold] != v]; test = [t for t in rows if t[fold] == v]
        if not test: continue
        errs = [(sse(train, target, form, lam, kind), lam) for lam in grid]
        e, lam = min(errs)
        lams.append(lam)
        ecv = sse(test, target, form, lam, kind)
        eb = sse(test, target, base[0], base[1], kind)
        tot_cv += ecv; tot_base += eb
        wins += ecv < eb - 1e-9
        per.append((v, len(test), lam, ecv / max(1, len(test)), eb / max(1, len(test))))
    return tot_cv, tot_base, wins, len(per), lams, per


if __name__ == "__main__":
    target = sys.argv[1] if len(sys.argv) > 1 else 'all'
    annotate('all'); annotate('leeks')
    VERS = set((sys.argv[2] if len(sys.argv) > 2 else "15,20,29,30,31,32,33,34,35").split(","))
    models = set((sys.argv[3] if len(sys.argv) > 3 else "iced_bulb,rocky_bulb").split(","))
    sample = sys.argv[4] if len(sys.argv) > 4 else 'all'
    kind = sys.argv[5] if len(sys.argv) > 5 else 'W'
    rows = [t for t in R if t['ver'] in VERS and t['model'] in models and (sample == 'all' or t['age'] == 0)]
    print(f"cible {target}, versions {sorted(VERS, key=int)}, modèles {sorted(models)}, échantillon {sample}, erreur {kind} : {len(rows)} tours")
    # Ajustement global
    for form in ('manh', 'walk'):
        errs = [(sse(rows, target, form, lam, kind), lam) for lam in LAMS]
        e, lam = min(errs)
        b = sse(rows, target, 'manh', 1.0, kind)
        e1 = sse(rows, target, form, 1.0, kind)
        print(f"  {form}: λ* = {lam}, erreur moyenne {e / len(rows):.4f} (λ=1 : {e1 / len(rows):.4f}, base manh λ=1 : {b / len(rows):.4f})")
        print("    profil :", " ".join(f"{l}:{x / len(rows):.3f}" for x, l in errs[::4]))
    for form in ('manh', 'walk'):
        tc, tb, wins, n, lams, per = cv(rows, target, form, kind)
        print(f"  VC par version {form} : erreur {tc / len(rows):.4f} contre base {tb / len(rows):.4f} (rapport {tc / tb:.3f}), meilleure dans {wins} versions sur {n}, λ ajustés {lams}")
        for v, nt, lam, ecv, eb in per: print(f"      v{v}: n {nt}, λ {lam}, erreur {ecv:.4f} contre {eb:.4f}")
    # Forme « marche » sans paramètre (λ = 1)
    tb = sse(rows, target, 'manh', 1.0, kind); tw = sse(rows, target, 'walk', 1.0, kind)
    print(f"  marche λ=1 sans ajustement : {tw / len(rows):.4f} contre {tb / len(rows):.4f} (rapport {tw / tb:.3f})")
