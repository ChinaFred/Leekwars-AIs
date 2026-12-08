#!/usr/bin/env python3
"""Fiche 193 : base de la prime dans docs/observation-et-faisceau.md (évaluation d'un candidat et score d'un tour), lignes ≤ 400 caractères.
python3 obsdoc.py <observation-et-faisceau.md> [--write]"""
import sys

p = sys.argv[1]
text = open(p).read()
reps = [
	("(`TurnOutcome.killed` : la part des cibles tuées, base de la prime de mise à mort)",
	 "(`TurnOutcome.killed` : base de la prime de mise à mort, `killBaseOf`, 193)"),
	("   `1 × dégâts + 0,5 × soin (le mien, vol de vie compris, et celui d'un allié) + protection d'un allié (allyGuard, en points, 146 ; sans les ennemis tués, 185) − 1 × perte attendue − 1 × dégâts sur moi − prix des PV de mes amis touchés par ma zone (allyLoss) + 0,5 × dégâts des cibles tuées + PV qu'elles n'ôteront plus à mes poireaux alliés (`spared`, 185, `BeamTeam.ts`)`, et `+ 1,25 × progrès`\n",
	 "   `1 × dégâts + 0,5 × soin (le mien, vol de vie compris, et celui d'un allié) + protection d'un allié (allyGuard, en points, 146 ; sans les ennemis tués, 185) − 1 × perte attendue − 1 × dégâts sur moi − prix des PV de mes amis touchés par ma zone (allyLoss)\n"
	 "   + 0,5 × base des cibles tuées (193 : poireau non dernier, 434 + 0,19 × sa part du danger de ma case et de celles de mes alliés au tour réel ; invocation, dernier : ses PV ôtés) + PV qu'elles n'ôteront plus à mes poireaux alliés (`spared`, 185, `BeamTeam.ts`)`, et `+ 1,25 × progrès`\n"),
]
for old, new in reps:
	assert text.count(old) == 1, old[:60]
	text = text.replace(old, new)
lines = text.split("\n")
print(len(lines), "lignes")
for i, line in enumerate(lines):
	if len(line) > 400 and not line.startswith("#"):
		print("trop longue", i + 1, len(line))
for i, line in enumerate(lines):
	if "killBaseOf" in line or "base des cibles tuées" in line:
		print(i + 1, len(line))
if "--write" in sys.argv:
	open(p, "w").write(text)
