// Contrôle d'un conseil d'équipement avant de le donner à l'éleveur : état du poireau relu en direct, objet obtenable ou refusé,
// place libre, comparaison aux autres objets obtenables du même effet, et ce que l'IA sait jouer (`data/compatibilite.json`).
//
//     NODE_USE_ENV_PROXY=1 node scripts/compat/conseil.mjs --poireau 20259
//     NODE_USE_ENV_PROXY=1 node scripts/compat/conseil.mjs --poireau GrosPoivreau --objet Adrénaline [--retire Motivation] [--json]
//
// Sources lues à chaque appel : `leek/get/<id>`, `item/get-all` (niveau, prix, `buyable`), `scheme/get-all` (recettes), l'export de HQ
// `?inventory=1` (stock non équipé et habs des deux comptes, capital libre à la dernière synchro ; jeton injecté par le proxy de la
// session) et les noms français du client officiel. Les effets viennent du catalogue figé (`catalogue-du-jeu.json`). GET seulement.
// Code de sortie : 0 conseil recevable, 2 conseil refusé, 1 erreur.
import { readdirSync, readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

import { readCatalogue } from "./catalogue.mjs"

const here = dirname(fileURLToPath(import.meta.url))
const COMPAT_FILE = join(here, "..", "..", "data", "compatibilite.json")
const API = "https://leekwars.com/api"
const EXPORT_URL = "https://leekwars-ais-prod.web.app/api/export"
const LANG = "https://raw.githubusercontent.com/leek-wars/leek-wars/master/src/lang/fr"

/** Poireaux connus des deux comptes (nom → id), pour `--poireau <nom>` ; l'export de HQ complète la liste. */
export const POIREAUX = {
	kassbi: 103947, poireautecteur: 136559, poireaujectile: 136779, poireaudige: 136920,
	grospoivreau: 20259, aicoleek: 21994, psykedileek: 69058
}

/** Familles d'effets comparables : un objet est comparé à tous ceux qui portent un effet de la même famille que son premier effet. */
const FAMILLES = [
	{ nom: "PT", effets: [8, 32], stat: "science", gain: "PT" },
	{ nom: "PM", effets: [7, 31], stat: "science", gain: "PM" },
	{ nom: "dégâts", effets: [1], stat: "strength" },
	{ nom: "poison", effets: [13], stat: "magic" },
	{ nom: "soin", effets: [2], stat: "wisdom" },
	{ nom: "vie max", effets: [12], stat: "wisdom" },
	{ nom: "bouclier relatif", effets: [5], stat: "resistance" },
	{ nom: "bouclier absolu", effets: [6, 37], stat: "resistance" },
	{ nom: "force", effets: [3, 38], stat: "science" },
	{ nom: "agilité", effets: [4, 41], stat: "science" },
	{ nom: "résistance", effets: [21, 42], stat: "science" },
	{ nom: "sagesse", effets: [22, 44], stat: "science" },
	{ nom: "entrave de PT", effets: [18], stat: "magic" },
	{ nom: "entrave de PM", effets: [17], stat: "magic" },
	{ nom: "entrave de force", effets: [19], stat: "magic" },
	{ nom: "antidote", effets: [23] },
	{ nom: "retrait des entraves", effets: [49] },
	{ nom: "renvoi de dégâts", effets: [20], stat: "agility" }
]
const RAW = new Set([31, 32, 37, 38, 41, 42, 44])
const TYPE = { 1: "arme", 2: "puce", 8: "composant" }

export function famille(effectId) {
	return FAMILLES.find((f) => f.effets.includes(effectId)) ?? { nom: `effet ${effectId}`, effets: [effectId] }
}

/** Sans accents, minuscules, sans espaces ni tirets : « Adrénaline » = « adrenaline », « B-Laser » = « b_laser ». */
export const cle = (text) => String(text).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "")

/**
 * Index des objets : item de `item/get-all` (niveau, prix, achat), nom français, et effets du catalogue figé (puce par `id`, arme par
 * `item`). `fr` : { chip, weapon, component } du client officiel.
 */
