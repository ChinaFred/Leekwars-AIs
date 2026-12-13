// Sonde de la table de compatibilité : ce que l'IA fait d'une arme ou d'une puce, lu en appelant son propre code compilé (`dist/`, après
// `npm run build`), pas une liste recopiée. L'objet est présenté seul à l'inventaire d'un poireau fictif (`BookCatalog.catalogFor`) ; les
// voies par lesquelles le planificateur peut le lancer sont celles où il apparaît :
//
//   attaque     livre de combat (`bookFor`, `BookItem.bookItemOf`) : dégâts, poison, mise à mort, vulnérabilité, entraves (seules aussi,
//               `BeamBind.ts`), vie max ôtée (seule aussi)…
//   boost       boost lancé sur moi (`catalogFor().boosts`) : force, PT, PM, agilité, résistance, sagesse, magie (`magicBoosts`) ; boost visé, PT ou PM × cibles de
//               la zone d'une case visée, posé sur moi (`catalogFor().aimed`, Convoitise, Précipitation)
//   soutien     soin, vie max, bouclier ou renvoi de dégâts lancé sur moi (`catalogFor().supports`)
//   aide        soin, boost ou protection lancé sur un allié (`catalogFor().aids`)
//   saut        téléportation du lanceur (`catalogFor().leaps`)
//   liberation  réduction d'effets lancée sur un ennemi (`BeamRelease.releaseItemsOf`)
//   invocation  puce d'invocation de bulbe (`BulbSummoning.isSummonChip`)
//
// Un type d'effet est EXPLOITÉ sur un objet si l'objet a une voie et que retirer cet effet change ce que l'IA lit de l'objet (empreinte
// de toutes les voies) sans lui ouvrir de voie nouvelle (un effet ignoré peut bloquer : Antidote, soin + antidote, n'est pas un soin pur).
import { existsSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

const DIST = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "dist")

export const VOIES = ["attaque", "boost", "soutien", "aide", "saut", "liberation", "invocation"]

/**
 * Poireau fictif qui porte l'objet. La science amplifie les boosts non bruts (`BUFF_MP` des bottes de sept lieues : 0,4 à 0,5 PM × (1 +
 * science / 100), tronqué) : 300, un poireau avancé, pour ne pas exclure un boost que la science rend utile.
 */
export const PROBE_LEEK = Object.freeze({
	level: 301, life: 1000, maxLife: 1000, tp: 20, maxTP: 20, mp: 6, maxMP: 6, strength: 300, magic: 300, agility: 200, wisdom: 300, resistance: 200,
	science: 300
})

/** Globales du jeu que lit le code compilé ; `Effect` porte les noms officiels (`EFFECT_X` → `Effect.X`). */
function installGlobals(effectNames) {
	globalThis.Effect = Object.fromEntries(Object.entries(effectNames).map(([id, name]) => [name.replace(/^EFFECT_/, ""), Number(id)]))
	globalThis.Fight = { turn: 1, SUMMON_LIMIT: 8, getAllies: () => [], getEnemies: () => [], getAliveEnemies: () => [] }
	globalThis.Debug = { log() {}, pause() {}, mark() { return true }, markText() { return true }, show() {}, clearMarks() {} }
	globalThis.Color = { rgb: () => 0 }
	globalThis.System = { operations: 0, maxOperations: 1e12, instructionsCount: 0, usedRAM: 0, maxRAM: 1e12 }
}

/** JSON stable d'une lecture : sans les objets du jeu (`ref`, `chip`), infinis écrits en texte. */
const fingerprint = (value) => JSON.stringify(value, (key, entry) =>
	key === "ref" || key === "chip" ? undefined : typeof entry === "number" && !Number.isFinite(entry) ? String(entry) : entry)

