interface Entity {
	readonly id: number
	readonly name: string
	readonly cell: Cell
	readonly life: number
	readonly maxLife: number
	/** PT et PM maximaux de l'entité (doc officielle `leekwars.d.ts` : `maxTP`, getTotalTP ; `maxMP`, getTotalMP), boosts et entraves en cours compris. Hors de son tour, `tp`/`mp` valent ces totaux (moteur `Entity.endTurn` remet à zéro les PT et PM dépensés). */
	readonly maxTP?: number
	readonly maxMP?: number
	readonly mp: number
	readonly weapon: Weapon | null
	readonly strength: number
	/**
	 * Puissance (doc officielle `leekwars.d.ts` : `power`, getPower ; pont `objects.js`, 15 opérations) : × (1 + puissance / 100) sur
	 * dégâts et poison (moteur `EffectDamage`, `EffectPoison`). Optionnel : absent des objets factices.
	 */
	readonly power?: number
	readonly agility: number
	readonly absoluteShield: number
	readonly relativeShield: number
	readonly level: number
	readonly science: number
	readonly magic: number
	readonly resistance: number
	readonly frequency: number
	readonly cores: number
	readonly ram: number
	readonly weapons: Weapon[]
	readonly chips: Chip[]
	readonly tp: number
	readonly wisdom: number
	readonly effects: Effect[]
	readonly launchedEffects: Effect[]
	/** Invocation (bulbe) : `summoned` (doc officielle `leekwars.d.ts` : isSummon ; moteur `objects.js` : `get summoned()`). */
	readonly summoned: boolean
	/** Invocateur d'une invocation, null sinon (doc officielle `leekwars.d.ts` : getSummoner). Optionnel : absent des mocks. */
	readonly summoner?: Entity | null
	/**
	 * Éleveur de l'entité (moteur `objects.js` : `get farmerID()` → `getFarmerID`, 15 opérations ; `EntityClass.getFarmerID` rend null
	 * en combat anonyme pour l'entité d'un autre éleveur). Optionnel : jamais lu en combat par cette IA, absent des mocks.
	 */
	readonly farmerID?: number | null
	/**
	 * Nom de l'IA de l'entité (doc officielle `leekwars.d.ts` : `aiName`, getAIName, 15 opérations). Lu au tour 1 pour la ligne `Profil`
	 * (`ProfileText.ts`). Valeur exacte en combat non vérifiée (nom donné à la création de l'IA, `Test_Offensif.ts` par le déploiement :
	 * hypothèse). Optionnel : absent des mocks.
	 */
	readonly aiName?: string
	/**
	 * Rang dans l'ordre de jeu, de 1 à n (doc officielle `leekwars.d.ts` : `turnOrder`, getEntityTurnOrder, 30 opérations ; n = entités en
	 * jeu). Moteur `Order.getEntityTurnOrder` : place dans la liste des vivants (`indexOf + 1`), invocations comprises, insérées juste
	 * après leur invocateur et jouant dans la manche en cours (`Order.addSummon`, `State.createSummon`) ; une entité morte en sort et
	 * rend null (`FightClass.getEntityTurnOrder`). Optionnel : absent des mocks.
	 */
	readonly turnOrder?: number | null
	/**
	 * Entité statique (doc officielle : `isStatic`, 15 opérations ; « ne peut pas se déplacer ou être déplacée », tourelle, coffre) :
	 * moteur `EntityClass.isStatic`, état `STATIC` (permanent pour une tourelle, `Turret.applyPermanentStates`). Optionnel : absent des mocks.
	 */
	readonly isStatic?: boolean
	/**
	 * Camp de l'entité dans le combat (doc officielle `leekwars.d.ts` : `side`, getSide, 5 opérations). Moteur leek-wars-generator :
	 * `EntityClass.getSide` rend `Entity.getTeam()`, l'équipe du combat ; `State.addEntity` en donne une à chaque entité en battle royale
	 * (`TYPE_BATTLE_ROYALE`), `State.createSummon` donne à une invocation celle de son invocateur ; `isAlly`, `getAllies`, `getEnemies` et
	 * `Network.sendAll` comparent ces équipes. Ce n'est pas `teamID` (getTeamID : id de l'équipe Leek Wars de l'éleveur, la même pour deux
	 * ennemis d'une même équipe en battle royale). Optionnel : absent des mocks.
	 */
	readonly side?: number | null
	/**
	 * États spéciaux de l'entité (fonction officielle `getStates`, 25 opérations ; pont `objects.js` : `get states()`), constantes `STATE_*`
	 * (`STATE_INVINCIBLE` = 3). Optionnel : absent des mocks ; lu par `RareEffects.invincibleEnd` (fiche 145).
	 */
	readonly states?: readonly number[]
	/**
	 * Id du poireau sur le site (pont `objects.js` du moteur leek-wars-generator : `get leekID()` → `getLeekID`). Lisible pendant
	 * `beforeFight()` (`EntityClass.resolveStatTarget` ne le masque pas) ; null en combat anonyme pour l'entité d'un autre éleveur
	 * (`EntityClass.getLeekID`, `identityTarget`). Coût en opérations non vérifié. Optionnel : absent des mocks.
	 */
	readonly leekID?: number | null
	/**
	 * Rayon de la zone d'éveil d'une plante (pont `objects.js` du moteur leek-wars-generator : `get awakeningZone()` → `getAwakeningZone`,
	 * 15 opérations) : 3 pour une plante à zone (Maïs, Piment), qui ne joue qu'aux entrées dans sa zone ; 0 pour une entité qui joue son tour.
	 * Lu par `Team/PlantAwakening.ts`. Optionnel : absent des mocks.
	 */
	readonly awakeningZone?: number
	distance(target: Entity): number
}

