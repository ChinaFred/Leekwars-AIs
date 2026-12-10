"""Fiche 202 (hors dépôt) : ops d'un poireau dans deux bancs, tours de même profondeur atteinte et tours dont la profondeur change, coupures,
pic médian. python3 -I depth202.py <réf.jsonl>:<côté> <nouveau.jsonl>:<côté> <poireau> [ONLY=fichier des combats]"""
import json, re, sys, statistics, collections
(pa, sa), (pb, sb) = (a.rsplit(':', 1) for a in sys.argv[1:3])
leek = sys.argv[3]
only = set(sys.argv[4].split(',')) if len(sys.argv) > 4 else None


def load(path, side):
    out = {}
    for line in open(path):
        u = json.loads(line)
        if u['name'] != leek or (only is not None and u['fight'] not in only):
            continue
        s = u['sides'].get(side)
        if s is None:
            continue
        for t in s.get('turns', []):
            if t['bulb']:
                continue
            depth = 0
            for l in t['search']:
                m = re.search(r'depth (\d+),', l)
                if m and l.startswith('[Book] profile'):
                    depth = int(m.group(1))
            out[(u['fight'], t['round'])] = (t['ops'] or 0, depth, t['cuts'] or 0)
    return out


A, B = load(pa, sa), load(pb, sb)
common = sorted(set(A) & set(B))
same = [k for k in common if A[k][1] == B[k][1]]
diff = [k for k in common if A[k][1] != B[k][1]]
sa_ = sum(A[k][0] for k in same); sb_ = sum(B[k][0] for k in same)
print(f'{len(common)} tours ; ops par tour {sum(A[k][0] for k in common) / len(common) / 1e6:.3f} M -> {sum(B[k][0] for k in common) / len(common) / 1e6:.3f} M '
      f'({100 * sum(B[k][0] for k in common) / max(1, sum(A[k][0] for k in common)) - 100:+.1f} %)')
if same:
    print(f'  même profondeur ({len(same)}) : {sa_ / len(same) / 1e6:.3f} M -> {sb_ / len(same) / 1e6:.3f} M ({100 * sb_ / max(1, sa_) - 100:+.1f} %)')
if diff:
    print(f'  profondeur changée ({len(diff)}) : {sum(A[k][0] for k in diff) / len(diff) / 1e6:.3f} M -> {sum(B[k][0] for k in diff) / len(diff) / 1e6:.3f} M ; '
          + str(collections.Counter((A[k][1], B[k][1]) for k in diff)))
print(f'  profondeur 1/2/3 : {[sum(1 for k in common if A[k][1] == d) for d in (1, 2, 3)]} -> {[sum(1 for k in common if B[k][1] == d) for d in (1, 2, 3)]}')
peaks = collections.defaultdict(lambda: [0, 0])
for k in common:
    peaks[k[0]][0] = max(peaks[k[0]][0], A[k][0]); peaks[k[0]][1] = max(peaks[k[0]][1], B[k][0])
print(f'  pic médian par combat {statistics.median(v[0] for v in peaks.values()) / 1e6:.2f} M -> {statistics.median(v[1] for v in peaks.values()) / 1e6:.2f} M '
      f'({len(peaks)} combats) ; lignes de coupure {sum(A[k][2] for k in common)} -> {sum(B[k][2] for k in common)}')