/** Charge le code compilé de l'IA ; `effectNames` : identifiant → `EFFECT_*` (catalogue du jeu). */
export async function loadSonde(effectNames) {
	if (!existsSync(join(DIST, "Classes", "Plannification", "BookCatalog.js"))) throw new Error("dist/ absent : lancer `npm run build` (ou `npm run compat`)")
	installGlobals(effectNames)
	const load = (path) => import(pathToFileURL(join(DIST, path)).href)
	const { catalogFor, resetBookCache } = await load("Classes/Plannification/BookCatalog.js")
	const { releaseItemsOf } = await load("Classes/Plannification/BeamRelease.js")
	const { isSummonChip } = await load("Team/BulbSummoning.js")
	let nextId = 1

	/** Objet (forme `catalogue.itemsOf`) vers l'objet du jeu que reçoit l'IA. */
	const gameItem = (item) => ({
		id: item.id, name: item.name, cost: item.cost, minRange: item.minRange, maxRange: item.maxRange, launchType: item.launchType, area: item.area,
		needsLos: item.los === true, maxUses: item.maxUses, features: item.features.map((feature) => ({ ...feature })),
		...(item.kind === "chip" ? { cooldown: item.cooldown, currentCooldown: 0 } : { passiveFeatures: (item.passiveFeatures ?? []).map((feature) => ({ ...feature })) })
	})

	/** Voies (`VOIES`, dans cet ordre) et empreinte de tout ce que l'IA lit de l'objet. */
	function readingOf(item) {
		const isChip = item.kind === "chip"
		const ref = gameItem(item)
		resetBookCache()
		const catalog = catalogFor({
			...PROBE_LEEK, id: nextId++, name: "sonde", effects: [], cell: null,
			weapon: isChip ? null : ref, weapons: isChip ? [] : [ref], chips: isChip ? [ref] : []
		})
		const book = catalog.book
		const releases = isChip ? releaseItemsOf(catalog) : []
		const summon = isChip && isSummonChip(ref)
		const active = (entry) => entry.ref === ref && entry.splash === undefined && (entry.hits.length > 0 || (entry.poses?.length ?? 0) > 0 || entry.kill === true ||
			(entry.shackles?.length ?? 0) > 0 || entry.nova !== undefined)
		const found = new Set()
		if (book.items.some(active) || (book.summonItems ?? []).some(active)) found.add("attaque")
		if (catalog.boosts.length > 0 || catalog.aimed.length > 0 || (catalog.magicBoosts?.length ?? 0) > 0) found.add("boost")
		if (catalog.supports.length > 0) found.add("soutien")
		if (catalog.aids.length > 0) found.add("aide")
		if (catalog.leaps.length > 0) found.add("saut")
		if (releases.length > 0) found.add("liberation")
		if (summon) found.add("invocation")
		const voies = VOIES.filter((voie) => found.has(voie))
		return {
			voies,
			empreinte: fingerprint({
				voies, book: book.items, summonItems: book.summonItems ?? null, boosts: catalog.boosts, magicBoosts: catalog.magicBoosts ?? [], supports: catalog.supports, aids: catalog.aids,
				leaps: catalog.leaps, releases, aimed: catalog.aimed.map(({ pairs, ...aimed }) => ({ ...aimed, pairs: pairs === null ? null : [...pairs] }))
			})
		}
	}

	/**
	 * Lecture de l'objet et, pour chaque type d'effet qu'il porte (actif ou passif), s'il y est exploité (voir l'en-tête) : `effets`,
	 * identifiant → booléen.
	 */
	function sonde(item) {
		const reading = readingOf(item)
		const types = [...new Set([...item.features, ...(item.passiveFeatures ?? [])].map((feature) => feature.type))]
		const effets = new Map()
		for (const type of types) {
			if (reading.voies.length === 0) { effets.set(type, false); continue }
			const without = readingOf({
				...item, features: item.features.filter((feature) => feature.type !== type),
				...(item.passiveFeatures ? { passiveFeatures: item.passiveFeatures.filter((feature) => feature.type !== type) } : {})
			})
			const opens = without.voies.some((voie) => !reading.voies.includes(voie))
			effets.set(type, without.empreinte !== reading.empreinte && !opens)
		}
		return { voies: reading.voies, effets }
	}

	return { sonde }
}