/**
 * Effet actif (doc : https://leekwars.com/help/documentation/getEffects et getLaunchedEffects, section TypeScript).
 * La doc nomme les champs mais ne précise pas si caster/item/target sont des objets ou des ids :
 * le type est volontairement l'union des deux et le code doit gérer les deux formes.
 */
interface Effect {
	readonly type: number
	readonly value: number
	readonly caster: Entity | number
	readonly turns: number
	readonly critical: boolean
	readonly item: Weapon | Chip | number
	readonly target: Entity | number
	readonly modifiers: number
}

interface Cell {
	readonly id: number
	readonly x: number
	readonly y: number
	readonly empty: boolean
	readonly obstacle: boolean
	readonly entity: Entity | null
}

interface Weapon {
	readonly id: number
	readonly name: string
	readonly cost: number
	readonly minRange: number
	readonly maxRange: number
	readonly features: Feature[]
	readonly needsLos: boolean
	/** Type de lancer (LAUNCH_TYPE_*, `Item.LaunchType.*`) : documenté mais optionnel ici (absent des mocks). */
	readonly launchType?: number
	/** Type de zone d'effet (AREA_*, `Item.Area.*`). */
	readonly area?: number
	/** Utilisations maximales par tour, -1 = illimité (doc getWeaponMaxUses). */
	readonly maxUses?: number
	/**
	 * Effets passifs de l'arme, actifs tant qu'elle est portée (fonction officielle `getWeaponPassiveEffects`, 125 opérations ; pont
	 * `objects.js` : `get passiveFeatures()`). Optionnel : absent des mocks ; lu par `RareEffects.criticalHealOf` (fiche 145).
	 */
	readonly passiveFeatures?: readonly Feature[]
}

interface Feature {
	readonly type: number
	readonly minValue: number
	readonly maxValue: number
	readonly turns: number
	/**
	 * Masque des entités que l'effet atteint (`constant/get-all` : EFFECT_TARGET_ENEMIES = 1, _ALLIES = 2, _CASTER = 4, _NON_SUMMONS = 8,
	 * _SUMMONS = 16 ; moteur `Attack.filterTarget` : il exige le bit de chaque critère que l'entité remplit). EFFECT_TARGET_ALWAYS_CASTER = 32
	 * figure dans les constantes, mais aucun item ne le porte et le moteur lu ne le traite pas (non vérifié). Lu par `ItemReach.ts`.
	 */
	readonly targets: number
	/**
	 * Modificateurs (`constant/get-all` : EFFECT_MODIFIER_STACKABLE = 1, _MULTIPLIED_BY_TARGETS = 2, _ON_CASTER = 4, _NOT_REPLACEABLE = 8,
	 * _IRREDUCTIBLE = 16 : non réductible par un débuff). Lus par `ItemReach.ts` et `ShotPlan.ts`.
	 */
	readonly modifiers: number
}

