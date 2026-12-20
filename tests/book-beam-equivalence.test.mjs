// Équivalence du faisceau du livre : valeurs figées relevées AVANT l'optimisation du coût de `stepOf`, de l'élagage des
// candidats sans tir (tours simulés) et de la mémoïsation du mouvement ennemi. Même meilleur enchaînement, même faisceau,
// mêmes clés, scores, étapes, candidats et groupes du tour 1 (diagnostic), même nombre d'unités de travail.
// Suites (« achever puis entamer », `BookBeam.ts` `FollowUp`) : les 4 cas à deux ennemis ont été relevés de nouveau (unités de travail,
// candidats et groupes du tour 1, tours 2 et 3 gagnés par une suite) ; leur tour 1 retenu est inchangé, et la notation élaguée y donne le
// même faisceau que la construction complète de chaque candidat.
// Fiche 107 (niveau non ouvert quand ses nœuds ont tous le même tour 1) : 2 cas relevés de nouveau, tour 1 retenu inchangé.
// « hard: two enemies, 6 MP, wounded… duel » : profondeur 3 → 2, travail 30 537 → 18 378, faisceau du niveau 2 ; « hard: two weak
// enemies » : profondeur 3 → 2 seulement (son niveau 3 n'avait que des nœuds sans ennemi vivant, recopiés sans travail).
// Fiche 110 (la suite garde un item tiré sur A tant qu'il lui reste des lancers) : les 4 cas à deux ennemis relevés de nouveau, tour 1
// retenu inchangé. Travail : walls and sight 3 417 → 3 428, 7 MP 41 030 → 40 550, duel 18 378 → 29 642 (suites au tour 2 : le faisceau du
// niveau 2 n'a plus un tour 1 unanime, le niveau 3 est ouvert, profondeur 2 → 3), two weak enemies 18 905 → 19 191 (candidats 491 → 501).
// Fiche 112 (mon bouclier n'est plus consommé par le danger) : les 4 cas à bouclier relevés de nouveau, tour 1 retenu, profondeur et travail
// inchangés. « support, shield… » : rangs 3 à 5 du faisceau (« soin + bouclier » sans tir, puis tir, entre à 117,69 : son bouclier protège
// encore le tour 2) ; « active shield… » : candidats du tour 1 (`step.shields` garde la valeur entière) ; « duel » : de même, et les étapes
// de 2 nœuds (mêmes clés et scores) ; « hard: … shields and heal, duel » : mêmes clés, scores + 2,04.
// Fiche 121 (critique dans la table, avant les boucliers ; vol de vie) : tous les cas relevés de nouveau, `step.net` porte les critiques
// espérés (agilité 100 du cas). Tours 1, profondeurs et scores inchangés sauf « support, shield… » (Connaissance : 260 de sagesse, vol de
// vie 26 % de mes dégâts, 127,88 → 138,06, rangs 4 et 5 du faisceau) ; travail « hard: … four boosts » 40 550 → 42 646 et « two weak
// enemies » 19 191 → 20 396 (boost d’agilité : une table par chance de critique).
// Fiche 121 (signature de combo en chaîne, `signatureOf`) : clés et hachages des 13 cas relevés de nouveau ; profondeurs, travail, scores
// et nombres de candidats inchangés (les noms de groupe changent de forme : « 17 » devient « 0+1 », le combo vide « 0 » devient « »).
// Fiche 121 (bouclier relancé pendant son effet) : 3 cas à puce de bouclier relevés de nouveau, hachages seuls (`step.shields` porte la
// puce lancée, `ShieldBuff.item`) ; clés, scores, profondeurs et travail inchangés.
// Fiche 307 (progrès en marche vers la zone de tir, plus à vol d'oiseau) : les 13 cas relevés de nouveau. Meilleur enchaînement, tour 1,
// profondeurs et nombres de candidats inchangés partout ; hachages changés (`outcome.progress` des étapes). Scores des rangs 3 à 5 de
// « shot in range » (+1,5, +1,5, +2,5), du rang 3 de « support, shield… » (+2,5) et du rang 5 de « duel » (+1,5) : un tour sans tir qui
// s'écarte de l'ennemi ne compte plus que ses pas hors de la zone de tir (0 s'il y reste, -1 au lieu de -3 pour 3 cases de recul dont une
// hors de portée). Travail : « active shield… » 2 418 → 2 612, « hard: … four
// boosts » 51 944 → 52 001, « hard: … duel » 35 069 → 34 713 (autres nœuds développés ; la marche ne compte pas d'unité de travail).
// Fiche 214 (l'ennemi simulé avance de son avance nette observée ; plus de recul simulé) : « defensive enemy » (posture `defensive`, a
// fui au dernier tour : il reculait de 3 cases par tour simulé) devient « enemy that fled (net advance -3) » : il tient sa case. Seul ce
// cas est relevé de nouveau : candidats et groupes du tour 1 inchangés ; tour 1 retenu 129 → 130, total 87,48 → 99,69, travail 2 065 →
// 2 473. Les 12 autres cas, sans modèle d'ennemi (il avance de tous ses PM), sont identiques.
// Fiche 116 (mes PV au tour simulé suivant perdent 0,8 de l'exposition, perte s'il tire, au lieu de 0,5) : 8 cas relevés de nouveau.
// Meilleur enchaînement, tour 1, clés du faisceau, profondeurs, travail, candidats et groupes du tour 1 inchangés partout ; hachages des
// étapes changés (PV et limite létale des tours simulés). Scores : + 1,44 aux rangs 2 et 3 de « shot in range », + 0,9 au rang 1 de
// « several boost variants », + 0,84 aux rangs 4 et 5 de « two enemies, three levels » (soin d'un tour simulé : plus de PV manquants).
// Fiche 123 (un bonus encore actif après le dernier tour d'un enchaînement y est crédité : `BeamNode.beyond`) : 9 cas relevés de nouveau.
// Tour 1 changé dans 2 cas : « several boost variants » (protéine seule au tour 1, Motivation au tour 2, dont les +4 PT servent aux tours
// 2 à 4 : 152,61 → 191,41) et « wide zone… (ties) » (même total 114,29 : Motivation n'est plus lancée au tour 1, loin de l'ennemi, mais
// au tour 2). « active shield… » : tour 3 du meilleur changé. Ailleurs, scores des nœuds qui gardent un bonus actif (+ 2,6 à + 5,9) et
// travail (+ 8 à + 74 unités : relectures de l'étape ; « distance 15 » et « wide zone » − 312 et − 371 : autres nœuds développés).
// Fiche 129 (plus de rang « non mortel d'abord » ; à score égal, les nœuds se départagent par les PT du tour 1) : seul « several boost
// variants » relevé de nouveau, rang 5 du faisceau : deux nœuds à 165,04, même tour 2 ; celui dont le tour 1 coûte le moins de PT
// (protéine seule, 12 PT, au lieu de Motivation + protéine, 14 PT : la Motivation n'y rapporte rien) passe devant (clé et hachage).
// Meilleur, profondeurs, travail, candidats et groupes inchangés partout.
// Fiche 130 (mon soin de soi n'est crédité que sur les PV manquants au tour réel, pas sur la perte simulée que la défense paie déjà) : 3 cas
// relevés de nouveau, ceux dont un nœud se soigne à un tour simulé. Meilleur, profondeurs, candidats et groupes inchangés partout. « shot in
// range » : rang 2 65,2 -> 61,36, rangs 3 et 4 échangés (52,09 -> 48,25) ; « several boost variants » : rangs 2 et 4, - 2,4 ; « two enemies,
// three levels » : rang 4 nouveau (107,95, sans soin), ancien rang 4 au rang 5 (108,95 -> 106,71), travail 3 440 -> 3 444.
// Fiche 135 (`selectTop` choisit sans trier le puits) : les candidats du tour 1 (`trace.candidates`, le puits) restent dans leur ordre
// d'arrivée ; leur empreinte est prise après le tri stable par `betterPlayedStep` que faisait l'ancienne `selectTop` : valeurs inchangées.
// Fiche 138 (une étape qui tire compte le progrès de sa case de tir à sa case finale, `TurnOutcome.shotProgress`) : 11 cas relevés de nouveau.
// Tour 1 changé dans 2 cas, du repli après le tir vers la case de tir : « active shield… » (131>128 → 131>131 : sous les boucliers actifs le
// repli de 3 pas n'évitait presque rien) et « hard: … duel » (132>130 → 228>228, total 368,96 → 350,99, travail 34 780 → 27 731). Ailleurs,
// même meilleur enchaînement : scores − 1,25 par pas perdu après le tir (« shot in range », « several boost variants », « support, shield… »,
// « duel », « hard: … four boosts » − 1,25 ; « two enemies, three levels » − 2,5 et rang 5 changé) ; hachages seuls (champ `shotProgress`).
// Fiche 140 (une zone de tir par ennemi visé, pesée par le meilleur tir sur lui, au lieu d'une zone unique) : les 4 cas à deux ennemis
// relevés de nouveau. Meilleur enchaînement, clés du faisceau, profondeurs et nombres de candidats inchangés ; progrès des étapes changés
// (hachages). « two enemies, three levels » : groupes du tour 1 et travail 3 444 → 4 003 ; « hard: … four boosts » : scores − 1,25 (rangs 1 à
// 4) et − 2 (rang 5), travail 52 075 → 52 091 ; « hard: … duel » : scores − 0,24 à + 0,27, travail 27 731 → 28 245 ; « two weak enemies » :
// hachage des candidats seul. Les 9 cas à un ennemi sont identiques.
// Fiche 142 (soins, vie et boucliers lus aux formules du moteur, `ItemCare.ts` : critique espéré, bouclier relatif × résistance) : 4 cas
// relevés de nouveau. Meilleur enchaînement, tour 1, profondeurs, travail, nombres de candidats et groupes inchangés ; hachages des candidats
// changés (soin et boucliers × 1,03 à l'agilité 100 des cas). Scores : « support, shield… » + 2,16 aux rangs 1 à 4 (Mur 5 % × 1,03,
// bouclier 30 × 1,03), rang 5 nouveau (119,43) ; « active shield… » rangs 2 à 5 + 0,36 à + 0,6, rangs 3 et 4 échangés ; « duel » rangs 2 à 5
// + 0,36 à + 0,69 ; « hard: … duel » rangs 2 et 5 + 0,24.
// Fiche 158 (au tour joué, la sortie au tour suivant des cases de repli de chaque groupe est lue ; 2e candidat quand elle désigne une autre
// case) : 7 cas relevés de nouveau, travail seul (zones du tour suivant calculées par la lecture : « shot in range », « several boost
// variants », « support, shield… », « two enemies, three levels », « duel » + 300 ; « hard: … four boosts » 52 091 → 52 799 ; « two weak
// enemies » 20 396 → 21 272). Meilleur enchaînement, faisceau, profondeurs, candidats et groupes du tour 1 inchangés partout : la lecture
// ne crée de 2e candidat dans aucun des 13 cas.
// Fiche 162 (la fuite sans tir ne paie que si le meilleur tir non létal vaut au moins l'étape sans tir qui ne recule pas) : seul « distance
// 15 » relevé de nouveau, hachage des candidats du tour 1 : tir à −10,45 sous l'attente hors de portée (5,0), ses 68 reculs sans tir ne sont
// plus pénalisés (meilleur −1,25). Meilleur enchaînement, faisceau, profondeurs, travail, nombres de candidats et groupes inchangés partout.
// Fiche 167 (crédit d'un boost de force sans tir : premier tir mesuré, recharge comptée) : 9 cas relevés de nouveau, hachages seuls (candidats
// du tour 1 et étapes des nœuds à protéine : `step.idleCredit`, que le niveau 2 ne lit pas) ; « distance 23 » : travail 1 933 → 2 015 (le gain
// est lu aussi quand la part est négative). Meilleur enchaînement, clés et scores du faisceau, profondeurs, candidats et groupes inchangés.
// Fiche 176 (mes PV au tour simulé suivant perdent la perte attendue du score, fraction × exposition, 0,5 sans fraction apprise, au lieu de
// 0,8 × exposition) : les 8 cas de la fiche 116 relevés de nouveau. Meilleur enchaînement (clé et score), tour 1, profondeurs, travail,
// candidats et groupes du tour 1 inchangés partout ; hachages des étapes changés (PV et limite létale des tours simulés). « hard: … duel » :
// rangs 2 à 5 du faisceau changés au tour 3 (+ 0,78 à + 3,3 ; un nœud nouveau au rang 4, l'ancien rang 5 sort).
// Fiche 180 (un enchaînement fini, sans ennemi vivant, ne garde qu'une copie par tour 1 : `selectNodes`) : seul « two weak enemies » relevé de
// nouveau. Ses 5 nœuds du niveau 2 étaient des copies finies du même tour 1 (189 ; « unanimous turn 1 », profondeur 2) ; il en reste la
// meilleure, puis 4 autres tours 1 finis (184) : le niveau 3 s'ouvre et les recopie sans travail (profondeur 2 → 3, comme avant la fiche
// 107). Meilleur enchaînement, travail, candidats et groupes inchangés ; les 12 autres cas sont identiques.
// Fiche 181 (un tour simulé qui suit une phase adverse juge sa mort sur deux mondes : touché à 0,713 × l'exposition, ou non) : 10 cas relevés
// de nouveau, hachages des étapes seuls (`step.limit` des tours simulés : celle du monde où il touche). Meilleur enchaînement, clés et scores du
// faisceau, profondeurs, travail, candidats et groupes du tour 1 inchangés partout : aucun tour simulé n'y devient mortel.
// Fiche 119, commit 1 (une mise à mort est sûre quand le jet minimal du combo tue, plus sur 1,1 x PV de la moyenne ; finisseur parcouru
// de T = 1 à ses PT) : 3 cas relevés de nouveau, tour 1 retenu inchangé partout. « hard: … four boosts » : tour 2 du meilleur changé (suite
// sur l'autre ennemi), 475,34 → 480,28, travail 52 799 → 53 305 ; « hard: … duel » : travail seul, 28 245 → 29 381 ; « two weak enemies » :
// même meilleur, rangs 2 à 5 du faisceau changés (deux suites entrent), candidats 501 → 519, groupes, travail 21 272 → 23 675. Les 10
// autres sont identiques ; la recherche élaguée rend toujours le faisceau de la construction complète.
// Fiche 119, commit 2 (une mise à mort incertaine du dernier ennemi vaut P × monde gagné + (1 − P) × monde raté) : seul « two weak enemies »
// relevé de nouveau : rang 5 du faisceau 154,944 → 155,6316, hachages des candidats, travail 23 675 → 23 635. Meilleur enchaînement, rangs 1
// à 4, profondeurs et groupes inchangés ; les 12 autres cas sont identiques, la recherche élaguée rend le faisceau de la construction complète.
// Fiche 185, commit 1 (une mise à mort incertaine d'un ennemi qui n'est pas le dernier vaut P × monde tué + (1 − P) × monde raté ; le plafond
// d'un groupe non construit lit P comme `ceilingOf`) : 2 cas relevés de nouveau. « two weak enemies » : hachage des candidats seul (66 des 519
// portent une chance sur l'ennemi qui n'est pas le dernier) ; « hard: … four boosts » : travail seul, 53 305 → 53 232. Meilleur enchaînement,
// faisceau, profondeurs et groupes inchangés partout ; la recherche élaguée rend le faisceau de la construction complète.
// Fiche 188 (aux tours simulés, une mise à mort vaut c_k × P, une sûre c_k : 0,79 au 2e tour, 0,49 au 3e ; monde raté lu, monde tué mêlé) :
// 4 cas relevés de nouveau, meilleur enchaînement inchangé partout. « two weak enemies » : la mise à mort du tour 2 vaut c_1, scores 189 →
// 185,22 (rangs 1 à 5 baissent, même ordre) ; « two enemies, three levels » : rangs 2, 3 et 5 changés, travail 4 303 → 4 705 ; « hard: …
// duel » : travail 29 381 → 29 818 ; « hard: … four boosts » : travail 53 232 → 53 096. La recherche élaguée rend le faisceau de la construction complète.
// Résistance et sagesse jugées par la simulation seule (plus de filtre d'appariement, `BeamVariants.amplifies`) : « support, shield, resistance
// and wisdom boosts » relevé de nouveau, travail seul 2 294 → 2 558 (variantes de Solidification et Connaissance aussi au tour 2) ; meilleur
// enchaînement, faisceau, candidats et groupes du tour 1 inchangés.
// Duel : une étape sans dégâts garde son danger entier (`BookStandoff.duelRiskOf`, variante STRICTE ; avant : × `riskScale` comme un tir) : les
// 2 cas en duel relevés de nouveau. « duel » : rang 5 du faisceau (tour 2 sans tir sur une case à danger) 65,65 → 65,14, hachage des candidats
// du tour 1 ; « hard: … duel » : hachage des candidats du tour 1 seul. Meilleur enchaînement, profondeurs, travail et groupes inchangés ; les
// 11 cas hors duel sont identiques.
import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import test from "node:test"

globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8 }
const { planBeam } = await import("../dist/Classes/Plannification/BookPlanner.js")
const { betterPlayedStep } = await import("../dist/Classes/Plannification/BeamRank.js")
const { unchosen } = await import("../dist/Classes/Plannification/BookJournal.js")
const { resetBookCache } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { BookBudget } = await import("../dist/Classes/Plannification/BookBudget.js")
const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
const { ThreatMap } = await import("../dist/Classes/Context/ThreatMap.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { initLeekLogging, LogConfig } = await import("../dist/Toolbox/Logger.js")

const config = new LogConfig(); config.setAll(false); initLeekLogging(config)

const feature = (type, min, max, turns = 0) => ({ type, minValue: min, maxValue: max, turns, targets: 31, modifiers: 0 })
const gun = () => ({ id: 1, name: "gun", cost: 4, minRange: 1, maxRange: 6, needsLos: true, launchType: 7, maxUses: 3, area: 1, features: [feature(1, 20, 20)] })
const chip = (id, name, cost, cooldown, features, extra = {}) =>
	({ id, name, cost, cooldown, currentCooldown: 0, minRange: 0, maxRange: 6, needsLos: false, launchType: 7, maxUses: -1, area: 1, features, ...extra })
const rock = () => chip(10, "rock", 5, 3, [feature(1, 40, 40)])
const protein = (turns) => chip(11, "protein", 3, 4, [feature(3, 60, 60, turns)])
const motivation = () => chip(12, "motivation", 2, 6, [feature(8, 4, 4, 3)])
const cure = (heal = 40) => chip(13, "cure", 4, 2, [feature(2, heal, heal)])
const spark = () => chip(14, "spark", 3, 0, [feature(1, 12, 12)], { maxRange: 10 })
const shield = (turns, abs) => chip(20, "shield", 4, 4, [feature(6, abs, abs, turns)])
const wall = () => chip(23, "wall", 3, 3, [feature(5, 15, 15, 2)])
const solidification = () => chip(21, "solidification", 6, 5, [feature(42, 180, 200, 3)])
const knowledge = () => chip(22, "knowledge", 5, 4, [feature(44, 250, 270, 2)])
const flash = () => chip(15, "flash", 3, 1, [feature(1, 30, 30)], { needsLos: true, minRange: 1, maxRange: 7 })
const pebble = () => chip(16, "pebble", 2, 0, [feature(1, 15, 15)], { needsLos: true, maxRange: 5 })
const leather = () => chip(17, "leather", 3, 5, [feature(4, 100, 100, 2)])
const boots = () => chip(18, "boots", 3, 5, [feature(7, 2, 2, 2)])
/** Ligne de vue coupée par un mur traversé (points échantillonnés sur le segment, extrémités exclues). */
const blockedBy = (walls) => (from, to) => {
	const steps = 2 * Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y))
	for (let i = 1; i < steps; i++) {
		const x = Math.round(from.x + (to.x - from.x) * i / steps)
		const y = Math.round(from.y + (to.y - from.y) * i / steps)
		if (walls.some(([wx, wy]) => wx === x && wy === y)) return false
	}
	return true
}

