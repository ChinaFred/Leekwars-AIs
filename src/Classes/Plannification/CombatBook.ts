// @version:5.8
// file version: 33
import { isCellInLaunchPattern } from "../Context/LaunchPattern.js"
import { type BookItem, NOT_POSED, type Posed, type ScaleStat, type SplashGroup, selfGain } from "./BookItem.js"
import { type Boost, NO_SHIELD, type Shield, type Stats, boostFactor, boostedStats, castOf, healOnTarget, peakOf } from "./BookDamage.js"

/**
 * Table de combos précalculée (« CombatBook ») : au lieu de chercher les meilleurs tirs à chaque case et à chaque
 * tour, on la construit une fois par état de statistiques et on la lit par index. Aucun appel natif ici : la
 * géométrie (distance de Manhattan, ligne de vue, alignement) est fournie par l'appelant.
 *
 * Dégâts moyens sans critique ni plafond par PV (l'appelant plafonne). Le classement des combos se fait sur les dégâts NETS
 * des boucliers de la cible (`Shield`, une table par couple de boucliers) : relatif puis absolu par feature avec plancher
 * à 0, comme `netDamage`. `Combo.raw` garde les dégâts bruts par statistique, `Combo.total` les nets (valeur de classement).
 * Items du livre : `BookItem.ts` ; dégâts d'un lancer : `BookDamage.ts`.
 */

export interface DamageByStat { readonly strength: number; readonly magic: number; readonly fixed: number }

/** Alignement du tireur sur la cible : le motif de lancer distingue ligne, diagonale et autres cases. */
export const SHAPE = { LINE: 0, DIAGONAL: 1, OTHER: 2 } as const

export function shapeOf(dx: number, dy: number): number {
	return dx === 0 || dy === 0 ? SHAPE.LINE : Math.abs(dx) === Math.abs(dy) ? SHAPE.DIAGONAL : SHAPE.OTHER
}

export interface Combo {
	/** Indices (dans `book.items`) un par lancer, dans l'ordre joué : les tirs de la 1re arme, ceux de la 2e (au plus 2 armes), puis les puces. */
	readonly items: readonly number[]
	/** Dégâts bruts (sans boucliers) par statistique ; `raw.magic` = poison (pur, `BookItem.poison`, et des items mixtes, `BookItem.ticks`). */
	readonly raw: DamageByStat
	/**
	 * Ticks de mon poison (pur ou d'item mixte) à la statistique de la table (somme = `raw.magic`) : `poison[0]` tombe au début du prochain tour de la cible,
	 * avant qu'elle joue ; absent sans poison. Les dégâts IMMÉDIATS du combo sont `total − raw.magic` (le poison passe les boucliers).
	 */
	readonly poison?: readonly number[]
	/** Dégâts nets des boucliers de la cible, moins le soin que mes tirs lui rendent (`heal`) : le critère de classement. */
	readonly total: number
	/**
	 * Soin que les lancers du combo rendent à la cible (`BookItem.heal`, fiche 142), non plafonné, déjà retranché de `total` ; `healLast` : celui
	 * du dernier lancer qui soigne dans l'ordre joué (puces, puis armes), qui ne vient pas si ce lancer la tue (`BeamFacts.blowOf`). Absents : 0.
	 */
	readonly heal?: number
	readonly healLast?: number
	/** Nombre de features DAMAGE touchées (pour le bouclier absolu). */
	readonly hitCount: number
	/**
	 * Plus grand jet du combo sur la cible de sa table (fiche 187) : somme des `peakOf` de ses lancers, infinie si l'un dépend de l'ordre ou
	 * d'autre chose que la table. Borne de `BeamKill.killOdds` (P = 0 sans calcul). Absent : aucune borne.
	 */
	readonly peak?: number
	/** PT dépensés, changement d'arme compris (1 PT si l'arme n'est pas en main). */
	readonly tp: number
	readonly weaponShots: number
	/** Portée utile du combo : intersection des portées (max des min, min des max ; au-delà du rayon d'auto-touche) ; ligne de vue dès qu'un item la veut. */
	readonly minRange: number
	readonly maxRange: number
	readonly needsLos: boolean
}

const NO_DAMAGE: DamageByStat = { strength: 0, magic: 0, fixed: 0 }
export const EMPTY_COMBO: Combo = {
	items: [], raw: NO_DAMAGE, total: 0, hitCount: 0, tp: 0, weaponShots: 0, minRange: 0, maxRange: Infinity, needsLos: false, peak: 0
}

export interface BookQuery {
	/** Distance de Manhattan tireur-cible. */
	readonly distance: number
	readonly los: boolean
	/** `SHAPE` : voir `shapeOf`. */
	readonly shape: number
	/** PT disponibles (≤ `book.maxTp`, sinon la lecture se fait à `maxTp`). */
	readonly tp: number
	/** Items disponibles, un bit par indice d'item : armes toujours, puces sans cooldown (voir `CombatBook.maskOf`). */
	readonly mask: number
	/** Indice de l'arme en main, -1 si aucune. */
	readonly held: number
	/** Arme du combo : `ANY` (défaut : le meilleur de puces seules, une arme ou DEUX armes différentes, avec puces), `NONE` (puces seules) ou un indice d'arme (cette arme seule). */
	readonly weapon?: number
}

export const ANY = -2
export const NONE = -1

