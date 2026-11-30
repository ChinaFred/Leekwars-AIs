// Patch de sonde (copie P1 de dist, jamais le dépôt) : la suite « achever puis entamer » peut réemployer un item tiré sur A tant que
// ses lancers restants le permettent (compte validé après lecture ; sinon la lecture prudente actuelle).
import { readFileSync, writeFileSync } from "node:fs"
const file = new URL("./P1/dist/Classes/Plannification/BookBeam.js", import.meta.url).pathname
let text = readFileSync(file, "utf8")
const rep = (from, to) => { if (!text.includes(from)) throw new Error("introuvable : " + from.slice(0, 60)); text = text.replace(from, to) }
rep(`        return read.finisher = { combo, net: combo.total * resolved.netFactor, used, held, follows: new Map() };`,
`        // SONDE : lancers par famille (arme : elle-même) ; ne sont interdits d'office que les items dont les lancers sont épuisés.
        const counts = new Map();
        for (const index of combo.items) { const fam = book.items[index].isWeapon ? 1 << index : familyOf(index); counts.set(fam, (counts.get(fam) ?? 0) + 1); }
        let spent = 0;
        for (const index of combo.items) { const fam = book.items[index].isWeapon ? 1 << index : familyOf(index); if (counts.get(fam) >= book.items[index].uses) spent |= fam; }
        return read.finisher = { combo, net: combo.total * resolved.netFactor, used, spent, counts, held, follows: new Map() };`)
rep(`        const combo = tp <= 0 || (book.usableAt(distance, los, shape) & followQuery.mask) === 0 ? EMPTY_COMBO : resolved.table.read({ ...followQuery, tp });`,
`        let combo = tp <= 0 || (book.usableAt(distance, los, shape) & followQuery.mask) === 0 ? EMPTY_COMBO : resolved.table.read({ ...followQuery, tp });
        // SONDE : lecture large (items non épuisés permis), gardée si le total des lancers par famille respecte \`uses\` et si elle fait mieux.
        if (tp > 0 && finisher.spent !== finisher.used) {
            const wideQuery = { distance, los, shape, mask: (mask | splash) & ~finisher.spent, held: finisher.held };
            if ((book.usableAt(distance, los, shape) & wideQuery.mask) !== 0) {
                budget.tick(1);
                const wide = resolved.table.read({ ...wideQuery, tp });
                const more = new Map();
                let legal = true;
                for (const index of wide.items) {
                    const fam = book.items[index].isWeapon ? 1 << index : familyOf(index);
                    const n = (more.get(fam) ?? 0) + 1; more.set(fam, n);
                    if (n + (finisher.counts.get(fam) ?? 0) > book.items[index].uses) { legal = false; break; }
                }
                if (legal && wide.total > combo.total) { combo = wide; followQuery.mask = wideQuery.mask; globalThis.__wideFollow = (globalThis.__wideFollow ?? 0) + 1; }
            }
        }`)
writeFileSync(file, text)
console.log("P1 patché (suite avec lancers restants)")
