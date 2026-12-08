"""Fiche 194 : run194g.mjs = f189/run189.mjs + événements o (ouverture : reste, coût d'un nœud du niveau précédent) et e (estimation de covers),
parents du niveau 1 compris. python3 -I mkrun194g.py <run189.mjs> <run194g.mjs>"""
import sys
src = open(sys.argv[1]).read()
old_pre = """	pre(k, complete, dearest, remaining, ops, node) {
		if (k < 1) return
		z189 = null"""
new_pre = """	open(k, remaining, nodeOps) { g189.push(["o", k, Math.round(remaining), Math.round(nodeOps)]) },
	est(k, estimate, remaining) { g189.push(["e", k, Math.round(estimate), Math.round(remaining)]) },
	pre(k, complete, dearest, remaining, ops, node) {
		z189 = null"""
assert old_pre in src
src = src.replace(old_pre, new_pre)
old_post = 'post(k, complete, cost, sink, next) { if (k >= 1) g189.push(["q", k, complete, Math.round(cost), sink, next, z189]) },'
assert old_post in src
src = src.replace(old_post, 'post(k, complete, cost, sink, next) { g189.push(["q", k, complete, Math.round(cost), sink, next, z189]) },')
src = src.replace('// Fiche 186 (hors dépôt)', '// Fiche 194 (hors dépôt, copie de f189/run189.mjs : ouverture o, estimation e, niveau 1 compris). Fiche 186', 1)
open(sys.argv[2], 'w').write(src)
print('ok')
