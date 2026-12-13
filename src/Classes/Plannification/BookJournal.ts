// @version:5.8
// file version: 23
import { LOG_CONTEXT, log } from "../../Toolbox/Logger.js"
import { isSummon } from "../Context/Targets.js"
import { aidShareText } from "../Context/AidShare.js"
import type { EnemyPart } from "../Context/ThreatMap.js"
import {
	type AllyAid, type BeamNode, type BeamResult, type BeamTrace, REFINE_KEEP, type ScoutTrace, type SimState, type TurnStep
} from "./BeamTypes.js"
import type { SummonEnv } from "./BeamEnv.js"
import type { SummonValue } from "./BookSummonValue.js"
import type { Catalog } from "./BookCatalog.js"
import type { BookObjective } from "./BookObjective.js"
import type { TacticalContext } from "./TacticalTypes.js"
import { ALLY_HEAL_CHANCE, type AllyHealer } from "./BeamAllyHeal.js"
import { type EnemyHeal, healPhasesText } from "../Context/HealModel.js"
import { type SupportBulb, supportLine } from "./BookSupportBulbs.js"
import type { ShieldReading } from "./BookEnemyModel.js"
import type { Shield } from "./BookDamage.js"

/**
 * Journal du livre : enchaînements (`describe`), aides d'allié aux tours simulés (`logLaterAids`), invocation, danger par ennemi, prévision du
 * tour 2, étapes non choisies (`unchosen`), éclaireur (`scoutLine`) et entrées de la recherche (`logBeamInputs`).
 */

