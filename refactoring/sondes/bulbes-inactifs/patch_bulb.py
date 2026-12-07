"""Instrumente BulbTurn.ts et Logger.ts d'une copie des sources (hors dépôt) : variantes du livre du bulbe sur l'état réel du tour."""
import sys, re
root = sys.argv[1]
p = f"{root}/src/Team/BulbTurn.ts"; s = open(p).read()
s = s.replace('import { planWithBook } from "../Classes/Plannification/BookPlanner.js"',
  'import { planWithBook } from "../Classes/Plannification/BookPlanner.js"\nimport { objectiveOf, DAMAGE_TAKEN_FRACTION } from "../Classes/Plannification/BookObjective.js"')
anchor = "\t\t\tif (plan !== null) executeTacticalPlan(me, plan)"
assert anchor in s
probe = '''			const P = (globalThis as any).__bulbProbe
			if (P !== undefined) {
				console.log(`@@BASE order ${order === undefined ? "none" : order.kind + " #" + order.target} others ${others.map((o) => o.id).join(",")}`)
				for (const v of P.variants) {
					let vorder: any = v.noOrder ? undefined : order
					if (v.orderTouch) { const t = P.touchTarget(me.id, Fight.turn); if (t !== null && t !== undefined) vorder = { kind: "attack", target: t, chip: null, factor: profile.orderFactor } }
					const vcounted = new Set(counted)
					if (vorder !== undefined && vorder.kind === "attack") vcounted.add(vorder.target)
					const vctx = vcounted.size === 0 ? context : { ...context, hitMe: (id: number) => vcounted.has(id) || teamTargetRule(id) }
					const w = { ...profile.weights, ...(v.weights ?? {}) }
					const objective = objectiveOf(w as any, undefined, v.fraction ?? DAMAGE_TAKEN_FRACTION, vorder === undefined ? undefined : { kind: vorder.kind, factor: vorder.factor })
					console.log(`@@VAR ${v.name} begin`)
					const run = () => planWithBook(me, vctx, profile, { ...enemyModelOptions(), allies, collateral: !v.noCollateral, objective, ...(vorder === undefined ? {} : { order: vorder }) })
					try { v.noExit ? run() : withChiefExit(exit, run) } catch (e) { console.log(`@@VAR ${v.name} error ${String(e)}`) }
					console.log(`@@VAR ${v.name} end`)
				}
			}
'''
s = s.replace(anchor, probe + anchor)
open(p, "w").write(s)
p = f"{root}/src/Toolbox/Logger.ts"; s = open(p).read()
m = re.search(r"export function setBulbTurnLogging\(enabled: boolean\): void \{\n", s)
assert m
s = s[:m.end()] + "\tif ((globalThis as any).__bulbProbe !== undefined) enabled = false\n" + s[m.end():]
open(p, "w").write(s)
print("ok", root)