interface Chip {
	readonly id: number
	readonly name: string
	readonly cost: number
	readonly cooldown: number
	readonly currentCooldown: number
	readonly minRange: number
	readonly maxRange: number
	readonly features: Feature[]
	readonly needsLos: boolean
	readonly launchType?: number
	readonly area?: number
	readonly maxUses?: number
	/**
	 * Puce d'invocation : puces du bulbe invoqué et caractéristiques min/max de son modèle, indexées par les constantes `STAT_*`
	 * (doc officielle `leekwars.d.ts` : getBulbChips, getBulbStats ; moteur `FightClass.getBulbStats`, objet à clés numériques en JS,
	 * `TestPolyglotObjectApi.jsApiMapsStayPlainObjects`). Null pour une autre puce. Optionnels : absents des mocks ; non vérifiés en combat.
	 */
	readonly bulbChips?: Chip[] | null
	readonly bulbStats?: Readonly<Record<number, readonly number[]>> | null
	/** Cooldown de la puce pour une autre entité (doc officielle `leekwars.d.ts` : getCooldown(chip, entity)). Optionnel. */
	currentCooldownOf?(entity: Entity): number
}

interface Me extends Entity {
	readonly tp: number
	readonly weapons: Weapon[]
	readonly chips: Chip[]
	readonly strength: number
	readonly wisdom: number
	setWeapon(weapon: Weapon): boolean
	moveToward(target: Entity | Cell, mp?: number): number
	moveAwayFrom(target: Entity, mp?: number): number
	useWeapon(target: Entity): number
	useChip(chip: Chip, target: Entity): number
	canUseWeapon(target: Entity, weapon?: Weapon): boolean
	canUseChip(chip: Chip, target: Entity): boolean
	/**
	 * Lancer et contrôle sur une CASE (doc officielle : `leekwars.d.ts` du client, github.com/leek-wars/leek-wars `public/leekwars.d.ts` :
	 * `useChipOnCell(chip, cell): Fight.Use` « Une valeur supérieure à 0 si l'attaque a été lancée », `canUseChipOnCell(chip, cell): boolean` ;
	 * pages useChipOnCell et canUseChipOnCell). Non vérifié en combat.
	 */
	useChipOnCell(chip: Chip, cell: Cell): number
	canUseChipOnCell(chip: Chip, cell: Cell): boolean
	/**
	 * Tir et contrôle de l'arme sur une CASE (doc officielle `leekwars.d.ts` du client : `useWeaponOnCell(cell): Fight.Use` « Une valeur
	 * supérieure à 0 si l'attaque a été lancée » ; `canUseWeaponOnCell(cell, weapon?): boolean`, par défaut l'arme en main). Non vérifié en combat.
	 */
	useWeaponOnCell(cell: Cell): number
	canUseWeaponOnCell(cell: Cell, weapon?: Weapon): boolean
	chipCells(chip: Chip, target: Entity): Cell[]
	/**
	 * Invocation (doc officielle `leekwars.d.ts` : `summon(chip, cell, callback, name?): Fight.Use`, page summon) : `callback` est l'IA du
	 * bulbe, rejouée à chaque tour du bulbe (`Fight.me` désigne alors le bulbe). Sans fonction, le moteur renvoie -1
	 * (`ChipClass.summon`, leek-wars-generator). Retour : celui de `useChip` (> 0 : invoqué).
	 */
	summon(chip: Chip, cell: Cell, callback: () => void, name?: string): number
	/**
	 * Enfile l'équipement enregistré sous ce nom sur le site (pont `objects.js` : `setLoadout(name, changeStats)` ; `changeStats`, vrai par
	 * défaut, applique aussi sa répartition de capital, ce qui consomme une potion : `TestHooksFight`). N'agit que dans `beforeFight()` ;
	 * faux hors de ce hook ou si le nom est inconnu, l'équipement porté reste (`TestHooksFight.setLoadoutWithUnknownNameKeepsCurrentEquipment`).
	 * Optionnel : absent des mocks.
	 */
	setLoadout?(name: string, changeStats?: boolean): boolean
	say(message: string): void
}