interface State {
	readonly total: number
	readonly strength: number
	readonly magic: number
	readonly fixed: number
	readonly hitCount: number
	readonly shots: number
	readonly tp: number
	readonly items: readonly number[]
	/** Force posée sur moi par les tirs d'arme à bonus déjà joués (`selfGain`) : la lisent les tirs suivants. */
	readonly gained: number
	/** Vulnérabilité posée sur la cible par les lancers déjà joués (`BookItem.poses`) : la lisent les lancers suivants. */
	readonly posed: Posed
}

const EMPTY_STATE: State = { total: 0, strength: 0, magic: 0, fixed: 0, hitCount: 0, shots: 0, tp: 0, items: [], gained: 0, posed: NOT_POSED }
const STATS_KEY = (stats: Stats): string => `${stats.strength}|${stats.magic}|${stats.critical ?? 0}`

export class CombatBook {
	readonly items: readonly BookItem[]
	readonly maxTp: number
	/** Clé d'invalidation des items et de `maxTp` : un livre construit avec une autre clé est périmé. */
	readonly key: string
	/** Plus grande portée max des items, hors échange de places (`swapBits`) : au-delà, aucun combo. */
	readonly maxDistance: number
	/** Unités de travail comptées (itérations élémentaires), pour mesurer le coût de construction : pas des opérations du jeu. */
	work = 0
	/** Items d'éclaboussure par puce de zone (vide sans puce de zone ou sans `withSplashItems`). */
	readonly splashGroups: readonly SplashGroup[]
	/** Une arme au moins pose un bonus de force sur son lanceur (`BookItem.self`) ; faux : rien n'en lit. */
	readonly selfBoosted: boolean
	/** Un item au moins a un effet sur moi (`BookItem.onMe`) ; faux : `selfHurtOf` n'est jamais appelé. */
	readonly hurtsMe: boolean
	/**
	 * Items contre une invocation, même rang que `items` (contre un poireau) : présents seulement si les cibles d'une feature distinguent
	 * les deux sortes (`reachesTarget` ; burning : dégâts sur les invocations seules). Une table par sorte (`Shield.summoned`).
	 */
	readonly summonItems?: readonly BookItem[]
	/** Un item au moins fait des dégâts selon mes PV (`BookItem.life`) : la clé des tables lit `Stats.life`. */
	readonly lifeScaled: boolean
	/** Un item au moins a un coup multiplié par le nombre de cibles (`BookItem.multiplied`) : la clé des tables lit `Shield.counts`. */
	readonly multiplies: boolean
	/** Un item au moins soigne sa cible (`BookItem.heal`, `rawHeal`) : la clé des tables lit `Stats.wisdom`. */
	readonly healsTarget: boolean
	/** Items qui posent une vulnérabilité sur la cible (`BookItem.poses`), bits ; 0 : la table n'en lit aucune. */
	readonly posing: number
	/** Items qui posent une entrave sur la cible (`BookItem.shackles`, fiche 143), bits ; 0 : aucune (rien n'est relu). */
	readonly shackling: number
	/** Un item pose un poison qui se propage (Covid, entrave « contagion ») : ma case finale près de sa cible est relue (`BookContagion.ts`). */
	readonly contagious: boolean
	/** Items sans effet sur un poireau (`inertOf`), sur une invocation : jamais proposés par leur table. */
	readonly inertLeek: number
	readonly inertSummon: number
	/**
	 * Items d'entrave seule, de vie max ôtée seule ou de vulnérabilité sans dégâts (`BookItem.shackles`, `nova`, `poses`, sans dégâts ni mise à
	 * mort), contre un poireau, contre une invocation, bits : lancés par leur propre candidat (`BeamBind.ts`) ; inertes pour la table, sauf une
	 * vulnérabilité, qu'elle lit avant un tir du même tour. 0 : aucun (rien de plus n'est lu).
	 */
	readonly bindLeek: number
	readonly bindSummon: number
	/** Un item au moins retire de la vie max à sa cible (`BookItem.nova`, fiche 145) : `nextState` la relit. */
	readonly novas: boolean
	/** Items sans mise à mort (`BookItem.kill`, fiche 145), bits : retirés des utilisables contre une cible invincible (`Shield.invincible`). */
	readonly mortal: number
	/**
	 * Items d'échange de places (`BookItem.swap`, Inversion), bits : hors de tout masque par défaut (`maskOf`) et de `maxDistance` ; seul
	 * `BookSwap.ts` les ajoute à sa lecture. 0 : aucun.
	 */
	readonly swapBits: number
	/**
	 * Armes qui repoussent leur cible (`BookItem.repels`, Lance solaire), bits : 2e arme d'un combo à deux armes (`CombatTable.build`), aucune suite
	 * après elles (`BeamFollow`) ; le déplacement n'est pas simulé. 0 : aucune.
	 */
	readonly repelBits: number
	/** Un item au moins me soigne à chaque lancer (`BookItem.selfHeal`) : `BeamEnv.selfHealing`, lu par `BeamFacts.ownHealOf`. */
	readonly selfHealing: boolean
	/** Un item au moins pose une entrave de sagesse (Lavage de cerveau) : `nextState` relit le soin de sa cible (`BeamShackle.wisdomKeepOf`). */
	readonly wisdomBinding: boolean
	private readonly classUsable: Int32Array
	private readonly weaponBits: number
	private readonly splashBits: number
	private readonly tables = new Map<string, CombatTable>()
	/** Base des clés de ligne de `CombatTable` : plus que tout indice d'arme en main (+ 1) et d'option d'arme (+ 2). */
	readonly rowRadix: number
	/** Tables construites depuis la création du livre (mesure). */
	tablesBuilt = 0

