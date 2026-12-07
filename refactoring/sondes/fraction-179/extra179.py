"""Fiche 179 : (1) éclaboussures d'archive : PV de nos poireaux perdus par un coup ennemi qui touchait aussi un de nos bulbes, v33 à v35 ;
(2) aides des chétifs au banc : tours où une aide (lancer sur un allié) disparaît ou apparaît ; (3) tirs de bulbe sur poireau ennemi ajoutés/retirés.
usage : python3 extra179.py rows.jsonl cmp-v33.jsonl cmp-v3435.jsonl"""
import json, sys, collections


def walk(t):
    """Lancers du tour : (appel, entité sur la case visée), déplacements suivis (même règle que `ana179.walk`)."""
    pos = dict(t['positions'])
    out = []
    for call in t['calls']:
        if call.startswith('move>'):
            here = next((c for c, e in pos.items() if e['id'] == t['entity']), None)
            if here is not None:
                pos[call[5:]] = pos.pop(here)
            continue
        if '@' in call:
            out.append((call, pos.get(call.split('@', 1)[1])))
    return out


rows_path, *cmp = sys.argv[1:]
S = collections.Counter()
for line in open(rows_path):
    r = json.loads(line)
    if r['commit'] not in ('151eb40', 'ad5cf35', '95d0d4d') or r['E'] is None:
        continue
    v = {'151eb40': 'v33', 'ad5cf35': 'v34', '95d0d4d': 'v35'}[r['commit']]
    S[f'{v} tours'] += 1
    S[f'{v} touchés'] += r['G'] > 0 and (r['by'].get('enemyLeek', 0) + r['by'].get('enemySummon', 0)) > 0
    S[f'{v} éclaboussés'] += r['splash'] > 0
    S[f'{v} Σéclaboussure'] += r['splash']
for k in sorted(S):
    print('archive', k, round(S[k], 1))

T = collections.Counter()
for path in cmp:
    for line in open(path):
        r = json.loads(line)
        if 'unplayable' in r['a'] or 'unplayable' in r['b']:
            continue
        A = {(t['entity'], t['start']): t for t in r['a']['turns']}
        B = {(t['entity'], t['start']): t for t in r['b']['turns']}
        for key in set(A) & set(B):
            a, b = A[key], B[key]
            if not a['bulb'] or a['error'] or b['error']:
                continue
            aid = lambda t: sorted(c for c, e in walk(t) if e and e['team'] == t['team'] and e['id'] != t['entity'])
            leek = lambda t: sum(1 for _, e in walk(t) if e and e['team'] != t['team'] and not e['summon'])
            if a['name'] == 'puny_bulb':
                aa, ab = aid(a), aid(b)
                T['chétif tours avec aide A'] += bool(aa); T['chétif tours avec aide B'] += bool(ab)
                T['chétif aide perdue'] += bool(aa) and not ab
                T['chétif aide gagnée'] += bool(ab) and not aa
            la, lb = leek(a), leek(b)
            T['tours lancer poireau perdu'] += la > 0 and lb == 0
            T['tours lancer poireau gagné'] += lb > 0 and la == 0
for k in sorted(T):
    print('banc', k, T[k])
