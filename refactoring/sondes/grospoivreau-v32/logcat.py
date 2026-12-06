import sys, re
sys.path.insert(0, '/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/gp32')
from classify import rows_of, GROUPS
from collections import Counter
def reason(r):
    un = r['unchosen']
    if not un: return 'pas de journal du livre'
    if un.endswith('none'): return 'aucun tir plus fort possible'
    if 'reason: lethal' in un: return 'tir plus fort mortel au tour joué'
    if 'the chosen turn wins' in un: return 'tour gagnant'
    if 'not kept in the beam' in un or 'chain total' in un: return 'tir plus fort écarté par les tours simulés'
    return 'autre'
for g in GROUPS:
    rs = rows_of(g)
    A = Counter(); Apt = Counter(); B = Counter(); C = Counter()
    for r in rs:
        lost = r['tpa'] - r['tpu']
        killed = r['foehp'] - r['dealt'] <= 0
        why = 'tour qui tue (PT inutiles)' if killed else reason(r)
        if lost >= 4: A[why] += 1; Apt[why] += lost
        hs = r['tpcat']['heal'] + r['tpcat']['shield']
        if hs > 0 and r['tpcat']['dmg'] == 0: B[why + (' (PV pleins)' if r['hp'] >= r['maxhp'] else '')] += 1
        if r['foehp'] <= 0.4 * r['foemax'] and r['dealt'] == 0: C[why] += 1
    print(f"== {g} ({len(GROUPS[g])} combats, {len(rs)} tours)")
    print("  A. tours à >= 4 PT perdus :", sum(A.values()), "tours,", sum(Apt.values()), "PT")
    for k, v in A.most_common(): print(f"     {k:45} {v:3} tours {Apt[k]:4} PT")
    print("  B. soin ou bouclier sans tir :", sum(B.values()))
    for k, v in B.most_common(): print(f"     {k:58} {v}")
    print("  C. ennemi <= 40 % et aucun dégât :", sum(C.values()))
    for k, v in C.most_common(): print(f"     {k:45} {v}")