// `parts` (fiche 139) : parts du danger par ennemi de chaque case (`breakdown`), pour que la mise à mort retire la part de la cible ;
// `allies` : poireaux alliés `[x, y, PV, PV max]` (soutien d'allié du tour 1) ; `collateral` : PV que mes alliés perdraient par les coups
// ennemis sur ma case (`ThreatMap.collateralAt`, option `collateral` d'un bulbe). Défauts : ceux des 13 cas figés.
function world({ me: at = [6, 5], tp = 10, mp = 3, life = 300, chips = [], enemies = [[10, 5, 1000]], danger = () => 0, walls = [], sight = () => true, effects = [],
	parts = null, allies = [], collateral = null } = {}) {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 25 + x, x, y, empty: true, obstacle: false, entity: null })
	for (const [x, y] of walls) cells.get(`${x},${y}`).obstacle = true
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: sight }
	const weapon = gun()
	const me = { id: 1, name: "me", level: 25, life, maxLife: 300, mp, tp, strength: 0, magic: 0, agility: 100, wisdom: 0, science: 0, resistance: 0,
		absoluteShield: 0, relativeShield: 0, weapon, weapons: [weapon], chips, effects, launchedEffects: [], cell: cells.get(`${at[0]},${at[1]}`),
		distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) } }
	me.cell.entity = me
	const foes = enemies.map(([x, y, hp], i) => {
		const enemy = { id: 2 + i, name: `enemy${i}`, life: hp, maxLife: hp, mp: 3, tp: 10, weapon: { maxRange: 6 }, weapons: [], chips: [],
			absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [], cell: cells.get(`${x},${y}`) }
		enemy.cell.entity = enemy
		return enemy
	})
	const friends = allies.map(([x, y, hp, max], i) => {
		const ally = { id: 50 + i, name: `ally${i}`, level: 25, life: hp, maxLife: max, mp: 3, tp: 10, weapons: [], chips: [], absoluteShield: 0, relativeShield: 0,
			effects: [], launchedEffects: [], cell: cells.get(`${x},${y}`) }
		ally.cell.entity = ally
		return ally
	})
	globalThis.Fight = { turn: 1, me, getAliveEnemies: () => foes.filter((e) => e.life > 0), getNearestEnemy: () => foes[0], getEnemies: () => foes,
		getAllies: () => [me, ...friends] }
	const reachable = computeReachableCells(me, me.mp, 1)
	const threat = new ThreatMap(me.id, 1, new Map([...reachable.entries()].map(({ cell, cost }) =>
		[cell.x * 4096 + cell.y, { cell, mpCost: cost, danger: danger(cell), breakdown: parts === null ? [] : parts(cell, foes) }])),
	{ candidateCells: reachable.size, truncated: false, inputsTruncated: false, enemyCount: foes.length, pairsEvaluated: 0, lineOfSight: 0, lineOfSightCalls: 0 },
	undefined, undefined, undefined, collateral === null ? undefined : (cell) => collateral(cell, friends))
	return { me, foes, friends, context: { reachable, threat }, profile: new LeekProfile() }
}

const stepJson = (step) => JSON.stringify([step.key, step.group, step.shotCell.id, step.finalCell.id, step.beforeMp, step.afterMp, step.combo.items, step.net,
	step.boosts.map((b) => b.chip.name), step.supports.map((s) => s.chip.name), step.shields, step.tpGain, step.tpUsed, step.danger, step.outcome,
	step.lethal, step.limit, step.score, step.fleePenalty, step.idleCredit, step.target?.enemy.id ?? null, step.target?.life ?? null])
const sha = (text) => createHash("sha1").update(text).digest("hex").slice(0, 16)
const nodeSig = (node) => ({ key: node.key, score: node.score, steps: sha(node.steps.map(stepJson).join("|")) })

function snapshot(run) {
	const { result, trace } = run
	return {
		depth: result.depth, cut: result.cut, work: run.work,
		best: result.best === null ? null : nodeSig(result.best),
		beam: result.beam.map(nodeSig),
		candidates: { count: trace.candidates.length, hash: sha([...trace.candidates].sort(betterPlayedStep).map(stepJson).join("|")) },
		groups: sha(JSON.stringify([...trace.groups].map(([group, g]) => [group, g.stay.key, g.retreat?.key ?? null, g.reachedMp])))
	}
}

const duel = { active: true, accept: 2, riskScale: 0.5, beyond: 1 }
const ring = (cx, cy, scale) => (cell) => Math.abs(cell.x - cx) + Math.abs(cell.y - cy) <= 8 ? scale * (9 - Math.abs(cell.x - cx) - Math.abs(cell.y - cy)) : 0