	constructor(items: readonly BookItem[], maxTp: number, summonItems?: readonly BookItem[]) {
		this.items = items
		if (summonItems !== undefined && summonItems.length === items.length) this.summonItems = summonItems
		const all = this.summonItems === undefined ? items : [...items, ...this.summonItems]
		this.lifeScaled = all.some((item) => item.life !== undefined)
		this.multiplies = all.some((item) => item.multiplied !== undefined)
		this.healsTarget = all.some((item) => item.heal !== undefined || item.rawHeal !== undefined)
		this.novas = all.some((item) => item.nova !== undefined)
		this.wisdomBinding = all.some((item) => item.shackles?.some((step) => step.stat === "wisdom") === true)
		const inert = (list: readonly BookItem[]): number =>
			list.reduce((bits, item, i) => item.hits.length === 0 && item.poses === undefined && item.kill !== true ? bits | (1 << i) : bits, 0)
		this.posing = all.reduce((bits, item, i) => item.poses !== undefined ? bits | (1 << (i % items.length)) : bits, 0)
		this.shackling = all.reduce((bits, item, i) => item.shackles !== undefined ? bits | (1 << (i % items.length)) : bits, 0)
		this.contagious = all.some((item) => item.shackles?.some((step) => step.stat === "contagion") === true)
		this.inertLeek = inert(items)
		this.inertSummon = this.summonItems === undefined ? this.inertLeek : inert(this.summonItems)
		// Vulnérabilité sans dégâts (Électriseur mystérieux, J-Laser) : aussi candidate seule, sa valeur se lit aux tours simulés suivants
		// (`BeamNext.exposedAfter`) ; la table ne la retient qu'avant un tir du même tour.
		const binding = (list: readonly BookItem[]): number => list.reduce((bits, item, i) =>
			(item.shackles !== undefined || item.nova !== undefined || item.poses !== undefined) &&
			item.splash === undefined && item.hits.length === 0 && item.kill !== true ? bits | (1 << i) : bits, 0)
		this.bindLeek = binding(items)
		this.bindSummon = this.summonItems === undefined ? this.bindLeek : binding(this.summonItems)
		// Fiche 145 : contre une cible invincible, seuls les items qui la tuent (`BookItem.kill`) agissent.
		this.mortal = all.reduce((bits, item, i) => item.kill === true ? bits : bits | (1 << (i % items.length)), 0)
		this.maxTp = Math.max(0, Math.floor(maxTp))
		this.key = CombatBook.keyOf(items, this.maxTp)
		this.rowRadix = items.length + 3
		let maxDistance = 0
		let weaponBits = 0
		let splashBits = 0
		let swapBits = 0
		let repelBits = 0
		const groups = new Map<number, number[]>()
		items.forEach((item, i) => {
			// Échange (Inversion) : seul, aucun dégât ; ses tirs suivants sont ceux des autres items, à la même distance (`BookSwap.ts`).
			if (item.swap === true) swapBits |= 1 << i
			else maxDistance = Math.max(maxDistance, item.maxRange)
			// Arme : son tir direct seulement ; ses items d'éclaboussure sont ajoutés couple par couple, comme ceux des puces (`splashMaskOf`).
			if (item.isWeapon && item.splash === undefined) weaponBits |= 1 << i
			if (item.repels === true) repelBits |= 1 << i
			if (item.splash !== undefined) {
				splashBits |= 1 << i
				const levels = groups.get(item.splash.of)
				if (levels === undefined) groups.set(item.splash.of, [i])
				else levels.push(i)
			}
		})
		this.maxDistance = maxDistance
		this.weaponBits = weaponBits
		this.splashBits = splashBits
		this.swapBits = swapBits
		this.repelBits = repelBits
		this.selfHealing = items.some((item) => item.selfHeal !== undefined)
		this.splashGroups = [...groups].map(([of, levels]) => ({ of, levels }))
		this.selfBoosted = items.some((item) => item.self !== undefined)
		this.hurtsMe = items.some((item) => item.onMe !== undefined)
		// Classes (distance, ligne de vue, alignement) : seul compte l'ensemble des items utilisables, partagé entre classes.
		this.classUsable = new Int32Array((maxDistance + 1) * 2 * 3)
		for (let distance = 0; distance <= maxDistance; distance++) {
			for (let los = 0; los < 2; los++) {
				for (let shape = 0; shape < 3; shape++) {
					// Décalage représentatif : ligne (d, 0), diagonale (d/2, d/2), autre (d-1, 1) ; absent si impossible.
					const offset: [number, number] | null = shape === SHAPE.LINE ? [distance, 0] :
						shape === SHAPE.DIAGONAL ? (distance > 0 && distance % 2 === 0 ? [distance / 2, distance / 2] : null) :
						(distance >= 3 ? [distance - 1, 1] : null)
					let usable = 0
					if (offset !== null) {
						for (let i = 0; i < items.length; i++) {
							this.work++
							const item = items[i]!
							const selfHit = (item.selfRadius ?? 0) > 0 && distance <= item.selfRadius!
							if (distance >= item.minRange && distance <= item.maxRange && !selfHit && (los === 1 || !item.needsLos) &&
								isCellInLaunchPattern(item.launchType, offset[0], offset[1])) usable |= 1 << i
						}
					}
					this.classUsable[(distance * 2 + los) * 3 + shape] = usable
				}
			}
		}
	}