interface FightApi {
	readonly me: Me
	readonly turn: number
	/**
	 * Invocations vivantes au plus par équipe (doc officielle : `leekwars.d.ts` du client, `declare namespace Fight` :
	 * `const SUMMON_LIMIT: number` ; page SUMMON_LIMIT : 8 ; page summon : `USE_TOO_MANY_SUMMONS` quand l'équipe l'atteint).
	 */
	readonly SUMMON_LIMIT: number
	/**
	 * Nombre de tours d'un combat (moteur leek-wars-generator : `objects.js` rattache `MAX_TURNS` à `Fight`, `State.MAX_TURNS` = 64).
	 * Optionnel : absent des mocks ; lu par le budget du journal (`BookTurn.ts`, fiche 313).
	 */
	readonly MAX_TURNS?: number
	/**
	 * Équipe gagnante (pont `objects.js` du moteur leek-wars-generator : `get winner()` → `FightClass.getWinner` → `Fight.getWinner()`,
	 * `mWinteam`) : indice d'équipe du combat, comparable à `Entity.side` ; −1 sans gagnant (nul, ou combat non terminé : seul `afterFight()`
	 * le lit après `Fight.computeWinner`) ; −2 en chasse au coffre réussie. Optionnel : absent des mocks.
	 */
	readonly winner?: number
	/**
	 * Contexte du combat (pont `objects.js` du moteur : `get context()` → `getFightContext` ; `State.java` : test 0, défi 1, potager 2, tournoi 3,
	 * tournoi d'IA 4, battle royale 5 ; lu « 2 » au potager par l'éleveur le 14 décembre 2026). Constantes : `Fight.Context.*`
	 * (`FIGHT_CONTEXT_*`). Optionnels : absents des mocks. Lu par `Classes/ImposedProfile.ts`.
	 */
	readonly context?: number
	/**
	 * Type du combat (pont `objects.js` du moteur : `get type()` → `getFightType` ; `State.java` : solo 0, éleveur 1, équipe 2, battle royale 3,
	 * guerre 5, chasse aux coffres 6, colosse 7). Constantes : `Fight.Type.*` (`FIGHT_TYPE_*`). Optionnels : absents des mocks. Lu par
	 * `Classes/ColossusMode.ts`.
	 */
	readonly type?: number
	readonly Type?: { readonly SOLO?: number; readonly FARMER?: number; readonly TEAM?: number; readonly BATTLE_ROYALE?: number; readonly BOSS?: number; readonly WAR?: number; readonly CHEST_HUNT?: number; readonly COLOSSUS?: number; readonly CAPTURE_FLAG?: number }
	readonly Context?: { readonly TEST?: number; readonly CHALLENGE?: number; readonly GARDEN?: number; readonly TOURNAMENT?: number; readonly AI_TOURNAMENT?: number; readonly BATTLE_ROYALE?: number }
	/**
	 * Capture du drapeau (pont `objects.js` du moteur : `getAlliedFlag`, `getEnemyFlag`, `getAlliedFlagZone`, `getEnemyFlagZone`) : drapeau de
	 * mon équipe ou de l'adverse (null hors du mode), cases de la zone de chaque équipe (vide hors du mode). Le drapeau est une entité ordinaire
	 * (classe `Entity`), rangée par le moteur parmi les alliés ou les ennemis comme une tourelle. Optionnels : absents des mocks et des moteurs
	 * antérieurs à la mise à jour 3.07.
	 */
	getAlliedFlag?(): Entity | null
	getEnemyFlag?(): Entity | null
	getAlliedFlagZone?(): Cell[]
	getEnemyFlagZone?(): Cell[]
	getNearestEnemy(): Entity | null
	getEnemies(): Entity[]
	getAliveEnemies(): Entity[]
	getAllies(): Entity[]
	weaponCells(target: Cell | Entity, weapon?: Weapon): Cell[]
	weaponTargets(cell: Cell | Entity, weapon?: Weapon): Entity[]
}

