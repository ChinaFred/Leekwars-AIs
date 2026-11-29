"""Pour les 13 tours « cible morte, ennemi encore vivant » : distance de mon poireau aux autres ennemis vivants au moment de la mort
(étincelle : portée 0-10 sans ligne de vue, 3 PT ; données chip/get-all)."""
import json, os, sys
sys.path.insert(0, "/home/user/Leekwars-AIs/LWGarden/src")
ROOT = "/home/user/Leekwars-AIs/LWGarden/Data/fights"
W = 18
def pos(cell):
    row, column = divmod(cell, 2 * W - 1)
    x, y = (2 * column, 2 * row) if column < W else (2 * (column - W) + 1, 2 * row + 1)
    return (x + y) // 2, (y - x) // 2
def dist(a, b):
    (x1, y1), (x2, y2) = pos(a), pos(b)
    return abs(x1 - x2) + abs(y1 - y2)
CASES = [(55005611, 8), (55055182, 3), (55055183, 15), (55055291, 2), (55055291, 11), (55055291, 20), (55055291, 22), (55055294, 6), (55055301, 21),
         (55080661, 22), (55080661, 24), (55080673, 2), (55084979, 8)]
tot = 0; reach = 0
for fid, T in CASES:
    d = os.path.join(ROOT, str(fid))
    fight = json.load(open(os.path.join(d, "fight.json")))
    meta = json.load(open(os.path.join(d, "meta.json")))
    data = (fight.get("fight") or fight).get("data")
    leeks = {l["id"]: l for l in data["leeks"]}
    mine = {i for i, l in leeks.items() if l.get("farmer") == meta["farmer_id"]}
    cell = {i: l.get("cellPos") for i, l in leeks.items()}
    present = {i: not l.get("summon") for i, l in leeks.items()}
    alive = dict(present)
    team = {i: l.get("team") for i, l in leeks.items()}
    turn = 1; actor = None
    for a in data["actions"]:
        k = a[0]
        if k == 6: turn = a[1]
        elif k == 7: actor = a[1]
        elif k == 10: cell[a[1]] = a[2]
        elif k == 9:
            # [9, lanceur, id, case, ...]
            alive[a[2]] = True; cell[a[2]] = a[3]
        elif k == 5:
            alive[a[1]] = False
            if turn == T and actor in mine and team.get(a[1]) != team.get(actor):
                others = [(i, leeks[i].get("name"), leeks[i].get("summon", False), dist(cell[actor], cell[i])) for i in alive if alive[i] and team.get(i) != team.get(actor) and cell.get(i) is not None]
                ok = [o for o in others if o[3] <= 10]
                tot += 1; reach += bool(ok)
                print(fid, "T", T, "mort", a[1], leeks[a[1]].get("name"), "| autres ennemis vivants (id, nom, invocation, distance):", others, "| étincelle à portée :", bool(ok))
print("tours :", tot, "| avec un autre ennemi à 10 cases ou moins :", reach)
