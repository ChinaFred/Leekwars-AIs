"""Tours où l'exécution saute une puce (« chip unavailable ») ou un tir (« weapon/target unavailable ») : la cible est-elle morte
pendant le tour, reste-t-il un ennemi vivant (hors invocations ?) et combien de PT ont été laissés ? Lecture de fight.json + logs.json."""
import collections, json, os, re

ROOT = "/home/user/Leekwars-AIs/LWGarden/Data/fights"
rows = []
for fid in sorted((f for f in os.listdir(ROOT) if f.isdigit()), key=int):
    d = os.path.join(ROOT, fid)
    try:
        fight = json.load(open(os.path.join(d, "fight.json")))
        logs = json.load(open(os.path.join(d, "logs.json")))
        meta = json.load(open(os.path.join(d, "meta.json")))
    except Exception:
        continue
    data = (fight.get("fight") or fight).get("data") or {}
    leeks = {l["id"]: l for l in data.get("leeks") or []}
    acts = data.get("actions") or []
    farmer = meta.get("farmer_id")
    mine = {i for i, l in leeks.items() if l.get("farmer") == farmer}
    team_of = {i: l.get("team") for i, l in leeks.items()}
    by = collections.defaultdict(list)
    for fl in logs.values() if isinstance(logs, dict) else []:
        if not isinstance(fl, dict):
            continue
        for idx, entries in fl.items():
            for e in entries:
                if isinstance(e, list) and len(e) > 2 and isinstance(e[2], str):
                    by[int(idx)].append(e[2].strip())
    alive = {i: True for i in leeks}
    summoned = {}
    cur = None
    turn = 1
    for i, a in enumerate(acts):
        if not isinstance(a, list) or not a:
            continue
        k = a[0]
        if k == 6 and len(a) > 1:
            turn = a[1]
        elif k == 9 and len(a) > 2:  # invocation : [9, lanceur, id du bulbe, case, ...]
            alive[a[2]] = True
            summoned[a[2]] = a[1]
            team_of[a[2]] = team_of.get(a[1])
        elif k == 7:
            cur = {"fid": int(fid), "turn": turn, "actor": a[1], "start": i, "deaths": [], "lines": [], "tp_left": None}
        elif k == 5 and len(a) > 1:
            alive[a[1]] = False
            if cur is not None:
                cur["deaths"].append(a[1])
        elif k == 8 and cur is not None and a[1] == cur["actor"]:
            cur["end"] = i
            for j in range(cur["start"], i + 1):
                cur["lines"].extend(by.get(j, []))
            if cur["actor"] in mine or summoned.get(cur["actor"]) in mine:
                my_team = team_of.get(cur["actor"])
                foes_alive = [x for x, ok in alive.items() if ok and team_of.get(x) != my_team]
                cur["foes_alive"] = foes_alive
                cur["foes_alive_leeks"] = [x for x in foes_alive if x not in summoned]
                rows.append(cur)
            cur = None

HIST = re.compile(r"^\[History\] T(\d+) TP (-?\d+)/(-?\d+) MP")
chip_un = [r for r in rows if any(l.startswith("[Tactical] execution: chip unavailable") for l in r["lines"])]
print("tours suivis :", len(rows), "| avec « chip unavailable » :", len(chip_un))
cat = collections.Counter()
lost_tp = 0
detail = []
for r in chip_un:
    dead_foe = [x for x in r["deaths"]]
    h = next((HIST.match(l) for l in r["lines"] if HIST.match(l)), None)
    left = (int(h.group(3)) - int(h.group(2))) if h else None
    if not dead_foe:
        cat["sans mort pendant le tour"] += 1
        detail.append(("sans mort", r, left))
    elif not r["foes_alive"]:
        cat["mort, plus aucun ennemi (fin de combat)"] += 1
    else:
        cat["mort, un ennemi encore vivant"] += 1
        lost_tp += left or 0
        detail.append(("ennemi vivant", r, left))
print(dict(cat), "| PT restants sur les tours « ennemi encore vivant » :", lost_tp)
for kind, r, left in detail:
    version = ""
    names = [l for l in r["lines"] if l.startswith("[Tactical] execution:")]
    hist = next((l for l in r["lines"] if l.startswith("[History]")), "")
    follow = any("follow-up" in l for l in r["lines"])
    print(f"  {kind:14s} {r['fid']} T{r['turn']} acteur {r['actor']} morts {r['deaths']} ennemis vivants {r['foes_alive']} (poireaux {r['foes_alive_leeks']}) PT restants {left} suite {follow}")
    print("       ", " | ".join(n[22:70] for n in names)[:200])
    print("       ", hist[:200])
