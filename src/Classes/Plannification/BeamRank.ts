// @version:5.8
// file version: 9
import type { BeamNode, Pending, Rank, TurnStep } from "./BeamTypes.js"
import type { BeamEnv } from "./BeamEnv.js"
import { blowOf } from "./BeamFacts.js"

/** Rang des étapes et des candidats du faisceau (`betterStep`, `selectTop`) et choix des nœuds gardés à chaque niveau. */

/**
 * Score, puis moindre danger de la case (avant mes boucliers), moins de PT (même score et même case : ne rien lancer l'emporte sur un lancer
 * sans valeur, comme un casque sur un bulbe), moins de PM.
 */
export function betterStep(a: Rank, b: Rank): number {
	return b.score - a.score || a.danger - b.danger || a.tpUsed - b.tpUsed || a.beforeMp + a.afterMp - b.beforeMp - b.afterMp
}

/**
 * L'étape gagne le combat : le dernier ennemi meurt à coup sûr (`outcome.won`, `BeamKill.sureKill` : son jet minimal le tue) et je survis
 * à mes propres tirs (une étape gagnante n'est mortelle que si `self` me tue : les deux camps meurent). Une mise à mort au jet incertain
 * (`TurnStep.win`, 0 < P < 1) n'y entre pas : P n'agit que sur le score, et l'étape garde la létalité de son monde raté (décision de
 * l'éleveur du 30 novembre, fiche 119).
 */
function winsFight(step: TurnStep | undefined): boolean {
	return step !== undefined && step.outcome.won && !step.lethal
}

/**
 * Étapes du TOUR JOUÉ seulement : l'étape qui gagne le combat (`winsFight`) d'abord, puis `betterStep`. Le combat s'arrête dès qu'une seule
 * équipe vit (moteur : `State.isFinished`) : rien de ce qu'une autre étape promet (soin, invocation, progrès, tours simulés) ne vaut
 * après. C'est un rang parce qu'aucune constante du score ne borne ces promesses. Les tours simulés gardent `betterStep` : une victoire
 * seulement imaginée ne passe devant rien.
 */
export function betterPlayedStep(a: TurnStep, b: TurnStep): number {
	return Number(winsFight(b)) - Number(winsFight(a)) || (winsFight(a) ? betterWin(a, b) : betterStep(a, b))
}

/** Marge moyenne d'une étape gagnante : dégâts moyens (critiques compris) sur PV, la plus petite de ses cibles. */
function marginOf(step: TurnStep): number {
	const first = step.target === null ? 0 : blowOf(step.target, step.combo, step.net).before / step.target.life
	return step.follow === null ? first
		: Math.min(first, blowOf(step.follow.target, step.follow.combo, step.follow.net).before / step.follow.target.life)
}

/**
 * Entre deux étapes gagnantes du tour joué (`won` : jet minimal, ou marge sur la moyenne à défaut, poison ou soin rendu, fiche 119) :
 * d'abord celle dont le jet minimal tue (`TurnStep.certain`), puis le moindre danger de la case finale (si le jet échoue), la plus grande marge moyenne, le moins de PM, puis
 * le score. Pas le score d'abord : il ne diffère que par des crédits sans valeur une fois le combat gagné (soin, soutien) ; ni le
 * moins de PT : ceux qui restent ne servent à rien dans un tour qui gagne.
 */
function betterWin(a: TurnStep, b: TurnStep): number {
	return Number(b.certain) - Number(a.certain) || a.danger - b.danger || marginOf(b) - marginOf(a) ||
		a.beforeMp + a.afterMp - b.beforeMp - b.afterMp || b.score - a.score
}

/**
 * Les `width` meilleurs éléments de clés distinctes, DIVERSIFIÉS : d'abord le meilleur de chaque groupe d'actions (sans cela,
 * des cases équivalentes occupent tout le faisceau et un plan qui investit, comme un boost, est élagué avant de payer), puis
 * les suivants par score. Le résultat est trié par `compare`, à égalité dans l'ordre d'arrivée : celui d'un tri stable de `items` suivi
 * de ces deux passes. Fiche 135 : choisis en un passage (environ une comparaison par élément), sans trier ni réordonner `items` ; le tri
 * du puits du niveau 1 coûtait jusqu'à 185 108 opérations modélisées sans contrôle du budget (652 étapes, combat 55167566 tour 18).
 * Précondition : deux éléments de même clé ont le même groupe (étape : clé = cases + groupe ; nœud : chemin des clés de ses étapes).
 * `groupOf` : groupe de diversité d'un élément (défaut : `group`) ; au tour joué, les réductions d'effets n'en forment qu'un (`releaseGroupOf`).
 */