	static keyOf(items: readonly BookItem[], maxTp: number): string {
		return `${maxTp}#` + items.map((item) => [
			item.isWeapon ? "W" : "C", item.hits.join("+") + (item.highs === undefined ? "" : `/${item.highs.join("+")}`), item.cost, item.minRange, item.maxRange, item.needsLos ? 1 : 0,
			item.launchType ?? "-", item.uses, item.stat, item.cooldown ?? 0, item.poison === true ? "P" : "", item.selfRadius ?? 0,
			(item.splash === undefined ? "" : `S${item.splash.of}:${item.splash.distance}`) +
			(item.self === undefined ? "" : `B${item.self.gain}/${item.self.low}/${item.self.turns}/${item.self.stacks ? 1 : 0}`) +
			(item.ticks === undefined ? "" : `T${item.ticks.join("+")}${item.poisonOnce === true ? "O" : ""}`) +
			(item.onMe === undefined ? "" : `M${item.onMe.map((step) => `${step.kind}:${step.value}:${step.high}:${step.stacks ? 1 : 0}:${step.turns}`).join("+")}`) +
			(item.life === undefined ? "" : `L${item.life.map(Number).join("")}`) + (item.multiplied === undefined ? "" : `X${item.multiplied.map(Number).join("")}`) +
			(item.poses === undefined ? "" : `V${item.poses.map((step) => `${step.kind}:${step.value}:${step.low}:${step.stacks ? 1 : 0}:${step.turns}:${step.at}`).join("+")}`) +
			(item.heal === undefined && item.rawHeal === undefined ? "" : `H${item.heal ?? 0}/${item.rawHeal ?? 0}`) +
			(item.shackles === undefined ? "" : `E${item.shackles.map((step) => `${step.stat}:${step.min}:${step.max}:${step.scaled ? 1 : 0}:${step.turns}:${step.stacks ? 1 : 0}`).join("+")}`) +
			(item.kill === true ? "K" : "") + (item.nova === undefined ? "" : `N${item.nova}`) + (item.swap === true ? "X" : "") +
			(item.repels === true ? "R" : "") + (item.selfHeal === undefined ? "" : `G${item.selfHeal}`)
		].join(",")).join(";")
	}

	/**
	 * Masque des items disponibles : toutes les armes, et les puces pour lesquelles `ready` répond vrai (pas de cooldown), sans les items
	 * d'éclaboussure ni d'échange de places (`swapBits`).
	 */
	maskOf(ready: (item: BookItem, index: number) => boolean): number {
		let mask = this.weaponBits
		this.items.forEach((item, i) => { if (!item.isWeapon && item.splash === undefined && item.swap !== true && ready(item, i)) mask |= 1 << i })
		return mask
	}

	/**
	 * Items d'éclaboussure pour lesquels `ready` répond vrai (leur puce est prête ; ceux d'une arme le sont toujours, comme l'arme dans
	 * `maskOf`) : à ajouter au masque couple par couple.
	 */
	splashMaskOf(ready: (item: BookItem, index: number) => boolean): number {
		let mask = 0
		this.items.forEach((item, i) => { if ((this.splashBits & (1 << i)) !== 0 && (item.isWeapon || ready(item, i))) mask |= 1 << i })
		return mask
	}

	/**
	 * Indice de l'item du jeu derrière l'item `index` : celui de sa puce ou de son arme pour un item d'éclaboussure, le sien sinon. L'arme en
	 * main (`held`) est toujours notée par cet indice : tirer sur une case voisine avec l'arme en main ne coûte aucun changement d'arme.
	 */
	rootOf(index: number): number {
		return this.items[index]?.splash?.of ?? index
	}

	/** Items utilisables dans la classe (distance, ligne de vue, alignement), avant le masque de disponibilité. */
	usableAt(distance: number, los: boolean, shape: number): number {
		return this.classUsable[(distance * 2 + (los ? 1 : 0)) * 3 + shape]!
	}

	/** Table pour cet état de statistiques (mémoïsée : construite à la première lecture, une fois par état). */
	at(stats: Stats, shield: Shield = NO_SHIELD): CombatTable {
		// Mes PV, la sorte de la cible et les nombres de cibles ne font une autre table que si un item les lit.
		const key = `${STATS_KEY(stats)}|${shield.relative}|${shield.absolute}` + (this.lifeScaled ? `|L${stats.life ?? 0}` : "") +
			(this.healsTarget ? `|W${stats.wisdom ?? 0}` : "") +
			(this.summonItems !== undefined && shield.summoned === true ? "|S" : "") + (this.multiplies && shield.counts !== undefined ? `|C${shield.counts.join(",")}` : "") +
			(this.posing !== 0 && (shield.posedItems ?? 0) !== 0 ? `|P${shield.posedItems}` : "") + (shield.invincible === true ? "|I" : "")
		let table = this.tables.get(key)
		if (table === undefined) {
			this.tables.set(key, table = new CombatTable(this, stats, shield))
			this.tablesBuilt++
		}
		return table
	}

	/** Lecture à statistiques actuelles (raccourci de `at(stats).read(query)`). */
	read(stats: Stats, query: BookQuery, shield: Shield = NO_SHIELD): Combo {
		return this.at(stats, shield).read(query)
	}

