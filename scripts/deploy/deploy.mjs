// Synchronisation src/ → IA du site, portage de `deploy_local_ais` et `read_remote_tree` (ancien `Garden.py`, retiré).
// `planDeployment` lit seulement (arborescence et contenu des IA existantes) ; `deployLocalAis` applique le plan :
// dossiers créés (les moins profonds d'abord), IA créées puis écrites, IA existantes réécrites seulement si leur contenu change,
// IA et dossiers absents du dépôt mis à la corbeille seulement si `confirmDelete` l'accepte (fichier de version jamais proposé).
// Le fichier de version (`DEPLOYED.ts`) n'est pas une source ordinaire : écrit une fois par `release.mjs` après la publication ; s'il manque
// sur le site (compte neuf), il est créé AVANT les IA qui l'importent, avec la version prévue, pour que leur import ne soit jamais cassé.
import { compareCodePoints, depth, getLocalAis, isReleaseFile, normalizeAiPath, RELEASE_FILE, remotePathOf } from "./sources.mjs"
import { hashSources } from "./publications.mjs"

/** Arborescence distante, ou erreur explicite (session expirée…) au lieu d'un plantage. */
export async function readRemoteTree(api) {
	const tree = await api.getAiTree()
	if (tree === null || typeof tree !== "object" || !Array.isArray(tree.folders) || !Array.isArray(tree.files)) {
		const error = tree !== null && typeof tree === "object" ? tree.error : null
		throw new Error(`Could not read the remote AI tree (server error: ${error || "unexpected response"}). The session may have expired: run the deployment again.`)
	}
	return tree
}

/**
 * Plan du déploiement, sans aucune écriture.
 * `releaseMissing` : les sources ont un fichier de version (importé par l'IA) et le site n'en a pas.
 * @returns {Promise<{ foldersToCreate: string[], create: object[], update: object[], unchanged: object[], remoteOnlyFiles: string[],
 *   remoteOnlyFolders: string[], missingForApiKey: string[], releaseMissing: boolean, localRelease: string | null, files: [string, object][], sourceHash: string }>}
 */
export async function planDeployment(api, rootFolder, { log = console.log, failIfMissing = false } = {}) {
	const local = getLocalAis(rootFolder, log)
	if (!local.files.length) throw new Error(`No .leek or .ts sources found under ${rootFolder}`)
	const files = local.files.map((file) => [normalizeAiPath(remotePathOf(file)), file])
	const filePaths = new Set(files.map(([path]) => path))
	if (filePaths.size !== files.length) throw new Error("Multiple local source files map to the same remote AI path.")
	const folderPaths = new Set(local.folders.map(normalizeAiPath))

	const tree = await readRemoteTree(api)
	const existingFolders = new Set(tree.folders.map(normalizeAiPath))
	const existingFiles = new Set(tree.files.map((ai) => normalizeAiPath(ai.path)))
	const remoteOnlyFiles = [...existingFiles].filter((path) => !filePaths.has(path) && !isReleaseFile(path)).sort(compareCodePoints)
	// Les plus profonds d'abord (ordre inverse de Python : (profondeur, chemin) décroissants).
	const remoteOnlyFolders = [...existingFolders].filter((path) => !folderPaths.has(path))
		.sort((a, b) => depth(b) - depth(a) || compareCodePoints(b, a))
	const foldersToCreate = local.folders.map(normalizeAiPath).filter((path) => !existingFolders.has(path))
	const releaseMissing = local.release !== null && ![...existingFiles].some(isReleaseFile)
	const missingForApiKey = [...new Set([...files.map(([path]) => path).filter((path) => !existingFiles.has(path)), ...foldersToCreate,
		...(releaseMissing ? [RELEASE_FILE] : [])])].sort(compareCodePoints)
	if (failIfMissing && missingForApiKey.length) {
		throw new Error(`nothing was deployed: these AIs or folders do not exist on the account and an API key cannot create them. Create them by hand on Leek Wars (empty), or keep the code in an existing file: ${missingForApiKey.join(", ")}`)
	}

	const create = []
	const update = []
	const unchanged = []
	for (const [path, file] of files) {
		if (!existingFiles.has(path)) {
			create.push({ path, file })
			continue
		}
		const remote = await api.readAi(path)
		if (remote === null || typeof remote !== "object" || typeof remote.code !== "string") {
			throw new Error(`Could not read AI ${path}: ${remote?.error ?? "unexpected response"}`)
		}
		;(remote.code === file.content ? unchanged : update).push({ path, file })
	}
	return {
		foldersToCreate, create, update, unchanged, remoteOnlyFiles, remoteOnlyFolders, missingForApiKey, releaseMissing, localRelease: local.release?.content ?? null, files,
		sourceHash: hashSources(files.map(([path, file]) => [path, file.hash])),
	}
}

