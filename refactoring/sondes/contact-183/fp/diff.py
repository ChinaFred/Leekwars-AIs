import json, sys
a = json.load(open(sys.argv[1]))
b = json.load(open(sys.argv[2]))
changed = []
for x, y in zip(a, b):
    if x["text"] == y["text"]:
        continue
    la, lb = x["text"].split("\n"), y["text"].split("\n")
    best = la[1] != lb[1]
    beamKeys = [l.split("=")[0] for l in la[2:-2]] != [l.split("=")[0] for l in lb[2:-2]]
    beamScores = [l.split(":")[0] for l in la[2:-2]] != [l.split(":")[0] for l in lb[2:-2]]
    cands = la[-2] != lb[-2]
    head = la[0] != lb[0]
    changed.append(x["seed"])
    print(x["seed"], "head" if head else "", la[0] if head else "", "->" if head else "", lb[0] if head else "",
          "best" if best else "", "beamKeys" if beamKeys else "", "beamScores" if beamScores else "", "cands" if cands else "",
          "counts" if x["counts"] != y["counts"] else "")
    if best:
        print("   A", la[1][:160])
        print("   B", lb[1][:160])
print("changed", len(changed), changed)
print("work", sum(x["work"] for x in a), sum(y["work"] for y in b))
tot = lambda r: {k: sum(s["counts"][k] for s in r) for k in r[0]["counts"]}
print("counts", tot(a), tot(b))