const CASES = {
	"shot in range, two levels": () => [world({ chips: [rock(), cure()], danger: ring(10, 5, 8) }), { deepen: true, depth: 2 }],
	"out of range (distance 23): approach, three levels": () => [world({ me: [1, 5], mp: 3, enemies: [[24, 5, 1000]], chips: [protein(2), spark()], danger: ring(24, 5, 6) }), { deepen: true, depth: 3 }],
	"out of range (distance 15) with danger gradient": () => [world({ me: [2, 5], mp: 5, enemies: [[17, 5, 1000]], chips: [protein(2), spark()], danger: (c) => (Math.abs(c.x - 17) + Math.abs(c.y - 5) <= 10 ? 100 : 0) }), { deepen: true, depth: 3 }],
	"several boost variants": () => [world({ tp: 12, chips: [rock(), protein(3), motivation(), cure()], danger: ring(10, 5, 5) }), { deepen: true, depth: 2 }],
	"support, shield, resistance and wisdom boosts": () => [world({ life: 120, tp: 14, chips: [cure(), shield(2, 30), wall(), solidification(), knowledge(), rock()], danger: ring(10, 5, 14) }), { deepen: true, depth: 2 }],
	"active shield and boost carried over": () => [world({ life: 150, chips: [cure(), protein(3)], enemies: [[12, 5, 700]], danger: ring(12, 5, 10),
		effects: [{ type: 6, value: 25, turns: 2 }, { type: 5, value: 20, turns: 3 }, { type: 3, value: 30, turns: 2 }] }), { deepen: true, depth: 3 }],
	"two enemies, three levels, walls and sight": () => [world({ chips: [rock(), protein(2), cure()], enemies: [[11, 5, 400], [13, 3, 90]], danger: ring(11, 5, 7),
		walls: [[8, 4], [8, 5], [8, 6]], sight: (from, to) => !(Math.min(from.x, to.x) < 8 && Math.max(from.x, to.x) > 8 && from.y >= 4 && from.y <= 6) }), { deepen: true, depth: 3 }],
	"duel (accept 2, risk 0.5)": () => [world({ life: 200, chips: [rock(), cure(), shield(2, 20)], danger: ring(10, 5, 12) }), { deepen: true, depth: 2, standoff: duel }],
	"wide zone (6 MP), far enemy, flat danger (ties)": () => [world({ me: [2, 5], mp: 6, tp: 12, enemies: [[22, 4, 1000]], chips: [protein(2), motivation(), spark(), cure()] }), { deepen: true, depth: 3 }],
	"enemy that fled (net advance -3)": () => [world({ me: [3, 5], enemies: [[14, 5, 500]], chips: [protein(2), spark()], danger: ring(14, 5, 5) }), { deepen: true, depth: 3, advanceOf: () => -3 }],
	// Cas durs (relevés avant le regroupement des candidats par classe aux tours simulés) : 2 ennemis, 6-7 PM, puces à ligne de vue,
	// 3-4 boosts (PM aux tours simulés), murs et `sight`, profondeur 3.
	"hard: two enemies, 7 MP, sight chips, four boosts, walls": () => {
		const walls = [[9, 4], [9, 5], [9, 6], [12, 7], [12, 8], [7, 2], [11, 2]]
		return [world({ me: [5, 5], mp: 7, tp: 16, chips: [flash(), pebble(), rock(), protein(3), motivation(), leather(), boots()],
			enemies: [[14, 5, 900], [10, 9, 350]], danger: (c) => ring(14, 5, 9)(c) + ring(10, 9, 6)(c), walls, sight: blockedBy(walls) }), { deepen: true, depth: 3 }]
	},
	"hard: two enemies, 6 MP, wounded with shields and heal, duel": () => {
		const walls = [[10, 3], [10, 4], [10, 5], [6, 8], [7, 8], [13, 6]]
		return [world({ me: [4, 4], mp: 6, tp: 14, life: 170, chips: [flash(), pebble(), cure(), shield(2, 30), wall(), protein(2), motivation(), boots()],
			enemies: [[13, 4, 600], [8, 9, 250]], danger: (c) => ring(13, 4, 12)(c) + ring(8, 9, 8)(c), walls, sight: blockedBy(walls),
			effects: [{ type: 6, value: 20, turns: 2 }, { type: 5, value: 15, turns: 3 }] }), { deepen: true, depth: 3, standoff: duel }]
	},
	"hard: two weak enemies (kill, then win), 6 MP": () => {
		const walls = [[8, 4], [8, 6], [10, 7], [11, 3]]
		return [world({ me: [4, 5], mp: 6, tp: 14, chips: [flash(), pebble(), spark(), protein(2), leather(), boots()],
			enemies: [[12, 5, 90], [9, 9, 60]], danger: (c) => ring(12, 5, 10)(c) + ring(9, 9, 7)(c), walls, sight: blockedBy(walls) }), { deepen: true, depth: 3 }]
	}
}

