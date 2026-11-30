"""Tours « does nothing » (plan du poireau) : ce que le repli a joué contre le verdict du livre (rester sur place).
Pour chaque tour : distance au plus proche ennemi avant/après mon tour (fight.json), danger de la case du livre (1re étape) contre
danger du plan du repli (ligne [Tactical] plan / [Reserve]), dégâts infligés ce tour, dégâts subis avant mon tour suivant."""
import collections, json, os, re, sys

ROOT = "/home/user/Leekwars-AIs/LWGarden/Data/fights"
HERE = os.path.dirname(os.path.abspath(__file__))
VERSIONS = sys.argv[1:]
W = 18
def pos(cell):
    row, column = divmod(cell, 2 * W - 1)
    x, y = (2 * column, 2 * row) if column < W else (2 * (column - W) + 1, 2 * row + 1)
    return (x + y) // 2, (y - x) // 2
def dist(a, b):
    (x1, y1), (x2, y2) = pos(a), pos(b)
    return abs(x1 - x2) + abs(y1 - y2)
HIST = re.compile(r"^\[History\] T(\d+) TP (-?\d+)/(-?\d+) MP (-?\d+)/(-?\d+) dealt (-?\d+) taken (-?\d+) passive (\d+) \|(.*)$", re.S)
BEAM = re.compile(r"^\[Book\] beam (-?[\d.]+): \[(\d+)>(\d+) (.*?)dmg (-?[\d.]+) heal (-?[\d.]+) danger (-?[\d.]+) s (-?[\d.]+)")
PLAN = re.compile(r"^\[Book\] planning ops: (\d+), plan (.*)$")

