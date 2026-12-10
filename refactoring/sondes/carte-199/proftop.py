# Fiche 199 : profil par fonction des tours d'un poireau (sortie de bench186.mjs avec RUNNER=run194.mjs).
# python3 -I proftop.py <sortie.jsonl> <côté> <nom> [n] [motif]
import json, re, sys
path, side, name = sys.argv[1], sys.argv[2], sys.argv[3]
n = int(sys.argv[4]) if len(sys.argv) > 4 else 20
pat = re.compile(sys.argv[5]) if len(sys.argv) > 5 else None
for line in open(path):
    r = json.loads(line)
    if r["name"] != name: continue
    s = r["sides"][side]
    for t in s.get("turns", []):
        if t.get("bulb"): continue
        obs = next((l for l in t["search"] if "planning ops" in l), "")
        print(f"{r['fight']} R{t['round']} ops {t['ops']} cuts {t['cuts']} calls {','.join(t['calls'])[:120]}")
        for l in t["search"]:
            if l.startswith("[Book] ops") or "planning ops" in l: print("   ", l[:260])
        P = t.get("prof", {})
        for k, v in sorted(P.items(), key=lambda kv: -kv[1][0])[:n]:
            if pat is None or pat.search(k): print(f"      {k:28s} {v[0]:>9} {v[1]:>7}")