const failure = (what, response) => new Error(`${what}: ${String(response.text ?? "").slice(0, 300)}`)

/**
 * Crée ou met à jour les IA locales sur le compte connecté.
 * Sans `allowCreate` (clé API), rien n'est écrit si une IA ou un dossier manque : un déploiement partiel casserait les imports.
 * `releaseContent()` : contenu du fichier de version s'il faut le créer avant les autres IA (sinon la valeur locale de src/).
 * @returns {Promise<{ created: number, updated: number, unchanged: number, deleted_files: number, deleted_folders: number, source_hash: string }>}
 */
export async function deployLocalAis(api, rootFolder, { confirmDelete = null, allowCreate = true, releaseContent = null, log = console.log } = {}) {
	// Le plan lit le contenu de chaque IA existante avant toute écriture ; Garden le lisait juste avant de l'écrire.
	const plan = await planDeployment(api, rootFolder, { log, failIfMissing: !allowCreate })
	let deleteRemoteOnly = false
	if (plan.remoteOnlyFiles.length || plan.remoteOnlyFolders.length) {
		if (confirmDelete === null) log("Remote-only items were kept; no deletion confirmation was provided.")
		else deleteRemoteOnly = await confirmDelete(plan.remoteOnlyFiles, plan.remoteOnlyFolders)
	}

	for (const path of plan.foldersToCreate) {
		const result = await api.newFolder(path)
		if (!result.ok) throw failure(`Could not create folder ${path}`, result)
		log(`\tCreate folder: ${path} -> Done!`)
	}

	if (plan.releaseMissing) {
		const result = await api.createAi("", RELEASE_FILE, 4)
		if (!result.ok) throw failure(`Could not create AI ${RELEASE_FILE}`, result)
		const path = normalizeAiPath(result.body?.path || RELEASE_FILE)
		const written = await api.writeAi(path, releaseContent ? releaseContent() : plan.localRelease)
		if (!written.ok) throw failure(`Could not write AI ${path}`, written)
		log(`\tCreate AI: ${path} (version file, before the AIs that import it) -> Done!`)
	}

	let created = 0
	let updated = 0
	const writes = [...plan.create.map((item) => ({ ...item, action: "Create" })), ...plan.update.map((item) => ({ ...item, action: "Update" }))]
		.sort((a, b) => compareCodePoints(a.path, b.path))
	for (const { path: localPath, file, action } of writes) {
		let path = localPath
		if (action === "Create") {
			const slash = localPath.lastIndexOf("/")
			const result = await api.createAi(slash < 0 ? "" : localPath.slice(0, slash), localPath.slice(slash + 1), 4)
			if (!result.ok) throw failure(`Could not create AI ${localPath}`, result)
			const createdPath = result.body?.path
			if (!createdPath) throw new Error(`The API did not return a path for the new AI ${localPath}`)
			path = normalizeAiPath(createdPath)
		}
		const result = await api.writeAi(path, file.content)
		if (!result.ok) throw failure(`Could not write AI ${path}`, result)
		if (action === "Create") created++
		else updated++
		log(`\t${action} AI: ${path} -> Done!`)
	}

	let deletedFiles = 0
	let deletedFolders = 0
	if (deleteRemoteOnly) {
		for (const path of plan.remoteOnlyFiles) {
			log(`\tMove remote-only AI to trash: ${path}`)
			const result = await api.deleteAi(path)
			if (!result.ok) throw failure(`Could not delete remote AI ${path}`, result)
			deletedFiles++
			log("\t -> Done!")
		}
		for (const path of plan.remoteOnlyFolders) {
			log(`\tMove remote-only folder to trash: ${path}`)
			const result = await api.deleteFolder(path)
			if (!result.ok) throw failure(`Could not delete remote folder ${path}`, result)
			deletedFolders++
			log("\t -> Done!")
		}
	}

	log(`\nDeployment complete: ${created} created, ${updated} updated, ${plan.unchanged.length} unchanged, ${deletedFiles} remote AIs and ${deletedFolders} folders moved to trash.`)
	return { created, updated, unchanged: plan.unchanged.length, deleted_files: deletedFiles, deleted_folders: deletedFolders, source_hash: plan.sourceHash }
}
