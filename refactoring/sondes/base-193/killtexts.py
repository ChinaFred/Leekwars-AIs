#!/usr/bin/env python3
"""Fiche 193 : réécrit les commentaires et les textes @simple du groupe KILL de WeightLevels.ts (valeurs inchangées). python3 killtexts.py <WeightLevels.ts>"""
import re, sys

p = sys.argv[1]
s = open(p).read()
start = s.index("/**\n * Mise à mort (`kill`)")
end = s.index("} as const", s.index("export const KILL = {"))
new = '''/**
 * Mise à mort (`kill`) : prime en part de la base des cibles que le tour tue, ajoutée au poids `ATTACK` (`BeamKill.killBaseOf`, fiche 193).
 * Poireau ennemi qui n'est pas le dernier : ce que sa mort épargne à mon équipe (PV qu'il n'ôtera plus) et retire à son camp (soins,
 * boucliers, boosts qu'il ne donnera plus) après les 3 tours simulés, mesuré 434 + 0,19 × sa part du danger de nos cases (fiches 191 et 192 ;
 * poireau tué médian : 534). Invocation et dernier poireau : les PV qu'ôte le tour qui tue (v40). Le niveau est le prix d'un point de base.
 * @simple À quel point il compte ce qu'un ennemi tué ne fera plus : coups sur nous, soins aux siens.
 */
export const KILL = {
	/** Pas de prime : une mort ne vaut que ce qu'en voient les 3 tours simulés (danger ôté, alliés épargnés), un coup qui tue que ses dégâts.
	 * @simple Ne compte pas ce qu'un ennemi tué aurait fait après les 3 prochains tours. */
	nul: 0,
	/** Un point de base vaut 0,2 point : poireau tué médian 107 (v40 : 48) ; invocation, dernier poireau : 1,2 fois les dégâts du coup.
	 * @simple Compte un peu ce qu'un poireau tué ne fera plus ensuite (coups, soins, boucliers). */
	faible: 0.2,
	/** Un point de base vaut 0,5 point : poireau tué médian 267 (v40 : 120) ; invocation, dernier poireau : 1,5 fois les dégâts du coup.
	 * @simple Compte à moitié ce qu'un poireau tué ne fera plus ensuite (coups, soins, boucliers). */
	normal: 0.5,
	/** Un point de base vaut un point de dégât à `ATTACK.principal` : poireau tué médian 534 (v40 : 240) ; invocation, dernier poireau : 2 fois
	 * les dégâts du coup.
	 * @simple Compte en entier ce qu'un poireau tué ne fera plus ensuite (coups, soins, boucliers). */
	fort: 1,
	/** Un point de base vaut 2 points : poireau tué médian 1 068 (v40 : 480) ; invocation, dernier poireau : 3 fois les dégâts du coup.
	 * @simple Compte double ce qu'un poireau tué ne fera plus ensuite : achever passe avant tout. */
	prioritaire: 2
'''
s = s[:start] + new + s[end:]
assert "// file version: 13\n" in s
s = s.replace("// file version: 13\n", "// file version: 14\n", 1)
open(p, "w").write(s)
for m in re.finditer(r"@simple (.+?)(?: \*/)?$", new, re.M):
	print(len(m.group(1)), m.group(1))
