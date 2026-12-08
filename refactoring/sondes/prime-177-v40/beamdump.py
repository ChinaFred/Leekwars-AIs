"""Fiche 177 relancée sur la v40 : copie un build et pose, à la fin de `runBeam` (BookBeam.js), le vidage du faisceau final dans le fichier
$BEAM_DUMP (une ligne JSON par tour de poireau ; $BEAM_ME : id du poireau, $BEAM_TURNS : tours). Chaque étape porte son issue décomposée en
termes du score (sondes de l'objectif, champ isolé), son score, son coût de mort, sa chance P et le score de son monde tué.
python3 -I beamdump.py <dist> <copie>"""
import os, shutil, sys
src, dst = sys.argv[1], sys.argv[2]
if os.path.exists(dst):
    shutil.rmtree(dst)
shutil.copytree(src, dst)
p = os.path.join(dst, 'Classes', 'Plannification', 'BookBeam.js')
text = open(p).read()
HEAD = r'''import { appendFileSync as __append } from "node:fs";
import { keptScore as __kept } from "./BeamKeep.js";
const __Z = { damage: 0, heal: 0, shield: 0, exposed: 0, progress: 0, kills: false, won: false, tpSpent: 0, boostsCast: 0 };
function __terms(env, o) {
    const s = (x) => env.objective.score({ ...__Z, ...x });
    const z = s({});
    const sh = o.share === undefined ? {} : { share: o.share };
    const attack = s({ damage: o.damage, regained: o.regained, ...sh }) - z;
    const kill = o.kills ? s({ damage: o.damage, regained: o.regained, kills: true, killed: o.killed, ...sh }) - z - attack : 0;
    const defense = s({ exposed: o.exposed, rate: o.rate, lossCap: o.lossCap }) - z;
    const t = {
        attack, kill, defense, shield: s({ shield: o.shield }) - z, heal: s({ heal: o.heal }) - z,
        allyHeal: s({ allyHeal: o.allyHeal }) - z, allyBoost: s({ allyBoost: o.allyBoost }) - z, allyGuard: o.allyGuard ?? 0,
        spared: o.spared === undefined ? 0 : (o.share ?? 1) * o.spared
    };
    const total = env.objective.score(o);
    t.progress = total - Object.values(t).reduce((a, b) => a + b, 0) - z;
    t.total = total;
    for (const k of Object.keys(t)) t[k] = Math.round(t[k] * 10) / 10;
    return t;
}
function __ser(env, step) {
    const items = env.catalog.book.items;
    const names = (combo) => combo ? combo.items.map((i) => items[i]?.ref?.name ?? ("#" + i)).join("+") : "";
    const o = step.outcome;
    return {
        k: step.plan?.k, cells: `${step.shotCell?.id}>${step.finalCell?.id}`, t: step.target?.enemy.id ?? null, tlife: step.target?.life ?? null,
        combo: names(step.combo), f: step.follow ? `${step.follow.target.enemy.id}:${names(step.follow.combo)}` : undefined,
        boosts: step.boosts?.map((b) => b.chip.name), supports: step.supports?.map((x) => x.chip.name), summon: step.summon ? step.summon.value?.total : undefined,
        life: step.plan?.state?.life, alive: step.plan?.state?.alive ?? 1, enemies: step.plan?.state?.enemies?.map((e) => [e.enemy?.id, Math.round(e.life)]),
        kills: o.kills, killed: o.killed, won: o.won, damage: o.damage, exposed: o.exposed, lossCap: o.lossCap, rate: o.rate,
        terms: __terms(env, o), death: step.deathCost, collateral: step.collateral, flee: step.fleePenalty, lethal: step.lethal,
        win: step.win === undefined ? undefined : { p: step.win.chance, score: step.win.score, missed: step.win.missed, last: step.win.last },
        score: step.score, kept: __kept(step), keep: step.keep?.map((w) => ({ id: w.enemyId, p: w.p, score: w.score }))
    };
}
function __dump(env, beam) {
    const file = process.env.BEAM_DUMP; if (!file) return;
    const turn = globalThis.Fight?.turn; const me = globalThis.Fight?.me?.id;
    if (process.env.BEAM_ME !== undefined && String(me) !== process.env.BEAM_ME) return;
    if (process.env.BEAM_TURNS && !process.env.BEAM_TURNS.split(",").map(Number).includes(turn)) return;
    // Hors compte : ni opérations hôte ni événements JavaScript (copie instrumentée), le budget du tour reste celui du banc.
    const meter = globalThis.__meter, was = meter?.active, n0 = globalThis.__J?.n;
    if (meter) meter.active = false;
    try { __write(env, beam, file, turn, me); } finally { if (meter) meter.active = was; if (globalThis.__J) globalThis.__J.n = n0; }
}
function __write(env, beam, file, turn, me) {
    const node = (n) => ({ score: n.score, beyond: n.beyond, nextSummon: n.nextSummon, steps: n.steps.map((st) => __ser(env, st)) });
    const levels = {};
    if (__levels.who === `${me}:${turn}`) for (const [depth, nodes] of __levels) levels[depth] = nodes.map(node);
    __levels = new Map();
    __append(file, JSON.stringify({ turn, me, objective: env.objective.name, nodes: beam.map(node), levels }) + "\n");
}
'''
HEAD += r'''// Tous les enfants de chaque niveau (dernier appel de `selectNodes` par profondeur), gardés pour le vidage du tour.
let __levels = new Map();
function selectNodes(nodes, width) {
    if (process.env.BEAM_DUMP && nodes.length > 0) {
        const who = `${globalThis.Fight?.me?.id}:${globalThis.Fight?.turn}`;
        if (__levels.who !== who) { __levels = new Map(); __levels.who = who; }
        __levels.set(nodes[0].steps.length, nodes);
    }
    return __selectNodes(nodes, width);
}
'''
imp = 'import { betterPlayedStep, betterStep, finished, scoutOf, selectNodes, selectTop } from "./BeamRank.js";'
assert text.count(imp) == 1
text = text.replace(imp, imp.replace('selectNodes,', 'selectNodes as __selectNodes,'))
at = text.index('import { logSearchCut }')
text = text[:at] + HEAD + text[at:]
markers = ['    return {\n        best: reached > 0 ? beam[0] ?? null : null,',
           '    return (__J.n += 1, {\n        best: (__J.n += 1, (__J.n += 1, (__J.n += 1, reached) > ']
found = [m for m in markers if text.count(m) == 1]
assert len(found) == 1, found
text = text.replace(found[0], '    __dump(env, beam);\n' + found[0])
open(p, 'w').write(text)
print('vidage posé', p)
