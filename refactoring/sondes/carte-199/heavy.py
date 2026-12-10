# Fiche 199 : tours dont une fonction dépasse un seuil d'ops (profil run194), avec le détail des fonctions de la carte.
# python3 -I heavy.py <sortie.jsonl> <côté> <nom> <fonction> <seuil> [motif des fonctions affichées]
import json, re, sys
path, side, name, fn, limit = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4], int(sys.argv[5])
pat = re.compile(sys.argv[6] if len(sys.argv) > 6 else r"^(?!.*@)")
count = 0
for line in open(path):
    r = json.loads(line)
    if r["name"] != name: continue
    for t in r["sides"][side].get("turns", []):
        if t.get("bulb"): continue
        P = t.get("prof", {})
        if P.get(fn, [0])[0] < limit: continue
        count += 1
        if count > 12: continue
        print(r["fight"], "R", t["round"], "ops", t["ops"], " ".join(f"{k}={v[0]}/{v[1]}" for k, v in sorted(P.items(), key=lambda kv: -kv[1][0]) if pat.search(k))[:700])
print("tours", count)