export function indexObjets(items, catalogue, fr = {}) {
	const chips = new Map(catalogue.chips.map((c) => [c.id, c]))
	const weapons = new Map(catalogue.weapons.map((w) => [w.item, w]))
	const objets = new Map()
	for (const item of Object.values(items)) {
		const type = TYPE[item.type]
		if (!type) continue
		const nom = type === "composant" ? item.name : item.name.replace(/^(chip|weapon)_/, "")
		const table = type === "arme" ? fr.weapon : type === "puce" ? fr.chip : fr.component
		const stats = type === "arme" ? weapons.get(item.id) : type === "puce" ? chips.get(item.id) : null
		objets.set(item.id, { id: item.id, type, nom, nomFr: table?.[nom] ?? nom, item, stats: stats ?? null })
	}
	return objets
}

export function trouver(objets, texte) {
	if (/^\d+$/.test(String(texte))) return objets.get(Number(texte)) ?? null
	const k = cle(texte)
	const all = [...objets.values()]
	return all.find((o) => cle(o.nomFr) === k) ?? all.find((o) => cle(o.nom) === k) ?? null
}

/** Stock non équipé d'un compte de l'export (item → quantité). */
export function stockDe(compte) {
	const stock = new Map()
	for (const list of [compte?.weapons, compte?.chips, compte?.components]) {
		for (const e of list ?? []) stock.set(e.template, (stock.get(e.template) ?? 0) + (e.quantity ?? 1))
	}
	return stock
}

/** Comment ce poireau peut avoir l'objet : en stock de son compte, achat en habs, recette, ou rien. */
export function obtention(objet, { stock, autreStock, autreNom, habs, recettes }) {
	const it = objet.item
	if ((stock.get(objet.id) ?? 0) > 0) return { obtenable: true, voie: "stock", texte: `en stock (${stock.get(objet.id)})` }
	if (it.buyable && typeof it.price === "number") {
		const manque = typeof habs === "number" && habs < it.price ? `, il manque ${fmt(it.price - habs)} habs` : ""
		return { obtenable: true, voie: "achat", prix: it.price, texte: `achat ${fmt(it.price)} habs${manque}` }
	}
	if (recettes.has(objet.id)) return { obtenable: true, voie: "recette", texte: "recette de fabrication (ingrédients non vérifiés)" }
	if ((autreStock?.get(objet.id) ?? 0) > 0) {
		return { obtenable: false, voie: "autre-compte", texte: `seulement dans le stock de ${autreNom}, ni achetable ni fabricable` }
	}
	return { obtenable: false, voie: null, texte: "ni achetable, ni fabricable, ni en stock" }
}

/** Ce que l'IA sait jouer de l'objet, d'après la table de compatibilité. */
export function jeuDeLIA(objet, compat) {
	if (!objet.stats) return { joue: null, texte: "pas d'effet de combat lu (composant : effet sur les caractéristiques)" }
	const type = objet.type === "arme" ? "weapon" : "chip"
	const exclu = compat.objetsExclus.find((o) => o.type === type && o.id === objet.id)
	if (exclu) return { joue: false, texte: `l'IA ne le lance jamais (${exclu.raison})` }
	const niveaux = []
	for (const effet of objet.stats.effects) {
		const ligne = compat.effets.find((e) => e.id === effet.id)
		const ignore = !ligne || ligne.niveau === "ignore" || ligne.nonExploiteSur?.some((o) => o.type === type && o.id === objet.id)
		niveaux.push(`${ligne?.nom ?? effet.id} ${ignore ? "ignoré" : ligne.niveau}`)
	}
	const premier = compat.effets.find((e) => e.id === objet.stats.effects[0].id)
	const joue = premier && premier.niveau !== "ignore" && !premier.nonExploiteSur?.some((o) => o.type === type && o.id === objet.id)
	return { joue: !!joue, texte: niveaux.join(", ") }
}

/**
 * Chiffres d'un objet pour la comparaison : valeur moyenne de l'effet principal à la stat du poireau, coût, recharge, durée, et pour
 * un buff de PT ou de PM le gain net sur un cycle (gain sur la durée moins le coût en PT, rapporté aux tours de la recharge).
 */