interface FieldApi {
	cellFromXY(x: number, y: number): Cell | null
	getObstacles(): Cell[]
	distance(from: Cell, to: Cell): number
	pathLength(from: Cell, to: Cell): number
	/**
	 * `ignoredEntities` (doc officielle `leekwars.d.ts` du client ; moteur leek-wars-generator `FieldClass.lineOfSight`) : absent, la case
	 * de l'appelant ne bloque pas ; un id seul, seule la case de cette entité ne bloque pas (l'appelant bloque) ; un tableau, ni l'appelant
	 * ni les entités listées. Non vérifié en combat.
	 */
	lineOfSight(from: Cell, to: Cell, ignoredEntities?: Entity | number | (Entity | number)[]): boolean
}

/**
 * Doc officielle (https://leekwars.com/encyclopedia/en/JavaScript_and_TypeScript, singleton `Debug`) :
 * `mark(cells, color)`, `markText(cells, text)`, `show(cell)`, `clearMarks()`, `pause()`.
 * `log(value, color?)` et l'argument `color` de `markText` sont déclarés par le fichier de types officiel
 * (https://raw.githubusercontent.com/leek-wars/leek-wars/master/public/leekwars.d.ts).
 * Aucun équivalent TypeScript de `debugE`/`debugW` n'est documenté : non déclaré.
 */
interface DebugApi {
	log(value: unknown, color?: number): void
	mark(cells: Cell | Cell[], color: number): boolean
	markText(cells: Cell | Cell[], text: string, color?: number): boolean
	show(cell: Cell): void
	clearMarks(): void
	pause(): void
}

declare const Fight: FightApi

/** Classe officielle `Chest` (arbre des classes, doc JavaScript_and_TypeScript) : test par `instanceof`. */
declare const Chest: abstract new (...args: never[]) => Entity

/** Classe officielle `Bulb`, « a summon » (arbre des classes, doc JavaScript_and_TypeScript) : test par `instanceof`. */
declare const Bulb: abstract new (...args: never[]) => Entity

/**
 * Classe officielle `Turret`, « une tourelle d'équipe » (`leekwars.d.ts` officiel : `declare class Turret`) : test par `instanceof`, sans appel
 * au jeu (pont `objects.js` : `ent()` type l'entité par `getType`, `ENTITY_TURRET` = 3). Encyclopédie « Tourelles » : `isStatic` ou `getType`.
 */
declare const Turret: abstract new (...args: never[]) => Entity

declare const Field: FieldApi

declare const Debug: DebugApi

interface ColorApi {
	rgb(red: number, green: number, blue: number): number
}

interface SystemApi {
	readonly operations: number
	readonly maxOperations: number
	readonly instructionsCount: number
	readonly usedRAM: number
	readonly maxRAM: number
}

/**
 * Registres : stockage persistant de l'IA, par poireau, d'un combat au suivant (pont `objects.js` du moteur : `Registers.get/set/delete/all`
 * → `getRegister`, `setRegister`, `deleteRegister`, `getRegisters` ; `doc.md` du moteur : « registers persist from one fight to the next » ;
 * lisibles et inscriptibles dans `beforeFight()`, `TestHooksFight`). Doc LeekScript (non revérifiée dans le moteur) : clé de 100 caractères
 * au plus, valeur de 5 000 au plus, 100 registres au plus ; `get` rend null pour une clé absente ; `set` rend faux si l'écriture est refusée.
 */
interface RegistersApi {
	get(key: string): string | null
	set(key: string, value: string): boolean
	delete(key: string): boolean
	all(): Record<string, string>
}

declare const Registers: RegistersApi

declare const Color: ColorApi

declare const System: SystemApi

