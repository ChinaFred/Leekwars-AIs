// @version:5.8
// file version: 18
import { computeReachableCells } from "../Context/ReachableCells.js"
import { isLaser } from "../Context/LaserLine.js"
import { laserRefusal } from "../Context/LaserShot.js"
import { chipUsesOf, maxUsesOf } from "../Context/ShotPlan.js"
import { log, LOG_CONTEXT } from "../../Toolbox/Logger.js"
import { ExecutionBudget, EXECUTION_BUDGET_POLICY } from "./ExecutionBudget.js"
import { track } from "../Context/StagnationTracker.js"
import { aimRefusal } from "./BookAim.js"
import { aidRefusal, careAimOf, careRefusal } from "./BeamAimedCare.js"
import { summonResultName } from "../../Team/BulbSummoning.js"
import { nextBulbName } from "../../Team/BulbNames.js"
import { TacticalPlan, WeaponSegment, same, weaponSegmentsOf } from "./TacticalTypes.js"

function interrupted(reason: string): void {
	log(() => `[Tactical] execution: ${reason}`, LOG_CONTEXT.PLANNING)
}

function phase(me: Me, name: string, details: () => unknown): void {
	log(() => `[Tactical] phase before action ${JSON.stringify({
		phase: name, from: { x: me.cell.x, y: me.cell.y }, tp: me.tp, mp: me.mp, details: details()
	})}`, LOG_CONTEXT.PLANNING)
}

/**
 * Contrôles natifs répétés : un échec ne déclenche jamais une seconde séquence après dépense. `bulbAI` : IA d'un bulbe invoqué par le
 * plan (`playBulbTurn`, passée par `Brain/BookTurn.ts`) ; sans elle, l'invocation du plan est refusée et journalisée.
 */
export function executeTacticalPlan(me: Me, plan: TacticalPlan, bulbAI: (() => void) | null = null): void {
	try { execute(me, plan, bulbAI) }
	catch (error) {
		log(() => JSON.stringify({
			level: "ERROR", file: "TacticalPlanner.ts", function: "executeTacticalPlan",
			error: error instanceof Error ? { message: error.message, stack: error.stack } : String(error)
		}), LOG_CONTEXT.ERROR, { sink: "debug" })
		interrupted("API failure; no second sequence")
	}
}

