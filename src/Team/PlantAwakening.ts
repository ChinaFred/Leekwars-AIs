// @version:5.8
// file version: 1
import { featuresOf, isHealType } from "../Classes/Context/ShotPlan.js"
import { aliveEnemies } from "../Classes/Context/Targets.js"
import { currentCooldownOf } from "../Classes/Plannification/BookCatalog.js"
import { log, LOG_CONTEXT } from "../Toolbox/Logger.js"

/**
 * ÉVEIL D'UNE PLANTE (16 décembre 2026, tournoi d'IA en équipe). Une plante à zone (Maïs, Piment : `awakeningZone` > 0, pont `objects.js` du
 * moteur 2.50) ne joue pas de tour : elle se réveille quand une entité entre dans sa zone, AU MILIEU du tour de cette entité, et y exécute la
 * fonction confiée à `summon` (`playBulbTurn`) dans le module de son invocateur. Le moteur (`BulbAI.runIA`) lui donne un compteur neuf, puis
 * AJOUTE ce qu'elle a dépensé aux opérations de son invocateur. Avec le tour complet d'un bulbe (observation, carte de danger, livre), le
 * poireau qui marche près de son Maïs dépassait son maximum et le moteur coupait son tour (erreur du rapport, action 1002) : manche Équipe du
 * tournoi d'IA de la semaine du 14 décembre, 39 tours coupés sur 218 avec notre Maïs en vie, 0 sur 241 sans (172 erreurs sur 200 combats à
 * la nuit officielle). Une plante joue donc ce tour simple, sans recherche ni état partagé (ni garde de temps, ni historique, ni mémoire) :
 *   - puce de soin pur (Sucre, Pop-corn) : sur l'allié vivant le plus blessé que le jeu permet ; lancée sur sa case (portée 0, zone autour
 *     d'elle), seulement si un allié blessé est dans sa zone ;
 *   - puce de dégâts ou de poison (Piquant, Capsaïcine) : sur l'ennemi vivant le moins en vie que le jeu permet ; sur sa case, seulement si un
 *     ennemi est dans sa zone ;
 *   - la plus chère d'abord, tant que PT et recharges le permettent (au plus `MAX_PLANT_CASTS` lancers).
 * Ligne `[Plant] #<id> awakening: <lancers>` (essentielle).
 */
export const MAX_PLANT_CASTS = 8

/** L'entité courante est-elle une plante à zone, donc dans un réveil ? */
export function isAwakening(me: Entity): boolean {
	const zone = me.awakeningZone
	return typeof zone === "number" && zone > 0
}

type PlantRole = "heal" | "hit" | null

/** Rôle d'une puce de plante : soin pur, dégâts ou poison, sinon aucun (jamais lancée). */
export function plantRoleOf(chip: Chip): PlantRole {
	const features = featuresOf(chip)
	if (features.length === 0) return null
	if (features.every((feature) => isHealType(feature.type))) return "heal"
	if (features.some((feature) => feature.type === Effect.DAMAGE || feature.type === Effect.POISON)) return "hit"
	return null
}

const missing = (entity: Entity): number => Math.max(0, entity.maxLife - entity.life)

/** Lance une puce prête de `me` sur la meilleure cible ; rend son libellé, ou null si aucune puce ne part. */
function castOne(me: Me, allies: readonly Entity[], enemies: readonly Entity[], zone: number): string | null {
	const chips = (me.chips ?? []).filter((chip) => currentCooldownOf(chip) === 0 && chip.cost <= me.tp).sort((a, b) => b.cost - a.cost)
	for (const chip of chips) {
		const role = plantRoleOf(chip)
		if (role === null) continue
		if (chip.maxRange === 0) {
			const near = role === "heal" ? allies.some((ally) => missing(ally) > 0 && me.distance(ally) <= zone)
				: enemies.some((enemy) => enemy.life > 0 && me.distance(enemy) <= zone)
			if (near && me.canUseChipOnCell(chip, me.cell) && me.useChipOnCell(chip, me.cell) > 0) return `${chip.name}@self`
			continue
		}
		const targets = role === "heal"
			? allies.filter((ally) => missing(ally) > 0).sort((a, b) => missing(b) - missing(a))
			: enemies.filter((enemy) => enemy.life > 0).sort((a, b) => a.life - b.life)
		for (const target of targets) {
			if (me.canUseChip(chip, target) && me.useChip(chip, target) > 0) return `${chip.name}>#${target.id}`
		}
	}
	return null
}

/** Réveil de la plante `me` : ses puces, sans recherche ; une ligne de journal. */
export function playPlantAwakening(me: Me): void {
	const allies = Fight.getAllies().filter((ally) => ally.id !== me.id && ally.life > 0)
	const enemies = aliveEnemies()
	const zone = me.awakeningZone ?? 0
	const done: string[] = []
	for (let casts = 0; casts < MAX_PLANT_CASTS; casts++) {
		const cast = castOne(me, allies, enemies, zone)
		if (cast === null) break
		done.push(cast)
	}
	log(() => `[Plant] #${me.id} awakening: ${done.length === 0 ? "nothing" : done.join(", ")}`, LOG_CONTEXT.STRATEGY, { essential: true })
}
