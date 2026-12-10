# Fiche 203 (copie de turns199.py, v43 ajoutée, PT du [History]) : tours d'un poireau dans les combats réels (journal) : observation, préparation, niveau 1, coupures, profondeur, plan.
# python3 -I turns199.py <nom du poireau> [équipe|seul|tous] [versions|-] [--rows]
import json, os, re, sys, datetime
H = "/home/user/Leekwars-AIs/LWGarden/Data/hq-fights"
UTC = datetime.timezone.utc
EDGES = [(43, datetime.datetime(2026,12,8,21,27,tzinfo=UTC).timestamp()), (42, datetime.datetime(2026,12,8,20,43,tzinfo=UTC).timestamp()), (41, datetime.datetime(2026,12,8,18,15,tzinfo=UTC).timestamp()), (40, datetime.datetime(2026,12,8,14,47,tzinfo=UTC).timestamp())]
name = sys.argv[1]
mode = sys.argv[2] if len(sys.argv) > 2 else "tous"
versions = set(int(v) for v in sys.argv[3].split(",")) if len(sys.argv) > 3 and sys.argv[3] != "-" else {40, 41, 42}
show = "--rows" in sys.argv
def version_of(t):
    for v, e in EDGES:
        if t >= e: return v
    return None
rows = []
for d in sorted(os.listdir(H)):
    if not d.isdigit(): continue
    mp = os.path.join(H, d, "meta.json")
    if not os.path.exists(mp): continue
    meta = json.load(open(mp))
    v = version_of(meta.get("date", 0))
    if v not in versions: continue
    fight = json.load(open(os.path.join(H, d, "fight.json")))
    leeks = fight["data"]["leeks"]
    me = [l for l in leeks if l["name"] == name]
    if not me: continue
    me = me[0]
    team = me["team"]
    enemies = [l for l in leeks if l["team"] != team and not l.get("summon")]
    isteam = len([l for l in leeks if l["team"] == team and not l.get("summon")]) > 1
    if mode == "équipe" and not isteam: continue
    if mode == "seul" and isteam: continue
    logs = json.load(open(os.path.join(H, d, "logs.json")))
    for farmer, actions in logs.items():
        idx = None
        for k in actions:
            for e in actions[k]:
                if isinstance(e[2], str) and e[2].startswith(f"Profil {name}"):
                    idx = e[0]; break
            if idx is not None: break
        if idx is None: continue
        cur = None
        for k in sorted(actions, key=int):
            for e in actions[k]:
                if e[0] != idx or not isinstance(e[2], str): continue
                s = e[2]
                if "TURN START" in s:
                    cur = {"fight": d, "v": v, "team": isteam, "enemies": len(enemies), "turn": None, "cuts": [], "act": int(k)}
                    rows.append(cur)
                    continue
                if cur is None: continue
                m = re.match(r"\[Observe\] ops: memory (\d+), reachable (\d+), threat (\d+)", s)
                if m: cur["memory"], cur["reach"], cur["threat"] = map(int, m.groups())
                m = re.match(r"\[Guard\] search at (\d+) ops", s)
                if m: cur["search"] = int(m.group(1))
                m = re.match(r"\[Book\] ops: prepare (\d+), beam (\d+).*?levels 1:(\d+)n/(\d+)(!?) \(cand (\d+), retreat (\d+), support (\d+)(?:, summon (\d+))?, rest (\d+)", s)
                if m:
                    g = m.groups()
                    cur["prepare"] = int(g[0]); cur["beam"] = int(g[1]); cur["l1n"] = int(g[2]); cur["l1"] = int(g[3]); cur["l1cut"] = g[4] == "!"
                    cur["cand"] = int(g[5]); cur["rest"] = int(g[9])
                    lv = re.findall(r" (\d):(\d+)n/(\d+)(!?)", s)
                    cur["levels"] = [(int(a), int(b), int(c), x == "!") for a, b, c, x in lv]
                m = re.search(r"\[Book\] profile weights.*: depth (\d+), (\d+) plans", s)
                if m: cur["depth"] = int(m.group(1)); cur["plans"] = int(m.group(2))
                m = re.match(r"\[Book\] planning ops: (\d+), plan (.*)", s)
                if m: cur["planning"] = int(m.group(1)); cur["plan"] = m.group(2)
                m = re.match(r"Operations: (\d+)/(\d+)", s)
                if m: cur["ops"] = int(m.group(1)); cur["max"] = int(m.group(2))
                if s.startswith("COUPURE"):
                    m = re.match(r"COUPURE \[([^\]]+)\]", s); cur["cuts"].append(m.group(1))
                m = re.match(r"\[History\] T(\d+) TP (\d+)/(\d+) MP (\d+)/(\d+)", s)
                if m: cur["turn"] = int(m.group(1)); cur["tp"] = int(m.group(2)); cur["tpmax"] = int(m.group(3)); cur["mp"] = int(m.group(4))
                if s.startswith("SEARCH CUT"):
                    cur.setdefault("scuts", []).append(s[:160])
                m = re.match(r"\[Threat\] (\d+)/(\d+) cells.*?(\d+) armed enemies, (\d+) pairs, (\d+) LoS", s)
                if m: cur["cells"] = int(m.group(2)); cur["armed"] = int(m.group(3)); cur["pairs"] = int(m.group(4)); cur["los"] = int(m.group(5))
        break
rows = [r for r in rows if "ops" in r or "planning" in r]
def med(xs):
    xs = sorted(xs); return xs[len(xs)//2] if xs else None
def summ(rs, label):
    n = len(rs)
    if n == 0: return
    l1cut = sum(1 for r in rs if r.get("l1cut"))
    d1 = sum(1 for r in rs if r.get("depth", 0) <= 1)
    none = sum(1 for r in rs if r.get("plan") == "none")
    print(f"{label}: tours {n}, niveau 1 coupé {l1cut}, profondeur ≤1 {d1} ({100*d1/n:.0f} %), plan none {none}, "
          f"ops méd {med([r.get('ops',0) for r in rs])}, threat méd {med([r.get('threat',0) for r in rs])}, search méd {med([r.get('search',0) for r in rs])}, "
          f"prepare méd {med([r.get('prepare',0) for r in rs])}, l1 méd {med([r.get('l1',0) for r in rs])}, COUPURE {sum(len(r['cuts']) for r in rs)}")
for v in sorted(versions):
    summ([r for r in rows if r["v"] == v], f"v{v}")
summ(rows, "tous")
if show:
    for r in rows:
        print(r["fight"], f"v{r['v']}", f"T{r['turn']}", "E", r["enemies"], "thr", r.get("threat"), "mem", r.get("memory"), "reach", r.get("reach"), "srch", r.get("search"),
              "prep", r.get("prepare"), "l1", r.get("l1"), "!" if r.get("l1cut") else "", "cand", r.get("cand"), "rest", r.get("rest"), "d", r.get("depth"), r.get("plan"), "ops", r.get("ops"), "/", r.get("max"), "TP", r.get("tp"), "/", r.get("tpmax"), ",".join(r["cuts"]))