export function chiffres(objet, leek) {
	const s = objet.stats
	if (!s) return null
	const fam = famille(s.effects[0].id)
	const effet = s.effects.find((e) => fam.effets.includes(e.id)) ?? s.effects[0]
	const base = effet.value1 + effet.value2 / 2
	const mult = RAW.has(effet.id) || !fam.stat ? 1 : 1 + Math.max(0, leek[`total_${fam.stat}`] ?? 0) / 100
	const valeur = fam.gain ? Math.round(base * mult * 10) / 10 : Math.round(base * mult)
	const tours = Math.max(1, effet.turns || 1)
	const cycle = Math.max(1, s.cooldown || 1, effet.turns || 0)
	const out = { famille: fam.nom, cout: s.cost, recharge: s.cooldown ?? 0, duree: effet.turns, valeur, portee: `${s.min_range}-${s.max_range}`,
		allies: (effet.targets & 2) !== 0, niveau: objet.item.level, usages: s.max_uses ?? -1 }
	if (fam.gain) {
		out.gainBrut = valeur * tours
		out.gainBrut = Math.round(out.gainBrut * 10) / 10
		out.gainNet = Math.round((fam.gain === "PT" ? out.gainBrut - s.cost : out.gainBrut) * 10) / 10
		out.cycle = cycle
		out.netParTour = Math.round((out.gainNet / cycle) * 100) / 100
	} else {
		out.parPT = s.cost > 0 ? Math.round((valeur / s.cost) * 10) / 10 : null
	}
	return out
}

/** Emplacements : puces (RAM totale), armes, composants (null = libre ; le cœur de dépannage 406 en prend 2). */
export function emplacements(leek) {
	const comps = leek.components ?? []
	const libresComp = comps.filter((c) => c == null).length - (comps.some((c) => c?.template === 406) ? 2 : 0)
	return {
		puce: { portes: leek.chips.length, max: leek.max_chips, libres: leek.max_chips - leek.chips.length },
		arme: { portes: leek.weapons.length, max: leek.max_weapons, libres: leek.max_weapons - leek.weapons.length },
		composant: { portes: comps.filter((c) => c != null).length, max: comps.length, libres: Math.max(0, libresComp) }
	}
}

const porte = (leek, objet) =>
	(objet.type === "arme" ? leek.weapons : objet.type === "puce" ? leek.chips : (leek.components ?? []).filter(Boolean)).some((e) => e.template === objet.id)

/** Usage réel d'un objet par ce poireau dans les combats copiés (`fights:copy`) : lancers ou tirs par combat. */
export function usage(objet, leek, fights) {
	if (!objet.stats || fights.length === 0) return null
	let combats = 0
	let fois = 0
	for (const fight of fights) {
		const entity = fight.data?.leeks?.find((l) => !l.summon && l.name === leek.name)
		const eq = entity?.equipment
		if (!entity || !eq) continue
		const list = objet.type === "arme" ? eq.weapons : eq.chips
		if (!list?.includes(objet.id)) continue
		combats++
		let actor = null
		let held = null
		for (const a of fight.data.actions ?? []) {
			if (a[0] === 7) actor = a[1]
			else if (actor !== entity.id) continue
			else if (a[0] === 13) held = a[1]
			else if (objet.type === "puce" && a[0] === 12 && a[1] === objet.stats.template) fois++
			else if (objet.type === "arme" && a[0] === 16 && held === objet.stats.template) fois++
		}
	}
	return combats ? { combats, fois, parCombat: Math.round((fois / combats) * 100) / 100 } : null
}

/**
 * Le contrôle : refus (liste de raisons) et faits pour un objet proposé à un poireau. `ctx` : objets, stocks, habs, recettes, compat,
 * combats copiés. Sans objet : seulement l'état du poireau.
 */
