// Suite des tirs du plan B (colosse du 20 décembre 2026, GrosPoivreau : 12 PT dépensés sur 48 à 80). Demande de l'éleveur : tirs concentrés,
// la cible du coup principal d'abord, puis l'ennemi qui a le moins de vie.
import assert from "node:assert/strict"
import test from "node:test"
import { spendLeftoverTp } from "../dist/Classes/Plannification/ReserveFollowUp.js"

function world() {
	globalThis.Effect = { DAMAGE: 1, HEAL: 2, ABSOLUTE_SHIELD: 3, RELATIVE_SHIELD: 4 }
	const chip = (name, cost, damage) => ({ name, cost, cooldown: 1, currentCooldown: 0, minRange: 1, maxRange: 10, maxUses: 1,
		features: [{ type: 1, minValue: damage, maxValue: damage }] })
	const enemy = (id, x, life, absoluteShield = 0) => ({ id, life, maxLife: 500, absoluteShield, relativeShield: 0, cell: { x, y: 0 } })
	// Cible du coup principal, bouclier de 30 : chaque puce y fait moins de dégâts nets que sur les autres ennemis.
	const focus = enemy(2, 5, 400, 30), weak = enemy(3, 6, 90), fresh = enemy(4, 4, 300)
	const events = []
	const me = { id: 1, cell: { x: 0, y: 0 }, life: 100, maxLife: 100, tp: 30, mp: 0, strength: 0, weapon: null, weapons: [],
		chips: [chip("rock", 5, 60), chip("ice", 5, 60), chip("spark", 5, 60), chip("flash", 5, 60), chip("bolt", 5, 60)],
		canUseChip: (item, target) => item.currentCooldown === 0 && target.life > 0,
		useChip(item, target) {
			events.push(`${item.name}>${target.id}`); this.tp -= item.cost; item.currentCooldown = 1
			target.life -= Math.max(0, 60 - target.absoluteShield)
			return 1
		}
	}
	return { me, focus, weak, fresh, events }
}

test("follow-up: the main target first while something reaches it, then the enemy with the least life", () => {
	const w = world()
	w.focus.life = 60
	const played = spendLeftoverTp(w.me, [w.fresh, w.focus, w.weak], 0, () => true, w.focus)
	assert.equal(played, 5)
	assert.deepEqual(w.events.map((event) => event.split(">")[1]), ["2", "2", "3", "3", "4"], w.events.join(", "))
})

test("follow-up keeps the TP of the planned supports", () => {
	const w = world()
	spendLeftoverTp(w.me, [w.fresh, w.focus, w.weak], 12, () => true, w.focus)
	assert.equal(w.events.length, 3)
	assert.equal(w.me.tp, 15)
})
