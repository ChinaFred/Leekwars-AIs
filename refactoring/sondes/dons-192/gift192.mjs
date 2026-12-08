// Fiche 192 : ce que chaque entité DONNE à son camp, action par action, par rejeu de l'état du banc (`replay-state.mjs`), mêmes index
// d'action que la mesure de la 185 et que `lives191.mjs`. Trois sortes de don, toutes en PV que l'équipe adverse doit ôter de nouveau :
//  - soin : action 103 (soin) ou 104 (vitalité) ; lanceur = l'entité qui joue, sauf au début de tour de la cible (avant toute action
//    propre) : soin périodique, réparti au prorata sur les lanceurs des effets de soin (types 2 et 57) posés sur la cible ;
//  - bouclier : à chaque coup direct (101 `EffectDamage`, 109 `EffectLifeDamage`, moteur : `d -= d × relatif/100 + absolu`), ce que les
//    boucliers posés par chaque lanceur ont retenu : dégâts sans SES boucliers − dégâts reçus, bornés aux PV de la cible. Les dégâts avant
//    bouclier D se lisent en inversant le coup ((v + absolu) / (1 − relatif/100)) ; coup entièrement retenu (v = 0) : D estimé par la
//    médiane des D du même tireur avec le même item dans le combat (sinon le plafond absolu / (1 − relatif/100), drapeau `bound`) ;
//  - boost : surcroît des dégâts d'un coup direct dû à la force (3, 38) et à la puissance (52) posées sur le tireur par un AUTRE lanceur
//    (moteur : `× (1 + max(0, force)/100) × (1 + puissance/100)`), mêmes boucliers de la cible.
// Une ligne JSON par combat : { fight, T: [[index, entité]], H: [[index, lanceur, cible, PV, 103|104]], A: [[index, lanceur, cible, tireur,
// PV, estimé]], B: [[index, lanceur, tireur, cible, PV]], stats }.
// node gift192.mjs <dépôt> <items.json> <liste combats.txt : "id dossier" par ligne> <sortie.jsonl>
import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"

const [repo, items, list, out] = process.argv.slice(2)
const bench = join(repo, "scripts", "bench")
const { tablesFrom } = await import(pathToFileURL(join(bench, "items.mjs")).href)
const { createReplay, applyAction, totalOf } = await import(pathToFileURL(join(bench, "replay-state.mjs")).href)
const tables = tablesFrom(JSON.parse(readFileSync(items, "utf8")))
const OWN = new Set([4, 6, 7, 8, 10, 12, 13, 16, 201, 203, 205, 1002])
const ABS = new Set([6, 29, 37]), REL = new Set([5, 54]), HEAL = new Set([2, 57])
const STR = new Set([3, 38]), POW = 52
const lines = []
let failed = 0
const total = { heal: 0, vita: 0, tick: 0, abs: 0, absEst: 0, absBound: 0, boost: 0, zero: 0 }
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)] }