export function controler(leek, objet, retire, ctx) {
	const refus = []
	const notes = []
	const out = { poireau: etat(leek, ctx), refus, notes }
	if (!objet) return out
	const ob = obtention(objet, ctx)
	const ia = jeuDeLIA(objet, ctx.compat)
	const place = emplacements(leek)[objet.type]
	out.objet = { nom: objet.nomFr, type: objet.type, niveau: objet.item.level, obtention: ob.texte, ia: ia.texte, chiffres: chiffres(objet, leek) }
	if (!ob.obtenable) refus.push(`${objet.nomFr} ne peut pas s'obtenir : ${ob.texte}.`)
	if (objet.item.level > leek.level) refus.push(`${objet.nomFr} demande le niveau ${objet.item.level}, ${leek.name} est niveau ${leek.level}.`)
	const dejaPorte = porte(leek, objet)
	if (dejaPorte) refus.push(`${leek.name} porte déjà ${objet.nomFr}.`)
	if (ia.joue === false) refus.push(`L'IA ne sait pas jouer ${objet.nomFr} : ${ia.texte}.`)
	if (retire) {
		if (retire.type !== objet.type) refus.push(`${retire.nomFr} n'est pas du même type que ${objet.nomFr} (${retire.type} contre ${objet.type}).`)
		else if (!porte(leek, retire)) refus.push(`${leek.name} ne porte pas ${retire.nomFr} : rien à retirer.`)
		if (place.libres > 0) refus.push(`Il reste ${place.libres} place(s) de ${objet.type} libre(s) : ajouter sans retirer ${retire.nomFr}.`)
		const u = usage(retire, leek, ctx.fights)
		out.retire = { nom: retire.nomFr, chiffres: chiffres(retire, leek),
			usage: u ? `${u.fois} fois en ${u.combats} combats copiés (${u.parCombat} par combat)` : "inconnu (aucun combat copié où il est porté)" }
	} else if (place.libres <= 0 && !dejaPorte) {
		refus.push(`Aucune place de ${objet.type} libre (${place.portes} sur ${place.max}) : dire ce qu'on retire (--retire).`)
	}
	if (objet.stats) out.comparaison = comparer(objet, leek, ctx)
	if (out.comparaison?.some((c) => c.meilleur && c.nom !== objet.nomFr)) {
		notes.push(`Un autre objet obtenable du même effet a un meilleur gain : voir la comparaison avant de conseiller.`)
	}
	return out
}

function etat(leek, ctx) {
	const p = emplacements(leek)
	const nom = (t) => ctx.objets.get(t)?.nomFr ?? t
	return {
		nom: leek.name, id: leek.id, compte: leek.farmer?.name, niveau: leek.level, pt: leek.total_tp, pm: leek.total_mp,
		vie: leek.total_life, force: leek.total_strength, sagesse: leek.total_wisdom, resistance: leek.total_resistance,
		science: leek.total_science, magie: leek.total_magic, coeurs: leek.total_cores,
		capital: ctx.capital ?? null,
		puces: `${p.puce.portes} sur ${p.puce.max} (RAM ${leek.total_ram}) : ${leek.chips.map((c) => nom(c.template)).join(", ")}`,
		armes: `${p.arme.portes} sur ${p.arme.max} : ${leek.weapons.map((w) => nom(w.template)).join(", ")}`,
		composants: `${p.composant.portes}, ${p.composant.libres} place(s) libre(s) : ${(leek.components ?? []).filter(Boolean).map((c) => nom(c.template)).join(", ")}`
	}
}

/** Tous les objets du même effet, obtenables ou portés, avec leurs chiffres ; le meilleur gain net (buff) ou par PT est marqué. */
export function comparer(objet, leek, ctx) {
	const fam = famille(objet.stats.effects[0].id)
	const rows = []
	for (const o of ctx.objets.values()) {
		if (!o.stats || !o.stats.effects.some((e) => fam.effets.includes(e.id))) continue
		const ob = obtention(o, ctx)
		const worn = porte(leek, o)
		if (!ob.obtenable && !worn && o.id !== objet.id) continue
		const c = chiffres({ ...o, stats: { ...o.stats, effects: [o.stats.effects.find((e) => fam.effets.includes(e.id)), ...o.stats.effects] } }, leek)
		rows.push({ nom: o.nomFr, type: o.type, niveau: o.item.level, accessible: o.item.level <= leek.level, porte: worn,
			obtention: worn ? "porté" : ob.texte, ia: jeuDeLIA(o, ctx.compat).joue, ...c })
	}
	const score = (r) => (r.netParTour ?? r.parPT ?? 0)
	const best = Math.max(...rows.filter((r) => r.accessible && r.ia !== false).map(score))
	for (const r of rows) r.meilleur = r.accessible && r.ia !== false && score(r) === best
	rows.sort((a, b) => score(b) - score(a))
	// Les 12 meilleurs accessibles, plus l'objet proposé et ceux que le poireau porte.
	const top = new Set(rows.filter((r) => r.accessible).slice(0, 12))
	return rows.filter((r) => top.has(r) || r.porte || r.nom === objet.nomFr)
}