/**
 * Messages d'équipe (doc officielle : `leekwars.d.ts` du client, github.com/leek-wars/leek-wars `public/leekwars.d.ts` : classe
 * `Message`, objet `Network`, espace `Message.Type` ; pages sendAll, sendTo, getMessages). Doc LeekScript : `sendAll` coûte
 * 40 opérations, `sendTo` 15 ; un message est effacé à la fin du tour de son destinataire ; 200 messages alliés au plus entre deux tours.
 */
declare class Message {
	/** Tableau brut [auteur, type, params]. */
	readonly raw: any[]
	/** Entité alliée qui a envoyé le message. Toujours définie. */
	readonly author: Entity
	/** Type du message (Message.Type.*). */
	readonly type: Message.Type
	readonly params: any
}

declare namespace Message {
	type Type = number
	namespace Type {
		const ATTACK: Message.Type
		const BUFF_AGILITY: Message.Type
		const BUFF_MP: Message.Type
		const BUFF_STRENGTH: Message.Type
		const BUFF_TP: Message.Type
		const CUSTOM: Message.Type
		const DEBUFF: Message.Type
		const HEAL: Message.Type
		const MOVE_AWAY: Message.Type
		const MOVE_AWAY_CELL: Message.Type
		const MOVE_TOWARD: Message.Type
		const MOVE_TOWARD_CELL: Message.Type
		const SHIELD: Message.Type
	}
}

declare const Network: {
	/** Envoie un message typé (Message.Type.*) à une entité alliée ; true si l'envoi a été effectué. */
	sendTo(entity: Entity | number, type: Message.Type, params: any): boolean
	/** Envoie un message typé à toutes les entités alliées. */
	sendAll(type: Message.Type, params: any): void
	/** Messages reçus (de `entity` seulement si fourni). */
	getMessages(entity?: Entity | number): Message[]
}

declare const Weapon: {
	readonly pistol: Weapon
}

declare const Chip: {
	readonly bandage: Chip
}