const EXPECTED = JSON.parse(process.env.DUMP_BOOK_BEAM ? "{}" : String.raw`{
 "shot in range, two levels": {
  "depth": 2,
  "cut": null,
  "work": 1573,
  "best": {
   "key": "/128:129:2:0+1:0:0/128:128:2:0x2:0:0",
   "score": 72.47,
   "steps": "41ad6a81cb2f7b1b"
  },
  "beam": [
   {
    "key": "/128:129:2:0+1:0:0/128:128:2:0x2:0:0",
    "score": 72.47,
    "steps": "41ad6a81cb2f7b1b"
   },
   {
    "key": "/128:129:2:0+1:0:0/128:128:2:0:0:2",
    "score": 60.11000000000001,
    "steps": "0b8b02b94a510a0c"
   },
   {
    "key": "/128:129:2:0+1:0:0/125:125:-::0:0",
    "score": 47.00000000000001,
    "steps": "c5d5a5f08a19b0a4"
   },
   {
    "key": "/128:129:2:0+1:0:0/125:125:-::0:2",
    "score": 47.00000000000001,
    "steps": "465566faeafc70a0"
   },
   {
    "key": "/128:128:-::0:0/128:128:2:0+1:0:0",
    "score": -38.77000000000001,
    "steps": "3e76c8b81bb42a9a"
   }
  ],
  "candidates": {
   "count": 26,
   "hash": "c9d47170d878d0b4"
  },
  "groups": "092b484f4840dce8"
 },
 "out of range (distance 23): approach, three levels": {
  "depth": 3,
  "cut": null,
  "work": 2015,
  "best": {
   "key": "/129:129:-::0:0/132:132:-::1:0/133:133:2:1x3:0:0",
   "score": 29.731200000000005,
   "steps": "71594fb74eaa7ecd"
  },
  "beam": [
   {
    "key": "/129:129:-::0:0/132:132:-::1:0/133:133:2:1x3:0:0",
    "score": 29.731200000000005,
    "steps": "71594fb74eaa7ecd"
   },
   {
    "key": "/129:129:-::0:0/132:132:-::0:0/133:133:2:1x2:1:0",
    "score": 27.753600000000006,
    "steps": "5921a2074e6102e1"
   },
   {
    "key": "/129:129:-::0:0/132:132:-::0:0/133:133:2:1x3:0:0",
    "score": 20.832,
    "steps": "4254712e4ba6a4c0"
   },
   {
    "key": "/129:129:-::1:0/132:132:-::0:0/133:133:2:1x3:0:0",
    "score": 20.832,
    "steps": "8a8124e95ee39ca8"
   },
   {
    "key": "/129:129:-::0:0/132:132:-::0:0/132:132:-::0:0",
    "score": 6,
    "steps": "592ecb77f12a9075"
   }
  ],
  "candidates": {
   "count": 42,
   "hash": "36f7cbe26c08a4f6"
  },
  "groups": "53a83e0846de4ea6"
 },
 "out of range (distance 15) with danger gradient": {
  "depth": 3,
  "cut": null,
  "work": 6264,
  "best": {
   "key": "/131:131:-::1:0/131:133:2:0+1x2:0:0/131:131:2:0+1x2:0:0",
   "score": 66.6352,
   "steps": "5789a2dfc1bbf8f4"
  },
  "beam": [
   {
    "key": "/131:131:-::1:0/131:133:2:0+1x2:0:0/131:131:2:0+1x2:0:0",
    "score": 66.6352,
    "steps": "5789a2dfc1bbf8f4"
   },
   {
    "key": "/131:131:-::0:0/131:133:2:0+1:1:0/131:131:2:0+1x2:0:0",
    "score": 65.6464,
    "steps": "b9b0a6ccc989f20c"
   },
   {
    "key": "/131:131:-::1:0/131:133:2:0+1x2:0:0/129:129:2:1x3:0:0",
    "score": 63.3392,
    "steps": "e9cc0c02246f99d6"
   },
   {
    "key": "/131:131:-::0:0/131:133:2:0+1:1:0/129:129:2:1x3:0:0",
    "score": 60.3728,
    "steps": "d3b96c9be51ab496"
   },
   {
    "key": "/131:131:-::1:0/131:131:2:1x3:0:0/131:131:2:0+1x2:0:0",
    "score": 58.7248,
    "steps": "cd173dd284598242"
   }
  ],
  "candidates": {
   "count": 104,
   "hash": "3a10a1a5638f423b"
  },
  "groups": "dfc8a76d8ab3cd2b"
 },
 "several boost variants": {
  "depth": 2,
  "cut": null,
  "work": 2456,
  "best": {
   "key": "/128:129:2:0+1:2:0/128:128:2:0x3:1:0",
   "score": 190.15800000000002,
   "steps": "348b0a7639d26269"
  },
  "beam": [
   {
    "key": "/128:129:2:0+1:2:0/128:128:2:0x3:1:0",
    "score": 190.15800000000002,
    "steps": "348b0a7639d26269"
   },
   {
    "key": "/128:129:2:0+1:3:0/128:128:2:0x3:0:8",
    "score": 176.97400000000002,
    "steps": "e7db25c5d415d1cb"
   },
   {
    "key": "/128:129:2:0x2+1:1:0/128:128:2:0x3:1:0",
    "score": 175.32600000000002,
    "steps": "99d6dbbb35d1a1ef"
   },
   {
    "key": "/128:129:2:0+1:2:0/128:128:2:0x2:1:8",
    "score": 165.438,
    "steps": "b94b93837034c895"
   },
   {
    "key": "/128:129:2:0+1:2:0/128:128:2:0x3:0:0",
    "score": 163.79,
    "steps": "d1567d46c338cd49"
   }
  ],
  "candidates": {
   "count": 104,
   "hash": "49607b6599badfbf"
  },
  "groups": "b8dea769d6013efd"
 },
 "support, shield, resistance and wisdom boosts": {
  "depth": 2,
  "cut": null,
  "work": 2558,
  "best": {
   "key": "/128:129:2:1:2:1/128:128:2:0x3:0:0",
   "score": 138.9664,
   "steps": "7666d4fb6b33dec6"
  },
  "beam": [
   {
    "key": "/128:129:2:1:2:1/128:128:2:0x3:0:0",
    "score": 138.9664,
    "steps": "7666d4fb6b33dec6"
   },
   {
    "key": "/128:129:2:1:2:1/128:128:2:0x2:0:2",
    "score": 133.3996,
    "steps": "ec0f1026166a9214"
   },
   {
    "key": "/128:128:-::2:3/128:128:2:0x2+1:0:0",
    "score": 128.7772,
    "steps": "0064b00114dde527"
   },
   {
    "key": "/128:129:2:1:2:1/128:128:2:0x2:1:0",
    "score": 124.9996,
    "steps": "7b44efa407aa0950"
   },
   {
    "key": "/128:129:2:1:2:1/128:128:2:0:1:2",
    "score": 119.4328,
    "steps": "8caed491061a1cf6"
   }
  ],
  "candidates": {
   "count": 110,
   "hash": "62d7b9352da483c6"
  },
  "groups": "71ad36b405a457e3"
 },
 "active shield and boost carried over": {
  "depth": 3,
  "cut": null,
  "work": 2635,
  "best": {
   "key": "/131:131:2:0x2:0:0/128:128:2:0x2:0:0/128:128:2:0:1:0",
   "score": 108.768,
   "steps": "ffa41f24e14fdbf7"
  },
  "beam": [
   {
    "key": "/131:131:2:0x2:0:0/128:128:2:0x2:0:0/128:128:2:0:1:0",
    "score": 108.768,
    "steps": "ffa41f24e14fdbf7"
   },
   {
    "key": "/131:131:2:0x2:0:0/128:128:2:0:0:1/128:128:2:0:1:0",
    "score": 105.06,
    "steps": "e889c7338f7c1b1f"
   },
   {
    "key": "/131:131:2:0:0:1/128:128:2:0x2:0:0/128:128:2:0:1:0",
    "score": 102.58800000000001,
    "steps": "76dddce19280be96"
   },
   {
    "key": "/131:131:2:0x2:0:0/128:128:2:0x2:0:0/128:128:2:0x2:0:0",
    "score": 102.176,
    "steps": "3f0171336a7f2621"
   },
   {
    "key": "/131:131:2:0x2:0:0/128:128:2:0x2:0:0/128:128:2:0:0:1",
    "score": 102.176,
    "steps": "7a7ae47b2f491d7a"
   }
  ],
  "candidates": {
   "count": 28,
   "hash": "828acd79413b79cc"
  },
  "groups": "f2809b43ab417241"
 },
 "two enemies, three levels, walls and sight": {
  "depth": 3,
  "cut": null,
  "work": 3955,
  "best": {
   "key": "/82:82:3:1:1:0/80:80:3:0:0:0>2:0/80:80:2:0x2:0:0",
   "score": 232.824,
   "steps": "d3d396ca36e25cf5"
  },
  "beam": [
   {
    "key": "/82:82:3:1:1:0/80:80:3:0:0:0>2:0/80:80:2:0x2:0:0",
    "score": 232.824,
    "steps": "d3d396ca36e25cf5"
   },
   {
    "key": "/82:82:3:1:1:0/80:80:3:0:0:0>2:0/80:80:2:0:0:4",
    "score": 224.584,
    "steps": "498b81eddbdc23d0"
   },
   {
    "key": "/82:82:3:1:1:0/80:80:3:0:0:0>2:0/82:82:-::0:0",
    "score": 213.044,
    "steps": "f697d48cb91901e3"
   },
   {
    "key": "/82:82:3:1:1:0/80:80:3:0:0:0>2:0/82:82:-::0:4",
    "score": 213.044,
    "steps": "6b369eedbe5c93fb"
   },
   {
    "key": "/82:82:3:0+1:0:0/80:80:3:0:1:0/80:80:2:0x2:0:0",
    "score": 193.94600000000003,
    "steps": "0586b46f5281f5a6"
   }
  ],
  "candidates": {
   "count": 46,
   "hash": "9e41d3431194e785"
  },
  "groups": "3b488e05f184e47e"
 },
 "duel (accept 2, risk 0.5)": {
  "depth": 2,
  "cut": null,
  "work": 1391,
  "best": {
   "key": "/128:129:2:0+1:0:0/128:128:2:0x2:0:0",
   "score": 75.67,
   "steps": "3f104ebae9e18861"
  },
  "beam": [
   {
    "key": "/128:129:2:0+1:0:0/128:128:2:0x2:0:0",
    "score": 75.67,
    "steps": "3f104ebae9e18861"
   },
   {
    "key": "/128:129:2:0+1:0:0/128:128:2:0:0:2",
    "score": 75.67,
    "steps": "9244896f3753b12d"
   },
   {
    "key": "/128:129:2:1:0:2/128:128:2:0x2:0:0",
    "score": 75.67,
    "steps": "9b169ae85fbc742c"
   },
   {
    "key": "/128:129:2:1:0:2/128:128:2:0:0:4",
    "score": 66.4,
    "steps": "6a7b3fd0127388bd"
   },
   {
    "key": "/128:129:2:0+1:0:0/125:125:-::0:6",
    "score": 65.14,
    "steps": "fa41448fac25632e"
   }
  ],
  "candidates": {
   "count": 28,
   "hash": "44eda11abb1ffc60"
  },
  "groups": "092b484f4840dce8"
 },
 "wide zone (6 MP), far enemy, flat danger (ties)": {
  "depth": 3,
  "cut": null,
  "work": 10305,
  "best": {
   "key": "/133:133:-::0:0/139:139:2:0x2+1:3:0/139:139:2:0x3+1:0:0",
   "score": 114.29040000000002,
   "steps": "5db793d1b16d299a"
  },
  "beam": [
   {
    "key": "/133:133:-::0:0/139:139:2:0x2+1:3:0/139:139:2:0x3+1:0:0",
    "score": 114.29040000000002,
    "steps": "5db793d1b16d299a"
   },
   {
    "key": "/133:133:-::1:0/139:139:2:0x3:1:0/139:139:2:0x3+1:0:0",
    "score": 114.2904,
    "steps": "558d4ada48fa0f15"
   },
   {
    "key": "/133:133:-::3:0/139:139:2:0x3+1:0:0/139:139:2:0x3+1:0:0",
    "score": 108.3576,
    "steps": "bd75a27a27be73cc"
   },
   {
    "key": "/133:133:-::0:0/139:139:2:0x2+1:3:0/116:116:2:1x5:0:0",
    "score": 106.38000000000001,
    "steps": "7ea82438066a62d4"
   },
   {
    "key": "/133:133:-::1:0/139:139:2:0x3:1:0/116:116:2:1x5:0:0",
    "score": 106.38000000000001,
    "steps": "8f330c5d6d173e11"
   }
  ],
  "candidates": {
   "count": 268,
   "hash": "7c38dcd36859e1a6"
  },
  "groups": "b167eef0f7386c92"
 },
 "enemy that fled (net advance -3)": {
  "depth": 3,
  "cut": null,
  "work": 2473,
  "best": {
   "key": "/130:130:2:1x2:1:0/133:133:2:0+1x2:0:0/130:133:2:0+1x2:0:0",
   "score": 99.6872,
   "steps": "6de27350a4a194fc"
  },
  "beam": [
   {
    "key": "/130:130:2:1x2:1:0/133:133:2:0+1x2:0:0/130:133:2:0+1x2:0:0",
    "score": 99.6872,
    "steps": "6de27350a4a194fc"
   },
   {
    "key": "/130:130:2:1x2:1:0/133:133:2:0+1x2:0:0/130:130:2:1x3:0:0",
    "score": 96.39120000000001,
    "steps": "4b4f7c8cc92dced5"
   },
   {
    "key": "/129:129:2:1x2:1:0/129:129:2:1x3:0:0/129:129:2:1x3:0:0",
    "score": 89.98080000000002,
    "steps": "f330ab8e2f3fd83b"
   },
   {
    "key": "/129:129:2:1x3:0:0/129:129:2:1x2:1:0/129:129:2:1x3:0:0",
    "score": 84.54240000000001,
    "steps": "e230ff4338408cd2"
   },
   {
    "key": "/129:129:2:1x3:0:0/129:129:2:1x3:0:0/129:129:2:1x2:1:0",
    "score": 81.08160000000001,
    "steps": "6d15256aeaff9c2a"
   }
  ],
  "candidates": {
   "count": 50,
   "hash": "e113e277ca007757"
  },
  "groups": "d512a4f3bdae4e58"
 },
 "hard: two enemies, 7 MP, sight chips, four boosts, walls": {
  "depth": 3,
  "cut": null,
  "work": 53439,
  "best": {
   "key": "/155:158:3:1+2x6:3:0/182:184:3:1+2x2+3:0:0>2:2x4/178:180:2:1+2x8:0:0",
   "score": 564.812,
   "steps": "83279ee469f1104f"
  },
  "beam": [
   {
    "key": "/155:158:3:1+2x6:3:0/182:184:3:1+2x2+3:0:0>2:2x4/178:180:2:1+2x8:0:0",
    "score": 564.812,
    "steps": "83279ee469f1104f"
   },
   {
    "key": "/155:158:3:1+2x6:3:0/182:184:3:1+2x2+3:0:0>2:2x4/181:185:2:2x10:0:0",
    "score": 561.712,
    "steps": "5df9bcbbc7bb9de1"
   },
   {
    "key": "/155:158:3:1+2x6:3:0/182:184:3:1+2x2+3:0:0>2:2x4/178:180:2:1+2x7:1:0",
    "score": 560.108,
    "steps": "4f475b3e3a641abb"
   },
   {
    "key": "/155:158:3:1+2x6:3:0/182:184:3:1+2x2+3:0:0>2:2x4/178:180:2:1+2x7:2:0",
    "score": 554.924,
    "steps": "0554e5a6dd6a25a1"
   },
   {
    "key": "/155:158:3:1+2x5:2:0/182:184:3:1+2x3+3:1:0>2:2x2/178:180:2:1+2x8:0:0",
    "score": 545.036,
    "steps": "aa5aeab067924d4f"
   }
  ],
  "candidates": {
   "count": 769,
   "hash": "5b7fd05e51325c8c"
  },
  "groups": "b0b1fc5eebb45327"
 },
 "hard: two enemies, 6 MP, wounded with shields and heal, duel": {
  "depth": 3,
  "cut": null,
  "work": 24180,
  "best": {
   "key": "/228:228:3:1+2x5:3:0/234:234:3:1+2x2:1:0>2:0x2/252:258:2:1+2x7:0:0",
   "score": 430.86799999999994,
   "steps": "21927204724a4194"
  },
  "beam": [
   {
    "key": "/228:228:3:1+2x5:3:0/234:234:3:1+2x2:1:0>2:0x2/252:258:2:1+2x7:0:0",
    "score": 430.86799999999994,
    "steps": "21927204724a4194"
   },
   {
    "key": "/228:228:3:1+2x5:3:0/260:260:3:0+1:1:0>2:0x2/252:258:2:1+2x7:0:0",
    "score": 430.86799999999994,
    "steps": "b657cac17a257ec6"
   },
   {
    "key": "/228:228:3:1+2x5:3:0/234:234:3:1+2x2:1:0>2:0x2/180:185:2:2x9:0:0",
    "score": 430.64799999999997,
    "steps": "294ec5893191f9f3"
   },
   {
    "key": "/228:228:3:1+2x5:3:0/260:260:3:0+1:1:0>2:0x2/182:211:2:2x9:0:0",
    "score": 427.928,
    "steps": "3ef31fb3a7a02297"
   },
   {
    "key": "/228:228:3:1+2x5:3:0/234:234:3:1+2x2:1:0>2:0x2/252:258:2:1+2x5:0:4",
    "score": 426.74799999999993,
    "steps": "35e67a13885bee0c"
   }
  ],
  "candidates": {
   "count": 356,
   "hash": "9b5190885816a630"
  },
  "groups": "a00211009320a796"
 },
 "hard: two weak enemies (kill, then win), 6 MP": {
  "depth": 3,
  "cut": null,
  "work": 22856,
  "best": {
   "key": "/128:131:3:1+3:1:0>2:0/127:127:2:1+3x3:0:0",
   "score": 357.70248000000004,
   "steps": "b43e3ccaf1fa62b8"
  },
  "beam": [
   {
    "key": "/128:131:3:1+3:1:0>2:0/127:127:2:1+3x3:0:0",
    "score": 357.70248000000004,
    "steps": "b43e3ccaf1fa62b8"
   },
   {
    "key": "/129:132:2:1+2x2:1:0>3:3/128:128:3:1+3x3:0:0",
    "score": 355.443488,
    "steps": "9bac388643fd9e7f"
   },
   {
    "key": "/129:132:2:1+2x4:0:0>3:3/128:128:3:1+3x3:0:0",
    "score": 354.23468,
    "steps": "71474f9749fa3dd7"
   },
   {
    "key": "/109:109:2:1+2x2:1:0>3:2x2/80:80:3:1+3x3:0:0",
    "score": 326.96480800000006,
    "steps": "be5550a7d699743d"
   },
   {
    "key": "/109:109:3:1+2:1:0>2:2x3/80:134:2:2x5:2:0",
    "score": 325.6588357,
    "steps": "6a5550fb70c72a36"
   }
  ],
  "candidates": {
   "count": 518,
   "hash": "c35db5c306552a63"
  },
  "groups": "06f1b4a15093115f"
 }
}`)