out = []
for fid in sorted((f for f in os.listdir(ROOT) if f.isdigit()), key=int):
    d = os.path.join(ROOT, fid)
    try:
        fight = json.load(open(os.path.join(d, "fight.json"))); logs = json.load(open(os.path.join(d, "logs.json"))); meta = json.load(open(os.path.join(d, "meta.json")))
    except Exception:
        continue
    data = (fight.get("fight") or fight).get("data") or {}
    leeks = {l["id"]: l for l in data.get("leeks") or []}
    mine = {i for i, l in leeks.items() if l.get("farmer") == meta.get("farmer_id") and not l.get("summon")}
    if not mine:
        continue
    by = collections.defaultdict(list)
    version = None
    for fl in logs.values() if isinstance(logs, dict) else []:
        if not isinstance(fl, dict):
            continue
        for idx, entries in fl.items():
            for e in entries:
                if isinstance(e, list) and len(e) > 2 and isinstance(e[2], str):
                    by[int(idx)].append(e[2].strip())
                    if e[2].strip().startswith("Version :"):
                        version = e[2].strip()[10:17]
    if VERSIONS and version not in VERSIONS:
        continue
    cell = {i: l.get("cellPos") for i, l in leeks.items()}
    alive = {i: not l.get("summon") for i, l in leeks.items()}
    team = {i: l.get("team") for i, l in leeks.items()}
    acts = data.get("actions") or []
    turns = []
    cur = None
    for i, a in enumerate(acts):
        k = a[0]
        if k == 7 and a[1] in mine:
            me = a[1]
            foes = [x for x in alive if alive[x] and team.get(x) != team.get(me) and cell.get(x) is not None and leeks[x].get("type", 0) != 2]
            cur = {"me": me, "start": i, "d0": min((dist(cell[me], cell[x]) for x in foes), default=None), "lines": []}
        elif k == 10:
            cell[a[1]] = a[2]
        elif k == 9:
            alive[a[2]] = True; cell[a[2]] = a[3]; team[a[2]] = team.get(a[1])
        elif k == 5:
            alive[a[1]] = False
        elif k == 8 and cur is not None and a[1] == cur["me"]:
            me = cur["me"]
            foes = [x for x in alive if alive[x] and team.get(x) != team.get(me) and cell.get(x) is not None and leeks[x].get("type", 0) != 2]
            cur["d1"] = min((dist(cell[me], cell[x]) for x in foes), default=None)
            for j in range(cur["start"], i + 2):
                cur["lines"].extend(by.get(j, []))
            turns.append(cur); cur = None
    for n, t in enumerate(turns):
        plan = None; nothing = False; beam0 = None; hist = None; fdanger = None
        for l in t["lines"]:
            m = PLAN.match(l)
            if m and plan is None: plan = m.group(2)
            if l.startswith("[Book] best sequence does nothing") and plan is None: nothing = True
            m = BEAM.match(l)
            if m and beam0 is None: beam0 = (float(m.group(1)), float(m.group(7)), l)
            m = HIST.match(l)
            if m and hist is None: hist = m
            if plan == "none" and l.startswith("[Tactical] plan before execution") and fdanger is None:
                try: fdanger = json.loads(l[len("[Tactical] plan before execution "):]).get("danger")
                except Exception: pass
        if not (plan == "none" and nothing) or hist is None:
            continue
        nxt = None
        for later in turns[n + 1:]:
            for l in later["lines"]:
                m = HIST.match(l)
                if m: nxt = m; break
            break
        acts_txt = hist.group(9).strip()
        names = [x.strip().split(":")[0] for x in acts_txt.split(";") if x.strip()]
        shot = any(x.strip().split(":")[0] not in ("move", "equip") and len(x.strip().split(":")) > 2 and x.strip().split(":")[2] not in ("-", "") for x in acts_txt.split(";") if x.strip())
        moved = "move" in names
        move = "sur place" if not moved else ("approche" if (t["d1"] or 0) < (t["d0"] or 0) else "recul" if (t["d1"] or 0) > (t["d0"] or 0) else "latéral")
        chips = [x for x in names if x not in ("move", "equip")]
        out.append({"fid": int(fid), "version": version, "turn": int(hist.group(1)), "d0": t["d0"], "d1": t["d1"], "move": move, "shot": shot, "chips": chips,
                    "dealt": int(hist.group(6)), "taken_next": int(nxt.group(7)) if nxt else None, "book_score": beam0[0] if beam0 else None,
                    "book_danger": beam0[1] if beam0 else None, "fallback_danger": fdanger, "acts": acts_txt})
json.dump(out, open(os.path.join(HERE, "repli_vs_livre.json"), "w"))
print("tours « does nothing » analysés :", len(out), "| versions :", VERSIONS or "toutes")
c = collections.Counter((o["move"], "tir" if o["shot"] else ("puce" if o["chips"] else "-")) for o in out)
for k, v in sorted(c.items(), key=lambda kv: -kv[1]): print(f"  {v:4d}  {k}")
worse = [o for o in out if o["fallback_danger"] is not None and o["book_danger"] is not None and o["fallback_danger"] > o["book_danger"] + 1e-6]
print("repli finit sur une case plus dangereuse que celle du livre :", len(worse), "| dégâts subis ensuite (somme) :", sum(o["taken_next"] or 0 for o in worse),
      "| dégâts infligés ce tour :", sum(o["dealt"] for o in worse))
same = [o for o in out if o["move"] == "sur place" and not o["shot"] and not o["chips"]]
print("repli n'a rien fait (comme le livre) :", len(same))
print("dégâts infligés par le repli :", sum(o["dealt"] for o in out), "sur", sum(1 for o in out if o["dealt"] > 0), "tours")
for o in out:
    if o["version"] in ("bfae93f", "eb34554", "361a352", "c7da0ca", "2f97ffa"):
        print("   ", o["fid"], "T", o["turn"], "dist", o["d0"], "->", o["d1"], o["move"], "| livre score", o["book_score"], "danger", o["book_danger"], "| repli danger", o["fallback_danger"],
              "| infligés", o["dealt"], "subis ensuite", o["taken_next"], "|", o["acts"][:60])
