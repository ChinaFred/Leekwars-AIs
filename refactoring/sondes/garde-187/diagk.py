"""Fiche 187 : après instrumentation (dist-hi), emballe killOdds sans coût modélisé : classe chaque appel (mémoire, nouveau, jet maximal
tueur ou non, P), mesure ses ops et teste des bornes candidates contre le jet maximal exact. python3 -I diagk.py <dist-hi>"""
import os, sys
p = os.path.join(sys.argv[1], 'Classes', 'Plannification', 'BeamKill.js')
s = open(p).read()
assert s.count('export function killOdds(') == 1
s = s.replace('export function killOdds(', 'function killOdds__i(')
s += r'''
export function killOdds(env, state, k, variant, combo, target, before, gain = 0, low = 0, gone) {
    const m = globalThis.__meter
    const K = globalThis.__K187
    if (m == null || K == null) return killOdds__i(env, state, k, variant, combo, target, before, gain, low, gone)
    const memo = killMemos.get(state)
    const hit = gain === 0 && low === 0 && gone === undefined && memo !== undefined && memo.k === k && memo.variants.get(variant)?.get(target)?.odds.has(combo) === true
    const s0 = m.total()
    const r = killOdds__i(env, state, k, variant, combo, target, before, gain, low, gone)
    const cost = m.total() - s0
    const was = m.active
    m.active = false
    try {
        const plain = !((combo.heal ?? 0) > 0 || combo.poison !== undefined || target.poisoned !== undefined)
        const stack = String(new Error().stack).split('\n')
        const caller = (stack[2] ?? '').trim().split(' ')[1] ?? '?'
        let cat = (!plain ? 'skip' : hit ? 'memo' : 'new') + ':' + caller
        let row = { cat, cost }
        if (cat.startsWith('new')) {
            const life = target.life
            const view = targetOf(env, state, aimedOf(target, variant), k, gone)
            const force = forceOf(env, state, variant)
            const critical = criticalChanceOf(agilityOf(env, state, variant))
            const max = rollOf(env, state, view, combo, force + 2 * gain - low, ROLL_HIGH, critical, null)
            const items = view.summoned === true ? env.catalog.book.summonItems : env.catalog.book.items
            let rho = 0, n = 0, special = ''
            for (const index of combo.items) {
                const item = items[index]
                if (item.poses !== undefined) special += 'P'
                if (item.self !== undefined) special += 'S'
                if (item.kill === true) special += 'K'
                if (item.life !== undefined) special += 'L'
                if (item.multiplied !== undefined) special += 'M'
                item.lows.forEach((lo, j) => {
                    const hi = item.highs?.[j] ?? 2 * item.hits[j] - lo
                    const mean = item.hits[j]
                    n++
                    rho = Math.max(rho, mean > 0 ? 1.3 * hi / mean : Infinity)
                })
            }
            const a = Math.max(0, view.absolute)
            const bound = rho * before + n * ((rho - 1) * a + 0.5)
            row = { cat, cost, ratio: before / life, kills: max >= life, p: r === null ? 0 : r.chance, bound, max, life, special, force, gain, rho, n, a, rel: view.relative }
        }
        K.push(row)
    } finally { m.active = was }
    return r
}
'''
open(p, 'w').write(s)
print('diag killOdds posé', p)