const fmt = (n) => Number(n).toLocaleString("fr-FR").replace(/\u202f/g, " ")

export function rendu(r) {
	const L = []
	const p = r.poireau
	L.push(`# ${p.nom} (${p.id}, compte ${p.compte}) relu en direct`)
	L.push(`Niveau ${p.niveau}, ${p.pt} PT, ${p.pm} PM, vie ${p.vie}, force ${p.force}, sagesse ${p.sagesse}, résistance ${p.resistance}, science ${p.science}, magie ${p.magie}, cœurs ${p.coeurs}.`)
	L.push(`Capital libre : ${p.capital == null ? "inconnu (export de HQ sans capital)" : `${p.capital.valeur} à la synchro du ${p.capital.date}`}.`)
	L.push(`Puces ${p.puces}.`, `Armes ${p.armes}.`, `Composants ${p.composants}.`)
	if (r.objet) {
		const o = r.objet
		L.push("", `## ${o.nom} (${o.type}, niveau ${o.niveau})`, `Obtention : ${o.obtention}.`, `IA : ${o.ia}.`)
		if (r.retire) L.push(`Retiré : ${r.retire.nom}, usage réel ${r.retire.usage}.`)
		if (r.comparaison) {
			L.push("", `## Même effet (${r.comparaison[0]?.famille}), à la stat de ${p.nom}`)
			const buff = r.comparaison.some((c) => c.netParTour != null)
			L.push(buff ? "| Objet | Niv. | Coût | Recharge | Durée | Valeur | Gain net par cycle | Net par tour | Alliés | Obtention | IA |"
				: "| Objet | Niv. | Coût | Recharge | Usages par tour | Valeur moyenne | Par PT | Portée | Obtention | IA |")
			L.push(buff ? "|---|---|---|---|---|---|---|---|---|---|---|" : "|---|---|---|---|---|---|---|---|---|---|")
			for (const c of r.comparaison) {
				const nom = `${c.meilleur ? "**" : ""}${c.nom}${c.meilleur ? "**" : ""}${c.accessible ? "" : " (niveau trop haut)"}`
				const ia = c.ia === false ? "non" : c.ia ? "oui" : "?"
				L.push(buff
					? `| ${nom} | ${c.niveau} | ${c.cout} | ${c.recharge} | ${c.duree} | +${c.valeur} | ${c.gainNet} en ${c.cycle} tours | ${c.netParTour} | ${c.allies ? "oui" : "non"} | ${c.obtention} | ${ia} |`
					: `| ${nom} | ${c.niveau} | ${c.cout} | ${c.recharge} | ${c.usages > 0 ? c.usages : "sans limite"} | ${c.valeur} | ${c.parPT ?? "-"} | ${c.portee} | ${c.obtention} | ${ia} |`)
			}
			L.push(buff ? "Valeur moyenne à la science du poireau. Supposé : le buff compte dès le tour du lancer, et l'objet est relancé dès la fin de sa recharge."
				: "Valeur moyenne du premier effet de la famille, à la stat du poireau, sans critique, zone ni résistance adverse. Les 12 meilleurs accessibles, plus l'objet proposé et ceux qui sont portés.")
		}
	}
	L.push("")
	if (r.refus.length) L.push("## CONSEIL REFUSÉ", ...r.refus.map((x) => `- ${x}`))
	else if (r.objet) L.push("## Contrôles 1 à 3 passés (état relu, objet obtenable, comparé) ; dire à l'éleveur ce qui reste supposé.")
	if (r.notes.length) L.push("", "## À noter", ...r.notes.map((n) => `- ${n}`))
	return L.join("\n")
}