export function selectTop<T extends { key: string; group: string }>(
	items: readonly T[], width: number, compare: (a: T, b: T) => number, groupOf?: (item: T) => string
): T[] {
	const top = bestOf(items, width, compare, true, null, groupOf)
	// Moins de groupes que de places : les suivants de clés distinctes, hors des clés des meilleurs de groupe.
	if (top.length < width) {
		const taken = new Set<string>()
		for (const item of top) taken.add(item.key)
		top.push(...bestOf(items, width - top.length, compare, false, taken))
	}
	return top.sort(compare)
}

/**
 * Les `count` meilleurs éléments (`compare`, puis l'arrivée), chacun le meilleur de son groupe (`byGroup` : `groupOf`, défaut `group`) ou
 * de sa clé, hors des clés `skip`, triés. Un groupe (ou une clé) sorti des `count` meilleurs n'y revient que par un élément meilleur que le
 * dernier gardé, donc meilleur que tous ceux qu'il avait déjà : le résultat est celui du tri complet.
 */
function bestOf<T extends { key: string; group: string }>(
	items: readonly T[], count: number, compare: (a: T, b: T) => number, byGroup: boolean, skip: ReadonlySet<string> | null,
	groupOf?: (item: T) => string
): T[] {
	const top: T[] = []
	if (count <= 0) return top
	const held = new Map<string, T>()
	for (const item of items) {
		if (skip !== null && skip.has(item.key)) continue
		const id = !byGroup ? item.key : groupOf === undefined ? item.group : groupOf(item)
		const current = held.get(id)
		if (current !== undefined) {
			if (!(compare(item, current) < 0)) continue
			top.splice(top.indexOf(current), 1)
		} else if (top.length >= count) {
			if (!(compare(item, top[count - 1]!) < 0)) continue
			const last = top.pop()!
			held.delete(!byGroup ? last.key : groupOf === undefined ? last.group : groupOf(last))
		}
		held.set(id, item)
		let at = top.length
		while (at > 0 && compare(item, top[at - 1]!) < 0) at--
		top.splice(at, 0, item)
	}
	return top
}

/**
 * Score d'une étape si son danger final était nul : le plafond de ce que ses actions peuvent valoir (hors repli, soin, bouclier), moins ce que
 * mes tirs m'infligent (`TurnOutcome.self`, sûr où que je finisse), ce qu'ils coûtent à mes entités amies (`TurnOutcome.allyLoss`) et le poison
 * posé sur moi qui tombe (fiche 204, `TurnStep.poisonLoss`, sûr où que je finisse, mondes déjà pesés). Sans exposition, pas de perte attendue :
 * le plafond de mes PV de la case (`TurnOutcome.lossCap`, fiche 131) ne compte pas. Mise à mort au jet incertain (fiche 119, `TurnStep.win`) :
 * P × note du monde gagné + (1 − P) × ce plafond du monde raté.
 */
export function ceilingOf(env: BeamEnv, step: TurnStep): number {
	const self = step.outcome.self
	const missed = env.objective.score({ ...step.outcome, exposed: 0, shield: 0, lossCap: undefined })
	const win = step.win
	return (win === undefined ? missed : win.chance * win.score + (1 - win.chance) * missed) - (self === undefined ? 0 : env.objective.sureLoss(self)) -
		(step.outcome.allyLoss ?? 0) - (step.poisonLoss === undefined ? 0 : env.objective.sureLoss(step.poisonLoss))
}

/** Ordre des candidats dans `sink` trié par `selectTop` : `betterStep`, puis l'ordre d'arrivée (tri stable). */
export function rankOrder(a: Rank & { readonly seq: number }, b: Rank & { readonly seq: number }): number {
	return betterStep(a, b) || a.seq - b.seq
}