// Fiche 139 : le tour joué ne construit plus en étape que les candidats que lisent la sélection (`selectTop`), le raffinement, l'éclaireur,
// la pénalité de fuite, le rang de victoire et le journal (`unchosen`) ; les autres sont notés sans étape, comme aux tours simulés. Les
// valeurs figées sont relevées avec la construction complète de tout candidat du tour joué (`everyCandidate`, option des tests et du
// diagnostic), inchangées. La recherche élaguée doit rendre la même profondeur, le même faisceau, les mêmes groupes du tour 1 et le même
// travail ; son puits (`trace.candidates`) est une sous-suite du puits complet, aux mêmes étapes (même empreinte), pénalité de fuite comprise.
const keyed = (run) => run.trace.candidates.map((step) => [step.key, stepJson(step)])
/** Le puits élagué est-il une sous-suite du puits complet (mêmes clés dans le même ordre, mêmes étapes) ? Rend la première différence. */
function subsequenceGap(pruned, full) {
	let at = 0
	for (const [key, json] of pruned) {
		while (at < full.length && full[at][0] !== key) at++
		if (at === full.length) return `pruned step ${key} missing from the full sink, or out of order`
		if (full[at][1] !== json) return `step ${key} differs:\n${json}\n${full[at][1]}`
		at++
	}
	return null
}
/** Compare la recherche élaguée (options par défaut) à la construction complète du tour joué, sur deux mondes identiques. */
function samePlayedTurn(make, label) {
	const [w1, options] = make()
	const full = planBeam(w1.me, w1.context, w1.profile, { ...options, everyCandidate: true })
	const [w2] = make()
	const pruned = planBeam(w2.me, w2.context, w2.profile, options)
	const { candidates: fullSink, ...fullRest } = snapshot(full)
	const { candidates: prunedSink, ...prunedRest } = snapshot(pruned)
	assert.deepEqual(prunedRest, fullRest, `${label}: depth, cut, work, best, beam and turn-1 groups`)
	assert.equal(subsequenceGap(keyed(pruned), keyed(full)), null, label)
	// Journal : le plan non retenu qui infligeait plus (`unchosen`) est le même.
	const why = (run, w) => run.result.best === null ? null : unchosen(run.result.best, run.result.beam, run.trace, run.catalog.book.items, w.me.mp)
	assert.equal(why(pruned, w2), why(full, w1), `${label}: unchosen`)
	return { full: fullSink.count, pruned: prunedSink.count }
}

if (process.env.DUMP_BOOK_BEAM) {
	const out = {}
	for (const [name, make] of Object.entries(CASES)) { const [w, options] = make(); out[name] = snapshot(planBeam(w.me, w.context, w.profile, { ...options, everyCandidate: true })) }
	console.log(JSON.stringify(out, null, 1))
} else {
	for (const [name, make] of Object.entries(CASES)) {
		test(`book beam equivalence: ${name}`, () => {
			const [w, options] = make()
			assert.deepEqual(snapshot(planBeam(w.me, w.context, w.profile, { ...options, everyCandidate: true })), EXPECTED[name])
		})
		test(`book beam equivalence (fiche 139, played turn pruned): ${name}`, () => { samePlayedTurn(make, name) })
	}
}

