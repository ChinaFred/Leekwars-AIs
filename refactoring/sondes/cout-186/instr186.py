"""Instrumente BookBeam.js d'une copie de dist : vidage BEAM_DUMP des niveaux (enchaînements complets, étapes détaillées, part des bulbes `allies`)."""
import sys
path = sys.argv[1] + '/Classes/Plannification/BookBeam.js'
src = open(path).read()
head = '''import { appendFileSync as __append } from "node:fs";
function __ser(env, step) {
    if (!step) return null;
    const items = env.catalog.book.items;
    const names = (combo) => combo ? combo.items.map((i) => (items[i]?.ref?.name ?? ("#" + i)) + (items[i]?.splash ? "*" : "")).join("+") : "";
    const o = step.outcome;
    return {
        cells: `${step.shotCell?.id}>${step.finalCell?.id}`, combo: names(step.combo), target: step.target?.enemy?.id, follow: step.follow ? names(step.follow.combo) : undefined,
        supports: step.supports?.map((x) => x.chip?.name ?? x.item?.name), summon: step.summon ? { total: step.summon.value?.total } : undefined,
        startLife: step.plan?.state?.life, alive: step.plan?.state?.alive, startCell: step.plan?.state?.cell?.id,
        enemyLife: step.plan?.state?.enemies?.map((e) => [e.enemy?.id, e.life]),
        damage: o.damage, regained: o.regained, heal: o.heal, allyHeal: o.allyHeal, allyBoost: o.allyBoost, allyGuard: o.allyGuard, shield: o.shield, exposed: o.exposed, rate: o.rate, lossCap: o.lossCap,
        kills: o.kills, killed: o.killed, won: o.won, share: o.share, progress: o.progress, shotProgress: o.shotProgress, ordered: o.ordered, allyLoss: o.allyLoss, self: o.self,
        danger: step.danger, cellDanger: step.cellDanger, lethal: step.lethal, death: step.death, limit: step.limit, deathCost: step.deathCost, collateral: step.collateral,
        score: step.score, flee: step.fleePenalty, spared: o.spared, win: step.win, followTarget: step.follow?.target?.enemy?.id, followLife: step.follow?.target?.life, targetLife: step.target?.life, keep: step.keep?.map((w) => ({ id: w.enemyId, p: w.p, score: w.score })), retreat: step.retreat
    };
}
function __dump(env, level, nodes, kind) {
    const file = process.env.BEAM_DUMP; if (!file) return;
    const __n0 = globalThis.__J?.n, __m = globalThis.__meter, __a0 = __m?.native;
    try { __dump2(env, level, nodes, kind, file); } finally { if (__n0 !== undefined) globalThis.__J.n = __n0; if (__m) __m.native = __a0; }
}
function __dump2(env, level, nodes, kind, file) {
    const turn = globalThis.Fight?.turn; const me = globalThis.Fight?.me?.id;
    if (process.env.BEAM_ME !== undefined && String(me) !== process.env.BEAM_ME) return;
    if (process.env.BEAM_TURNS && !process.env.BEAM_TURNS.split(",").map(Number).includes(turn)) return;
    const data = nodes.map((n) => ({ score: n.score, beyond: n.beyond, nextSummon: n.nextSummon, allies: n.__allies, endLife: n.state?.life, endAlive: n.state?.alive, steps: n.steps.map((st) => __ser(env, st)) }));
    __append(file, JSON.stringify({ turn, me, level, kind, data }) + "\\n");
}
'''
anchor = 'import { logSearchCut } from "../../Toolbox/Logger.js";\n'
assert anchor in src
src = src.replace(anchor, anchor + head, 1)
a = "        ...(nextSummon !== 0 ? { nextSummon } : {})\n    };\n}"
assert a in src
src = src.replace(a, "        ...(nextSummon !== 0 ? { nextSummon } : {}), __allies: [...(node.__allies ?? []), leaf ? 0 : after.allies]\n    };\n}", 1)
b = "        levels.push(levelOf(complete, startOps, startMeter, false));\n"
assert b in src
src = src.replace(b, b + "        __dump(env, k, next, 'next');\n", 1)
c = "    return {\n        best: reached > 0 ? beam[0] ?? null : null,"
assert c in src
src = src.replace(c, "    __dump(env, 99, beam, 'final');\n" + c, 1)
open(path, 'w').write(src)
print('ok', path)