function execute(me: Me, plan: TacticalPlan, bulbAI: (() => void) | null): void {
	const executionBudget = new ExecutionBudget()
	// Cases attendues des ennemis que mes actions déplacent (Inversion : sa cible sur ma case de lancer), par identifiant.
	const moved = new Map<number, Cell>()
	// Un ennemi mort pendant mes actions (PV 0, `Entity.dead` de la doc) n'a pas « bougé » : il ne périme ni le plan ni le recul final
	// (combat 55082504 tour 3 : bulbe tué, recul final annulé, 290 PV subis). Un ennemi que j'ai déplacé comme prévu non plus.
	const currentState = (): boolean => !plan.state || (plan.state.turn === Fight.turn &&
		plan.state.enemies.every(({ enemy, cell }) => enemy.life <= 0 || same(enemy.cell, moved.get(enemy.id) ?? cell)))
	const available = (): boolean => {
		if (executionBudget.available()) return true
		interrupted("global operations reserve; stop")
		return false
	}
	const segments = weaponSegmentsOf(plan)
	log(() => `[Tactical] plan before execution ${JSON.stringify({
		mode: "complete intent; native checks may cancel actions",
		order: [...(plan.mpBoost ? ["mp boost"] : []), ...(plan.leap ? ["leap"] : []), "approach", "boost", "protection", ...(plan.allySupports ? ["ally support"] : []),
			...(plan.swap ? ["swap"] : []), "equipment if needed", "offensive chips", "weapon shots", ...(plan.followUp ? ["follow-up"] : []), ...(plan.appoint ? ["appoint"] : []), "final move", ...(plan.summon ? ["summon"] : [])],
		target: { id: plan.target.id, position: { x: plan.target.cell.x, y: plan.target.cell.y } },
		origin: { x: me.cell.x, y: me.cell.y },
		shotCell: { x: plan.shotCell.x, y: plan.shotCell.y },
		destination: { x: plan.destination.x, y: plan.destination.y },
		tp: { available: me.tp, planned: plan.tpUsed, gainedFromBoost: plan.boost?.tpGain ?? 0,
			remainingIfExecuted: me.tp - plan.tpUsed + (plan.boost?.tpGain ?? 0) },
		mp: { available: me.mp, before: plan.beforeMp, after: plan.afterMp },
		weapon: plan.weapon === null ? null : { name: plan.weapon.name, cost: plan.weapon.cost,
			equipTp: me.weapon === plan.weapon ? 0 : 1, shots: plan.weaponShots },
		weaponSegments: segments.map((segment, i) => ({ name: segment.weapon.name, cost: segment.weapon.cost,
			equipTp: (i === 0 ? me.weapon : segments[i - 1]!.weapon) === segment.weapon ? 0 : 1, shots: segment.shots,
			...(segment.cell === undefined ? {} : { aim: { x: segment.cell.x, y: segment.cell.y } }) })),
		chips: plan.chips.map((chip, i) => {
			const aim = plan.chipAims?.[i] ?? null
			return aim === null ? { name: chip.name, cost: chip.cost } : { name: chip.name, cost: chip.cost, aim: { x: aim.x, y: aim.y } }
		}),
		mpBoost: plan.mpBoost === undefined ? null : { name: plan.mpBoost.chip.name, cost: plan.mpBoost.chip.cost, gain: plan.mpBoost.gain },
		...(plan.leap ? { leap: { name: plan.leap.chip.name, cost: plan.leap.chip.cost, from: { x: plan.leap.from.x, y: plan.leap.from.y }, to: { x: plan.leap.to.x, y: plan.leap.to.y } } } : {}),
		...(plan.swap ? { swap: { name: plan.swap.chip.name, cost: plan.swap.chip.cost, from: { x: plan.swap.from.x, y: plan.swap.from.y }, to: { x: plan.swap.to.x, y: plan.swap.to.y } } } : {}),
		...(plan.summon ? { summon: { name: plan.summon.chip.name, cost: plan.summon.chip.cost, cell: { x: plan.summon.cell.x, y: plan.summon.cell.y } } } : {}),
		boost: (plan.boost?.chips ?? []).map((chip) => ({ name: chip.name, cost: chip.cost })),
		protection: plan.protection.map((chip, i) => {
			const cell = plan.protectionCells?.[i] ?? null
			return cell === null ? { name: chip.name, cost: chip.cost } : { name: chip.name, cost: chip.cost, cell: { x: cell.x, y: cell.y } }
		}),
		...(plan.followUp ? { followUp: {
			target: { id: plan.followUp.target.id, position: { x: plan.followUp.target.cell.x, y: plan.followUp.target.cell.y } },
			chips: plan.followUp.chips.map((chip, i) => {
				const aim = plan.followUp!.chipAims?.[i] ?? null
				return aim === null ? { name: chip.name, cost: chip.cost } : { name: chip.name, cost: chip.cost, aim: { x: aim.x, y: aim.y } }
			}),
			weaponSegments: plan.followUp.weaponSegments.map((segment) => ({ name: segment.weapon.name, cost: segment.weapon.cost, shots: segment.shots,
				...(segment.cell === undefined ? {} : { aim: { x: segment.cell.x, y: segment.cell.y } }) })),
			usefulDamage: plan.followUp.usefulDamage
		} } : {}),
		...(plan.allySupports ? { allySupports: plan.allySupports.map((aid) => ({ name: aid.chip.name, cost: aid.chip.cost, ally: aid.ally.id })) } : {}),
		attackLegality: plan.weaponShots > 0 || plan.chips.length > 0
			? "native cells; range/LOS checked in selection, native permission rechecked at execution"
			: "no attack selected",
		usefulDamage: plan.usefulDamage, danger: currentState() ? plan.danger : null,
		score: currentState() ? plan.score : null, nextTurn: currentState() ? plan.nextTurn ?? 0 : null,
		stateCurrent: currentState(),
		progress: plan.progress ?? 0, progressModel: plan.progressModel ?? "Manhattan",
		stagnation: plan.stagnation ?? null,
		searchStatus: plan.searchStatus ?? "complete search",
		executionBudget: EXECUTION_BUDGET_POLICY,
		estimates: "damage/score/danger modeled, not guaranteed outcome"
	})}`, LOG_CONTEXT.PLANNING)
	if (me.life <= 0 || !available()) return
	if (!currentState()) { interrupted("enemy positions/turn changed; plan unavailable"); return }
	// Boost de PM : PREMIÈRE action (le plan a été cherché sur la zone à PM + gain). Un échec arrête le plan : rien d'autre
	// n'est tenté, ni seconde séquence, ni plan sans boost (ses cases et son danger ne sont plus ceux de ce tour).
	if (plan.mpBoost !== undefined) {
		const { chip } = plan.mpBoost
		if (!available()) return
		// Boost visé (fiche 200) : sur sa case visée, lancé de ma case de départ.
		const cell = plan.mpBoost.cell
		if (!(me.life > 0 && me.chips.includes(chip) && chip.currentCooldown === 0 && me.tp >= chip.cost &&
			(cell === undefined ? me.canUseChip(chip, me) : me.canUseChipOnCell(chip, cell)))) {
			interrupted(`MP boost unavailable: ${chip.name}; plan stopped`)
			return
		}
		phase(me, "mp boost", () => ({ chip: chip.name, tpCost: chip.cost, gain: plan.mpBoost!.gain, ...(cell === undefined ? {} : { cell: { x: cell.x, y: cell.y } }) }))
		if (!available()) return
		const mpBefore = me.mp
		const result = cell === undefined ? track(me, chip, me, () => me.useChip(chip, me)) : track(me, chip, null, () => me.useChipOnCell(chip, cell))
		log(() => `[Boost] MP: ${chip.name} result ${result}; now ${me.mp} MP, ${me.tp} TP`, LOG_CONTEXT.CHIP)
		if (!(result > 0) || !(me.mp > mpBefore)) {
			interrupted(`MP boost failed: ${chip.name}, result ${result}, MP ${mpBefore} -> ${me.mp}; plan stopped`)
			return
		}
	}
	// Saut (fiche 144) : marcher jusqu'à sa case de départ, le lancer sur sa case d'arrivée, puis l'approche. Un échec arrête le plan : la case
	// de tir n'est peut-être plus atteignable.
	if (plan.leap !== undefined) {
		const { chip, from, to } = plan.leap
		if (!same(me.cell, from)) {
			const cost = computeReachableCells(me, Math.min(me.mp, plan.beforeMp), Fight.turn).costTo(from)
			if (!available()) return
			if (cost === null) { interrupted("leap start blocked"); return }
			phase(me, "approach", () => ({ to: { x: from.x, y: from.y }, mpCost: cost }))
			if (!available()) return
			track(me, "move", null, () => me.moveToward(from, cost))
			if (!same(me.cell, from)) { interrupted("leap start not reached"); return }
		}
		if (!available()) return
		if (!(me.life > 0 && me.chips.includes(chip) && chip.currentCooldown === 0 && me.tp >= chip.cost && me.canUseChipOnCell(chip, to))) {
			interrupted(`leap unavailable: ${chip.name} on (${to.x},${to.y}); plan stopped`)
			return
		}
		phase(me, "leap", () => ({ chip: chip.name, cell: { x: to.x, y: to.y }, tpCost: chip.cost }))
		if (!available()) return
		const result = track(me, chip, null, () => me.useChipOnCell(chip, to))
		if (!(result > 0) || !same(me.cell, to)) { interrupted(`leap failed: ${chip.name}, result ${result}; plan stopped`); return }
	}
	if (!same(me.cell, plan.shotCell)) {
		// Seules les cases à au plus `beforeMp` pas comptent (au-delà : « shot cell blocked », comme avec `me.mp`).
		const current = computeReachableCells(me, Math.min(me.mp, plan.beforeMp), Fight.turn)
		const cost = current.costTo(plan.shotCell)
		if (!available()) return
		if (cost === null || cost > plan.beforeMp) { interrupted("shot cell blocked"); return }
		phase(me, "approach", () => ({ to: { x: plan.shotCell.x, y: plan.shotCell.y }, mpCost: cost }))
		if (!available()) return
		track(me, "move", null, () => me.moveToward(plan.shotCell, cost))
		if (!same(me.cell, plan.shotCell)) { interrupted("shot cell not reached"); return }
	}
	if (!currentState()) { interrupted("enemy positions/turn changed after approach; stop"); return }
	// Lancers déjà tentés par puce : une puce sans cooldown de base peut être relancée (`chipUsesOf`), les autres non.
	const casts = new Map<Chip, number>()
	const cast = (chip: Chip, target: Entity, name: string): void => {
		if (!available()) return
		if (me.life > 0 && target.life > 0 && (casts.get(chip) ?? 0) < chipUsesOf(chip) && me.chips.includes(chip) &&
			chip.currentCooldown === 0 && me.tp >= chip.cost &&
			me.canUseChip(chip, target)) {
			casts.set(chip, (casts.get(chip) ?? 0) + 1)
			phase(me, name, () => ({ chip: chip.name, target: target.id, tpCost: chip.cost }))
			if (!available()) return
			const result = track(me, chip, target, () => me.useChip(chip, target))
			if (!(result > 0)) {
				casts.set(chip, Infinity) // refus natif : aucun autre lancer de cette puce n'est tenté
				interrupted(`chip refused: ${chip.name}, result ${result}`)
			}
		} else interrupted(`chip unavailable: ${chip.name}`)
	}
	// Puce de zone visée sur une case voisine de la cible (livre, `BookAim.ts`) : zone revérifiée (cible dedans, moi dehors, ni coffre
	// ni allié), puis contrôle natif `canUseChipOnCell` ; la case visée est journalisée.
	const castOnCell = (chip: Chip, cell: Cell, target: Entity, name: string): void => {
		if (!available()) return
		const refusal = aimRefusal(me, chip, cell, target)
		if (refusal !== null) { interrupted(`${refusal}; chip ${chip.name} cancelled`); return }
		if (me.life > 0 && (casts.get(chip) ?? 0) < chipUsesOf(chip) && me.chips.includes(chip) && chip.currentCooldown === 0 &&
			me.tp >= chip.cost && me.canUseChipOnCell(chip, cell)) {
			casts.set(chip, (casts.get(chip) ?? 0) + 1)
			phase(me, name, () => ({ chip: chip.name, target: target.id, cell: { x: cell.x, y: cell.y }, tpCost: chip.cost }))
			if (!available()) return
			const result = track(me, chip, target, () => me.useChipOnCell(chip, cell))
			if (!(result > 0)) {
				casts.set(chip, Infinity)
				interrupted(`chip refused: ${chip.name} on (${cell.x},${cell.y}), result ${result}`)
			}
		} else interrupted(`chip unavailable: ${chip.name} on (${cell.x},${cell.y})`)
	}
	// Boost visé (fiche 200) : sur sa case visée (`TacticalPlan.boost.cells`), contrôle natif `canUseChipOnCell` ; la case est journalisée.
	const castOnFreeCell = (chip: Chip, cell: Cell, name: string): void => {
		if (!available()) return
		if (me.life > 0 && (casts.get(chip) ?? 0) < chipUsesOf(chip) && me.chips.includes(chip) && chip.currentCooldown === 0 && me.tp >= chip.cost &&
			me.canUseChipOnCell(chip, cell)) {
			casts.set(chip, (casts.get(chip) ?? 0) + 1)
			phase(me, name, () => ({ chip: chip.name, cell: { x: cell.x, y: cell.y }, tpCost: chip.cost }))
			if (!available()) return
			const result = track(me, chip, null, () => me.useChipOnCell(chip, cell))
			if (!(result > 0)) {
				casts.set(chip, Infinity)
				interrupted(`chip refused: ${chip.name} on (${cell.x},${cell.y}), result ${result}`)
			}
		} else interrupted(`chip unavailable: ${chip.name} on (${cell.x},${cell.y})`)
	}
	// Boost avant tout le reste : les PT, la force et l'agilité (critiques) qu'il donne servent aux actions suivantes du même plan.
	for (const [i, chip] of (plan.boost?.chips ?? []).entries()) {
		const cell = plan.boost?.cells?.[i] ?? null
		if (cell === null) cast(chip, me, "boost")
		else castOnFreeCell(chip, cell, "boost")
	}
	// Soutien visé (Perfusion, `BeamAimedCare.ts`) : sur sa case visée, zone revérifiée (moi dedans, ni ennemi ni coffre), puis `canUseChipOnCell`.
	for (const [i, chip] of plan.protection.entries()) {
		const cell = plan.protectionCells?.[i] ?? null
		const aim = cell === null ? null : careAimOf(chip)
		if (cell === null) cast(chip, me, "protection")
		else if (aim === null) interrupted(`chip unavailable: ${chip.name} on (${cell.x},${cell.y}), not an aimed support`)
		else {
			const refusal = careRefusal(me, chip, aim, cell)
			if (refusal !== null) interrupted(refusal)
			else castOnFreeCell(chip, cell, "protection")
		}
	}
	// Soin ou boost d'un poireau allié choisi par le livre (tour 1), depuis la case de tir.
	// Soin de zone : revérifié sur le terrain, jamais lancé avec un ennemi dans sa zone (il le soignerait aussi, 55786859 T8).
	for (const aid of plan.allySupports ?? []) {
		const refusal = aid.kind === "heal" ? aidRefusal(me, aid.chip, aid.ally) : null
		if (refusal !== null) interrupted(refusal)
		else cast(aid.chip, aid.ally, "ally support")
	}
	if (!available()) return
	// Inversion (`BookSwap.ts`) : lancée de la case de tir sur la cible ; je dois finir sur sa case et elle sur la mienne (cible statique : rien ne
	// bouge ; dense : refus). Sinon le plan s'arrête : ses tirs et son déplacement final partent de sa case.
	if (plan.swap !== undefined) {
		const { chip, from, to } = plan.swap
		const target = plan.target
		if (!(me.life > 0 && target.life > 0 && same(me.cell, from) && same(target.cell, to) && me.chips.includes(chip) && chip.currentCooldown === 0 &&
			me.tp >= chip.cost && me.canUseChip(chip, target))) {
			interrupted(`swap unavailable: ${chip.name} on #${target.id}; plan stopped`)
			return
		}
		phase(me, "swap", () => ({ chip: chip.name, target: target.id, cell: { x: to.x, y: to.y }, tpCost: chip.cost }))
		if (!available()) return
		const result = track(me, chip, target, () => me.useChip(chip, target))
		if (!(result > 0) || !same(me.cell, to) || !same(target.cell, from)) {
			interrupted(`swap failed: ${chip.name}, result ${result}, me (${me.cell.x},${me.cell.y}), #${target.id} (${target.cell.x},${target.cell.y}); plan stopped`)
			return
		}
		moved.set(target.id, from)
	}
	const equip = (weapon: Weapon): boolean => {
		if (me.weapon === weapon || me.tp < 1 || me.life <= 0) return true
		if (!available()) return false
		phase(me, "equipment", () => ({ weapon: weapon.name, tpCost: 1 }))
		if (!available()) return false
		track(me, "equip", null, () => me.setWeapon(weapon))
		return true
	}
	// Tirs d'un segment sur `target` : « done » (tous tirés), « stopped » (refus, PT, cible, ligne du laser) ou « budget » (réserve
	// d'opérations : tout s'arrête). Segment visé sur une case (`segment.cell`, arme de zone) : zone revérifiée avant chaque tir (cible dedans,
	// moi dehors, ni coffre ni allié), puis contrôle natif `canUseWeaponOnCell` ; la case visée est journalisée.
	const shoot = (segment: WeaponSegment, target: Entity, laserAllies: readonly number[] | undefined, name: string): "done" | "stopped" | "budget" => {
		const { weapon, cell } = segment
		for (let shot = 0; shot < segment.shots; shot++) {
			if (!available()) return "budget"
			if (cell !== undefined) {
				const refusal = aimRefusal(me, weapon, cell, target)
				if (refusal !== null) { interrupted(`${refusal}; weapon ${weapon.name} cancelled`); return "stopped" }
			}
			if (me.life <= 0 || target.life <= 0 || me.weapon !== weapon ||
				shot >= maxUsesOf(weapon) || me.tp < weapon.cost || !(cell === undefined ? me.canUseWeapon(target) : me.canUseWeaponOnCell(cell, weapon))) {
				interrupted(cell === undefined ? "weapon/target unavailable" : `weapon unavailable: ${weapon.name} on (${cell.x},${cell.y})`)
				return "stopped"
			}
			// Laser : la ligne réelle (entités à jour) ne doit toucher que les alliés prévus, jamais un coffre.
			const refusal = isLaser(weapon) ? laserRefusal(me, target, weapon, laserAllies) : null
			if (refusal !== null) { interrupted(`${refusal}; weapon shot cancelled`); return "stopped" }
			phase(me, name, () => ({
				weapon: weapon.name, target: target.id, shot: shot + 1,
				atMost: segment.shots, tpCost: weapon.cost, ...(cell === undefined ? {} : { cell: { x: cell.x, y: cell.y } })
			}))
			if (!available()) return "budget"
			const result = track(me, weapon, target, () => cell === undefined ? me.useWeapon(target) : me.useWeaponOnCell(cell))
			if (!(result > 0)) { interrupted(`weapon refused: result ${result}${cell === undefined ? "" : ` on (${cell.x},${cell.y})`}`); return "stopped" }
		}
		return "done"
	}
	// La 1re arme est équipée avant les puces (comme avant), les suivantes entre les segments.
	if (segments.length > 0 && !equip(segments[0]!.weapon)) return
	for (const [index, chip] of plan.chips.entries()) {
		if (!available()) return
		const aim = plan.chipAims?.[index] ?? null
		if (aim === null) cast(chip, plan.target, "offensive chip")
		else castOnCell(chip, aim, plan.target, "offensive chip")
	}
	// Segments d'arme dans l'ordre : équiper (1 PT, sauf arme déjà en main), tirer N fois, puis la suivante. Un segment interrompu
	// (refus, PT, cible) arrête tout le plan d'armes : les segments suivants dépendent des PT et de la cible du précédent.
	for (const [index, segment] of segments.entries()) {
		if (index > 0 && !equip(segment.weapon)) return
		const result = shoot(segment, plan.target, plan.laserAllies, "weapon shot")
		if (result === "budget") return
		if (result === "stopped") break
	}
	// Suite (livre) : la cible achevée, ses actions visent le 2e ennemi ; la cible a survécu au jet de dégâts : elles la visent, item par
	// item, si le contrôle natif l'accepte (`canUseChip`, `canUseWeapon`), sinon l'item est sauté. Cible relue avant chaque item : morte
	// pendant la suite, les items suivants visent le 2e ennemi. Ordre : 1re arme, puces, segments.
	const followUp = plan.followUp
	if (followUp !== undefined) {
		if (!available()) return
		const victim = plan.target
		const targetNow = (): Entity => victim.life > 0 ? victim : followUp.target
		log(() => `[Tactical] follow-up: ${victim.life > 0
			? `#${victim.id} alive (${victim.life} PV), actions on #${victim.id} when native checks accept, else skipped`
			: `#${victim.id} dead, actions on #${followUp.target.id}`}`, LOG_CONTEXT.PLANNING)
		// Une arme de la suite n'est équipée (1 PT) que si le contrôle natif accepte la cible avec elle : sinon son segment est sauté.
		// Segment visé sur une case (arme de zone) : choisie pour le 2e ennemi ; sur la cible survivante, tir direct seulement.
		const aimed = (segment: WeaponSegment): WeaponSegment => segment.cell === undefined || targetNow() === followUp.target ? segment
			: { weapon: segment.weapon, shots: segment.shots }
		const reaches = (segment: WeaponSegment): boolean => targetNow().life > 0 &&
			(segment.cell === undefined ? me.canUseWeapon(targetNow(), segment.weapon) : me.canUseWeaponOnCell(segment.cell, segment.weapon))
		const followSegments = followUp.weaponSegments
		if (followSegments.length > 0 && reaches(aimed(followSegments[0]!)) && !equip(followSegments[0]!.weapon)) return
		for (const [index, chip] of followUp.chips.entries()) {
			if (!available()) return
			// Case visée : choisie pour le 2e ennemi ; sur la cible survivante, lancer direct.
			const target = targetNow()
			const aim = target === followUp.target ? followUp.chipAims?.[index] ?? null : null
			if (aim === null) cast(chip, target, "follow-up chip")
			else castOnCell(chip, aim, target, "follow-up chip")
		}
		for (const planned of followSegments) {
			const segment = aimed(planned)
			if (!reaches(segment)) { interrupted(`follow-up weapon skipped: ${segment.weapon.name} on #${targetNow().id}`); continue }
			if (!equip(segment.weapon)) return
			if (shoot(segment, targetNow(), undefined, "follow-up weapon shot") === "budget") return
		}
	}
	// Entraves d'appoint (`BookAppoint.ts`) : après les tirs, avec les PT qui restent vraiment (ceux de l'invocation gardés), sur leur cible
	// encore vivante. Une puce que le jeu n'accepte pas est sautée sans ligne : rien de ce qui suit n'en dépend.
	const appoint = plan.appoint
	if (appoint !== undefined) {
		const kept = plan.summon?.chip.cost ?? 0
		const target = appoint.target
		for (const chip of appoint.chips) {
			if (!available()) return
			if (!(me.life > 0 && target.life > 0 && (casts.get(chip) ?? 0) < chipUsesOf(chip) && me.chips.includes(chip) && chip.currentCooldown === 0 &&
				me.tp - chip.cost >= kept && me.canUseChip(chip, target))) continue
			casts.set(chip, (casts.get(chip) ?? 0) + 1)
			phase(me, "appoint chip", () => ({ chip: chip.name, target: target.id, tpCost: chip.cost }))
			if (!available()) return
			const result = track(me, chip, target, () => me.useChip(chip, target))
			if (!(result > 0)) casts.set(chip, Infinity)
		}
	}
	finalMove(me, plan, available, currentState)
	if (plan.summon !== undefined) summonLast(me, plan.summon, bulbAI, available)
}

