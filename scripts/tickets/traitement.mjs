// Traitement d'un ticket automatique et compte rendu sur GitHub (workflow « Ticket automatique », `traiter.mjs`). Deux temps : préparer
// (appliquer, valider, committer, tester ce commit, pousser) puis rendre compte (commentaire, fermeture). Une erreur avant le push est un refus : retour au
// commit d'avant le ticket, commentaire « Non appliqué » et étiquette `automatique-en-echec`. Une erreur après le push n'en est jamais un : le
// changement est en ligne ; le compte rendu manquant est un avertissement et le ticket reste ouvert, sans étiquette, pour que l'exécution suivante
// le ferme (« Déjà en place »). Ticket #92 : une coupure réseau sur le commentaire « Appliqué » avait été prise pour un refus.
import { tmpdir } from "node:os"
import { join } from "node:path"
import { writeFileSync } from "node:fs"

import { TicketError } from "./ticket.mjs"

export const FAILED = "automatique-en-echec"

/** Réponse en erreur de l'API GitHub, avec son code. */
export class GitHubError extends Error {
	constructor(message, status) {
		super(message)
		this.status = status
	}
}

/** Erreur passagère : réseau (`fetch` rejette, « fetch failed » sous Node), serveur (5xx) ou limite de débit (429). */
export function transient(error) {
	if (error instanceof GitHubError) return error.status >= 500 || error.status === 429
	return error?.name === "TypeError" && /fetch failed/i.test(error.message ?? "")
}

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** `call` jusqu'à `attempts` fois tant que l'erreur est passagère, avec une pause croissante entre deux essais. */
export async function retried(call, { attempts = 3, delays = [2000, 6000], wait = pause } = {}) {
	for (let attempt = 1; ; attempt++) {
		try {
			return await call()
		} catch (error) {
			if (attempt >= attempts || !transient(error)) throw error
			await wait(delays[Math.min(attempt, delays.length) - 1])
		}
	}
}

/** Client de l'API REST de GitHub ; un DELETE sur une ressource absente (404) n'est pas une erreur. */
export function githubClient({ token, fetch = globalThis.fetch, wait } = {}) {
	return (method, path, body) => retried(async () => {
		const response = await fetch(`https://api.github.com/${path}`, {
			method,
			headers: {
				Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28",
				...(body === undefined ? {} : { "Content-Type": "application/json" })
			},
			body: body === undefined ? undefined : JSON.stringify(body)
		})
		if (!response.ok && !(method === "DELETE" && response.status === 404)) {
			throw new GitHubError(`${method} ${path} : ${response.status} ${await response.text()}`, response.status)
		}
		return response.status === 204 ? null : response.json().catch(() => null)
	}, wait === undefined ? {} : { wait })
}

/** Refuse un arbre suivi qui diffère du commit : les tests ne porteraient pas sur ce qui est poussé. */
export function assertCommittedTree(run) {
	const changed = run("git", ["status", "--porcelain", "--untracked-files=no"]).trim()
	if (changed) throw new TicketError(`fichiers suivis modifiés hors du commit du ticket :\n\n\`\`\`\n${changed.split("\n").slice(0, 20).join("\n")}\n\`\`\``)
}

/** Typecheck puis tests sur HEAD (arbre suivi propre). */
export function testHead(run) {
	run("npm", ["run", "typecheck"])
	run("npm", ["test"])
}

/**
 * Pousse HEAD sur `branch` et rend le sha poussé, toujours testé : si la branche a avancé, `git pull --rebase` puis de nouveau typecheck et
 * tests sur le commit rebasé avant le nouvel essai (4 essais). `run` lève `TicketError` (refus du ticket par `processTicket`).
 */
export function pushTested({ run, branch, attempts = 4 }) {
	for (let attempt = 1; ; attempt++) {
		try {
			run("git", ["push", "origin", `HEAD:${branch}`])
			return run("git", ["rev-parse", "HEAD"]).trim()
		} catch (error) {
			if (attempt >= attempts) throw error
			run("git", ["pull", "--rebase", "origin", branch])
			assertCommittedTree(run)
			testHead(run)
		}
	}
}

/** Étapes de compte rendu, arrêtées à la première erreur, qui ne fait qu'un avertissement. */
async function report(log, number, steps) {
	try {
		await steps()
	} catch (error) {
		log(`::warning::#${number} : compte rendu sur GitHub incomplet (${String(error.message).split("\n")[0]}) ; le ticket reste ouvert pour l'exécution suivante.`)
	}
}

/**
 * Traite un ticket ; rend « applied » (poussé), « already » (rien à changer) ou « refused ».
 * Dépendances : `apply(issue)` (`applyTicket`), `validate(message, files)`, `run(command, args)` (lève `TicketError`), `push()`, `gh(method, path,
 * body)`, `repo`, `branch`, `footer`, `log`.
 */
export async function processTicket(issue, { apply, validate, run, push, gh, repo, branch, footer, log = console.log }) {
	const number = issue.number
	const before = run("git", ["rev-parse", "HEAD"]).trim()
	let result
	try {
		result = apply(issue)
		if (result.files.length > 0) {
			const problems = validate(result.message, result.files)
			if (problems.length > 0) throw new TicketError(`message de commit refusé : ${problems.join(" ")}`)
			// Commit d'abord, tests ensuite : les tests portent sur l'arbre exact du commit poussé (le statut `tickets/tests` l'atteste).
			run("git", ["add", "--", ...result.files])
			const messageFile = join(tmpdir(), `ticket-${number}.txt`)
			writeFileSync(messageFile, `${result.message}\n`)
			run("git", ["commit", "-q", "-F", messageFile])
			assertCommittedTree(run)
			testHead(run)
			push()
		}
	} catch (error) {
		// Rien n'est poussé : retour au commit d'avant le ticket (un commit local resté là partirait avec le ticket suivant).
		run("git", ["reset", "-q", "--hard", before])
		const reason = error instanceof TicketError ? error.message : `erreur inattendue : ${error.message}`
		log(`::warning::#${number} refusé : ${reason.split("\n")[0]}`)
		await report(log, number, async () => {
			await gh("POST", `repos/${repo}/issues/${number}/comments`, {
				body: `Non appliqué : ${reason}\n\nRien n'a été poussé. Corrige le ticket (le modifier relance le workflow) ou laisse-le à Claude.${footer}`
			})
			await gh("POST", `repos/${repo}/issues/${number}/labels`, { labels: [FAILED] })
		})
		return "refused"
	}
	if (result.files.length === 0) {
		await report(log, number, async () => {
			await gh("POST", `repos/${repo}/issues/${number}/comments`, { body: `Déjà en place : rien à changer.${footer}` })
			await gh("PATCH", `repos/${repo}/issues/${number}`, { state: "closed", state_reason: "completed" })
		})
		return "already"
	}
	await report(log, number, async () => {
		const sha = run("git", ["rev-parse", "--short", "HEAD"]).trim()
		log(`#${number} appliqué : ${sha}`)
		await gh("POST", `repos/${repo}/issues/${number}/comments`, {
			body: `Appliqué : ${result.summary}.\n\nCommit ${sha} sur \`${branch}\` (typecheck et tests passés) ; déploiement sur Leek Wars lancé.${footer}`
		})
		await gh("PATCH", `repos/${repo}/issues/${number}`, { state: "closed", state_reason: "completed" })
	})
	return "applied"
}