/** Générateur pseudo-aléatoire reproductible (LCG) : entier de [0, n). */
function random(seed) {
	let state = seed >>> 0
	return (n) => { state = (state * 1664525 + 1013904223) >>> 0; return state % n }
}
const pick = (next, list) => list[next(list.length)]
/** Parts du danger par ennemi : chaque ennemi menace sa couronne (`ring`), ses coups connus (bouclier coup par coup) si `hits`. */
const ringParts = (scale, hits) => (cell, foes) => foes.map((foe) => {
	const reach = Math.abs(cell.x - foe.cell.x) + Math.abs(cell.y - foe.cell.y)
	const damage = reach <= 8 ? scale * (9 - reach) : 0
	return { enemyId: foe.id, name: foe.name, damage, shotCell: cell, weapon: null, weaponShots: 0, chips: [], swapTp: 0, boostTp: 0, strengthGain: 0,
		tpGain: 0, ...(hits && damage > 0 ? { hits: [{ amount: damage / 2, count: 2, shielded: true }] } : {}) }
}).filter((part) => part.damage > 0)
/**
 * Monde aléatoire (fiche 139) : 1 à 4 ennemis, dont souvent des cibles presque mortes (3 à 9 PV, comme les bulbes du combat 55176457) ;
 * puces tirées parmi tir, boost, soin, bouclier ; murs ; parts du danger par ennemi ; parfois un allié blessé (soin d'allié), mes boucliers
 * actifs, un duel, ou un ordre de tir (crédit de l'ordre, fiche 308).
 */
function randomCase(seed) {
	return () => {
		const next = random(seed)
		const lives = [3, 9, 30, 90, 400, 1000]
		const enemies = []
		for (let i = 1 + next(4); i > 0; i--) {
			const [x, y] = [8 + next(10), 1 + next(9)]
			const life = pick(next, lives)
			if (!enemies.some(([a, b]) => a === x && b === y)) enemies.push([x, y, life])
		}
		const scales = enemies.map(() => 3 + next(4))
		const pool = [rock, () => protein(2), motivation, () => cure(), spark, () => shield(2, 20), wall, flash, pebble, leather, boots]
		const chips = []
		for (const make of pool) if (next(3) === 0) chips.push(make())
		if (!chips.some((c) => c.features[0].type === 1)) chips.push(spark())
		// Murs de x 7 à 14, hors des cases des ennemis ; moi et l'allié (x 2 à 6) n'y sont jamais.
		const walls = []
		for (let i = next(5); i > 0; i--) {
			const [x, y] = [7 + next(8), next(11)]
			if (!enemies.some(([a, b]) => a === x && b === y)) walls.push([x, y])
		}
		const me = [2 + next(5), 1 + next(9)]
		const allies = next(3) === 0 ? [[me[0], me[1] === 10 ? 9 : me[1] + 1, 120, 300]] : []
		const effects = next(4) === 0 ? [{ type: 6, value: 15, turns: 2 }, { type: 5, value: 10, turns: 2 }] : []
		const w = world({ me, tp: 8 + next(7), mp: 2 + next(4), life: 80 + next(220), chips, enemies,
			danger: (c) => enemies.reduce((sum, [x, y], i) => sum + ring(x, y, scales[i])(c), 0), walls, sight: blockedBy(walls),
			parts: ringParts(4, effects.length > 0), allies, effects })
		const options = { deepen: true, depth: 2, ...(w.friends.length > 0 ? { allies: w.friends } : {}), ...(next(5) === 0 ? { standoff: duel } : {}),
			...(next(5) === 0 ? { order: { kind: "attack", target: w.foes[next(w.foes.length)].id, chip: null, factor: 2 } } : {}) }
		return [w, options]
	}
}

/**
 * Monde aléatoire dense (fiche 139) : 2 à 4 ennemis, une puce sur deux, danger partout (30 à 90 de base), un poireau allié blessé et la puce
 * de soin : soins d'allié sans tir au tour 1, construits en étape, dont le groupe se classe au raffinement par son score comme à la
 * construction complète (le plafond d'un tir, danger mis à part, le faisait passer devant d'autres groupes : combat 55167575, tour 4, J6.1).
 */
function denseAllyCase(seed) {
	return () => {
		const next = random(seed)
		const lives = [3, 9, 30, 90, 400, 1000]
		const enemies = []
		for (let i = 2 + next(3); i > 0; i--) {
			const [x, y] = [8 + next(8), 1 + next(9)]
			const life = pick(next, lives)
			if (!enemies.some(([a, b]) => a === x && b === y)) enemies.push([x, y, life])
		}
		const pool = [rock, () => protein(2), motivation, () => cure(), spark, () => shield(2, 20), wall, flash, pebble, leather, boots]
		const chips = []
		for (const make of pool) if (next(2) === 0) chips.push(make())
		if (!chips.some((c) => c.features[0].type === 1)) chips.push(spark())
		const me = [2 + next(5), 1 + next(9)]
		const base = 30 * (1 + next(3))
		if (!chips.some((c) => c.name === "cure")) chips.push(cure())
		const allies = [[me[0], me[1] === 10 ? 9 : me[1] + 1, 60 + next(100), 300]]
		const w = world({ me, tp: 10 + next(6), mp: 3 + next(4), life: 120 + next(200), chips, enemies, allies,
			danger: (c) => base + enemies.reduce((sum, [x, y]) => sum + ring(x, y, 4)(c), 0), parts: ringParts(4, false) })
		return [w, { deepen: true, depth: 2, allies: w.friends }]
	}
}

/** Même monde, faisceau de largeur `width` : moins de candidats lus d'office, la notation sans étape décide plus souvent seule. */
const widened = (make, width) => () => { const [w, options] = make(); return [w, { ...options, width }] }

test("book beam equivalence (fiche 139, played turn pruned): 30 dense worlds with a wounded ally, every cell in danger (width 5 and 1)", () => {
	for (const width of [5, 1]) for (let seed = 1; seed <= 30; seed++) samePlayedTurn(widened(denseAllyCase(seed), width), `dense seed ${seed}, width ${width}`)
})

// Peu de groupes (une puce) : la 2e passe de `selectTop` prend des membres non meilleurs de leur groupe, rangés par la notation sans étape.
// Ordre de tir (fiche 308) sur l'une des deux cibles : son crédit compte dans la notation comme dans `stepOf`.
function orderFewCase(seed) {
	return () => {
		const next = random(seed)
		const enemies = [[9 + next(5), 1 + next(9), 1000], [9 + next(5), 1 + next(9), 1000]]
		if (enemies[0][0] === enemies[1][0] && enemies[0][1] === enemies[1][1]) enemies[1][1] = enemies[1][1] === 10 ? 9 : enemies[1][1] + 1
		const chips = [pick(next, [spark, pebble, flash])()]
		const scale = 2 + next(8)
		const w = world({ me: [3 + next(4), 1 + next(9)], tp: 3 * (1 + next(3)), mp: 2 + next(4), life: 200 + next(200), chips, enemies,
			danger: (c) => enemies.reduce((sum, [x, y]) => sum + ring(x, y, scale)(c), 0), parts: ringParts(scale / 2, false) })
		return [w, { deepen: true, depth: 2, order: { kind: "attack", target: w.foes[next(2)].id, chip: null, factor: 2 + next(3) } }]
	}
}
// Une cible faible seule : chaque tir gagne ; `betterPlayedStep` range les gagnants par marge (puis PM), la notation par PT : ils sont
// versés au puits d'office.
function winFewCase(seed) {
	return () => {
		const next = random(seed)
		const enemy = [9 + next(6), 1 + next(9), pick(next, [3, 9, 20])]
		const chips = [pick(next, [spark, pebble, flash])()]
		const flat = next(3) * 20
		const w = world({ me: [4 + next(4), 1 + next(9)], tp: 3 * (1 + next(3)), mp: 2 + next(4), life: 200 + next(200), chips, enemies: [enemy],
			danger: () => flat, parts: (cell, foes) => flat === 0 ? [] : [{ enemyId: foes[0].id, name: foes[0].name, damage: flat, shotCell: cell, weapon: null,
				weaponShots: 0, chips: [], swapTp: 0, boostTp: 0, strengthGain: 0, tpGain: 0 }] })
		return [w, { deepen: true, depth: 2 }]
	}
}
// Collatéral (fiche 308, option d'un bulbe) : PV que mon allié perdrait par les coups ennemis sur ma case, retranchés comme dans `stepOf`.
function collateralCase(seed) {
	return () => {
		const next = random(seed)
		const enemies = []
		for (let i = 1 + next(3); i > 0; i--) {
			const [x, y] = [8 + next(8), 1 + next(9)]
			const life = pick(next, [9, 30, 400, 1000])
			if (!enemies.some(([a, b]) => a === x && b === y)) enemies.push([x, y, life])
		}
		const chips = []
		for (const make of [rock, () => protein(2), spark, flash, pebble, () => cure()]) if (next(2) === 0) chips.push(make())
		if (!chips.some((c) => c.features[0].type === 1)) chips.push(spark())
		const me = [2 + next(5), 1 + next(9)]
		const w = world({ me, tp: 9 + next(6), mp: 3 + next(4), life: 150 + next(150), chips, enemies, allies: [[me[0], me[1] === 10 ? 9 : me[1] + 1, 100 + next(150), 300]],
			danger: (c) => enemies.reduce((sum, [x, y]) => sum + ring(x, y, 5)(c), 0), parts: ringParts(4, false),
			collateral: (cell, friends) => friends.map((f) => ({ id: f.id, damage: Math.abs(cell.x - f.cell.x) + Math.abs(cell.y - f.cell.y) <= 2 ? 40 + 5 * cell.y : 0 })) })
		return [w, { deepen: true, depth: 2, allies: w.friends, collateral: true }]
	}
}

