"""Sorties du livre vers le repli : fréquence par cause et ce que le repli a joué à la place. Lit tours.json (tours.py)."""
import collections, json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
T = json.load(open(os.path.join(HERE, "tours.json")))
HIST = re.compile(r"^\[History\] T(\d+) TP (-?\d+)/(-?\d+) MP (-?\d+)/(-?\d+) dealt (-?\d+) taken (-?\d+) passive (\d+) \|(.*)$", re.S)
PLAN = re.compile(r"^\[Book\] planning ops: (\d+), plan (.*)$")
BEAM = re.compile(r"^\[Book\] beam (-?[\d.]+): (.*)$", re.S)
STEP = re.compile(r"\[(\d+)>(\d+) ([^\]]*?) ?dmg (-?[\d.]+) heal (-?[\d.]+) danger (-?[\d.]+) s (-?[\d.]+)([^\]]*)\]")
RECENT = sys.argv[1:] or None


def steps_of(text):
    out = []
    for m in STEP.finditer(text):
        out.append({"from": int(m.group(1)), "to": int(m.group(2)), "what": m.group(3).strip(), "dmg": float(m.group(4)), "heal": float(m.group(5)),
                    "danger": float(m.group(6)), "s": float(m.group(7))})
    return out


def analyse(turn):
    r = {"book": False, "plan": None, "nothing": False, "beams": [], "hist": None, "cut": [], "why_none": [], "reserve": [], "fallback": None, "turnno": None}
    for t in turn["lines"]:
        if t.startswith("[Book] profile"):
            r["book"] = True
        m = PLAN.match(t)
        if m:
            r["plan"] = m.group(2)
        if t.startswith("[Book] best sequence does nothing"):
            r["nothing"] = True
        m = BEAM.match(t)
        if m:
            r["beams"].append((float(m.group(1)), steps_of(m.group(2)), t))
        m = HIST.match(t)
        if m:
            r["hist"] = {"turn": int(m.group(1)), "tpu": int(m.group(2)), "tpa": int(m.group(3)), "mpu": int(m.group(4)), "mpa": int(m.group(5)),
                         "dealt": int(m.group(6)), "taken": int(m.group(7)), "passive": int(m.group(8)), "acts": m.group(9).strip()}
        if t.startswith("SEARCH CUT") or "cut:" in t and t.startswith("[Book] profile"):
            r["cut"].append(t[:160])
        if t.startswith("[Plannification] SkipShootOrChip"):
            mm = re.search(r"fallback: (.*?); legacy", t)
            r["fallback"] = mm.group(1) if mm else t[:120]
        if t.startswith("[Reserve]"):
            r["reserve"].append(t[:200])
        if t.startswith("[Book]") and ("unavailable" in t or "truncated" in t or "no living" in t or "too many" in t):
            r["why_none"].append(t[:160])
    return r


def acted(acts):
    """Classe les actions de la ligne History : tir, boost/puce de soutien, marche."""
    kinds = set()
    for a in [x.strip() for x in acts.split(";") if x.strip()]:
        name = a.split(":")[0]
        if name == "move":
            kinds.add("marche")
        elif name in ("equip", "say"):
            kinds.add("arme/parole")
        else:
            parts = a.split(":")
            # name:count:damage  -> dégâts chiffrés = tir ; « - » ou 0 = puce sans dégât
            dmg = parts[2] if len(parts) > 2 else "-"
            kinds.add("tir" if dmg not in ("-", "") and name not in ("move",) else "puce sans dégât")
    return kinds


rows = [(t, analyse(t)) for t in T if t["kind"] == "leek"]
if RECENT:
    rows = [(t, r) for t, r in rows if t["version"] in RECENT]
book = [(t, r) for t, r in rows if r["book"] or r["plan"] is not None]
print("tours de poireau :", len(rows), "| avec livre :", len(book), "| versions :", RECENT or "toutes")
plans = collections.Counter(r["plan"] for t, r in book)
print("plan du livre (ligne planning ops) :", dict(plans))
none = [(t, r) for t, r in book if r["plan"] == "none"]
noth = [(t, r) for t, r in none if r["nothing"]]
print("plan none :", len(none), "dont « does nothing » :", len(noth), "| autres :", len(none) - len(noth))
for t, r in none:
    if not r["nothing"]:
        print("   autre cause", t["fid"], "T", r["hist"]["turn"] if r["hist"] else "?", [l[:140] for l in t["lines"] if l.startswith("[Book]") or l.startswith("SEARCH CUT") or "ERROR" in l][:4])

# Cause de « does nothing » d'après le meilleur enchaînement (première ligne beam)
causes = collections.Counter()
detail = collections.defaultdict(list)
for t, r in noth:
    if not r["beams"]:
        causes["sans ligne beam"] += 1
        detail["sans ligne beam"].append((t, r))
        continue
    score, steps, raw = r["beams"][0]
    first = steps[0] if steps else None
    later = steps[1:]
    if first is None:
        c = "illisible"
    elif "ally " in first["what"]:
        c = "A. soutien d'allié sur place jeté"
    elif any(s["dmg"] > 0 for s in later):
        c = "B. attendre puis tirer (dégâts aux tours simulés)"
    elif any(s["heal"] > 0 or "support" in s["what"] or "boost" in s["what"] or "summon" in s["what"] for s in later):
        c = "C. attendre puis soin/bouclier/boost/invocation"
    elif any(s["to"] != first["to"] for s in later):
        c = "D. attendre puis marcher (progrès aux tours simulés)"
    elif score < -1e-9:
        c = "F. meilleur score négatif (rester = moindre mal)"
    else:
        c = "E. meilleur enchaînement entièrement vide (score 0, profondeur %s)" % ("1" if len(steps) == 1 else "2-3")
    causes[c] += 1
    detail[c].append((t, r))
print("\nCauses de « does nothing » :")
for c, n in sorted(causes.items()):
    print(f"  {n:4d}  {c}")

print("\nCe que le repli a joué, par cause :")
for c in sorted(detail):
    k = collections.Counter()
    tp = tpa = dealt = taken = 0
    for t, r in detail[c]:
        h = r["hist"]
        if h is None:
            k["(pas de ligne History)"] += 1
            continue
        kinds = acted(h["acts"]) - {"arme/parole"}
        k["+".join(sorted(kinds)) or "rien"] += 1
        tp += h["tpu"]; tpa += h["tpa"]; dealt += h["dealt"]; taken += h["taken"]
    print(f"  {c} : {dict(k)} | PT {tp}/{tpa} | dégâts infligés {dealt} | subis {taken}")

json.dump([{"fid": t["fid"], "idx": t["idx"], "version": t["version"], "turn": (r["hist"] or {}).get("turn"), "cause": c, "hist": r["hist"],
            "beam0": r["beams"][0][2] if r["beams"] else None, "fallback": r["fallback"], "reserve": r["reserve"][:6]}
           for c in detail for t, r in detail[c]], open(os.path.join(HERE, "nothing.json"), "w"))
