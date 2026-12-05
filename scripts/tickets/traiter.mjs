// Workflow « Ticket automatique » : applique chaque ticket ouvert de l'éleveur qui porte un bloc ```kassleek (`ticket.mjs`), un commit
// testé par ticket poussé sur la branche par défaut, puis lance le déploiement. Un ticket refusé reçoit un commentaire et l'étiquette
// `automatique-en-echec` (retirée quand le ticket est modifié ou rouvert). Tous les tickets ouverts sont repris à chaque exécution :
// une exécution annulée en attente (groupe de concurrence) ne perd rien. Traitement d'un ticket et client GitHub : `traitement.mjs`.
// Variables : GH_TOKEN, GITHUB_REPOSITORY, DEFAULT_BRANCH, GITHUB_EVENT_PATH (facultatif), GITHUB_SERVER_URL, GITHUB_RUN_ID.
import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

import { validateCommitMessage } from "../check-commit-message.mjs"
import { TicketError, applyTicket } from "./ticket.mjs"
import { FAILED, githubClient, processTicket } from "./traitement.mjs"

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..")
const repo = process.env.GITHUB_REPOSITORY
const branch = process.env.DEFAULT_BRANCH
const FOOTER = `\n\n---\n_Workflow « Ticket automatique » : ${process.env.GITHUB_SERVER_URL}/${repo}/actions/runs/${process.env.GITHUB_RUN_ID}_`
// Erreurs réseau, 5xx et 429 réessayées (3 essais) : `traitement.mjs`.
const gh = githubClient({ token: process.env.GH_TOKEN })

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
const deps = { apply: (issue) => applyTicket(root, issue), validate: validateCommitMessage, run, push, gh, repo, branch, footer: FOOTER }
for (const issue of open) {
	if (labelled(issue) && issue.number !== event.issue?.number) continue
	if (await processTicket(issue, deps) === "applied") applied++
}

if (applied > 0) {
	await gh("POST", `repos/${repo}/actions/workflows/deploy-leek.yml/dispatches`, { ref: branch, inputs: { supprimer: false } })
	console.log(`${applied} ticket(s) appliqué(s) : déploiement lancé.`)
} else {
	console.log("Aucun ticket appliqué.")
}