	/**
	 * Lecture avec boosts actifs `offset` tours plus tard. Si les boosts changent le facteur d'items de statistiques
	 * différentes (force contre magie ou dégâts fixes), si la cible a un bouclier absolu (net non proportionnel) ou si une arme pose un
	 * bonus de force sur son lanceur (`selfBoosted` : le n-ième tir lit la force des précédents, les dégâts ne sont plus proportionnels à
	 * 1 + force / 100), le classement peut changer : la table de l'état virtuel est lue (construite une fois, mémoïsée). Sinon la table actuelle est lue et les dégâts reçoivent le facteur
	 * `boostFactor` de leur statistique ; `combo.raw` reste alors à statistiques actuelles, `raw` retourné est boosté.
	 */
	readBoosted(
		stats: Stats, boosts: readonly Boost[], query: BookQuery, offset = 0, shield: Shield = NO_SHIELD
	): { combo: Combo; raw: DamageByStat; net: number; rebuilt: boolean } {
		const resolved = this.resolveBoost(stats, boosts, offset, shield)
		const combo = resolved.table.read(query)
		return {
			combo, rebuilt: resolved.rebuilt, net: combo.total * resolved.netFactor,
			raw: resolved.rawStrength === 1 && resolved.rawMagic === 1 ? combo.raw : {
				strength: combo.raw.strength * resolved.rawStrength, magic: combo.raw.magic * resolved.rawMagic, fixed: combo.raw.fixed
			}
		}
	}

	/**
	 * Décide UNE fois (par variante de boost et cible, pas par case) quelle table lire et quels facteurs appliquer :
	 * `table` (actuelle ou de l'état virtuel), `netFactor` sur `Combo.total`, facteurs sur le brut par statistique.
	 */
	resolveBoost(
		stats: Stats, boosts: readonly Boost[], offset = 0, shield: Shield = NO_SHIELD
	): { table: CombatTable; netFactor: number; rawStrength: number; rawMagic: number; rebuilt: boolean } {
		const virtual = boostedStats(stats, boosts, offset)
		if (virtual.strength === stats.strength && virtual.magic === stats.magic) {
			return { table: this.at(stats, shield), netFactor: 1, rawStrength: 1, rawMagic: 1, rebuilt: false }
		}
		// Bouclier absolu, positif ou négatif (vulnérabilité), ou bonus de force par tir : le net n'est plus proportionnel à la statistique,
		// le facteur seul serait faux.
		if (shield.absolute !== 0 || this.selfBoosted || this.rankingMayChange(stats, virtual)) {
			return { table: this.at(virtual, shield), netFactor: 1, rawStrength: 1, rawMagic: 1, rebuilt: true }
		}
		const strength = boostFactor(stats.strength, virtual.strength - stats.strength)
		const magic = boostFactor(stats.magic, virtual.magic - stats.magic)
		const first = this.items[0]
		const factor = first === undefined ? 1 : first.stat === "strength" ? strength : first.stat === "magic" ? magic : 1
		return { table: this.at(stats, shield), netFactor: factor, rawStrength: strength, rawMagic: magic, rebuilt: false }
	}

	/**
	 * Le classement des combos peut-il changer ? Oui si les parts des items n'ont pas toutes le même facteur : dégâts (leur statistique) et
	 * poison d'un item mixte (magie).
	 */
	rankingMayChange(stats: Stats, virtual: Stats): boolean {
		const factorOf = (stat: ScaleStat): number => stat === "strength" ? boostFactor(stats.strength, virtual.strength - stats.strength) :
			stat === "magic" ? boostFactor(stats.magic, virtual.magic - stats.magic) : 1
		let factor: number | null = null
		const differs = (f: number): boolean => {
			if (factor === null) factor = f
			return Math.abs(f - factor) > 1e-9
		}
		for (const item of this.summonItems === undefined ? this.items : [...this.items, ...this.summonItems]) {
			if (differs(factorOf(item.stat))) return true
			if (item.ticks !== undefined && item.poison !== true && differs(factorOf("magic"))) return true
			// Coup selon mes PV, soin rendu à la cible : la force ne les change pas.
			if ((item.life !== undefined || item.heal !== undefined || item.rawHeal !== undefined) && differs(1)) return true
		}
		return false
	}

	/** Oublie les tables mémoïsées (changement d'items : construire plutôt un nouveau livre). */
	clear(): void { this.tables.clear() }

	/**
	 * Meilleur combo à `maxTp` budgets pour (items utilisables, arme en main, armes du combo) : tableau indexé par PT. `weapons` =
	 * armes jouées DANS CET ORDRE (aucune : puces seules ; une ou deux : au moins un tir de chacune). La 1re arme coûte 1 PT de changement si
	 * elle n'est pas `held`, la 2e toujours 1 : l'arme en main vient donc en premier, sauf une arme qui repousse (`repelBits`), toujours 2e.
	 * Bonus de force sur le lanceur (`BookItem.self`) : le n-ième tir d'une arme lit la force de ses n − 1 tirs d'avant et de ceux de
	 * la 1re arme (`State.gained`) ; le 1er tir ne lit pas le sien (le moteur pose les dégâts avant le bonus). Les puces, lancées avant
	 * les tirs (`TacticalExecution.ts`), lisent `stats` : la table est exacte pour l'ordre joué (puces, 1re arme, 2e arme).
	 */
	buildOption(stats: Stats, shield: Shield, usable: number, held: number, weapons: readonly number[], items: readonly BookItem[] = this.items): Array<State | null> {
		const posing: number[] = []
		if ((this.posing & usable) !== 0) items.forEach((item, i) => { if (!item.isWeapon && (usable & (1 << i)) !== 0 && item.poses !== undefined) posing.push(i) })
		if (posing.length === 0) return this.knapsack(stats, shield, usable, held, weapons, items, EMPTY_STATE)
		return this.posingOption(stats, shield, usable, held, weapons, items, posing)
	}