declare const Effect: {
	readonly DAMAGE: number
	readonly POISON: number
	readonly HEAL: number
	readonly ABSOLUTE_SHIELD: number
	readonly RELATIVE_SHIELD: number
	/**
	 * Boucliers bruts, sans la résistance du lanceur (`EFFECT_RAW_ABSOLUTE_SHIELD` = 37, `EFFECT_RAW_RELATIVE_SHIELD` = 54) et bouclier volé
	 * (`EFFECT_STEAL_ABSOLUTE_SHIELD` = 29) : moteur `Effect.java`, `EffectRawAbsoluteShield`, `EffectRawRelativeShield`, `EffectStealAbsoluteShield`.
	 * Optionnels : absents des objets factices des tests.
	 */
	readonly RAW_ABSOLUTE_SHIELD?: number
	readonly RAW_RELATIVE_SHIELD?: number
	readonly STEAL_ABSOLUTE_SHIELD?: number
	/**
	 * Soin brut (`EFFECT_RAW_HEAL` = 57, `EffectRawHeal` : sans sagesse), gain de vie max (`EFFECT_BOOST_MAX_LIFE` = 12, `EffectVitality` : vie
	 * max et PV) et nova vitalité (`EFFECT_NOVA_VITALITY` = 45, vie max seule) : `constant/get-all`, moteur `Effect.java`. Noms de l'objet `Effect`
	 * de l'API non vérifiés : optionnels, lus avec l'identifiant officiel en repli (`ItemCare.ts`).
	 */
	readonly RAW_HEAL?: number
	readonly BOOST_MAX_LIFE?: number
	readonly NOVA_VITALITY?: number
	/**
	 * Mise à mort (`EFFECT_KILL` = 16), vie max retirée (`EFFECT_NOVA_DAMAGE` = 30), état posé (`EFFECT_ADD_STATE` = 59), soin sur critique
	 * (`EFFECT_CRITICAL_TO_HEAL` = 58, passif d'arme) : `constant/get-all`. Noms de l'objet `Effect` non vérifiés : optionnels, lus avec
	 * l'identifiant officiel en repli (`RareEffects.ts`, fiche 145).
	 */
	readonly KILL?: number
	readonly NOVA_DAMAGE?: number
	readonly ADD_STATE?: number
	readonly CRITICAL_TO_HEAL?: number
	readonly DEBUFF: number
	/** `EFFECT_SUMMON` = 14 (types et constantes officiels). */
	readonly SUMMON: number
	/** `EFFECT_RAW_BUFF_STRENGTH` = 38 (types et constantes officiels). */
	readonly RAW_BUFF_STRENGTH: number
	readonly BUFF_STRENGTH: number
	readonly BUFF_AGILITY: number
	/** `EFFECT_RAW_BUFF_AGILITY` = 41 (types et constantes officiels). */
	readonly RAW_BUFF_AGILITY: number
	readonly BUFF_MP: number
	/** `EFFECT_RAW_BUFF_MP` = 31 (types et constantes officiels). */
	readonly RAW_BUFF_MP: number
	readonly BUFF_TP: number
	/** `EFFECT_RAW_BUFF_TP` = 32 (types et constantes officiels). */
	readonly RAW_BUFF_TP: number
	/**
	 * `EFFECT_BUFF_RESISTANCE` = 21 et `EFFECT_BUFF_WISDOM` = 22 (types et constantes officiels, × science du lanceur). Noms de l'objet `Effect`
	 * non vérifiés : optionnels, lus avec l'identifiant officiel en repli (`ShotPlan.ts`).
	 */
	readonly BUFF_RESISTANCE?: number
	readonly BUFF_WISDOM?: number
	/** `EFFECT_RAW_BUFF_RESISTANCE` = 42 (types et constantes officiels). */
	readonly RAW_BUFF_RESISTANCE: number
	/** `EFFECT_RAW_BUFF_WISDOM` = 44 (types et constantes officiels). */
	readonly RAW_BUFF_WISDOM: number
	/**
	 * Vulnérabilité relative (`Effect.VULNERABILITY`, 26) et absolue (`Effect.ABSOLUTE_VULNERABILITY`, 27) : `leekwars.d.ts` du client
	 * (« retire du bouclier relatif / absolu à une entité ») et moteur `Effect.java`. Optionnels : absents des objets factices des tests.
	 */
	readonly VULNERABILITY?: number
	readonly ABSOLUTE_VULNERABILITY?: number
	/** `EFFECT_RAW_BUFF_MAGIC` = 39 (`constant/get-all`, moteur `EffectRawBuffMagic`). Optionnel : lu avec l'identifiant officiel en repli. */
	readonly RAW_BUFF_MAGIC?: number
	/** `EFFECT_REMOVE_SHACKLES` = 49 (`constant/get-all`, moteur `EffectRemoveShackles`). Optionnel : lu avec l'identifiant officiel en repli. */
	readonly REMOVE_SHACKLES?: number
	/** `EFFECT_ATTRACT` = 46, `EFFECT_PUSH` = 51 (`constant/get-all`, moteur `Attack.applyOnCell`). Optionnels : identifiants officiels en repli. */
	readonly ATTRACT?: number
	readonly PUSH?: number
	/**
	 * `EFFECT_AFTEREFFECT` = 25 (contrecoup, `EffectAftereffect`), `EFFECT_REPEL` = 53 (répulsion), `EFFECT_STEAL_LIFE` = 61 (vol de vie,
	 * `EffectStealLife`) : `constant/get-all`. Noms de l'objet `Effect` non vérifiés : optionnels, identifiants officiels en repli.
	 */
	readonly AFTEREFFECT?: number
	readonly REPEL?: number
	readonly STEAL_LIFE?: number
	/** `Effect.RAW_BUFF_POWER` (52 : `leekwars.d.ts` du client, moteur `Effect.java`). Optionnel : absent des objets factices des tests. */
	readonly RAW_BUFF_POWER?: number
	/** `Effect.LIFE_DAMAGE` (28 : `leekwars.d.ts` du client, moteur `Effect.java`, `EffectLifeDamage`). Optionnel : absent des objets factices. */
	readonly LIFE_DAMAGE?: number
	/** `Effect.DAMAGE_RETURN` (20 : `FightConstants.java` `EFFECT_DAMAGE_RETURN`, `EffectDamageReturn`). Optionnel : absent des objets factices. */
	readonly DAMAGE_RETURN?: number
}