export function describe(node: BeamNode, items: Catalog["book"]["items"]): string {
	// ` x<part>` après une aide d'allié : part servie appliquée à son crédit (fiche 153, `AidShare.aidShareText`).
	// `*` : puce de zone lancée sur une case voisine de la cible (case dans la phase `offensive chip` de l'exécution). `allies h (-p)` : PV que
	// mes coups de zone retirent à mes entités amies et leur prix retranché du score (fiche 128). ` won` après le
	// score : l'étape tue le dernier ennemi à coup sûr (`outcome.won`, jet minimal) ; au tour joué elle passe devant toute autre (`betterPlayedStep`).
	// ` win <p>` : elle tue le dernier ennemi à la chance p seulement (fiche 119, `TurnStep.win`) ; ` kill <p>` : un autre (fiche 185) ; dmg est
	// celui du monde raté, s mêle les deux mondes. ` team <v>` : ce que ses cibles tuées à coup sûr n'ôteront plus à mes poireaux alliés (fiche
	// 185, `TurnOutcome.spared`, avant la part tenue). ` return <n>` : dégâts que mon renvoi (Épine) inflige à la phase adverse (`TurnStep.returned`).
	// ` keep #<id> <p>:<b>` : monde où l'ennemi pressé au tour joué garde sa distance (fiche 217, `TurnStep.keep`), chance p et score b de
	// l'étape dans ce monde (attendre s'il vaut plus) ; l'enchaînement compte l'étape pour s + p × (b − s). ` lethal <p>` : étape mortelle,
	// chance mesurée d'y mourir (`TurnStep.death`, fiche 150), déjà payée dans s ; ` poison <n>` : poison posé sur moi qui tombe avant mon prochain
	// tour, perte sûre retirée de la limite létale (fiche 196, `TurnStep.poison`) et, ticks bruts au plus mes PV, de s (fiche 204,
	// `TurnStep.poisonLoss`) ; absent quand l'étape gagne, tue son lanceur ou lance l'antidote. ` release:<puce>>#<id> a/r>a'/r'` : réduction d'effets lancée
	// avant les tirs (fiche 152), boucliers absolu/relatif de la cible avant et après ; ` poison -p` : mon poison qu'elle lui retire, payé dans s.
	const namesOf = (combo: TurnStep["combo"]): string =>
		combo.items.map((i) => `${(items[i]!.ref as { name?: string } | undefined)?.name ?? `#${i}`}${items[i]!.splash ? "*" : ""}`).join("+")
	return node.steps.map((step) => {
		// Suite : `flame+spark>#2 puis magnum>#3` (la cible achevée, puis la cible de la suite).
		const follow = step.follow === null ? "" : `>#${step.target?.enemy.id ?? "-"} puis ${namesOf(step.follow.combo)}>#${step.follow.target.enemy.id}`
		// Saut (fiche 144) : ` leap:jump@<départ>><arrivée>` (cases du saut, avant l'approche de la case de tir).
		const leap = step.plan.leap === undefined ? "" : ` leap:${step.plan.leap.item.chip.name}@${step.plan.leap.route.from.id}>${step.plan.leap.route.to.id}`
		// Inversion (`BookSwap.ts`) : ` swap:inversion@<case de lancer>><case de la cible>` (je finis sur la 2e, mes tirs en partent).
		const swap = step.plan.swap === undefined ? "" : ` swap:${step.plan.swap.chip.name}@${step.plan.swap.from.id}>${step.plan.swap.to.id}`
		const release = step.plan.variant.release
		const released = release === undefined ? "" : ` release:${release.item.chip.name}>#${release.enemyId} ${shieldText(release.before)}>${shieldText(release.after)}` +
			(release.lost > 0 ? ` poison -${release.lost.toFixed(1)}` : "")
		return `[${step.shotCell.id}>${step.finalCell.id} ${namesOf(step.combo) || "-"}${follow}${leap}${swap}${released}` +
			`${step.boosts.length ? ` boost:${step.boosts.map((b) => b.aimed === undefined ? b.chip.name : `${b.chip.name}(+${b.gain})`).join("+")}` : ""}` +
			`${step.supports.length ? ` support:${step.supports.map((s) => s.chip.name).join("+")}` : ""}` +
			`${step.allyAid !== null ? ` ally ${allyAidText(step, step.allyAid)}` : ""}` +
			`${step.summon !== null ? ` summon:${step.summon.chip.name}@${step.summon.cell.id} ${bulbValueText(step.summon.value)}` : ""} ` +
			`dmg ${step.outcome.damage.toFixed(1)} heal ${step.outcome.heal.toFixed(1)}` +
			`${(step.outcome.allyHurt ?? 0) > 0 ? ` allies ${step.outcome.allyHurt!.toFixed(1)} (-${(step.outcome.allyLoss ?? 0).toFixed(1)})` : ""}` +
			`${(step.outcome.spared ?? 0) > 0 ? ` team ${step.outcome.spared!.toFixed(1)}` : ""}${step.returned === undefined ? "" : ` return ${step.returned.toFixed(1)}`} danger ${step.danger} s ${step.score.toFixed(1)}${step.outcome.won ? " won" : ""}${step.win === undefined ? "" : ` ${step.win.last ? "win" : "kill"} ${step.win.chance.toFixed(2)}`}${step.death === undefined ? "" : ` lethal ${step.death.toFixed(2)}`}${step.poison === undefined ? "" : ` poison ${step.poison.toFixed(1)}`}${step.fleePenalty > 0 ? ` (flee no shot -${step.fleePenalty.toFixed(1)})` : ""}` +
			`${step.keep === undefined ? "" : ` keep ${step.keep.map((world) => `#${world.enemyId} ${world.p.toFixed(2)}:${world.score.toFixed(1)}`).join(" ")}`}]`
	}).join(" ")
}

/**
 * `<sorte>:<puce>>#<allié> <valeur>` d'une aide d'allié de l'étape, puis sa part servie (`aidShareText`) ; une protection dont les phases n'ont pas
 * le même danger (fiche 320, `TurnStep.guardPhases`) : ` phases <d1>><d2>…`, danger de la case de l'allié à chaque phase lue, arrondi.
 */
function allyAidText(step: TurnStep, aid: NonNullable<TurnStep["allyAid"]>): string {
	const value = aid.kind === "heal" ? step.outcome.allyHeal : aid.kind === "boost" ? step.outcome.allyBoost : step.outcome.allyGuard
	return `${aid.kind}:${aid.chip.name}>#${aid.ally.entity.id} ${(value ?? 0).toFixed(1)}${aidShareText(aid.kind, aid.chip, aid.ally.entity.id, aid.ally.guard?.served)}` +
		(step.guardPhases === undefined ? "" : ` phases ${step.guardPhases.map((danger) => danger.toFixed(0)).join(">")}`)
}

/**
 * Aides d'allié notées aux tours simulés de l'enchaînement choisi (fiche 318), ligne essentielle (lue au tour d'un bulbe) :
 * `[Book] later aids: T+<k> <aide>` par étape `k` ≥ 1 qui en lance une (valeur de l'étape, avant le poids du tour, danger de ses phases : `allyAidText`) ;
 * rien sans elle.
 */
export function logLaterAids(steps: readonly TurnStep[]): void {
	if (!steps.some((step, k) => k > 0 && step.allyAid !== null)) return
	log(() => `[Book] later aids:${steps.map((step, k) => k > 0 && step.allyAid !== null ? ` T+${k} ${allyAidText(step, step.allyAid)}` : "").join("")}`,
		LOG_CONTEXT.PLANNING, { essential: true })
}

/** Boucliers absolu/relatif d'une cible : entiers tels quels, sinon une décimale. */
function shieldText(shield: { readonly absolute: number; readonly relative: number }): string {
	const value = (x: number): string => Number.isInteger(x) ? String(x) : x.toFixed(1)
	return `${value(shield.absolute)}/${value(shield.relative)}`
}

/**
 * Réduction d'effets du tour joué (fiche 152) : retenue (l'étape choisie en lance une) ou écartée, la meilleure étape construite qui en
 * lance une et son gain : son score d'étape moins le meilleur sans réduction, replis compris (`trace.candidates`, ce que lit la sélection).
 * Le choix lit l'enchaînement.
 */
export function releaseLine(trace: BeamTrace, chosen: TurnStep, items: Catalog["book"]["items"]): string {
	let best: TurnStep | null = null
	let plain = Number.NEGATIVE_INFINITY
	for (const step of trace.candidates) {
		if (step.plan.variant.release === undefined) plain = Math.max(plain, step.score)
		else if (best === null || step.score > best.score) best = step
	}
	if (best === null) return "[Book] release rejected: no step built"
	const gain = Number.isFinite(plain) ? `gain ${(best.score - plain).toFixed(1)} (best step without it s ${plain.toFixed(1)})` : "no step without it"
	return `[Book] release ${chosen.plan.variant.release !== undefined ? "kept" : "rejected"}: ` +
		`${describe({ state: best.plan.state, score: best.score, steps: [best], key: "", group: "" }, items)} ${gain}`
}

/** Valeur moyenne du bulbe invoqué : `bulb <total> (<N_eff> x <V̄> : soin, protéine, caillou, leurre par tour de bulbe, avec mes poids)`. */
function bulbValueText(value: SummonValue): string {
	return `bulb ${value.total.toFixed(1)} (${value.turns.toFixed(2)} x ${value.perTurn.toFixed(1)}: heal ${value.heal.toFixed(1)}, ` +
		`boost ${value.boost.toFixed(1)}, pebble ${value.pebble.toFixed(1)}, decoy ${value.decoy.toFixed(1)})`
}

/**
 * Danger de la case finale du plan retenu, ennemi par ennemi (relevé de la perte attendue, fiche 116) : part de chaque ennemi (`partsAt`),
 * poireau ou invocation (`Entity.summoned`, classe `Bulb`), puis le danger retenu (`TurnStep.danger` : parts des morts retirées, coffres
 * compris), l'exposition (`TurnOutcome.exposed`, sous mes boucliers) et la perte attendue (`expectedLoss`, à la fraction apprise de la case,
 * `TurnOutcome.rate`, au plus mes PV : `TurnOutcome.lossCap`). Le jeu ne nomme pas l'auteur d'un coup instantané
 * (`EnemyMemory.attributeDamage`) : les dégâts subis par ennemi se relèvent hors ligne, dans `fight.json`.
 */
export function dangerByEnemy(step: TurnStep, parts: readonly EnemyPart[], living: readonly Entity[], objective: BookObjective): string {
	const shares = parts.map((part) => {
		const enemy = living.find((entity) => entity.id === part.enemyId)
		const kind = enemy !== undefined && (enemy.summoned === true || isSummon(enemy)) ? "summon" : "leek"
		// Fiche 144 : ` leap` (part lue sur une case de tir que son saut ouvre), ` pull` (il m'attire avant de tirer).
		return `${enemy?.name ?? part.name} #${part.enemyId} ${kind} ${part.damage.toFixed(1)}${part.leap ? " leap" : ""}${part.pull ? " pull" : ""}`
	})
	return `[Book] danger by enemy at ${step.finalCell.id}: ${shares.length === 0 ? "none" : shares.join(", ")}; ` +
		`danger ${step.danger.toFixed(1)}, exposed ${step.outcome.exposed.toFixed(1)}, ` +
		`loss ${(step.outcome.lossCap ?? objective.expectedLoss(step.outcome.exposed, step.outcome.rate)).toFixed(1)}`
}

/**
 * Diagnostic de l'invocation (une ligne par tour, puce d'invocation équipée) : pourquoi elle n'était pas candidate (cooldown, PT,
 * limite de l'équipe, bulbe non modélisé), sinon la meilleure étape candidate du tour 1 et le nombre d'enchaînements du faisceau
 * qui l'ouvrent.
 */
export function summonLine(
	summon: SummonEnv, limit: number, notes: readonly string[], root: SimState, result: BeamResult, trace: BeamTrace, items: Catalog["book"]["items"]
): string {
	const parts = [...notes]
	for (const { chip, chipIdx } of summon.options) {
		const cooldown = root.cooldowns[chipIdx]!
		let status: string
		if (cooldown > 0) status = Number.isFinite(cooldown) ? `cooldown ${cooldown}` : "used (once per fight)"
		else if (chip.cost > root.tp) status = `tp ${root.tp} < cost ${chip.cost}`
		else if (summon.slots <= 0) status = `team summons at the limit (${limit})`
		else {
			let best: TurnStep | null = null
			for (const step of trace.candidates) if (step.summon?.chip === chip && (best === null || step.score > best.score)) best = step
			const inBeam = result.beam.filter((node) => node.steps[0]?.summon?.chip === chip).length
			status = best === null ? "no candidate (no valid cell from a refined final cell)"
				: `best candidate ${describe({ state: root, score: best.score, steps: [best], key: "", group: "" }, items)}, in beam ${inBeam}/${result.beam.length}`
		}
		parts.push(`${chip.name}: ${status}`)
	}
	return `[Book] summon: ${parts.join("; ")}; my bulbs ${summon.rootBulbs}, team slots ${summon.slots}`
}

/**
 * Prévision du danger du tour 2 simulé de l'enchaînement retenu (fiche 114), par entité : le module est partagé par le poireau et ses
 * bulbes. Case finale de cette étape, danger que le faisceau lui donne (`TurnStep.danger` : carte, coffres compris, sans la part des
 * ennemis que l'enchaînement tue), ennemis morts dans l'état d'après ce tour 2. Relue au tour suivant de la même entité, puis oubliée ;
 * aucune décision ne la lit.
 */
interface Forecast { readonly turn: number; readonly cell: Cell; readonly danger: number; readonly kills: readonly number[] }
const forecasts = new Map<number, Forecast>()

/** Garde la prévision du tour 2 simulé de `node` pour l'entité `id` ; rien si l'enchaînement n'a qu'un tour. */
export function noteForecast(id: number, node: BeamNode): void {
	const second = node.steps[1]
	if (second === undefined) return
	const after = node.steps[2]?.plan.state ?? node.state
	const kills = after.enemies.filter((enemy) => !(enemy.life > 0)).map((enemy) => enemy.enemy.id)
	forecasts.set(id, { turn: Fight.turn, cell: second.finalCell, danger: second.danger, kills })
}

/**
 * Prévision du tour précédent de l'entité `id` relue sur la carte de son tour (`ThreatMap.dangerAt`, coffres compris comme le danger du
 * faisceau) : ligne `[Book] turn-2 forecast`, puis oubliée. Une prévision plus ancienne est oubliée sans ligne ; une carte absente, d'une
 * autre entité ou d'un autre tour, ou une case hors de la carte, n'a pas de valeur réelle.
 */
export function checkForecast(id: number, threat: TacticalContext["threat"]): void {
	const forecast = forecasts.get(id)
	if (forecast === undefined) return
	forecasts.delete(id)
	if (forecast.turn !== Fight.turn - 1) return
	log(() => {
		const map = threat !== null && threat !== undefined && threat.entityId === id && threat.turn === Fight.turn ? threat : null
		const actual = map === null ? null : map.dangerAt(forecast.cell)
		const kills = forecast.kills.length === 0 ? "none" : forecast.kills.map((enemy) => `#${enemy}`).join(" ")
		const error = actual === null ? 0 : actual - forecast.danger
		return `[Book] turn-2 forecast of turn ${forecast.turn} at cell ${forecast.cell.id}: predicted ${forecast.danger.toFixed(1)}, ` +
			(map === null ? "actual unknown (no threat map of this turn)" : actual === null ? "actual unknown (cell not on this turn's map)"
				: `actual ${actual.toFixed(1)}, error ${error >= 0 ? "+" : ""}${error.toFixed(1)}`) +
			` (chests in both; enemies the chain kills by then: ${kills})`
	}, LOG_CONTEXT.PLANNING)
}

/**
 * Diagnostic : le meilleur plan du tour 1 NON retenu qui inflige plus que le plan choisi (tour 1 du nœud `node`), son danger final et
 * pourquoi il n'a pas été retenu : toujours les totaux d'enchaînement (le choix se fait sur eux, pas sur le score d'étape) : celui du meilleur
 * nœud du faisceau que le plan écarté ouvre, sinon son score d'étape, plan non gardé au faisceau. S'il est mortel, sa létalité suit en complément
 * (chance de mort, limite appliquée, repli manquant : aucune case moins dangereuse à portée de PM, groupe hors des `REFINE_KEEP` meilleurs) : le
 * coût de mort est déjà dans le score, elle n'exclut pas le plan (fiche 329, ticket #101). Motif `collateral` en tête
 * (fiche 323) quand le prix du collatéral retiré à son score (`TurnStep.collateral`) dépasse son coût de mort (`TurnStep.deathCost`).
 */
export function unchosen(node: BeamNode, beam: readonly BeamNode[], trace: BeamTrace, items: Catalog["book"]["items"], mp: number): string {
	const chosen = node.steps[0]!
	let alt: TurnStep | null = null
	for (const step of trace.candidates) {
		if (step.key === chosen.key || !(step.outcome.damage > chosen.outcome.damage + 1e-9)) continue
		if (alt === null || step.outcome.damage > alt.outcome.damage || (step.outcome.damage === alt.outcome.damage && step.score > alt.score)) alt = step
	}
	if (alt === null) return "[Book] unchosen with more damage: none"
	const record = trace.groups.get(alt.group)
	const key = alt.key
	const opened = beam.find((other) => other.steps[0]?.key === key)
	const total = node.score.toFixed(1)
	// Fiche 323 : le collatéral retiré à son score (fiche 308) passe devant le motif quand il dépasse son coût de mort (mortel ou non).
	const collateral = alt.collateral > alt.deathCost ? `collateral ${alt.collateral.toFixed(1)} > death cost ${alt.deathCost.toFixed(1)}; ` : ""
	// Fiche 329 : le comparatif qui a décidé (total d'enchaînement, ou plan non gardé au faisceau) vient toujours en tête ; la létalité de l'écarté
	// (son coût de mort est déjà dans le score) n'est qu'un complément.
	const decided = (chosen.outcome.won ? "the chosen turn wins the fight; " : "") + (opened === undefined
		? `not kept in the beam (step score ${alt.score.toFixed(1)}; chosen: step score ${chosen.score.toFixed(1)}, chain total ${total})`
		: `chain total ${opened.score.toFixed(1)} ${opened.score < node.score ? "<" : "vs"} ${total}`)
	const lethal = !alt.lethal ? "" : `; lethal, death chance ${(alt.death ?? 0).toFixed(2)} (danger ${alt.danger.toFixed(1)} >= limit ${alt.limit.toFixed(1)}${alt.poison === undefined ? "" : ` after poison ${alt.poison.toFixed(1)}`})` + (record === undefined
		? `; group outside the ${REFINE_KEEP} best: no retreat tried`
		: !trace.retreat ? "; retreat disabled (no MP or hiding not allowed)"
		: record.retreat === null ? `; no cell with a lower danger within ${mp} MP (farthest reached: ${record.reachedMp} MP)` : "")
	const reason = collateral + decided + lethal
	return `[Book] unchosen with more damage: ${describe({ state: chosen.plan.state, score: alt.score, steps: [alt], key: "", group: "" }, items)} reason: ${reason}`
}

/**
 * Éclaireur d'approche du tour 1 (fiche 115, journal de la fiche 149 ; aucune décision ne le lit) : son étape (cases, score), son progrès et son
 * exposition ; le meilleur total des enchaînements qu'il ouvre dans le faisceau rendu (et celui du retenu), sinon le niveau qui l'écarte ; son
 * étape du tour 2 qui inflige le plus depuis sa case (dégâts, part effacée par le soin simulé de l'ennemi, `regained`, exposition), ou aucune.
 */
export function scoutLine(scout: ScoutTrace, beam: readonly BeamNode[], items: Catalog["book"]["items"]): string {
	const step = scout.step
	const head = `${describe({ state: step.plan.state, score: step.score, steps: [step], key: "", group: "" }, items)} progress ${step.outcome.progress.toFixed(1)} ` +
		`exposed ${step.outcome.exposed.toFixed(1)}`
	let total: number | null = null
	for (const node of beam) if (node.steps[0]?.key === step.key && (total === null || node.score > total)) total = node.score
	const fate = total !== null ? `chain total ${total.toFixed(1)} (chosen ${(beam[0]?.score ?? 0).toFixed(1)})`
		: `dropped at level ${scout.dropped ?? "?"}`
	const shot = scout.shot
	const second = shot === null ? "turn-2 shot: none"
		: `turn-2 shot ${describe({ state: shot.plan.state, score: shot.score, steps: [shot], key: "", group: "" }, items)} healed ${(shot.outcome.regained ?? 0).toFixed(1)} ` +
			`exposed ${shot.outcome.exposed.toFixed(1)}`
	return `[Book] scout: ${head}; ${fate}; ${second}`
}

/**
 * Lignes des entrées de la recherche, écrites avant le faisceau (`planBeam`, sorties de lui par la fiche 182) : alliés soigneurs, marche de
 * soutien, soin des ennemis et de leurs bulbes soigneurs, bulbes de soutien gardés, boucliers ennemis par tour.
 */
export function logBeamInputs(
	allyHealers: readonly AllyHealer[], needy: readonly AllyAid[], heals: ReadonlyMap<number, EnemyHeal>, enemies: readonly Entity[], depth: number,
	nurses: ReadonlyMap<number, ReadonlyArray<{ readonly id: number; readonly heal: number }>>, eligible: readonly Entity[], living: readonly Entity[],
	supports: ReadonlyMap<number, SupportBulb>, root: SimState, shieldReadings: ReadonlyMap<number, ShieldReading>, shieldsAt: (enemy: Entity, k: number) => Shield
): void {
	if (allyHealers.length > 0) {
		log(() => `[Book] ally healers (chance ${ALLY_HEAL_CHANCE}): ${allyHealers.map((healer) => `${healer.entity.name} #${healer.entity.id} ` +
			`${healer.heals.map((heal) => `${heal.chip.name} ${heal.heal.toFixed(1)}${heal.first > 0 ? ` from turn ${heal.first + 1}` : ""}`).join("+")} ` +
			`from ${healer.zone.length} cells`).join(", ")}`, LOG_CONTEXT.PLANNING)
	}
	const patients = [...new Set(needy.filter((aid) => aid.kind === "heal").map((aid) => aid.ally))]
	if (patients.length > 0) {
		log(() => `[Book] support walk: ${patients.map((ally) => `${ally.entity.name} #${ally.entity.id} missing ${ally.missing}`).join(", ")}`, LOG_CONTEXT.PLANNING)
	}
	if (heals.size > 0) {
		log(() => `[Book] enemy heal per simulated turn: ${enemies.filter((enemy) => heals.has(enemy.id)).map((enemy) =>
			`${enemy.name} #${enemy.id} ${healPhasesText(heals.get(enemy.id)!, depth)}`).join(", ")}`, LOG_CONTEXT.PLANNING)
	}
	if (nurses.size > 0) {
		log(() => `[Book] enemy bulbs heal their summoner: ${[...nurses].flatMap(([owner, list]) => list.map((nurse) => `#${nurse.id} > #${owner} ${nurse.heal.toFixed(1)}`)).join(", ")}`,
			LOG_CONTEXT.PLANNING)
	}
	if (eligible.length < living.length) log(() => supportLine(living, eligible, supports, nurses), LOG_CONTEXT.PLANNING)
	// Ennemis protégés à l'un des tours de la recherche : `absolu/relatif` à chacun (fiche 118 ; la ligne se compare au journal des tours suivants).
	const shielded = root.enemies.filter((enemy) => {
		const reading = shieldReadings.get(enemy.enemy.id)
		return reading !== undefined && (reading.absolute !== 0 || reading.relative !== 0 || reading.casts.length > 0)
	})
	if (shielded.length > 0) {
		const value = (amount: number): string => Number.isInteger(amount) ? `${amount}` : amount.toFixed(1)
		log(() => `[Book] enemy shields by turn: ${shielded.map(({ enemy }) => `${enemy.name} #${enemy.id} ` +
			Array.from({ length: depth }, (_, k) => { const shield = shieldsAt(enemy, k); return `${value(shield.absolute)}/${value(shield.relative)}` }).join(" > ")).join(", ")}`,
			LOG_CONTEXT.PLANNING)
	}
}
