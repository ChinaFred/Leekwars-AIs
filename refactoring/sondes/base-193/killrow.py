#!/usr/bin/env python3
"""Fiche 193 : réécrit la ligne `kill` du tableau des poids de docs/strategies.md (≤ 400 caractères). python3 killrow.py <strategies.md> [--write]"""
import sys

p = sys.argv[1]
lines = open(p).read().split("\n")
index = next(i for i, line in enumerate(lines) if line.startswith("| `kill` |"))
row = ("| `kill` | prime : part de la base des tués (`killBaseOf`, 193) ; poireau non dernier : 434 + 0,19 × sa part du danger de nos cases "
	"au tour réel (ce qu'il n'ôtera ni ne donnera plus après 3 tours, 191-192) ; invocation, dernier : PV ôtés hors regagnés. Plus (185, "
	"`spared`) par poireau allié : `allyHeal` × min(PV, 0,123 × part du mort sur sa case) à 3 tours, sans bulbe | normal 0,5 | faible 0,2 |")
print(len(lines[index]), "->", len(row))
print(lines[index])
print(row)
if "--write" in sys.argv:
	assert len(row) <= 400
	lines[index] = row
	open(p, "w").write("\n".join(lines))
