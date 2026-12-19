// Déploiement des IA sur Leek Wars (`npm run deploy`), portage de l'ancien `Garden.py push` (retiré) : compte principal, puis
// chaque compte de LEEKWARS_ACCOUNTS, sans aucune question (workflow « Déploiement Leek Wars »).
//
// Connexion du principal : LEEKWARS_LOGIN + LEEKWARS_PASSWORD (crée les IA et dossiers absents ; avec LEEKWARS_DELETE_REMOTE_ONLY=true,
// met à la corbeille ceux absents du dépôt), sinon LEEKWARS_API_KEY (écrit seulement dans les IA existantes, ne supprime rien).
// Comptes supplémentaires : LEEKWARS_ACCOUNTS, JSON [{"login":"...","password":"..."}], par login, même option de suppression que le compte principal ; un compte
// en échec n'arrête pas les autres mais le code de sortie est 1. Après chaque déploiement : publication enregistrée dans
// data/publications.json (lu par HQ, avec l'origine : workflow, ticket ou local), puis DEPLOYED.ts écrit à la racine des IA du site.
// DEPLOYED.ts n'est jamais envoyé avec les sources : écrit une fois avec la vraie version (créé d'abord, avec la version prévue, sur un compte
// neuf). DEPLOY_TICKETS (entrée `tickets` du workflow, « 12,34 ») : déploiement lancé pour ces tickets automatiques.
// Codes : 0 déployé ou déjà à jour, 1 échec, 2 identifiants absents ou refusés ou LEEKWARS_ACCOUNTS invalide, 3 sources modifiées.
//
// `--dry-run` : se connecte, lit l'arborescence et le contenu des IA, affiche le plan, n'écrit RIEN (ni sur le site, garde-fou du
// client, ni publications.json). ESSAIS SEULEMENT : `--proxy-session` (ou LEEKWARS_PROXY_SESSION=1) n'envoie aucun identifiant et
// laisse le proxy d'une session Claude Code injecter celui du compte ; accepté uniquement avec `--dry-run`.
import { existsSync, readFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

import { LeekWarsApi } from "./api.mjs"
import { deployLocalAis, planDeployment } from "./deploy.mjs"
import { buildPublication, changedSourceFiles, DEFAULT_RETENTION, deploymentOrigin, loadPublications, messageHasStrategySection, readGitState, recordPublication, versionLabel } from "./publications.mjs"
import { publishRelease, releaseOf } from "./release.mjs"

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..")
export const DEFAULTS = { sourceFolder: join(root, "src"), dataFolder: join(root, "data"), retention: DEFAULT_RETENTION }
export const USAGE = "Usage: node scripts/deploy/push.mjs [--dry-run [--proxy-session]]"

const errorName = (error) => error?.constructor?.name ?? "Error"

/** (login, password) de LEEKWARS_LOGIN et LEEKWARS_PASSWORD, ou null s'il manque l'un des deux. */
export function loginCredentials(environ) {
	const login = String(environ.LEEKWARS_LOGIN ?? "").trim()
	const password = String(environ.LEEKWARS_PASSWORD ?? "")
	return login && password ? [login, password] : null
}

/** Comptes supplémentaires de LEEKWARS_ACCOUNTS ; erreur sans jamais citer le contenu du secret. */
export function extraAccounts(environ, log = console.log) {
	const raw = String(environ.LEEKWARS_ACCOUNTS ?? "").trim()
	if (!raw) return []
	const shape = 'expected [{"login": "...", "password": "..."}, ...]'
	let entries
	try {
		entries = JSON.parse(raw)
	} catch {
		throw new Error(`LEEKWARS_ACCOUNTS is not valid JSON (${shape}); content not shown`)
	}
	if (!Array.isArray(entries)) throw new Error(`LEEKWARS_ACCOUNTS must be a JSON list (${shape})`)
	const accounts = entries.map((entry, index) => {
		const isEntry = entry !== null && typeof entry === "object" && !Array.isArray(entry)
		const login = isEntry ? entry.login : undefined
		const password = isEntry ? entry.password : undefined
		if (!(typeof login === "string" && login.trim() && typeof password === "string" && password)) {
			throw new Error(`LEEKWARS_ACCOUNTS entry ${index} needs a non-empty login and password (${shape})`)
		}
		return [login.trim(), password]
	})
	if (environ.GITHUB_ACTIONS === "true") for (const [, password] of accounts) log(`::add-mask::${password}`)
	return accounts
}

/** Enregistre la publication si le compte a changé (portage de `Garden.record_publication`). */
export function recordAccountPublication(options, account, summary, gitState) {
	const { log, sourceFolder, dataFolder, retention, now, environ } = options
	if (!summary || !(summary.created || summary.updated || summary.deleted_files || summary.deleted_folders)) {
		log(`Publication not recorded: nothing changed on ${account}.`)
		return null
	}
	const state = gitState ?? readGitState(sourceFolder)
	if (state.dirty) {
		log("Warning: sources differ from the last commit (or git is unavailable); the recorded commit message may not describe this version.")
	} else if (!messageHasStrategySection(state.message)) {
		log("Warning: the commit message has no 'Stratégie:' line; fight analysis will lack the intent of this version.")
	}
	let record
	try {
		const changes = { created: summary.created, updated: summary.updated, deleted_files: summary.deleted_files, deleted_folders: summary.deleted_folders }
		const changedSince = (from) => (state.commit ? changedSourceFiles(sourceFolder, from, state.commit) : null)
		record = recordPublication(dataFolder, account, state, summary.source_hash, changes, { retention, environ, changedSince, ...(now === undefined ? {} : { now }) })
	} catch (error) {
		log(`Warning: publication could not be recorded: ${error.message}`)
		return null
	}
	if (record) log(`Publication recorded: version ${versionLabel(record)} (${record.id}, ${record.subject})`)
	else log("Publication already recorded for this version.")
	return record
}

/** IA voulue par poireau (nom du poireau sur le site -> chemin de l'IA) : `scripts/deploy/assignations.json`, absent = aucune assignation. */
export function wantedAssignments(file = join(dirname(fileURLToPath(import.meta.url)), "assignations.json")) {
	if (!existsSync(file)) return {}
	const wanted = JSON.parse(readFileSync(file, "utf8"))
	if (wanted === null || typeof wanted !== "object" || Array.isArray(wanted)) throw new Error("assignations.json : objet { poireau: chemin } attendu")
	return wanted
}

/**
 * Assigne à chaque poireau du compte connecté l'IA de `assignations.json`, si elle diffère de l'IA en place et existe sur le site. Sert à
 * basculer tous les poireaux de tous les comptes d'un coup
 * et à revenir en arrière par un commit. Poireau absent du fichier : laissé tel quel. Puis la tourelle de l'équipe du compte (`assignTurretAi`) et
 * l'IA inscrite au tournoi d'IA (`assignTournamentAi`).
 * Retourne false si une assignation échoue.
 */
export async function assignAis(api, wanted, log) {
	if (Object.keys(wanted).length === 0) return true
	const farmer = (await api.getFarmerSelf())?.farmer
	const leeks = Object.values(farmer?.leeks ?? {})
	const tree = await api.getAiTree()
	const paths = new Set((tree?.files ?? []).map((file) => file.path))
	const current = tree?.leek_ais ?? {}
	let ok = true
	for (const leek of leeks) {
		const path = wanted[leek.name]
		if (typeof path !== "string" || current[leek.id] === path) continue
		if (!paths.has(path)) {
			log(`Assignation refusée : ${path} absent du site pour ${leek.name}`)
			ok = false
			continue
		}
		const result = await api.setLeekAi(leek.id, path)
		log(`Assignation ${leek.name} : ${current[leek.id] ?? "?"} -> ${path} ${result.ok ? "Done!" : `FAILED (${result.status})`}`)
		if (!result.ok) ok = false
	}
	const turret = await assignTurretAi(api, wanted, farmer, paths, log)
	return await assignTournamentAi(api, wanted, farmer, paths, log) && turret && ok
}

/** Clé de `assignations.json` pour l'IA qu'un compte inscrit au tournoi d'IA : `Tournoi:<nom de l'éleveur>`. */
export const tournamentKey = (farmerName) => `Tournoi:${farmerName}`

/** Chemin de l'IA d'une inscription au tournoi d'IA (`tournaments[].registration`), quelle que soit sa forme ; null : inconnu. */
function registeredPath(registration) {
	if (typeof registration === "string") return registration
	return registration?.ai?.path ?? registration?.ai_path ?? registration?.path ?? null
}

/**
 * Tournoi d'IA de la semaine en cours : inscrit le compte connecté avec l'IA voulue pour `Tournoi:<éleveur>`, ou change l'IA de son
 * inscription si elle diffère. Semaine finie, inscriptions fermées ou pas d'entrée : rien. Un refus du site est écrit au journal sans faire
 * échouer le déploiement (les fichiers sont déjà publiés). Retourne false seulement si l'IA voulue manque sur le site.
 */
async function assignTournamentAi(api, wanted, farmer, paths, log) {
	const name = farmer?.name ?? farmer?.login
	const path = wanted[tournamentKey(name)]
	if (typeof path !== "string") return true
	const week = await api.getAiWeek()
	const weekId = week?.tournament?.id
	if (typeof weekId !== "number" || week?.tournament?.finished === true) {
		log(`Tournoi d'IA de ${name} : aucune semaine en cours (${path} non inscrite)`)
		return true
	}
	if (!paths.has(path)) {
		log(`Assignation refusée : ${path} absent du site pour le tournoi d'IA`)
		return false
	}
	const rounds = Array.isArray(week?.tournaments) ? week.tournaments : []
	// Chaque manche garde son inscription : celle de la dernière manche inscrite dit l'IA jouée maintenant (les manches finies gardent l'ancienne).
	const registration = rounds.map((round) => round?.registration).findLast((value) => value !== null && value !== undefined) ?? null
	if (registration !== null) {
		const current = registeredPath(registration)
		if (current === path) return true
		const result = await api.setAiWeekAi(weekId, path)
		log(`Tournoi d'IA de ${name} (semaine ${weekId}) : ${current ?? "IA inconnue"} -> ${path} ${result.ok ? "Done!" : `FAILED (${result.status} ${result.body?.error ?? ""})`}`)
		return true
	}
	if (!rounds.some((round) => round?.registration_open === true)) {
		log(`Tournoi d'IA de ${name} (semaine ${weekId}) : inscriptions fermées (${path} non inscrite)`)
		return true
	}
	const result = await api.registerAiWeek(weekId, path)
	log(`Tournoi d'IA de ${name} (semaine ${weekId}) : inscription avec ${path} ${result.ok ? "Done!" : `FAILED (${result.status} ${result.body?.error ?? ""})`}`)
	return true
}

/** Clé de `assignations.json` pour la tourelle de l'équipe d'un compte : `Tourelle:<nom de l'éleveur>` (aucun poireau ne porte de « : »). */
export const turretKey = (farmerName) => `Tourelle:${farmerName}`

/**
 * Tourelle d'équipe (une par équipe, IA prise parmi les fichiers d'un membre) : donne à celle de l'équipe du compte connecté l'IA voulue pour
 * `Tourelle:<éleveur>`, si elle diffère et existe sur le site. Compte sans équipe ou sans entrée : rien ; tourelle qui joue déjà l'IA de tourelle d'un autre
 * de nos comptes (même équipe) : laissée. Retourne false si le site refuse.
 */
async function assignTurretAi(api, wanted, farmer, paths, log) {
	const path = wanted[turretKey(farmer?.name ?? farmer?.login)]
	if (typeof path !== "string") return true
	const teamId = typeof farmer?.team === "object" ? farmer.team?.id : farmer?.team
	if (typeof teamId !== "number") {
		log(`Tourelle de ${farmer?.name ?? farmer?.login} : compte sans équipe, donc sans tourelle (${path} non assignée)`)
		return true
	}
	const body = await api.getTeam(teamId)
	const current = (body?.team ?? body)?.turret_ai?.path ?? null
	if (current === path) return true
	// Deux de nos comptes dans la même équipe : la tourelle garde l'IA de tourelle déjà posée par l'autre (sinon chaque déploiement l'échangerait).
	const ours = Object.entries(wanted).some(([key, value]) => key.startsWith(turretKey("")) && value === current)
	if (ours) {
		log(`Tourelle de l'équipe ${teamId} : garde ${current}, déjà posée par un autre de nos comptes`)
		return true
	}
	if (!paths.has(path)) {
		log(`Assignation refusée : ${path} absent du site pour la tourelle`)
		return false
	}
	const result = await api.setTurretAi(path)
	log(`Assignation tourelle (équipe ${teamId}) : ${current ?? "aucune IA"} -> ${path} ${result.ok ? "Done!" : `FAILED (${result.status})`}`)
	return result.ok
}

/** Déploie sur un compte connecté puis enregistre la publication et DEPLOYED.ts. Retourne true si le déploiement a réussi. */
async function pushAccount(api, login, options, { allowCreate, deleteRemoteOnly }) {
	const { log } = options
	let summary
	try {
		const confirmDelete = deleteRemoteOnly
			? (files, folders) => {
				for (const path of [...files, ...folders]) log(`Remote-only, moved to trash (LEEKWARS_DELETE_REMOTE_ONLY): ${path}`)
				return true
			}
			: null
		const releaseContent = () => releaseOf(options.sourceFolder, options.dataFolder, options.environ, options.now, { planned: true }).content
		summary = await deployLocalAis(api, options.sourceFolder, { allowCreate, confirmDelete, releaseContent, log })
	} catch (error) {
		log(`PUSH failed: ${error.message}`)
		return false
	}
	recordAccountPublication(options, login, summary)
	await publishRelease(api, options.sourceFolder, { environ: options.environ, now: options.now, dataFolder: options.dataFolder, log })
	try {
		return await assignAis(api, options.assignments ?? wantedAssignments(), log)
	} catch (error) {
		log(`Assignation failed: ${error.message}`)
		return false
	}
}

/** Plan d'un compte, sans écriture. */
async function planAccount(api, login, options, { allowCreate, deleteRemoteOnly }) {
	const { log } = options
	let plan
	try {
		plan = await planDeployment(api, options.sourceFolder, { log })
	} catch (error) {
		log(`Essai : plan impossible sur ${login} : ${error.message}`)
		return false
	}
	const list = (title, paths) => {
		log(`  ${title} : ${paths.length}`)
		for (const path of paths) log(`    ${path}`)
	}
	log(`\nEssai (aucune écriture) sur ${login} :`)
	list("dossiers à créer", plan.foldersToCreate)
	list("IA à créer", plan.create.map(({ path }) => path))
	list("IA à mettre à jour", plan.update.map(({ path }) => path))
	log(`  IA inchangées : ${plan.unchanged.length}`)
	const kept = (plural) => `absent${plural} du dépôt, gardé${plural} (suppression non demandée ou impossible)`
	list(`IA ${deleteRemoteOnly ? "à mettre à la corbeille" : kept("es")}`, plan.remoteOnlyFiles)
	list(`dossiers ${deleteRemoteOnly ? "à mettre à la corbeille" : kept("s")}`, plan.remoteOnlyFolders)
	if (plan.releaseMissing) log("  DEPLOYED.ts absent du site : créé en premier, avec la version prévue, avant les IA qui l'importent.")
	if (!allowCreate && plan.missingForApiKey.length) {
		log(`  ÉCHEC attendu : une clé API ne peut pas créer ${plan.missingForApiKey.length} IA ou dossier(s) ; rien ne serait déployé.`)
		return false
	}
	const changed = plan.create.length + plan.update.length + (deleteRemoteOnly ? plan.remoteOnlyFiles.length + plan.remoteOnlyFolders.length : 0)
	const state = readGitState(options.sourceFolder)
	if (!changed) {
		log(`  Publication : aucune (rien ne changerait sur ${login}).`)
	} else {
		const changes = { created: plan.create.length, updated: plan.update.length, deleted_files: 0, deleted_folders: 0 }
		const record = buildPublication(loadPublications(options.dataFolder), login, state, plan.sourceHash, changes, options.now ?? Date.now() / 1000,
			deploymentOrigin(options.environ), (from) => (state.commit ? changedSourceFiles(options.sourceFolder, from, state.commit) : null))
		log(record ? `  Publication : version ${versionLabel(record)} (${record.id}, ${record.subject})` : "  Publication : déjà enregistrée pour cette version.")
	}
	const release = releaseOf(options.sourceFolder, options.dataFolder, options.environ, options.now)
	log(`  DEPLOYED.ts : ${/^export const DEPLOYED_VERSION = .*$/m.exec(release.content)?.[0]} (numéro connu après l'enregistrement de la publication)`)
	return true
}

/**
 * Déploiement complet. Retourne le code de sortie.
 * @param {object} [options]
 * @param {Record<string, string | undefined>} [options.environ]
 * @param {boolean} [options.dryRun]
 * @param {boolean} [options.proxySession]
 * @param {(opts: object) => LeekWarsApi} [options.apiFactory] une session neuve par compte
 */
export async function pushUnattended({
	environ = process.env, dryRun = false, proxySession = false, apiFactory = (opts) => new LeekWarsApi(opts),
	sourceFolder = DEFAULTS.sourceFolder, dataFolder = DEFAULTS.dataFolder, retention = DEFAULTS.retention, now, log = console.log, assignments,
} = {}) {
	const options = { environ, sourceFolder: resolve(sourceFolder), dataFolder: resolve(dataFolder), retention, now, log, assignments }
	const newApi = () => apiFactory({ readOnly: dryRun, log })
	const run = dryRun ? planAccount : pushAccount
	if (proxySession && !dryRun) {
		log("Refused: the proxy session is reserved for read-only trials (--dry-run).")
		return 2
	}
	const gitState = readGitState(options.sourceFolder)
	if (gitState.dirty) {
		const detail = gitState.dirty_files.join(", ") || "?"
		if (!dryRun) {
			log(`Unattended PUSH refused: sources differ from the last commit (or git is unavailable): ${detail}`)
			return 3
		}
		log(`Essai : un vrai déploiement serait refusé (code 3), sources différentes du dernier commit : ${detail}`)
	}
	let extras
	try {
		extras = extraAccounts(environ, log)
	} catch (error) {
		log(`Unattended PUSH refused: ${error.message}`)
		return 2
	}

	const credentials = loginCredentials(environ)
	const apiKey = String(environ.LEEKWARS_API_KEY ?? "").trim()
	const api = newApi()
	let farmer = null
	let mode = null
	if (proxySession) {
		mode = "proxy"
	} else if (credentials) {
		mode = "login"
	} else if (apiKey) {
		mode = "api_key"
	}
	if (mode === null) {
		log("Unattended mode needs LEEKWARS_LOGIN and LEEKWARS_PASSWORD, or LEEKWARS_API_KEY.")
	} else {
		try {
			const connected = mode === "proxy" ? await api.connectWithProxySession()
				: mode === "login" ? await api.connect(...credentials) : await api.connectWithApiKey(apiKey)
			if (connected) farmer = (await api.getFarmerSelf())?.farmer ?? null
		} catch (error) {
			log(`Connection error (${errorName(error)}).`)
		}
		if (!farmer) log("Cannot authenticate to the primary Leek Wars account.")
	}

	// Case « supprimer » du workflow : vaut pour le compte principal (par login) et pour les comptes supplémentaires. Un fichier resté sur
	// un compte n'est pas inoffensif : le moteur cherche `beforeFight` dans TOUS les fichiers du compte (`tests/no-fight-hooks.test.mjs`).
	const deleteAsked = String(environ.LEEKWARS_DELETE_REMOTE_ONLY ?? "").trim().toLowerCase() === "true"
	let code = 0
	if (!farmer) {
		code = 2
		if (!extras.length) return code
	} else {
		log(`${dryRun ? "Essai (lecture seule)" : "Unattended PUSH"} of ${(gitState.commit ?? "unknown").slice(0, 12)} (${gitState.subject}) to ${farmer.login}${mode === "proxy" ? " via the session proxy (trial)" : ""}`)
		const byLogin = mode !== "api_key"
		const deleteRemoteOnly = byLogin && deleteAsked
		let ok
		try {
			ok = await run(api, farmer.login, options, { allowCreate: byLogin, deleteRemoteOnly })
		} catch (error) {
			log(`PUSH failed (${errorName(error)}): ${error.message}`)
			ok = false
		}
		code = ok ? 0 : 1
	}

	const results = []
	for (const [login, password] of extras) {
		log(`\nExtra account ${login}`)
		let ok = false
		try {
			const extraApi = newApi()
			if (!(await extraApi.connect(login, password))) {
				log(`${login}: login refused`)
				results.push([login, false])
				continue
			}
			const extraFarmer = (await extraApi.getFarmerSelf())?.farmer
			if (!extraFarmer?.login) throw new Error("no farmer")
			ok = await run(extraApi, extraFarmer.login, options, { allowCreate: true, deleteRemoteOnly: deleteAsked })
		} catch (error) {
			log(`${login}: failed (${errorName(error)})`)
			ok = false
		}
		results.push([login, Boolean(ok)])
	}
	if (results.length) {
		log("\nExtra accounts recap:")
		for (const [login, ok] of results) log(`  ${login}: ${ok ? "OK" : "FAILED"}`)
	}
	const failed = results.filter(([, ok]) => !ok).length
	return code || (failed ? 1 : 0)
}

export function parseArguments(args, environ = process.env) {
	const known = new Set(["--dry-run", "--proxy-session"])
	if (args.some((arg) => !known.has(arg))) return null
	const proxyEnv = ["1", "true"].includes(String(environ.LEEKWARS_PROXY_SESSION ?? "").trim().toLowerCase())
	return { dryRun: args.includes("--dry-run"), proxySession: args.includes("--proxy-session") || proxyEnv }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	const parsed = parseArguments(process.argv.slice(2))
	if (!parsed) {
		console.log(USAGE)
		process.exitCode = 64
	} else {
		if (parsed.proxySession && process.env.HTTPS_PROXY && !process.env.NODE_USE_ENV_PROXY) {
			console.log("Hint: set NODE_USE_ENV_PROXY=1 so that Node's fetch goes through HTTPS_PROXY.")
		}
		process.exitCode = await pushUnattended(parsed)
	}
}