	/**
	 * `buildOption` avec des puces qui posent une vulnérabilité (`posing`) : maximum exact sur leurs nombres de lancers et leur ordre
	 * (programmation dynamique sur les vecteurs de lancers, comme `vulnerablePlan` côté carte : la vulnérabilité avant un lancer ne dépend
	 * que des lancers d'avant), puis, pour chaque vecteur, le sac à dos des autres puces et des armes (`knapsack`) part de ces lancers, joués
	 * en premier : les autres les lisent tous. Coût : Π (lancers permis + 1) sacs à dos. À total égal, le vecteur le moins chargé.
	 */
	private posingOption(
		stats: Stats, shield: Shield, usable: number, held: number, weapons: readonly number[], items: readonly BookItem[], posing: readonly number[]
	): Array<State | null> {
		const { maxTp } = this
		let rest = usable
		for (const index of posing) rest &= ~(1 << index)
		const carried = shield.posedItems ?? 0
		const limits = posing.map((index) => Math.min(items[index]!.uses, Math.floor(maxTp / items[index]!.cost)))
		const strides: number[] = []
		let size = 1
		for (const limit of limits) { strides.push(size); size *= limit + 1 }
		const value: number[] = new Array(size).fill(Number.NaN)
		const spent: number[] = new Array(size).fill(Number.NaN)
		const posedAt: Posed[] = new Array(size).fill(NOT_POSED)
		const last: number[] = new Array(size).fill(-1)
		const counts = posing.map(() => 0)
		const best: Array<State | null> = new Array(maxTp + 1).fill(null)
		for (let v = 0; v < size; v++) {
			if (v > 0) {
				for (let j = 0; j < posing.length; j++) { if (counts[j]! < limits[j]!) { counts[j]!++; break } counts[j] = 0 }
				const first = counts.findIndex((n) => n > 0)
				const cost = spent[v - strides[first]!]! + items[posing[first]!]!.cost
				if (!(cost <= maxTp)) continue
				spent[v] = cost
				for (let j = 0; j < posing.length; j++) {
					const previous = v - strides[j]!
					if (counts[j] === 0 || Number.isNaN(value[previous]!)) continue
					this.work++
					const index = posing[j]!
					const cast = castOf(items[index]!, stats, shield, shield.counts?.[index] ?? 1, posedAt[previous]!, counts[j] === 1 && (carried & (1 << index)) === 0)
					const total = value[previous]! + cast.net + cast.once
					if (Number.isNaN(value[v]!) || total > value[v]!) { value[v] = total; last[v] = j; posedAt[v] = cast.after }
				}
				if (Number.isNaN(value[v]!)) continue
			} else { value[0] = 0; spent[0] = 0 }
			// Lancers du vecteur dans le meilleur ordre, rejoués pour l'état de départ du sac à dos.
			const order: number[] = []
			for (let at = v; at > 0; at -= strides[last[at]!]!) order.push(posing[last[at]!]!)
			order.reverse()
			let start = EMPTY_STATE
			for (const index of order) {
				const item = items[index]!
				const cast = castOf(item, stats, shield, shield.counts?.[index] ?? 1, start.posed, !start.items.includes(index) && (carried & (1 << index)) === 0)
				start = this.extend(start, item, cast.net + cast.once, cast.direct, index, 1, false, 0, 0, cast.poison + cast.once, cast.after)
			}
			const out = this.knapsack(stats, shield, rest, held, weapons, items, start)
			for (let tp = 0; tp <= maxTp; tp++) {
				const state = out[tp]!
				if (state !== null && (best[tp] === null || state.total > best[tp]!.total)) best[tp] = state
			}
		}
		return best
	}

