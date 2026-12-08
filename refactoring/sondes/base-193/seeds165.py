#!/usr/bin/env python3
"""Fiche 193 : empreinte par graine du test fiche 165 (tests/support-subsets-cost.test.mjs) sur deux dist, et comparaison.
python3 seeds165.py <test.mjs> <dist base> <dist nouveau> : écrit deux copies du test dans scratchpad, les lance, compare graine par graine."""
import json, os, re, subprocess, sys

test, base, new = sys.argv[1:4]
here = os.path.dirname(os.path.abspath(__file__))
src = open(test).read()
cut = src.index('test("fiche 165:')
dump = """
const out = {}
for (let seed = 1; seed <= 80; seed++) { const p = printOf(seed); out[seed] = p }
process.stdout.write(JSON.stringify(out))
"""
runs = {}
for label, dist in (("base", base), ("new", new)):
	text = src[:cut].replace('"../dist/', '"' + os.path.abspath(dist) + '/')
	text = re.sub(r'^import test from "node:test"\n', '', text, flags=re.M) + dump
	path = os.path.join(here, f"seeds165-{label}.mjs")
	open(path, "w").write(text)
	res = subprocess.run(["node", path], capture_output=True, text=True, check=True)
	runs[label] = json.loads(res.stdout)

changed = []
for seed in map(str, range(1, 81)):
	a, b = runs["base"][seed], runs["new"][seed]
	if a["text"] == b["text"]:
		continue
	la, lb = a["text"].split("\n"), b["text"].split("\n")
	what = []
	if la[0] != lb[0]: what.append(f"{la[0]} -> {lb[0]}")
	if la[1] != lb[1]:
		ka, kb = la[1].split("=")[0], lb[1].split("=")[0]
		sa, sb = la[1].split("=")[1].split(":")[0], lb[1].split("=")[1].split(":")[0]
		what.append(("best key changed " if ka != kb else "best same key ") + f"{sa} -> {sb}")
	beamA = [l.split("=")[0] for l in la[2:-2]]; beamB = [l.split("=")[0] for l in lb[2:-2]]
	if beamA != beamB: what.append("beam keys")
	elif la[2:-2] != lb[2:-2]: what.append("beam scores/steps")
	if la[-2] != lb[-2]: what.append("candidates")
	if la[-1] != lb[-1]: what.append("groups")
	if a["counts"] != b["counts"]: what.append(f"counts {a['counts']} -> {b['counts']}")
	changed.append((seed, what, b["work"] - a["work"]))
for seed, what, dw in changed:
	print(seed, f"work {dw:+d}", "; ".join(what))
tot = lambda r: sum(r[s]["work"] for s in r)
print("changed", len(changed), "work", tot(runs["base"]), "->", tot(runs["new"]))
