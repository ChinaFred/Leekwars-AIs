// @version:5.8
// file version: 2

/**
 * Effets rares lus comme le moteur (fiche 145 ; leek-wars-generator, relu) :
 * - `KILL` (16, `EffectKill`) : la cible perd tous ses PV, sans bouclier ni facteur de zone, même invincible (le test d'invincibilité y est
 *   commenté) ;
 * - `NOVA_DAMAGE` (30, `EffectNovaDamage`) : vie max retirée, (v1 + jet × v2) × (1 + max(0, science) / 100) × zone × critique, au plus les PV
 *   manquants de la cible, 0 sur une entité invincible ; aucun PV courant retiré ;
 * - état invincible (`ADD_STATE` 59, valeur `STATE_INVINCIBLE` = 3, `EffectAddState`) : `EffectDamage`, `EffectLifeDamage`, `EffectPoison` et
 *   `EffectNovaDamage` valent 0 sur l'entité ;
 * - état amputé (`ADD_STATE` 59, valeur `STATE_AMPUTATED` = 13, Sabre luisant) : la cible lâche son arme (`EffectAddState` : `setWeapon(null)`) et
 *   ne peut ni en tirer ni en rééquiper une (`State.setWeapon`, `State.useWeapon` : `USE_INVALID_STATE`) tant qu'il dure ; effet non périodique, il
 *   perd un tour au début du tour de son lanceur (`Entity.startTurn`, `launchedEffects`) : 1 tour couvre les phases adverses jusqu'à mon tour suivant ;
 * - `CRITICAL_TO_HEAL` (58, effet PASSIF d'arme, `Entity.activateOnCriticalPassiveEffect`) : à chaque coup critique du porteur (arme ou puce,
 *   `State` : `onCritical`), chaque arme qu'il porte (en main ou non) le soigne de v1 + jet × v2 (`RAW_HEAL`, sans sagesse) s'il est blessé.
 * Identifiants officiels (`constant/get-all`) en repli : les noms de l'objet `Effect` de l'API ne sont pas vérifiés.
 */
export const KILL_ID = 16
export const NOVA_DAMAGE_ID = 30
export const ADD_STATE_ID = 59
export const CRITICAL_TO_HEAL_ID = 58
/** `STATE_INVINCIBLE` (`constant/get-all`), valeur d'un effet `ADD_STATE` et d'un élément de `Entity.states`. */
export const STATE_INVINCIBLE = 3
/** `STATE_AMPUTATED` (`constant/get-all`, moteur `EntityState.AMPUTATED`) : plus d'arme en main ni de tir d'arme. */
export const STATE_AMPUTATED = 13

/**
 * Dégâts modélisés d'un `KILL` : plus que les PV de toute entité ; le faisceau plafonne chaque coup aux PV de sa cible (`blowOf`, somme de
 * zone), la mise à mort est donc exacte. Ce n'est pas un seuil : une représentation de « tous ses PV ».
 */
export const KILL_DAMAGE = 1e9

export const killType = (): number => Effect.KILL ?? KILL_ID
export const novaDamageType = (): number => Effect.NOVA_DAMAGE ?? NOVA_DAMAGE_ID
export const addStateType = (): number => Effect.ADD_STATE ?? ADD_STATE_ID
const criticalToHealType = (): number => Effect.CRITICAL_TO_HEAL ?? CRITICAL_TO_HEAL_ID

/**
 * Mes tours simulés k (0 : le tour réel) où l'entité est invincible : k < la valeur rendue. Effet `ADD_STATE` invincible lu avec t tours
 * restants : invincible tant que t > k (même règle que les boucliers lus, `BookEnemyModel.shieldAt` : un effet perd un tour au début du tour
 * de son lanceur ; -1 : toujours) ; état invincible sans effet qui l'explique (`Entity.states` : passif, permanent) : toujours. 0 : jamais.
 */
export function invincibleEnd(entity: Entity, effects: readonly Effect[] = entity.effects ?? []): number {
	let end = 0
	const type = addStateType()
	for (const effect of effects) {
		if (effect.type !== type || effect.value !== STATE_INVINCIBLE) continue
		end = Math.max(end, effect.turns < 0 ? Number.POSITIVE_INFINITY : effect.turns)
	}
	if (end === 0 && (entity.states ?? []).includes(STATE_INVINCIBLE)) end = Number.POSITIVE_INFINITY
	return end
}

/** Soin d'un coup critique par arme (`Weapon.passiveFeatures` : 125 opérations par lecture), lu une fois par arme (singletons du jeu). */
const criticalHeals = new WeakMap<Weapon, number>()

/** Soin moyen que me rend un coup critique (`CRITICAL_TO_HEAL` passif de chacune de mes armes, `Weapon.passiveFeatures`) ; 0 sans. */
export function criticalHealOf(weapons: readonly Weapon[]): number {
	const type = criticalToHealType()
	let heal = 0
	for (const weapon of weapons) {
		let own = criticalHeals.get(weapon)
		if (own === undefined) {
			own = 0
			for (const feature of weapon.passiveFeatures ?? []) {
				if (feature.type === type && feature.maxValue > 0) own += (Math.max(0, feature.minValue) + feature.maxValue) / 2
			}
			criticalHeals.set(weapon, own)
		}
		heal += own
	}
	return heal
}
