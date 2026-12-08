#!/usr/bin/env python3
"""Fabrique une sonde du test de la fiche 165 : imprime, par graine, le texte d'empreinte, puis comptes, travail et hachage.
Usage : mkprobe165.py <test source> <sortie> ; la sonde lit DIST (racine dist absolue) dans l'environnement."""
import sys

src, out = sys.argv[1], sys.argv[2]
lines = open(src, encoding="utf-8").read().split("\n")
head = lines[:216]
body = "\n".join(head).replace('import("../dist/', 'import(process.env.DIST + "/')
body = body.replace('import test from "node:test"', '')
body += """
const hash = createHash("sha256")
let work = 0
const totals = { supported: 0, summoned: 0, aided: 0, killing: 0 }
for (let seed = 1; seed <= 80; seed++) {
	const { text, work: units, counts } = printOf(seed)
	hash.update(`${seed}\\n${text}\\n`)
	work += units
	for (const name of Object.keys(totals)) totals[name] += counts[name]
	process.stdout.write(`### seed ${seed} work ${units} counts ${JSON.stringify(counts)}\\n${text}\\n`)
}
process.stdout.write(`TOTALS ${JSON.stringify(totals)} WORK ${work} HASH ${hash.digest("hex").slice(0, 16)}\\n`)
"""
open(out, "w", encoding="utf-8").write(body)
