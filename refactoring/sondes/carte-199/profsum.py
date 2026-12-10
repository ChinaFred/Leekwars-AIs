# Fiche 199 : profil agrégé (ops inclusives par fonction, somme sur les tours) d'un poireau, et parts du tour.
# python3 -I profsum.py <sortie.jsonl> <côté> <nom> [n]
import json, re, sys
from collections import defaultdict
path, side, name = sys.argv[1], sys.argv[2], sys.argv[3]
n = int(sys.argv[4]) if len(sys.argv) > 4 else 40
tot = defaultdict(lambda: [0, 0])
turns = 0
ops = 0
phases = defaultdict(int)
for line in open(path):
    r = json.loads(line)
    if r["name"] != name: continue
    s = r["sides"][side]
    for t in s.get("turns", []):
        if t.get("bulb"): continue
        turns += 1
        ops += t["ops"] or 0
        for k, v in t.get("prof", {}).items():
            tot[k][0] += v[0]; tot[k][1] += v[1]
        for l in t["search"]:
            m = re.match(r"\[Book\] ops: prepare (\d+), beam (\d+).*?levels 1:(\d+)n/(\d+)", l)
            if m: phases["prepare"] += int(m.group(1)); phases["level1"] += int(m.group(4))
            m = re.match(r"\[Book\] planning ops: (\d+)", l)
            if m: phases["planning"] += int(m.group(1))
print(f"{name} : {turns} tours, ops {ops} (moyenne {ops / max(1, turns):.0f})")
for k, v in phases.items(): print(f"  phase {k:10s} {v:>11} ({100 * v / max(1, ops):.1f} %)")
for k, v in sorted(tot.items(), key=lambda kv: -kv[1][0])[:n]:
    print(f"  {k:30s} {v[0]:>11} ({100 * v[0] / max(1, ops):5.1f} %) {v[1]:>8} appels")
