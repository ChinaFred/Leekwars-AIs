"""Variantes de la marche du bulbe (copie hors dépôt) : poids, fraction, collatéral, sortie du chef, ordre, profondeur, zones de soutien."""
import sys, re
root = sys.argv[1]
p = f"{root}/src/Team/BulbTurn.ts"; s = open(p).read()
s = s.replace('import { planWithBook } from "../Classes/Plannification/BookPlanner.js"',
  'import { planWithBook } from "../Classes/Plannification/BookPlanner.js"\nimport { objectiveOf, DAMAGE_TAKEN_FRACTION } from "../Classes/Plannification/BookObjective.js"\nimport { LeekProfile as ProbeProfile } from "../Classes/LeekProfile.js"')
anchor = "\t\t\tif (plan !== null) executeTacticalPlan(me, plan)"
assert anchor in s
probe = '''			const P = (globalThis as any).__bulbProbe
			if (P !== undefined) {
				console.log(`@@BASE order ${order === undefined ? "none" : order.kind + " #" + order.target} others ${others.map((o) => o.id).join(",")} exit ${exit === null ? "none" : exit.best.cell.id}`)
				for (const v of P.variants) {
					console.log(`@@VAR ${v.name} begin`)
					const t0 = Date.now()
					try {
						const pv = new ProbeProfile({ ...profile.weights, ...(v.weights ?? {}) } as any)
						pv.orderFactor = profile.orderFactor
						const vorder = v.noOrder ? undefined : (v.weights === undefined ? order : followerOrder(me, designated, allies, pv, dangerOf, others))
						const vcounted = new Set(others.map((enemy) => enemy.id))
						if (vorder !== undefined && vorder.kind === "attack") vcounted.add(vorder.target)
						const vctx = vcounted.size === 0 ? context : { ...context, hitMe: (id: number) => vcounted.has(id) || teamTargetRule(id) }
						const objective = objectiveOf(pv.weights, undefined, v.fraction ?? DAMAGE_TAKEN_FRACTION, vorder === undefined ? undefined : { kind: vorder.kind, factor: vorder.factor })
						;(globalThis as any).__noNeedy = v.noNeedy === true
						const run = () => planWithBook(me, vctx, pv, { ...enemyModelOptions(), allies, collateral: v.noCollateral !== true, objective, ...(v.depth === undefined ? {} : { depth: v.depth }), ...(vorder === undefined ? {} : { order: vorder }) })
						v.noExit ? withChiefExit(null, run) : withChiefExit(exit, run)
					} catch (e) { console.log(`@@VAR ${v.name} error ${String(e)}`) }
					;(globalThis as any).__noNeedy = false
					console.log(`@@VAR ${v.name} end ${Date.now() - t0}`)
				}
			}
'''
s = s.replace(anchor, probe + anchor)
open(p, "w").write(s)
p = f"{root}/src/Classes/Plannification/BookPlanner.ts"; s = open(p).read()
a = "const needy = needyAids(me, catalog, aidTargets, profile.weights)"
assert a in s
s = s.replace(a, "const needy = (globalThis as any).__noNeedy === true ? [] : needyAids(me, catalog, aidTargets, profile.weights)")
open(p, "w").write(s)
p = f"{root}/src/Toolbox/Logger.ts"; s = open(p).read()
m = re.search(r"export function setBulbTurnLogging\(enabled: boolean\): void \{\n", s)
assert m
s = s[:m.end()] + "\tif ((globalThis as any).__bulbProbe !== undefined) enabled = false\n" + s[m.end():]
open(p, "w").write(s)
print("ok", root)
