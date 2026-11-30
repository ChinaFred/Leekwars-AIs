// Table des armes, des puces et des bulbes du jeu. `fight.json` ne donne que des identifiants : la table vient de l'API publique
// (lecture seule, sans clé), puis d'un cache hors de Git. Une fois le cache rempli, le banc tourne sans réseau.
// Limite : c'est la table du jour où le cache a été rempli. Un combat joué avant un rééquilibrage du jeu est rejoué avec ces valeurs ;
// supprimer `items.json` du cache la fait relire.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

const SOURCES = {
	chips: "https://leekwars.com/api/chip/get-all",
	weapons: "https://leekwars.com/api/weapon/get-all",
	summons: "https://leekwars.com/api/summon/get-templates"
}

/** Indices de `Chip.bulbStats` : constantes `STAT_*` du moteur officiel (`state/Entity.java`). */
const BULB_STATS = { life: 0, tp: 1, mp: 2, strength: 3, agility: 4, wisdom: 6, resistance: 11, science: 12, magic: 13 }

/** Arme ou puce de l'API vers la forme du banc. `id` : celui que le jeu donne à l'IA (`item` pour une arme, `id` pour une puce). */
function itemOf(raw, kind) {
	return {
		kind, id: kind === "weapon" ? raw.item : raw.id, template: raw.template, name: raw.name, cost: raw.cost,
		minRange: raw.min_range, maxRange: raw.max_range, launchType: raw.launch_type, area: raw.area, los: raw.los === true,
		maxUses: raw.max_uses ?? -1, cooldown: raw.cooldown ?? 0, initialCooldown: raw.initial_cooldown ?? 0,
		teamCooldown: raw.team_cooldown === true,
		// `Feature` du jeu : [type, minValue, maxValue, turns, targets, modifiers], maxValue = value1 + value2.
		features: (raw.effects ?? []).map((effect) => Object.freeze({
			type: effect.id, minValue: effect.value1, maxValue: effect.value1 + effect.value2, turns: effect.turns,
			targets: effect.targets, modifiers: effect.modifiers
		}))
	}
}

/**
 * Tables indexées à partir des réponses brutes de l'API : `{ chips: { chips }, weapons: { weapons }, summons: { summon_templates } }`.
 * Une action 12 ou 13 de `fight.json` porte le modèle (`template`) ; l'équipement porte l'`id` d'une puce et l'`item` d'une arme.
 */
export function tablesFrom(raw) {
	const chips = Object.values(raw.chips?.chips ?? {}).map((chip) => itemOf(chip, "chip"))
	const weapons = Object.values(raw.weapons?.weapons ?? {}).map((weapon) => itemOf(weapon, "weapon"))
	const summons = new Map(Object.values(raw.summons?.summon_templates ?? {}).map((template) => [template.id, {
		name: template.name, chips: [...template.chips],
		stats: Object.fromEntries(Object.entries(template.characteristics).map(([name, range]) => [BULB_STATS[name], range])
			.filter(([stat]) => stat !== undefined))
	}]))
	return {
		chipById: new Map(chips.map((chip) => [chip.id, chip])), chipByTemplate: new Map(chips.map((chip) => [chip.template, chip])),
		weaponById: new Map(weapons.map((weapon) => [weapon.id, weapon])),
		weaponByTemplate: new Map(weapons.map((weapon) => [weapon.template, weapon])), summons
	}
}

/** Réponses brutes de l'API : lues dans `<cacheDir>/items.json`, sinon demandées par GET puis gardées dans ce fichier. */
export async function loadRawTables(cacheDir) {
	const file = join(cacheDir, "items.json")
	if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8"))
	const raw = {}
	for (const [name, url] of Object.entries(SOURCES)) {
		let response
		try { response = await fetch(url) }
		catch (error) { throw new Error(`table des armes et des puces absente du cache (${file}) et ${url} injoignable : ${error.message}`) }
		if (!response.ok) throw new Error(`${url} : réponse ${response.status}`)
		raw[name] = await response.json()
	}
	mkdirSync(cacheDir, { recursive: true })
	writeFileSync(file, JSON.stringify(raw))
	return raw
}