/** Insère `item` à son rang (`rankOrder`) dans `list` s'il est parmi les `width` premiers. */
export function insertTop(list: Pending[], item: Pending, width: number): void {
	let at = list.length
	while (at > 0 && rankOrder(item, list[at - 1]!) < 0) at--
	if (at >= width) return
	list.splice(at, 0, item)
	if (list.length > width) list.pop()
}

/**
 * Éclaireur d'approche du tour 1 (fiche 115) : l'étape sans tir, non mortelle, sans boost, soin, bouclier, invocation ni soutien
 * d'allié, de plus grand progrès en marche vers la zone de tir (à progrès égal, moindre danger, puis `betterStep`), si ce progrès est
 * positif et si `kept` ne l'a pas déjà (même clé) ; null sinon. Sa note du seul tour 1 paie l'entrée dans le danger et la laissait hors
 * des gardées ; ce sont ses tours 2 et 3 qui la jugent (`runBeam`).
 */
export function scoutOf(sink: readonly TurnStep[], kept: readonly TurnStep[]): TurnStep | null {
	let scout: TurnStep | null = null
	for (const step of sink) {
		if (step.target !== null || step.lethal || step.boosts.length > 0 || step.supports.length > 0 || step.summon !== null || step.allyAid !== null) continue
		const progress = step.outcome.progress - (scout?.outcome.progress ?? Number.NEGATIVE_INFINITY)
		if (progress > 0 || (progress === 0 && (step.danger < scout!.danger || (step.danger === scout!.danger && betterStep(step, scout!) < 0)))) scout = step
	}
	return scout !== null && scout.outcome.progress > 0 && !kept.some((step) => step.key === scout!.key) ? scout : null
}

/**
 * Rang des nœuds : d'abord ceux dont le tour 1 gagne le combat (`winsFight`, même rang que les étapes du tour joué), puis le score (un tour 1
 * mortel y porte son coût de mort, `deathOf` : aucun rang à part, fiche 129), puis le danger du tour 1, puis ses PT (à score égal, ne
 * rien lancer l'emporte sur un lancer sans valeur). Deux tours 1 gagnants : `betterWin`, comme au tri des étapes (sans cela, le score
 * d'un soin inutile rendrait la tête au jet le plus faible).
 */
function betterNode(a: BeamNode, b: BeamNode): number {
	const first = a.steps[0]
	const second = b.steps[0]
	return Number(winsFight(second)) - Number(winsFight(first)) || (winsFight(first) ? betterWin(first!, second!)
		: b.score - a.score || (first?.danger ?? 0) - (second?.danger ?? 0) || (first?.tpUsed ?? 0) - (second?.tpUsed ?? 0))
}

/** Enchaînement fini : aucun ennemi vivant après son dernier tour ; `runBeam` ne le développe plus, son score est final. */
export function finished(node: BeamNode): boolean {
	return !node.state.enemies.some((enemy) => enemy.life > 0)
}

/**
 * Les `width` meilleurs nœuds (`betterNode`, diversité de `selectTop`). Fiche 180 : un enchaînement fini (`finished`) ne garde qu'une copie par
 * tour 1, la mieux classée. Une autre copie ne peut ni passer devant elle (score final) ni donner un autre plan (même tour 1, `planWithBook`) :
 * elle prendrait la place d'un autre enchaînement. Combat 55452070, tour 4 : quatre copies de destroyer × 2 gagnantes au tour simulé 2
 * remplissaient le faisceau avec une cinquième du même tour 1 ; niveau 3 jamais ouvert (`unanimous turn 1`), rockfall* + régénération
 * (807,7 au tour 3) jamais vu. Les copies non finies restent : leurs tours suivants peuvent encore différer. Le rang lit le score du nœud,
 * coût de mort compris : depuis la fiche 181, celui du tour suivant est lu dans les deux mondes (l'ennemi touche ou non, `deathAt`).
 */
export function selectNodes(nodes: BeamNode[], width: number): BeamNode[] {
	let best: Map<string, BeamNode> | null = null
	for (const node of nodes) {
		if (!finished(node)) continue
		const first = node.steps[0]?.key ?? ""
		const held = (best ??= new Map()).get(first)
		if (held === undefined || betterNode(node, held) < 0) best.set(first, node)
	}
	const kept = best === null ? nodes : nodes.filter((node) => !finished(node) || best!.get(node.steps[0]?.key ?? "") === node)
	return selectTop(kept, width, betterNode)
}
