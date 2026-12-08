"""Fiche 177 relancée sur la v40 : décompose terme par terme les deux chaînes d'un tour où une mise à mort est perdue.
Lit les faisceaux vidés des deux builds (A = v40, B = prototype) au même tour (beamdump.py : faisceau final et tous les enfants de chaque
niveau). Chaîne a : celle que joue A (son nœud 0) ; chaîne b : celle que joue B. Dans chaque build, chaque chaîne est cherchée à la
profondeur atteinte (même suite d'étapes, sinon le meilleur nœud du même tour 1), sinon un niveau plus haut ; les deux sont comparées à
leur profondeur commune. Termes pesés par tour (poids du tour × survie × part hors mondes gardés) ; « monde tué » : P × (monde tué − monde
raté) d'une étape à jet incertain ; « mort » : coût de mort, collatéral, fuite ; « gardés » : mondes où l'ennemi pressé garde sa distance ;
« reste » : alliés (tour simulé de mes bulbes), crédit au-delà, invocations, pertes sûres.
python3 -I decomp.py <vidage A> <vidage B> <tour> [A B]"""
import json, sys
TW = [1, 0.6, 0.4]
pa, pb, turn = sys.argv[1], sys.argv[2], int(sys.argv[3])
LA, LB = (sys.argv[4], sys.argv[5]) if len(sys.argv) > 5 else ('A', 'B')
ORDER = ['attack', 'kill', 'defense', 'shield', 'heal', 'allyHeal', 'allyBoost', 'allyGuard', 'spared', 'progress']
NAMES = {'attack': 'attaque', 'kill': 'prime', 'defense': 'défense', 'shield': 'bouclier', 'heal': 'soin', 'allyHeal': 'soin allié',
         'allyBoost': 'boost allié', 'allyGuard': 'protection', 'spared': 'équipe', 'progress': 'progrès'}


def load(path):
    for line in open(path):
        r = json.loads(line)
        if r['turn'] == turn:
            return r
    raise SystemExit(f'tour {turn} absent de {path}')


def sid(s):
    return (s['k'], s['cells'], s['t'], s['combo'], s.get('f'), tuple(s.get('boosts') or []), tuple(s.get('supports') or []))


def pool(beam, depth):
    nodes = list(beam.get('levels', {}).get(str(depth), []))
    nodes += [n for n in beam['nodes'] if len(n['steps']) == depth]
    return nodes


def maxdepth(beam):
    return max([len(n['steps']) for n in beam['nodes']] + [int(d) for d in beam.get('levels', {})] + [0])


def find(beam, c, depth):
    """Nœud de `beam` à `depth` étapes : même suite que le préfixe de `c`, sinon le meilleur du même tour 1."""
    want = tuple(sid(s) for s in c['steps'][:depth])
    nodes = pool(beam, depth)
    same = [n for n in nodes if tuple(sid(s) for s in n['steps']) == want]
    if same:
        return max(same, key=lambda n: n['score']), 'même chaîne'
    first = [n for n in nodes if n['steps'] and sid(n['steps'][0]) == want[0]]
    if first:
        return max(first, key=lambda n: n['score']), 'même tour 1'
    return None, 'absente'


def deepest(beam, c):
    for d in range(maxdepth(beam), 0, -1):
        n, how = find(beam, c, d)
        if n is not None:
            return d
    return 0


def weighted(n):
    out = {k: 0.0 for k in ORDER}
    for k in ('monde tué', 'mort', 'gardés', 'reste'):
        out[k] = 0.0
    part = 0.0
    for s in n['steps']:
        w = TW[min(s['k'], 2)] * s['alive']
        keep = s.get('keep') or []
        own = w * (1 - sum(x['p'] for x in keep))
        t = s['terms']
        for k in ORDER:
            out[k] += own * t.get(k, 0)
        missed = t['total'] - (s.get('death') or 0) - (s.get('collateral') or 0) - (s.get('flee') or 0) + (s.get('summon') or 0)
        out['mort'] -= own * ((s.get('death') or 0) + (s.get('collateral') or 0) + (s.get('flee') or 0))
        out['reste'] += own * (s.get('summon') or 0)
        out['monde tué' if s.get('win') is not None else 'reste'] += own * (s['score'] - missed)
        out['gardés'] += w * sum(x['p'] * x['score'] for x in keep)
        part += w * s['kept']
    out['reste'] += n['score'] - part
    return out


def desc(n):
    return ' / '.join(f"k{s['k']} #{s['t']}({'-' if s['tlife'] is None else round(s['tlife'])}) {s['combo'] or '-'}{'>' + s['f'] if s.get('f') else ''}"
                      f"{' TUE' if s['kills'] else ''}{'' if s.get('win') is None else ' P=%.2f' % s['win']['p']}" for s in n['steps'])


A, B = load(pa), load(pb)
a, b = A['nodes'][0], B['nodes'][0]
print(f"tour {turn} : chaîne a ({LA} la joue) : {desc(a)}")
print(f"         chaîne b ({LB} la joue) : {desc(b)}")
rows = {}
for label, beam in ((LA, A), (LB, B)):
    depth = min(deepest(beam, a), deepest(beam, b))
    if depth == 0:
        print(f"  {label}: une chaîne absente")
        continue
    na, ka = find(beam, a, depth)
    nb, kb = find(beam, b, depth)
    wa, wb = weighted(na), weighted(nb)
    print(f"  {label} ({depth} tours) : a {na['score']:.1f} ({ka}) ; b {nb['score']:.1f} ({kb}) ; a − b = {na['score'] - nb['score']:+.1f}")
    if ka != 'même chaîne':
        print(f"      a lue : {desc(na)}")
    if kb != 'même chaîne':
        print(f"      b lue : {desc(nb)}")
    print('      ' + ' | '.join(f"{NAMES.get(k, k)} {wa[k] - wb[k]:+.1f}" for k in wa if abs(wa[k] - wb[k]) >= 0.05))
    rows[label] = (depth, wa, wb)
if len(rows) == 2 and rows[LA][0] == rows[LB][0]:
    (_, a1, b1), (_, a2, b2) = rows[LA], rows[LB]
    print(f"  écart {LB} − {LA} de (a − b) : " + ' | '.join(f"{NAMES.get(k, k)} {(a2[k] - b2[k]) - (a1[k] - b1[k]):+.1f}" for k in a1 if abs((a2[k] - b2[k]) - (a1[k] - b1[k])) >= 0.05))