export function parseArguments(argv) {
	const o = { poireau: null, objet: null, retire: null, json: false }
	for (let i = 0; i < argv.length; i++) {
		const a = argv[i]
		if (a === "--json") o.json = true
		else if (["--poireau", "--objet", "--retire"].includes(a)) o[a.slice(2)] = argv[++i]
		else throw new Error(`argument inconnu : ${a}`)
	}
	if (!o.poireau) throw new Error("usage : conseil.mjs --poireau <id|nom> [--objet <nom>] [--retire <nom>] [--json]")
	return o
}

async function getJson(url, headers = {}) {
	const response = await fetch(url, { headers, signal: AbortSignal.timeout(60_000) })
	if (!response.ok) throw new Error(`${url} : réponse ${response.status}`)
	return response.json()
}

function fightsCopies(dir) {
	try {
		return readdirSync(dir).map((id) => {
			try { return JSON.parse(readFileSync(join(dir, id, "fight.json"), "utf8")) } catch { return null }
		}).filter(Boolean)
	} catch { return [] }
}

async function main(argv) {
	const args = parseArguments(argv)
	const [items, schemes, inventaire, frChip, frWeapon, frComp] = await Promise.all([
		getJson(`${API}/item/get-all`), getJson(`${API}/scheme/get-all`),
		getJson(`${EXPORT_URL}?inventory=1`, { Authorization: "Bearer proxy-injected" }),
		getJson(`${LANG}/chip.json`).catch(() => ({})), getJson(`${LANG}/weapon.json`).catch(() => ({})),
		getJson(`${LANG}/component.json`).catch(() => ({}))
	])
	const objets = indexObjets(items, readCatalogue(), { chip: frChip, weapon: frWeapon, component: frComp })
	const connus = { ...POIREAUX, ...Object.fromEntries((inventaire.leeks ?? []).map((l) => [cle(l.name), l.id])) }
	const id = /^\d+$/.test(args.poireau) ? Number(args.poireau) : connus[cle(args.poireau)]
	if (!id) throw new Error(`poireau inconnu : ${args.poireau}`)
	const leek = await getJson(`${API}/leek/get/${id}`)
	const compte = inventaire.accounts.find((a) => a.farmerId === leek.farmer?.id)
	const autre = inventaire.accounts.find((a) => a.farmerId !== leek.farmer?.id)
	const cap = (inventaire.leeks ?? []).find((l) => l.id === id)
	const ctx = {
		objets, compat: JSON.parse(readFileSync(COMPAT_FILE, "utf8")),
		stock: stockDe(compte), autreStock: stockDe(autre), autreNom: autre?.name, habs: compte?.habs,
		recettes: new Set(Object.values(schemes).map((s) => s.result)),
		capital: cap && cap.capital != null ? { valeur: cap.capital, date: new Date(cap.syncedAt).toLocaleString("fr-FR", { timeZone: "Europe/Paris" }) } : null,
		fights: fightsCopies(process.env.KASSBI_FIGHTS ?? join(here, "..", "..", "data", "hq-fights"))
	}
	const pick = (t) => {
		if (!t) return null
		const o = trouver(objets, t)
		if (!o) throw new Error(`objet inconnu : ${t}`)
		return o
	}
	if (!compte) ctx.notes = [`Compte ${leek.farmer?.name} absent de l'export : stock et habs inconnus.`]
	const r = controler(leek, pick(args.objet), pick(args.retire), ctx)
	if (ctx.notes) r.notes.push(...ctx.notes)
	console.log(args.json ? JSON.stringify(r, null, 2) : rendu(r))
	return r.refus.length ? 2 : 0
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	main(process.argv.slice(2)).then((code) => process.exit(code), (error) => {
		console.error(error.message)
		process.exit(1)
	})
}
