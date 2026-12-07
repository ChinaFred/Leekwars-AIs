"""Analyse du banc de la fiche 326 : python3 analyse.py <dossier de sortie> [<dossier> ...] (paires <combat>-<poireau>-A/B.json)."""
import collections, glob, json, os, re, sys

CHOSEN = re.compile(r"^\[Book\] chosen: \[(\S+) .*? dmg ([0-9.]+)")
OBJ = re.compile(r"^\[Team\] objective #\d+: (.*?)(?: value ([0-9.]+))?$")


def uses(turn):
    out = []
    positions = dict(turn['positions'])
    for call in turn['calls']:
        if call.startswith('move>'):
            here = next((c for c, e in positions.items() if e['id'] == turn['entity']), None)
            if here is not None:
                positions[call[5:]] = positions.pop(here)
            continue
        if '@' not in call:
            continue
        name, cell = call.split('@', 1)
        target = positions.get(cell)
        if target is None:
            kind = 'case vide'
        elif target['team'] == turn['team']:
            kind = 'allié'
        elif target['name'].endswith('_chest'):
            kind = 'coffre'
        else:
            kind = 'invocation ennemie' if target['summon'] else 'poireau ennemi'
        out.append((name, kind, target['id'] if target else None))
    return out


def chosen(turn):
    for line in reversed(turn['lines']):
        m = CHOSEN.match(line)
        if m:
            return m.group(1), float(m.group(2))
    return None, 0.0


def objective(turn):
    for line in turn['lines']:
        m = OBJ.match(line)
        if m:
            return m.group(1)
    return None


def cuts(turn):
    return sum(1 for line in turn['lines'] if 'SEARCH CUT' in line)


S = collections.Counter()
F = collections.defaultdict(float)
changed_list = []
ops_a, ops_b = [], []
for folder in sys.argv[1:]:
    for a_file in sorted(glob.glob(os.path.join(folder, '*-A.json'))):
        b_file = a_file[:-6] + 'B.json'
        if not os.path.exists(b_file):
            continue
        a, b = json.load(open(a_file)), json.load(open(b_file))
        if 'turns' not in a or 'turns' not in b:
            S['non rejouables'] += 1
            continue
        S['poireaux'] += 1
        unit = os.path.basename(a_file)[:-7]
        kb = {(t['start'], t['entity']): t for t in b['turns']}
        ka = {(t['start'], t['entity']) for t in a['turns']}
        missing = [k for k in kb if k not in ka] + [t for t in ka if t not in kb]
        if missing:
            S['tours présents d\'un seul côté'] += len(missing)
            changed_list.append(f"{unit} tours d'un seul côté : {missing}")
        for ta in a['turns']:
            tb = kb.get((ta['start'], ta['entity']))
            if tb is None:
                continue
            if ta['error'] or tb['error']:
                S['erreurs A'] += 1 if ta['error'] else 0
                S['erreurs B'] += 1 if tb['error'] else 0
            same = ta['calls'] == tb['calls'] and chosen(ta) == chosen(tb) and objective(ta) == objective(tb)
            if not ta['bulb']:
                S['tours chef'] += 1
                if not same:
                    S['tours chef changés'] += 1
                    changed_list.append(f"{unit} T{ta['round']} chef #{ta['entity']}: {ta['calls']} -> {tb['calls']}")
                continue
            S['tours bulbe'] += 1
            if ta['causes']:
                S['tours bulbe à état douteux'] += 1
            ua, ub = uses(ta), uses(tb)
            for tag, u, t in (('A', ua, ta), ('B', ub, tb)):
                S[f'{tag} tours inactifs'] += 0 if u else 1
                for _, kind, _ in u:
                    S[f'{tag} lancers sur {kind}'] += 1
                F[f'{tag} dégâts prévus'] += chosen(t)[1]
                S[f'{tag} coupures'] += cuts(t)
            oa, ob = ta['opsEnd'] - ta['opsStart'], tb['opsEnd'] - tb['opsStart']
            ops_a.append(oa)
            ops_b.append(ob)
            if not same:
                S['tours bulbe changés'] += 1
                if not ua and ub:
                    S['inactifs devenus tirs'] += 1
                if ua and not ub:
                    S['tirs devenus inactifs'] += 1
                if objective(ta) != objective(tb):
                    S['objectif changé'] += 1
                changed_list.append(f"{unit} T{ta['round']} bulbe #{ta['entity']}: {objective(ta)} {ua} dmg {chosen(ta)[1]:.1f} -> {objective(tb)} {ub} dmg {chosen(tb)[1]:.1f}; ops {oa} -> {ob}")
for key in sorted(S):
    print(f'{key:32s} {S[key]}')
for key in sorted(F):
    print(f'{key:32s} {F[key]:.1f}')
if ops_a:
    def q(values, p):
        values = sorted(values)
        return values[min(len(values) - 1, int(p * len(values)))]
    print('ops modélisées des tours de bulbe : A somme %d, B somme %d (%+.2f %%) ; médiane %d -> %d ; 9e décile %d -> %d ; max %d -> %d' % (
        sum(ops_a), sum(ops_b), 100 * (sum(ops_b) - sum(ops_a)) / max(1, sum(ops_a)), q(ops_a, .5), q(ops_b, .5), q(ops_a, .9), q(ops_b, .9), max(ops_a), max(ops_b)))
    diffs = sorted(b - a for a, b in zip(ops_a, ops_b))
    print('écart par tour (B - A) : min %d, médiane %d, max %d' % (diffs[0], diffs[len(diffs) // 2], diffs[-1]))
print()
for row in changed_list:
    print(row)
