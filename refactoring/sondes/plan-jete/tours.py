"""Découpe indépendante des journaux archivés en tours (poireau principal et bulbes) ; écrit tours.json dans ce dossier.
Un tour de poireau = de « TURN START » à la ligne « Operations: » qui suit « TURN END » ; un tour de bulbe = de « [Team] bulb # » au début suivant."""
import json, os, re, sys

ROOT = "/home/user/Leekwars-AIs/LWGarden/Data/fights"
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "tours.json")
HIST = re.compile(r"^\[History\] T(\d+) TP (-?\d+)/(-?\d+) MP (-?\d+)/(-?\d+) dealt (-?\d+) taken (-?\d+) passive (\d+) \|(.*)$", re.S)
PLAN = re.compile(r"^\[Book\] planning ops: (\d+), plan (.*)$")
OPS = re.compile(r"^Operations: (\d+)/(\d+)")


def flat(logs):
    for farmer, fl in logs.items():
        if not isinstance(fl, dict):
            continue
        for idx in sorted(fl, key=int):
            for e in fl[idx]:
                if isinstance(e, list) and len(e) > 2 and isinstance(e[2], str):
                    yield int(idx), e[0], e[2]


def split(fid, logs):
    turns, cur, version = [], None, None
    for idx, leek, text in flat(logs):
        t = text.strip()
        if t.startswith("Version :"):
            version = t[10:17]
        if "TURN START" in t:
            cur = {"fid": fid, "kind": "leek", "leek": leek, "idx": idx, "lines": [], "ended": False}
            turns.append(cur)
        elif t.startswith("[Team] bulb #"):
            cur = {"fid": fid, "kind": "bulb", "leek": leek, "idx": idx, "lines": [], "ended": False}
            turns.append(cur)
        if cur is None:
            continue
        cur["lines"].append(t)
        if cur["kind"] == "leek" and "TURN END" in t:
            cur["ended"] = True
    for turn in turns:
        turn["version"] = version
    return turns


def main():
    out = []
    for fid in sorted((f for f in os.listdir(ROOT) if f.isdigit()), key=int):
        path = os.path.join(ROOT, fid, "logs.json")
        if not os.path.isfile(path):
            continue
        try:
            logs = json.load(open(path))
        except Exception as error:
            print("illisible", fid, error, file=sys.stderr)
            continue
        if not isinstance(logs, dict):
            continue
        out.extend(split(int(fid), logs))
    json.dump(out, open(OUT, "w"))
    print(len(out), "tours écrits dans", OUT)


if __name__ == "__main__":
    main()
