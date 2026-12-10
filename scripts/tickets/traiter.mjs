// Workflow « Ticket automatique » : applique chaque ticket ouvert de l'éleveur qui porte un bloc ```kassleek (`ticket.mjs`), un commit
// testé par ticket poussé sur la branche par défaut, puis le déploiement : par HQ si HQ est le déployeur, sinon par le workflow (`deploiement.mjs`). Un ticket refusé reçoit un commentaire et l'étiquette
// `automatique-en-echec` (retirée quand le ticket est modifié ou rouvert). Tous les tickets ouverts sont repris à chaque exécution :
// une exécution annulée en attente (groupe de concurrence) ne perd rien. Traitement d'un ticket et client GitHub : `traitement.mjs`.
// Variables : GH_TOKEN, GITHUB_REPOSITORY, DEFAULT_BRANCH, GITHUB_EVENT_PATH (facultatif), GITHUB_SERVER_URL, GITHUB_RUN_ID ;
// HQ_TICKET_DEPLOY_TOKEN (facultatif, secret : demander à HQ qui déploie) et HQ_TICKET_DEPLOY_URL (facultatif, essais). Les deux jetons sont lus
// puis retirés de l'environnement avant tout sous-processus (`npm test` exécute le code et les dépendances du dépôt).
import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

import { validateCommitMessage } from "../check-commit-message.mjs"
import { HQ_BASE_URL, STATUS_CONTEXT, deployTickets } from "./deploiement.mjs"
import { TicketError, applyTicket } from "./ticket.mjs"
import { FAILED, githubClient, processTicket, pushTested } from "./traitement.mjs"

const secrets = { github: process.env.GH_TOKEN, hq: process.env.HQ_TICKET_DEPLOY_TOKEN }
delete process.env.GH_TOKEN
delete process.env.HQ_TICKET_DEPLOY_TOKEN
delete process.env.GITHUB_TOKEN

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..")
const repo = process.env.GITHUB_REPOSITORY
const branch = process.env.DEFAULT_BRANCH
const RUN_URL = `${process.env.GITHUB_SERVER_URL}/${repo}/actions/runs/${process.env.GITHUB_RUN_ID}`
const FOOTER = `\n\n---\n_Workflow « Ticket automatique » : ${RUN_URL}_`
// Erreurs réseau, 5xx et 429 réessayées (3 essais) : `traitement.mjs`.
const gh = githubClient({ token: secrets.github })

function run(command, args) {
	try {
		return execFileSync(command, args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024 })
	} catch (error) {
		const output = `${error.stdout ?? ""}${error.stderr ?? ""}`.trim().split("\n").slice(-40).join("\n")
		throw new TicketError(`\`${command} ${args.join(" ")}\` a échoué :\n\n\`\`\`\n${output}\n\`\`\``)
	}
}

// Dernier commit poussé, testé tel quel (`pushTested` reteste après un rebase) : le seul que le statut `tickets/tests` peut attester.
let pushed = null
function push() {
	pushed = pushTested({ run, branch })
}

const isTicket = (issue) => issue.pull_request === undefined && issue.author_association === "OWNER" && /```kassleek/.test(issue.body ?? "")
const labelled = (issue) => issue.labels.some((label) => (label.name ?? label) === FAILED)

const event = process.env.GITHUB_EVENT_PATH ? JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8")) : {}
if (event.issue !== undefined && ["edited", "reopened"].includes(event.action) && isTicket(event.issue) && labelled(event.issue)) {
	await gh("DELETE", `repos/${repo}/issues/${event.issue.number}/labels/${FAILED}`)
}

const open = (await gh("GET", `repos/${repo}/issues?state=open&per_page=100&sort=created&direction=asc`)).filter(isTicket)
const applied = []
const deps = { apply: (issue) => applyTicket(root, issue), validate: validateCommitMessage, run, push, gh, repo, branch, footer: FOOTER }
for (const issue of open) {
	if (labelled(issue) && issue.number !== event.issue?.number) continue
	if (await processTicket(issue, deps) === "applied") applied.push(issue.number)
}

if (applied.length > 0) {
	try {
		await deployTickets({
			token: secrets.hq,
			baseUrl: process.env.HQ_TICKET_DEPLOY_URL || HQ_BASE_URL,
			commit: pushed,
			tickets: applied,
			// HQ exige la tête de la branche par défaut : relue sur le dépôt distant après le dernier push.
			head: () => run("git", ["ls-remote", "--exit-code", "origin", `refs/heads/${branch}`]).split(/\s/)[0],
			attest: (sha) => gh("POST", `repos/${repo}/statuses/${sha}`, {
				state: "success", context: STATUS_CONTEXT, target_url: RUN_URL,
				description: "Typecheck et tests réussis sur ce commit (Ticket automatique)",
			}),
			dispatch: (tickets) => gh("POST", `repos/${repo}/actions/workflows/deploy-leek.yml/dispatches`, {
				ref: branch, inputs: { supprimer: false, tickets: tickets.join(",") }
			}),
		})
	} catch (error) {
		console.log(`::error title=Déploiement des tickets::${error.message}`)
		process.exitCode = 1
	}
} else {
	console.log("Aucun ticket appliqué.")
}