for (const line of readFileSync(list, "utf8").split("\n")) {
	if (!line.trim()) continue
	const [id, dir] = line.trim().split(" ")
	try {
		const raw = JSON.parse(readFileSync(join(dir, id, "fight.json"), "utf8"))
		const replay = createReplay(raw, tables)
		const S = replay.state
		const T = [], H = [], A = [], B = [], Z = []
		const dOf = new Map()   // tireur:item -> [D]
		let own = false
		let item = null
		const actions = replay.actions
		for (let i = 0; i < actions.length; i++) {
			const a = actions[i]
			const k = a[0]
			if (k === 7) { T.push([i, a[1]]); own = false; item = null }
			else if (k === 12) item = `c${a[1]}`
			else if (k === 16) item = `w${S.entities.get(S.current)?.weapon}`
			if (k === 103 || k === 104) {
				const target = a[1], value = a[2]
				if (value > 0) {
					if (k === 103 && !own && S.current === target) {
						const heals = [...S.effects.values()].filter((e) => e.target === target && HEAL.has(e.type) && e.value > 0)
						const sum = heals.reduce((s, e) => s + e.value, 0)
						if (sum > 0) for (const e of heals) H.push([i, e.caster, target, value * e.value / sum, 103])
						else H.push([i, -1, target, value, 103])
						total.tick += value
					} else H.push([i, S.current, target, value, k])
					total[k === 103 ? "heal" : "vita"] += value
				}
			}
			if ((k === 101 || k === 109) && S.current !== null) {
				const attacker = S.current
				const target = S.entities.get(a[1])
				const v = a[2]
				if (target !== undefined && target.life > 0) {
					const life = target.life
					let aTot = 0, rTot = 0
					const by = new Map()   // lanceur -> [absolu, relatif]
					for (const e of S.effects.values()) {
						if (e.target !== target.id) continue
						if (ABS.has(e.type)) { aTot += e.value; const c = by.get(e.caster) ?? [0, 0]; c[0] += e.value; by.set(e.caster, c) }
						else if (REL.has(e.type)) { rTot += e.value; const c = by.get(e.caster) ?? [0, 0]; c[1] += e.value; by.set(e.caster, c) }
						else if (e.type === 27) aTot -= e.value
						else if (e.type === 26) rTot -= e.value
					}
					const known = v > 0 && v < life && rTot < 100
					const D = known ? (v + aTot) / (1 - rTot / 100) : null
					if (known) {
						const key = `${attacker}:${item}`
						const list = dOf.get(key) ?? []
						list.push(D); dOf.set(key, list)
					}
					// Boucliers : la part de chaque lanceur (calculée après la boucle si D est inconnu).
					if (by.size > 0) {
						if (D !== null) {
							for (const [c, [ac, rc]] of by) {
								const without = Math.min(life, Math.max(0, D * (1 - (rTot - rc) / 100) - (aTot - ac)))
								if (without - v > 0) A.push([i, c, target.id, attacker, without - v, 0])
							}
						} else if (v === 0) {
							Z.push([i, attacker, item, target.id, life, aTot, rTot, [...by]])
							total.zero++
						}
					}
					// Boost : force et puissance posées sur le tireur par un autre lanceur.
					const shooter = S.entities.get(attacker)
					if (shooter !== undefined && D !== null) {
						const s = totalOf(S, shooter, "strength")
						let P = 0
						const gifts = new Map()
						for (const e of S.effects.values()) {
							if (e.target !== attacker) continue
							if (e.type === POW) P += e.value
							if (e.caster === attacker) continue
							if (k === 101 && STR.has(e.type)) { const g = gifts.get(e.caster) ?? [0, 0]; g[0] += e.value; gifts.set(e.caster, g) }
							else if (e.type === POW) { const g = gifts.get(e.caster) ?? [0, 0]; g[1] += e.value; gifts.set(e.caster, g) }
						}
						for (const [c, [bs, bp]] of gifts) {
							const f = (k === 101 ? (1 + Math.max(0, s - bs) / 100) / (1 + Math.max(0, s) / 100) : 1) * (1 + (P - bp) / 100) / (1 + P / 100)
							const v0 = Math.min(life, Math.max(0, D * f * (1 - rTot / 100) - aTot))
							if (v - v0 > 0) { B.push([i, c, attacker, target.id, v - v0]); total.boost += v - v0 }
						}
					}
				}
			}
			applyAction(S, a, tables)
			if (OWN.has(k) && k !== 7) own = true
		}
		// Coups entièrement retenus : D estimé.
		for (const [i, attacker, it, target, life, aTot, rTot, by] of Z) {
			const ds = dOf.get(`${attacker}:${it}`)
			const bound = ds === undefined || ds.length === 0
			const D = bound ? (rTot < 100 ? aTot / (1 - rTot / 100) : aTot) : Math.min(median(ds), rTot < 100 ? aTot / (1 - rTot / 100) : Infinity)
			for (const [c, [ac, rc]] of by) {
				const without = Math.min(life, Math.max(0, D * (1 - (rTot - rc) / 100) - (aTot - ac)))
				if (without > 0) { A.push([i, c, target, attacker, without, bound ? 2 : 1]); total[bound ? "absBound" : "absEst"] += without }
			}
		}
		for (const x of A) if (x[5] === 0) total.abs += x[4]
		A.sort((x, y) => x[0] - y[0])
		lines.push(JSON.stringify({ fight: id, T, H, A, B, zero: Z.length }))
	} catch (error) {
		failed++
		process.stderr.write(`${id} : ${String(error?.stack ?? error).slice(0, 300)}\n`)
	}
}
writeFileSync(out, lines.join("\n") + "\n")
process.stderr.write(`${lines.length} combats, ${failed} échecs ; ${JSON.stringify(total)}\n`)
