// Workflow « Ticket automatique » : applique chaque ticket ouvert de l'éleveur qui porte un bloc ```kassleek (`ticket.mjs`), un commit
// testé par ticket poussé sur la branche par défaut, puis lance le déploiement. Un ticket refusé reçoit un commentaire et l'étiquette
// `automatique-en-echec` (retirée quand le ticket est modifié ou rouvert). Tous les tickets ouverts sont repris à chaque exécution :
// une exécution annulée en attente (groupe de concurrence) ne perd rien.
// Variables : GH_TOKEN, GITHUB_REPOSITORY, DEFAULT_BRANCH, GITHUB_EVENT_PATH (facultatif), GITHUB_SERVER_URL, GITHUB_RUN_ID.
import { execFileSync } from "node:child_process"
import { readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

import { validateCommitMessage } from "../check-commit-message.mjs"
import { TicketError, applyTicket } from "./ticket.mjs"

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..")
const repo = process.env.GITHUB_REPOSITORY
const branch = process.env.DEFAULT_BRANCH
const FAILED = "automatique-en-echec"
const FOOTER = `\n\n---\n_Workflow « Ticket automatique » : ${process.env.GITHUB_SERVER_URL}/${repo}/actions/runs/${process.env.GITHUB_RUN_ID}_`

async function gh(method, path, body) {
	const response = await fetch(`https://api.github.com/${path}`, {
		method,
		headers: {
			Authorization: `Bearer ${process.env.GH_TOKEN}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28",
			...(body === undefined ? {} : { "Content-Type": "application/json" })
		},
		body: body === undefined ? undefined : JSON.stringify(body)
	})
	if (!response.ok && !(method === "DELETE" && response.status === 404)) {
		throw new Error(`${method} ${path} : ${response.status} ${await response.text()}`)
	}
	return response.status === 204 ? null : response.json().catch(() => null)
}

function run(command, args) {
	try {
		return execFileSync(command, args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024 })
	} catch (error) {
		const output = `${error.stdout ?? ""}${error.stderr ?? ""}`.trim().split("\n").slice(-40).join("\n")
		throw new TicketError(`\`${command} ${args.join(" ")}\` a échoué :\n\n\`\`\`\n${output}\n\`\`\``)
	}
}

function push() {
	for (let attempt = 1; ; attempt++) {
		try {
			run("git", ["push", "origin", `HEAD:${branch}`])
			return
		} catch (error) {
			if (attempt >= 4) throw error
			run("git", ["pull", "--rebase", "origin", branch])
		}
	}
}

const isTicket = (issue) => issue.pull_request === undefined && issue.author_association === "OWNER" && /```kassleek/.test(issue.body ?? "")
const labelled = (issue) => issue.labels.some((label) => (label.name ?? label) === FAILED)

const event = process.env.GITHUB_EVENT_PATH ? JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8")) : {}
if (event.issue !== undefined && ["edited", "reopened"].includes(event.action) && isTicket(event.issue) && labelled(event.issue)) {
	await gh("DELETE", `repos/${repo}/issues/${event.issue.number}/labels/${FAILED}`)
}

const open = (await gh("GET", `repos/${repo}/issues?state=open&per_page=100&sort=created&direction=asc`)).filter(isTicket)
let applied = 0
for (const issue of open) {
	if (labelled(issue) && issue.number !== event.issue?.number) continue
	const number = issue.number
	try {
		const result = applyTicket(root, issue)
		if (result.files.length === 0) {
			await gh("POST", `repos/${repo}/issues/${number}/comments`, { body: `Déjà en place : rien à changer.${FOOTER}` })
			await gh("PATCH", `repos/${repo}/issues/${number}`, { state: "closed", state_reason: "completed" })
			continue
		}
		const problems = validateCommitMessage(result.message, result.files)
		if (problems.length > 0) throw new TicketError(`message de commit refusé : ${problems.join(" ")}`)
		run("npm", ["run", "typecheck"])
		run("npm", ["test"])
		run("git", ["add", "--", ...result.files])
		const messageFile = join(tmpdir(), `ticket-${number}.txt`)
		writeFileSync(messageFile, `${result.message}\n`)
		run("git", ["commit", "-q", "-F", messageFile])
		push()
		const sha = run("git", ["rev-parse", "--short", "HEAD"]).trim()
		applied++
		await gh("POST", `repos/${repo}/issues/${number}/comments`, {
			body: `Appliqué : ${result.summary}.\n\nCommit ${sha} sur \`${branch}\` (typecheck et tests passés) ; déploiement sur Leek Wars lancé.${FOOTER}`
		})
		await gh("PATCH", `repos/${repo}/issues/${number}`, { state: "closed", state_reason: "completed" })
		console.log(`#${number} appliqué : ${sha}`)
	} catch (error) {
		run("git", ["reset", "-q", "--hard", "HEAD"])
		const reason = error instanceof TicketError ? error.message : `erreur inattendue : ${error.message}`
		console.log(`::warning::#${number} refusé : ${reason.split("\n")[0]}`)
		await gh("POST", `repos/${repo}/issues/${number}/comments`, {
			body: `Non appliqué : ${reason}\n\nRien n'a été poussé. Corrige le ticket (le modifier relance le workflow) ou laisse-le à Claude.${FOOTER}`
		})
		await gh("POST", `repos/${repo}/issues/${number}/labels`, { labels: [FAILED] })
	}
}

if (applied > 0) {
	await gh("POST", `repos/${repo}/actions/workflows/deploy-leek.yml/dispatches`, { ref: branch, inputs: { supprimer: false } })
	console.log(`${applied} ticket(s) appliqué(s) : déploiement lancé.`)
} else {
	console.log("Aucun ticket appliqué.")
}
