#!/usr/bin/env python3
"""Fiche 193 : ajoute la ligne de la version en tête de ChangeLog.md et fusionne deux lignes du 29 novembre (budget 200 lignes, 200 caractères).
python3 changelog193.py <ChangeLog.md> "<ligne>" [--write]"""
import sys

p, line = sys.argv[1], sys.argv[2]
text = open(p).read()
head = "## 2026-12\n\n"
assert text.count(head) == 1
text = text.replace(head, head + line + "\n", 1)
old = ("- 2026-11-29 — Invocation : `summon` reçoit l'IA du bulbe (`playBulbTurn`), sans quoi le moteur renvoie -1 (65 essais sur 65 avant) ; échec journalisé avec son code.\n"
	"- 2026-11-29 — Invocations : cible si elle m'a touché tant qu'un poireau ennemi vit (avant : 7 défaites sur 7), ou armée à portée d'une perte sans attribution (5 frappeurs sur 5, 3 faux sur 51).\n")
new = "- 2026-11-29 — Invocations : `summon` reçoit l'IA du bulbe (avant : -1, 65 essais sur 65) ; cible si elle m'a touché tant qu'un poireau ennemi vit, ou armée à portée d'une perte non attribuée.\n"
assert text.count(old) == 1
text = text.replace(old, new)
lines = text.rstrip("\n").split("\n")
print(len(lines), "lignes ;", len(line), "et", len(new.rstrip("\n")), "caractères")
assert len(line) <= 200 and len(new.rstrip("\n")) <= 200 and len(lines) <= 200
if "--write" in sys.argv:
	open(p, "w").write(text)
