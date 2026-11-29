// @version:5.8
// file version: 3
import { log, LOG_CONTEXT } from "../Toolbox/Logger.js"

/**
 * SONDE jetable (combat d'équipe de test, à lancer avec les deux poireaux) : elle ne joue aucune action. Elle sert à
 * confirmer ce que la documentation TypeScript ne dit pas (chef Kassbi, poireau subalterne) :
 *   1. noms liés aux messages visibles sur `Fight`, `Fight.me` et `globalThis` (l'API, elle, est documentée : `Network` et
 *      `Message` des typings officiels, utilisés par `Team/TeamChannel.ts`) ;
 *   2. si `Registers` est partagé entre alliés d'un même combat ;
 *   3. l'ordre de jeu des alliés dans un tour (id, fréquence, ordre d'appel de `turn()`).
 * Toute lecture est protégée : un nom absent est journalisé, jamais une erreur. À retirer une fois le protocole confirmé.
 */
interface RegistersLike {
	get(key: string): unknown
	set(key: string, value: unknown): unknown
	all?(): unknown
}
declare const Registers: RegistersLike | undefined

const NAME = /mess|send|regist|ally|allies|team|order|summon|bulb/i

function names(target: unknown): string[] {
	const found = new Set<string>()
	let current: unknown = target
	for (let depth = 0; depth < 4 && current !== null && current !== undefined; depth++) {
		try {
			for (const key of Object.getOwnPropertyNames(current)) {
				if (NAME.test(key)) found.add(key)
			}
		}
		catch { break }
		current = Object.getPrototypeOf(current)
	}
	return [...found].sort()
}

function say(text: string): void {
	log(`[Probe] ${text}`, LOG_CONTEXT.SYSTEM)
}

function safe(label: string, action: () => unknown): void {
	try {
		say(`${label}: ${JSON.stringify(action())}`)
	}
	catch (error) {
		say(`${label}: ERREUR ${String(error)}`)
	}
}

export function turn(): void {
	const me = Fight.me
	say(`tour ${Fight.turn} poireau ${me.name} (#${me.id}) fréquence ${me.frequency} PT ${me.tp} PM ${me.mp}`)
	safe("alliés (id:fréquence)", () => Fight.getAllies().map((ally) => `${ally.id}:${ally.frequency}`))
	if (Fight.turn === 1) {
		safe("noms sur Fight", () => names(Fight))
		safe("noms sur Fight.me", () => names(me))
		safe("noms sur globalThis", () => typeof globalThis === "undefined" ? "indisponible" : names(globalThis))
		safe("typeof Registers", () => typeof Registers)
	}
	if (typeof Registers !== "undefined") {
		const mine = `probe_${me.id}`
		safe("Registers.set", () => Registers!.set(mine, Fight.turn))
		safe("Registers.all", () => Registers!.all?.())
		for (const ally of Fight.getAllies()) {
			if (ally.id !== me.id) safe(`Registers.get probe_${ally.id}`, () => Registers!.get(`probe_${ally.id}`))
		}
	}
}
