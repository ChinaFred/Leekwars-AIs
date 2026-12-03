// Soin ennemi fait à la main pour `BookOptions.healOf` (fiche 149, `HealModel.EnemyHeal`).

/** `amount` PV à chaque phase adverse simulée (une puce sans recharge, sans coût), plafonné à ses PV manquants : l'ancien `healOf: () => amount`. */
export function steadyHeal(amount) {
	return { chips: [{ chip: null, heal: amount, vitality: 0, paid: 0, cooldown: 0, uses: 1 }], tp: Number.POSITIVE_INFINITY, ready: [0], fraction: 1 }
}

/**
 * Aucun soin ; `onRead` est appelé à chaque lecture de sa part (`fraction`) : une fois par ennemi vivant à chaque phase adverse simulée
 * (`BeamNext.nextState`), une fois par journal du soin. Sonde du passage d'un état au suivant.
 */
export function probedHeal(onRead) {
	return { chips: [], tp: Number.POSITIVE_INFINITY, ready: [], get fraction() { onRead(); return 1 } }
}