function finalMove(me: Me, plan: TacticalPlan, available: () => boolean, currentState: () => boolean): void {
	if (me.life <= 0 || same(me.cell, plan.destination) || !available()) return
	if (!currentState()) { interrupted("danger stale after actions; final move cancelled"); return }
	const current = computeReachableCells(me, Math.min(me.mp, plan.afterMp), Fight.turn)
	const cost = current.costTo(plan.destination)
	if (!available()) return
	if (cost === null) { interrupted("final cell blocked"); return }
	phase(me, "final move", () => ({ to: { x: plan.destination.x, y: plan.destination.y }, mpCost: cost }))
	if (!available()) return
	track(me, "move", null, () => me.moveToward(plan.destination, cost))
	if (!same(me.cell, plan.destination)) interrupted("final cell not reached")
}

/**
 * Invocation, DERNIÈRE action : le bulbe joue juste après tout mon tour quel que soit le moment de l'invocation (moteur
 * `Order.addSummon`) ; en dernier, il ne bouche ni ma ligne de vue ni mon chemin. Revérifiée sur l'état réel (fonction `summon`,
 * puce prête, PT, case libre relue, portée et vue depuis ma case actuelle par `canUseChipOnCell`) ; un refus est journalisé sans
 * autre action ; le code du moteur est journalisé (`[Tactical] summon`). Le bulbe reçoit un nom (`Team/BulbNames.ts`).
 */