	/**
	 * Sac à dos de `buildOption` depuis l'état `start` (lancers déjà joués, `posingOption` ; sinon l'état vide) : armes, puis puces
	 * ajoutées au combo, jouées avant les armes (elles lisent la vulnérabilité de `start`, les armes celle de tous les lancers d'avant).
	 */
	private knapsack(
		stats: Stats, shield: Shield, usable: number, held: number, weapons: readonly number[], items: readonly BookItem[], start: State
	): Array<State | null> {
		const { maxTp } = this
		const countOf = (index: number): number => shield.counts?.[index] ?? 1
		const carried = shield.posedItems ?? 0
		let states: Array<State | undefined> = new Array(maxTp + 1)
		states[start.tp] = start
		// Combo à arme : seuls des états avec au moins un tir de chaque arme (un état sans arme au même coût exact masquerait le combo à arme).
		for (let w = 0; w < weapons.length; w++) {
			const option = weapons[w]!
			const weapon = items[option]!
			// 2e arme : la 1re est en main après ses tirs, même si celle-ci était en main au début du tour (arme qui repousse, `build`).
			const equip = w > 0 || this.rootOf(option) !== held ? 1 : 0
			const cast = castOf(weapon, stats, shield, countOf(option))
			const next: Array<State | undefined> = new Array(maxTp + 1)
			for (let cost = 0; cost <= maxTp; cost++) {
				const base = states[cost]
				if (base === undefined) continue
				const limit = Math.min(weapon.uses, Math.floor((maxTp - cost - equip) / weapon.cost))
				// Force du tir variable (bonus de cette arme ou de la 1re) ou vulnérabilité de la cible (posée par les lancers d'avant ou par
				// cette arme) : dégâts sommés tir par tir.
				const exact = weapon.self !== undefined || base.gained !== 0 || weapon.poses !== undefined || base.posed !== NOT_POSED
				let net = 0
				let brut = 0
				let poison = 0
				let posed = base.posed
				for (let shots = 1; shots <= limit; shots++) {
					this.work++
					const at = cost + equip + shots * weapon.cost
					if (exact) {
						// Critique espéré compris (avant : perdu dans cette branche, épée large sans critique).
						const force = { ...stats, strength: stats.strength + base.gained + selfGain(weapon, shots - 1) }
						const shot = castOf(weapon, force, shield, countOf(option), posed, shots === 1 && (carried & (1 << option)) === 0)
						posed = shot.after
						net += shot.net
						brut += shot.direct
						poison += shot.poison
						if (base.total + net + shot.once > (next[at]?.total ?? -1)) {
							next[at] = this.extend(base, weapon, net + shot.once, brut, option, shots, true, equip, base.gained + selfGain(weapon, shots), poison + shot.once, posed)
						}
					} else if (base.total + cast.net * shots + cast.once > (next[at]?.total ?? -1)) {
						next[at] = this.extend(base, weapon, cast.net * shots + cast.once, cast.direct * shots, option, shots, true, equip, base.gained, cast.poison * shots + cast.once)
					}
				}
			}
			states = next
		}
		for (let i = 0; i < items.length; i++) {
			const chip = items[i]!
			if (chip.isWeapon || (usable & (1 << i)) === 0) continue
			// Jouée avant les armes : elle lit la vulnérabilité des lancers de `start` (puces qui en posent), pas celle des armes.
			const one = castOf(chip, stats, shield, countOf(i), start.posed)
			const casts = Math.min(chip.uses, Math.floor(maxTp / chip.cost))
			for (let cast = 0; cast < casts; cast++) {
				const next = states.slice()
				let improved = false
				for (let cost = 0; cost + chip.cost <= maxTp; cost++) {
					this.work++
					const state = states[cost]
					if (state === undefined) continue
					// Poison non cumulable : compté au premier lancer de la puce dans l'état seulement.
					const once = one.once > 0 && !state.items.includes(i) ? one.once : 0
					const total = state.total + one.net + once
					if (total > (next[cost + chip.cost]?.total ?? -1)) {
						next[cost + chip.cost] = this.extend(state, chip, one.net + once, one.direct, i, 1, false, 0, state.gained, one.poison + once)
						improved = true
					}
				}
				if (!improved) break
				states = next
			}
		}
		// Meilleur état de coût ≤ T (le moins de PT à total égal) ; un combo à arme exige au moins un tir.
		const best: Array<State | null> = []
		let current: State | null = null
		for (let cost = 0; cost <= maxTp; cost++) {
			this.work++
			const state = states[cost]
			if (state !== undefined && state.total > 0 && (weapons.length === 0 || state.shots > 0) &&
				(current === null || state.total > current.total)) current = state
			best.push(current)
		}
		return best
	}

	/**
	 * `base` suivi de `count` lancers de l'item : `damage` et `raw` sont leurs totaux (net, et brut de sa statistique), `gained` la force posée
	 * après eux, `poison` le brut du poison de ses lancers hors `raw` (item mixte, poison non cumulable : magie).
	 */
	private extend(
		base: State, item: BookItem, damage: number, raw: number, index: number, count: number, weapon = true, equip = 0, gained = base.gained, poison = 0,
		posed = base.posed
	): State {
		const items = base.items.slice()
		for (let n = 0; n < count; n++) items.push(index)
		return {
			total: base.total + damage,
			strength: base.strength + (item.stat === "strength" ? raw : 0),
			magic: base.magic + (item.stat === "magic" ? raw : 0) + poison,
			fixed: base.fixed + (item.stat === "fixed" ? raw : 0),
			hitCount: base.hitCount + (item.poison === true ? 0 : item.hits.length) * count,
			shots: base.shots + (weapon ? count : 0),
			tp: base.tp + item.cost * count + equip,
			items, gained, posed
		}
	}

	comboOf(state: State | null, items: readonly BookItem[] = this.items, stats?: Stats, peaks?: readonly number[]): Combo {
		if (state === null) return EMPTY_COMBO
		// Soin rendu à la cible (fiche 142) : ses lancers dans l'ordre joué (puces, puis armes), celui du dernier à part.
		let heal = 0
		let healLast = 0
		if (this.healsTarget && stats !== undefined) {
			for (const chips of [true, false]) {
				for (const index of state.items) {
					const item = items[index]!
					if (item.isWeapon === chips) continue
					const one = healOnTarget(item, stats)
					if (one > 0) { heal += one; healLast = one }
				}
			}
		}
		let minRange = 0
		let maxRange = Infinity
		let needsLos = false
		let ticks: number[] | null = null
		let base = 0
		let peak = 0
		for (let at = 0; at < state.items.length; at++) {
			const index = state.items[at]!
			const item = items[index]!
			if (peaks !== undefined) peak += peaks[index]!
			minRange = Math.max(minRange, item.minRange, item.selfRadius ? item.selfRadius + 1 : 0)
			maxRange = Math.min(maxRange, item.maxRange)
			needsLos ||= item.needsLos
			// Poison non cumulable : les ticks du premier lancer de l'item seulement (comme la table).
			if (item.ticks !== undefined && (item.poisonOnce !== true || state.items.indexOf(index) === at)) {
				const into: number[] = ticks ??= []
				item.ticks.forEach((tick, i) => { into[i] = (into[i] ?? 0) + tick; base += tick })
			}
		}
		// Ticks à la magie de la table : même facteur que le total du poison (`raw.magic`, poison pur et poison des items mixtes).
		const poison = ticks === null || !(base > 0) ? null : ticks.map((tick) => tick * state.magic / base)
		return {
			items: state.items, raw: { strength: state.strength, magic: state.magic, fixed: state.fixed },
			total: state.total, hitCount: state.hitCount, tp: state.tp, weaponShots: state.shots,
			minRange, maxRange, needsLos, ...(poison === null ? {} : { poison }), ...(heal > 0 ? { heal, healLast } : {}), ...(peaks === undefined ? {} : { peak })
		}
	}
}

