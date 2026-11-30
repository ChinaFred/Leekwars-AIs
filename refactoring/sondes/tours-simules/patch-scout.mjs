// Patch de sonde (copie P2 de dist, jamais le dépôt). Éclaireur d'approche : au tour 1, le candidat SANS tir non létal de meilleur
// potentiel « danger mis à part » (le plus grand progrès, puis le moindre danger) entre au faisceau EN PLUS des `width` gardés.
// globalThis.__scout : "off" (dist inchangé), "a" (un nœud de plus au niveau 2 seulement), "b" (largeur + 1 à tous les niveaux).
// Instrumentation (copies A et P2) : unités de travail (BookBudget.tick) et nœuds développés par niveau.
import { readFileSync, writeFileSync } from "node:fs"
for (const dir of ["A", "P2"]) {
	const budget = new URL(`./${dir}/dist/Classes/Plannification/BookBudget.js`, import.meta.url).pathname
	let b = readFileSync(budget, "utf8")
	if (!b.includes("__units")) {
		const from = "        this.work += count;"
		if (!b.includes(from)) throw new Error("tick introuvable")
		b = b.replace(from, "        this.work += count; globalThis.__units = (globalThis.__units ?? 0) + count;")
		writeFileSync(budget, b)
	}
	const beam = new URL(`./${dir}/dist/Classes/Plannification/BookBeam.js`, import.meta.url).pathname
	let t = readFileSync(beam, "utf8")
	if (!t.includes("__nodes")) {
		const from = "            for (const node of nodes) {\n                if (!node.state.enemies.some((enemy) => enemy.life > 0)) {"
		if (!t.includes(from)) throw new Error("boucle des nœuds introuvable")
		t = t.replace(from, "            (globalThis.__nodes ??= [0, 0, 0, 0])[k] += nodes.length; globalThis.__beams = (globalThis.__beams ?? 0) + (k === 0 ? 1 : 0);\n" + from)
		writeFileSync(beam, t)
	}
}
const file = new URL("./P2/dist/Classes/Plannification/BookBeam.js", import.meta.url).pathname
let text = readFileSync(file, "utf8")
const from = `                for (const step of selectTop(sink, width, betterStep)) {
                    // Mes bulbes jouent juste après moi`
if (!text.includes(from)) throw new Error("selectTop introuvable")
text = text.replace(from, `                const kept = selectTop(sink, width, betterStep);
                if (k === 0 && (globalThis.__scout ?? "a") !== "off") {
                    let scout = null;
                    for (const s of sink) {
                        if (s.lethal || s.outcome.damage > 0 || s.supports.length > 0 || s.boosts.length > 0 || s.summon !== null || s.allyAid !== null) continue;
                        if (scout === null || s.outcome.progress > scout.outcome.progress || (s.outcome.progress === scout.outcome.progress && s.danger < scout.danger)) scout = s;
                    }
                    if (scout !== null && scout.outcome.progress > 0 && !kept.some((s) => s.key === scout.key)) { kept.push(scout); globalThis.__scouts = (globalThis.__scouts ?? 0) + 1; }
                }
                for (const step of kept) {
                    // Mes bulbes jouent juste après moi`)
const sel = "        beam = selectNodes(next, width);\n        reached = k + 1;"
if (!text.includes(sel)) throw new Error("selectNodes introuvable")
text = text.replace(sel, `        beam = selectNodes(next, (globalThis.__scout ?? "a") === "b" || ((globalThis.__scout ?? "a") === "a" && k === 0) ? width + 1 : width);\n        reached = k + 1;`)
writeFileSync(file, text)
console.log("A instrumenté, P2 patché (éclaireur) et instrumenté")