function summonLast(me: Me, summon: NonNullable<TacticalPlan["summon"]>, bulbAI: (() => void) | null, available: () => boolean): void {
	const { chip, cell } = summon
	if (me.life <= 0 || !available()) return
	const now = Field.cellFromXY(cell.x, cell.y)
	const at = `(${cell.x},${cell.y})`
	const refusal = typeof me.summon !== "function" ? "summon() unavailable" : bulbAI === null ? "no bulb AI"
		: !me.chips.includes(chip) || chip.currentCooldown !== 0 ? `${chip.name} not ready`
		: me.tp < chip.cost ? `not enough TP (${me.tp} < ${chip.cost})`
		: now === null || now.obstacle || (now.entity !== null && now.entity !== undefined) ? `cell ${at} not free`
		: !me.canUseChipOnCell(chip, now) ? `cell ${at} out of range or sight`
		: null
	if (refusal !== null) { interrupted(`summon refused: ${refusal}; ${chip.name} on ${at} cancelled`); return }
	phase(me, "summon", () => ({ chip: chip.name, cell: { x: cell.x, y: cell.y }, tpCost: chip.cost }))
	if (!available()) return
	const name = nextBulbName(me)
	const result = track(me, chip, null, () => me.summon(chip, now!, bulbAI!, name))
	log(() => `[Tactical] summon: ${chip.name} on ${at} -> ${result} ${summonResultName(result)}, tp left ${me.tp}, name "${name}"`, LOG_CONTEXT.PLANNING)
}