/** Lecture par index pour un état de statistiques. */
export class CombatTable {
	private readonly cache = new Map<number, Array<Combo>>()
	/** Items de la table : contre une invocation, ceux du livre pour elle (`CombatBook.summonItems`) ; sinon ceux contre un poireau. */
	readonly items: readonly BookItem[]
	/** Items sans effet sur cette sorte de cible (`inertOf`) : retirés des utilisables. */
	private readonly inert: number
	/** Plus grand jet d'un lancer de chaque item sur la cible de la table (`peakOf`), sommé par combo (`Combo.peak`). */
	private readonly peaks: readonly number[]

	constructor(private readonly book: CombatBook, readonly stats: Stats, readonly shield: Shield) {
		const summon = shield.summoned === true && book.summonItems !== undefined
		this.items = summon ? book.summonItems! : book.items
		this.inert = (summon ? book.inertSummon : book.inertLeek) | (shield.invincible === true ? book.mortal : 0)
		this.peaks = this.items.map((item, index) => peakOf(item, stats, shield, shield.counts?.[index] ?? 1))
	}

	read(query: BookQuery): Combo {
		const book = this.book
		const distance = query.distance
		if (!(distance >= 0 && distance <= book.maxDistance) || !(query.tp > 0)) return EMPTY_COMBO
		const tp = Math.min(Math.floor(query.tp), book.maxTp)
		const usable = book.usableAt(distance, query.los, query.shape) & query.mask & ~this.inert
		const option = query.weapon ?? ANY
		const key = ((usable * book.rowRadix + query.held + 1) * book.rowRadix) + option + 2
		let row = this.cache.get(key)
		if (row === undefined) this.cache.set(key, row = this.build(usable, query.held, option))
		return row[tp]!
	}

	/**
	 * Ligne mémoïsée de `read` pour la même requête sans les PT : indice T = meilleur combo de coût ≤ T (0 à `maxTp`), la même que
	 * `read` lit ; null hors des distances de la table. Sert à trouver le combo le moins cher qui atteint un seuil (`BookBeam.ts`).
	 */
	row(query: Omit<BookQuery, "tp">): readonly Combo[] | null {
		const book = this.book
		if (!(query.distance >= 0 && query.distance <= book.maxDistance)) return null
		const usable = book.usableAt(query.distance, query.los, query.shape) & query.mask & ~this.inert
		const option = query.weapon ?? ANY
		const key = ((usable * book.rowRadix + query.held + 1) * book.rowRadix) + option + 2
		let row = this.cache.get(key)
		if (row === undefined) this.cache.set(key, row = this.build(usable, query.held, option))
		return row
	}

	private build(usable: number, held: number, option: number): Combo[] {
		const book = this.book
		// ANY : puces seules, chaque arme seule, puis chaque PAIRE d'armes (l'arme en main d'abord). Ordre = départage des égalités :
		// à total égal, le combo le plus simple (moins d'armes) gagne. Arme qui repousse (`repelBits`) : toujours 2e, aucun tir après le sien
		// sur une cible déplacée ; deux telles armes : pas de paire.
		const options: number[][] = option === ANY ? [[]] : [option === NONE ? [] : [option]]
		if (option === ANY) {
			const weapons: number[] = []
			book.items.forEach((item, i) => { if (item.isWeapon && (usable & (1 << i)) !== 0) weapons.push(i) })
			for (const i of weapons) options.push([i])
			const repel = book.repelBits
			for (let a = 0; a < weapons.length; a++) {
				for (let b = a + 1; b < weapons.length; b++) {
					const first = weapons[a]!
					const second = weapons[b]!
					// Tir direct et tir sur une case voisine d'une même arme (`splash`) : la même arme, jamais une paire.
					if (book.rootOf(first) === book.rootOf(second)) continue
					if (repel === 0) {
						const pair = book.rootOf(second) === held ? [second, first] : [first, second]
						options.push(pair)
						// Arme qui pose une vulnérabilité (`posing`, Électriseur mystérieux, J-Laser) en 2e : ses tirs ne servent pas l'autre arme du
						// tour. L'ordre inverse est aussi essayé (1 PT de changement d'arme de plus si elle n'est pas en main) ; le total le départage.
						if ((book.posing & (1 << book.rootOf(pair[1]!))) !== 0) options.push([pair[1]!, pair[0]!])
						continue
					}
					const late = (repel & (1 << first)) !== 0
					if (late && (repel & (1 << second)) !== 0) continue
					options.push(late ? [second, first] : (repel & (1 << second)) !== 0 || book.rootOf(second) !== held ? [first, second] : [second, first])
				}
			}
		} else if (option >= 0 && (usable & (1 << option)) === 0) return new Array(book.maxTp + 1).fill(EMPTY_COMBO)
		const vectors = options.map((o) => book.buildOption(this.stats, this.shield, usable, held, o, this.items))
		const row: Combo[] = []
		for (let tp = 0; tp <= book.maxTp; tp++) {
			let best: State | null = null
			for (const vector of vectors) {
				const state = vector[tp]!
				if (state !== null && (best === null || state.total > best.total)) best = state
			}
			row.push(book.comboOf(best, this.items, this.stats, this.peaks))
		}
		return row
	}
}