test("book beam equivalence (fiche 139, played turn pruned): few groups with an order of fire, winning shots only, collateral on an ally", () => {
	for (let seed = 1; seed <= 30; seed++) {
		samePlayedTurn(orderFewCase(seed), `order seed ${seed}`)
		samePlayedTurn(winFewCase(seed), `win seed ${seed}`)
		for (const width of [5, 1]) samePlayedTurn(widened(collateralCase(seed), width), `collateral seed ${seed}, width ${width}`)
	}
})

test("book beam equivalence (fiche 139, played turn pruned): 40 random worlds with weak targets, walls, allies, shields, duel and orders", () => {
	let full = 0, pruned = 0
	for (let seed = 1; seed <= 40; seed++) {
		const counts = samePlayedTurn(randomCase(seed), `seed ${seed}`)
		full += counts.full
		pruned += counts.pruned
	}
	assert.ok(pruned < full, `steps built at turn 1: ${pruned} pruned, ${full} with every candidate`)
})

// Fiche 139 : monde du combat 55176457, tour 24 (J7) : un poireau à 460 PV et deux cibles presque mortes (9 et 3 PV) à portée. Chaque tir qui
// les achève, et chaque suite « achever puis entamer », était construit en étape au tour joué : le niveau 1 y coûtait 1,17 M d'opérations
// (journal), le niveau 2 ne gardait qu'un parent et le livre restait en profondeur 1. Compteur simulé : 250 opérations par unité de travail,
// plus `STEP_OPS` par étape construite (chaque étape du tour joué lit une fois mes PV max, `unhealedOf`), l'ordre de grandeur mesuré d'une
// étape du niveau 1 sur ces cibles (1 100 à 1 650 opérations modélisées, `bench:ops`, tour 26).
const STEP_OPS = 1500
const weakTargets = () => world({ me: [6, 5], tp: 10, mp: 6, life: 600, chips: [flash(), spark(), rock(), protein(2)],
	enemies: [[12, 5, 460], [11, 3, 9], [11, 7, 3]], danger: (c) => ring(12, 5, 12)(c) + ring(11, 3, 2)(c) + ring(11, 7, 2)(c), parts: ringParts(4, false) })
function countedRun(options, maximum) {
	const w = weakTargets()
	let reads = 0
	let budget
	Object.defineProperty(w.me, "maxLife", { get() { reads++; return 600 } })
	globalThis.System = { get operations() { return (budget?.work ?? 0) * 250 + reads * STEP_OPS }, maxOperations: maximum }
	try {
		budget = new BookBudget()
		const run = planBeam(w.me, w.context, w.profile, { deepen: true, depth: 2, budget, ...options })
		return { run, reads }
	} finally { delete globalThis.System }
}

// Suite notée sans étape après un tir ordinaire noté par son étape (sa zone touche un allié voisin de la cible) : le danger sans la cible
// achevée (`killDanger`) est lu par la suite elle-même, comme `stepOf` (avant : resté à -1, le tir ordinaire ne l'ayant pas lu).
const zoneFlash = () => chip(19, "zone flash", 3, 0, [feature(1, 30, 30)], { minRange: 1, maxRange: 8, area: 3 })
/** Monde aléatoire : une cible faible (3 à 20 PV) dont le voisin est mon allié (puce de zone : cercle 1), un ou deux autres ennemis. */
function zoneAllyCase(seed) {
	return () => {
		const next = random(seed)
		const weak = [9 + next(4), 2 + next(7)]
		const enemies = [[weak[0], weak[1], pick(next, [3, 9, 20])], [12 + next(4), 1 + next(9), pick(next, [90, 400, 1000])]]
		if (next(2) === 0) enemies.push([10 + next(5), 1 + next(9), pick(next, [3, 9, 400])])
		const unique = enemies.filter(([x, y], i) => enemies.findIndex(([a, b]) => a === x && b === y) === i)
		const chips = [zoneFlash()]
		for (const make of [() => protein(2), motivation, spark, rock, pebble, () => cure()]) if (next(2) === 0) chips.push(make())
		if (!chips.some((c) => c.name === "spark")) chips.push(spark())
		const w = world({ me: [3 + next(4), 2 + next(7)], tp: 9 + next(6), mp: 2 + next(4), life: 150 + next(150), chips, enemies: unique,
			allies: [[weak[0], weak[1] + 1, 200, 300]], danger: (c) => unique.reduce((sum, [x, y], i) => sum + ring(x, y, 3 + i * 2)(c), 0),
			parts: ringParts(4, false) })
		return [w, { deepen: true, depth: 2, allies: w.friends }]
	}
}

test("book beam equivalence (fiche 139, played turn pruned): 30 worlds where a plain shot is built for its zone on an ally, its follow-ups noted", () => {
	for (let seed = 1; seed <= 30; seed++) samePlayedTurn(zoneAllyCase(seed), `zone seed ${seed}`)
})

// Tour 1 coupé pendant la lecture des candidats (plafond d'unités de travail, le même travail dans les deux modes) : la recherche élaguée
// construit les retenus de ce qu'elle a lu et choisit comme la construction complète parmi toutes les étapes lues.
test("played turn pruned (fiche 139): a turn 1 cut while reading its candidates keeps the choice of every step read", () => {
	const makes = { "weak targets": () => [weakTargets(), {}], "two weak enemies": CASES["hard: two weak enemies (kill, then win), 6 MP"] }
	for (const [name, make] of Object.entries(makes)) {
		const [w0, base] = make()
		const level1 = planBeam(w0.me, w0.context, w0.profile, { ...base, depth: 1, everyCandidate: true }).work
		for (const fraction of [0.3, 0.6, 0.9]) {
			const workLimit = Math.floor(level1 * fraction)
			const runs = [true, false].map((every) => {
				const [w] = make()
				const { candidates, groups, ...rest } = snapshot(planBeam(w.me, w.context, w.profile, { ...base, depth: 2, deepen: true, workLimit, everyCandidate: every }))
				return rest
			})
			assert.equal(runs[0].cut, "work limit", `${name} at ${fraction}: cut during turn 1`)
			assert.deepEqual(runs[1], runs[0], `${name} at ${fraction} of the turn-1 work`)
		}
	}
})

test("played turn pruned (fiche 139): with two nearly dead targets, turn 1 builds a fraction of the steps it reads", () => {
	const full = countedRun({ everyCandidate: true }, Infinity)
	const pruned = countedRun({}, Infinity)
	assert.ok(pruned.run.trace.candidates.length * 3 <= full.run.trace.candidates.length,
		`turn-1 steps: ${pruned.run.trace.candidates.length} pruned, ${full.run.trace.candidates.length} with every candidate`)
	assert.ok(pruned.reads * 2 <= full.reads, `max-life reads (one per step built): ${pruned.reads} pruned, ${full.reads} full`)
	assert.equal(pruned.run.result.best.key, full.run.result.best.key, "same chain at the same depth")
	assert.equal(pruned.run.work, full.run.work, "same work units")
})

// Maximum simulé de 3,6 M (plafond du livre 0,9167, soit 3,3 M) : construction complète, niveau 1 à 2,26 M, le reste ne couvre pas un nœud
// de ce coût (niveau 2 ouvert à partir d'environ 4,9 M) ; élagué, niveau 1 à 1,11 M et deux parents d'environ 0,75 M gardés dès 2,9 M.
test("played turn pruned (fiche 139): the weak-targets turn reaches depth 2 within a budget where every candidate built stays at depth 1", () => {
	const maximum = 3600000
	const full = countedRun({ everyCandidate: true }, maximum)
	assert.equal(full.run.result.depth, 1, `every candidate built: ${JSON.stringify(full.run.result.levels.map((l) => [l.nodes, l.ops, l.cut]))}`)
	const pruned = countedRun({}, maximum)
	assert.ok(pruned.run.result.depth >= 2, `pruned: ${JSON.stringify(pruned.run.result.levels.map((l) => [l.nodes, l.ops, l.cut]))}`)
	assert.equal(pruned.run.result.cut, null)
})
