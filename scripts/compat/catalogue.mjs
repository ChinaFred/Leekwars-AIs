// Catalogue du jeu figé pour la table de compatibilité : noms des types d'effet (`EFFECT_*`) et armes et puces du jeu, tels que l'API
// publique les donne (lecture seule, sans clé). Le fichier `catalogue-du-jeu.json` est suivi par Git : la génération tourne sans réseau ;
// `npm run compat -- --refresh` le relit (session cloud : NODE_USE_ENV_PROXY=1).
import { readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

import { tablesFrom } from "../bench/items.mjs"

export const CATALOGUE_FILE = join(dirname(fileURLToPath(import.meta.url)), "catalogue-du-jeu.json")

const SOURCES = {
	constants: "https://leekwars.com/api/constant/get-all",
	chips: "https://leekwars.com/api/chip/get-all",
	weapons: "https://leekwars.com/api/weapon/get-all"
}

/** Champs bruts gardés d'une arme ou d'une puce (ceux que lit `tablesFrom`, plus les effets passifs d'une arme). */
const KEPT = ["id", "item", "template", "name", "level", "cost", "min_range", "max_range", "launch_type", "area", "los", "max_uses", "cooldown",
	"initial_cooldown", "team_cooldown", "effects", "passive_effects"]

const EFFECT_KEYS = ["id", "value1", "value2", "turns", "targets", "modifiers"]

function trimItem(raw) {
	const item = {}
	for (const key of KEPT) {
		if (raw[key] === undefined) continue
		item[key] = key === "effects" || key === "passive_effects"
			? raw[key].map((effect) => Object.fromEntries(EFFECT_KEYS.map((name) => [name, effect[name]])))
			: raw[key]
	}
	return item
}

/** Réponses brutes de l'API vers le catalogue figé : types d'effet (hors cibles et modificateurs), puces et armes triées par identifiant. */
export function catalogueFrom(raw) {
	const effects = {}
	for (const constant of raw.constants.constants) {
		if (!/^EFFECT_/.test(constant.name) || /^EFFECT_(TARGET|MODIFIER)_/.test(constant.name) || constant.deprecated) continue
		effects[Number(constant.value)] = constant.name
	}
	const sorted = (record) => Object.values(record).map(trimItem).sort((a, b) => a.id - b.id)
	return { source: Object.values(SOURCES), effets: effects, chips: sorted(raw.chips.chips), weapons: sorted(raw.weapons.weapons) }
}

export function readCatalogue(file = CATALOGUE_FILE) {
	return JSON.parse(readFileSync(file, "utf8"))
}

/** Relit l'API et réécrit le catalogue figé. */
export async function refreshCatalogue(file = CATALOGUE_FILE) {
	const raw = {}
	for (const [name, url] of Object.entries(SOURCES)) {
		const response = await fetch(url, { signal: AbortSignal.timeout(60_000) })
		if (!response.ok) throw new Error(`${url} : réponse ${response.status}`)
		raw[name] = await response.json()
	}
	const catalogue = catalogueFrom(raw)
	writeFileSync(file, catalogueText(catalogue))
	return catalogue
}

/** Texte du catalogue figé : un objet par ligne (diff lisible d'une relecture de l'API à l'autre). */
export function catalogueText(catalogue) {
	const list = (items) => `[\n${items.map((item) => `\t\t${JSON.stringify(item)}`).join(",\n")}\n\t]`
	return `{\n\t"source": ${JSON.stringify(catalogue.source)},\n\t"effets": ${JSON.stringify(catalogue.effets)},\n` +
		`\t"chips": ${list(catalogue.chips)},\n\t"weapons": ${list(catalogue.weapons)}\n}\n`
}

/**
 * Objets du catalogue sous la forme que l'IA reçoit du jeu (`tablesFrom` des bancs : `Feature` = [type, min, max = value1 + value2, tours,
 * cibles, modificateurs]) ; `passiveFeatures` pour les armes. `id` : celui que le jeu donne à l'IA (`item` d'une arme, `id` d'une puce).
 */
export function itemsOf(catalogue) {
	const tables = tablesFrom({ chips: { chips: catalogue.chips }, weapons: { weapons: catalogue.weapons } })
	const passives = new Map(catalogue.weapons.map((weapon) => [weapon.item, weapon.passive_effects ?? []]))
	const feature = (effect) => ({
		type: effect.id, minValue: effect.value1, maxValue: effect.value1 + effect.value2, turns: effect.turns, targets: effect.targets, modifiers: effect.modifiers
	})
	return [
		...[...tables.chipById.values()],
		...[...tables.weaponById.values()].map((weapon) => ({ ...weapon, passiveFeatures: passives.get(weapon.id).map(feature) }))
	]
}
