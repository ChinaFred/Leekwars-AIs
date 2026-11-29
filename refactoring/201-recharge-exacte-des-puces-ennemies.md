---
id: "201"
titre: "Lire la recharge exacte des puces ennemies"
couloir: ENN
priorite: P1
moteur: opus
reflexion: high
taille: S
depend_de: [02]
parallele_avec_precedente: oui
etat: a-faire
---
# 201 · Lire la recharge exacte des puces ennemies

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (119) | Oui : premier du couloir ENN, indépendant du couloir FSC. |
| Dépend de | 02 |
| Débloque | 202 |
| Couloir | ENN — Modèle de l'ennemi et carte de danger (`src/Classes/Context/`, `src/Brain/TurnObservation.ts`) |
| Priorité | P1 — à faire d'abord |
| Taille | S (moins d'une demi-journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

La carte de danger retire à tort une puce ennemie qui sera prête à son prochain tour (Venin relancé au combat 55084887 tour 8 : danger annoncé 0, 249 PV subis). Lire la recharge avec `chip.currentCooldownOf(ennemi)` : prête si la valeur est inférieure ou égale à 1.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

### Constat 1 — confirmé avec corrections, gravité majeure, effort S

Source : vérification « modele-ennemi », verdict 1 ; constats d'audit : observation-3, carte-danger-1.

**Ce qui est établi.** La mémoire pose la recharge d'une puce ennemie au tour où J'OBSERVE l'usage, retire 1 par tour et ne la dit prête qu'à 0 (`isChipReady`), alors que le moteur la rend utilisable dès que la valeur lue hors de son tour est <= 1. La carte, qui prévoit le PROCHAIN tour ennemi, retire donc à tort une puce de recharge 1 juste après chaque usage (Venin : danger 0) et une puce de recharge C au tour exact où elle revient. Le jeu donne la valeur exacte : getCooldown(chip, entité), exposé en TypeScript par `chip.currentCooldownOf(entity)`. À corriger dans le constat : les tests cités (threat-map.test.mjs:630, :886, :1024) ne figent PAS le décalage ; Motivation n'a aucun effet sur le danger du tour.

**Ampleur.** MESURÉ dans fight.json (scripts/cooldown_count.py, 443 combats) : 980 usages ennemis d'une puce de la carte à recharge >= 1 détectable ; 577 relances exactement au tour R+C, dans 123 combats : protéine 411 (165 combats), motivation 154, stéroïde 6, venin 5 (6 combats, 13 usages). MESURÉ par rejeu : la recharge exacte change au moins une case dans 426 tours sur 4 800 (8,9 %, 122 combats), 412 fois à la hausse (sens dangereux), écart relatif médian 17 % ; sur la case où Kassbi finit : 117 tours (2,4 %, 68 combats), médiane +17 dégâts (11 %), p90 +51 ; 2 tours passent de 0 à un danger réel (55084887 t8 : 249,4, réalisé ; 55080653 t8 : 157,5, non réalisé). DÉDUIT : Motivation (4 PT pour +2) ne peut pas augmenter le plan du tour, le défaut ne joue que pour les boosts de force et les poisons. Sens inverse (puces instantanées jamais suivies, comptées prêtes à tort : stalactite, plasma, météorite) : 31 tours ennemis, 18 tours de carte. Limite du rejeu : les puces des bulbes ennemis ne sont pas dans fight.json, ces chiffres sont des minorants.

### Constat 2 — nouveau, trouvé pendant la vérification

Source : vérification « modele-ennemi », constat nouveau 1.

**Ce qui est établi.** Deux tests figent ou masquent les défauts du lot : l'assertion Venin impose la règle de recharge fausse, et le test d'équivalence ne voit pas l'élagage de dominance

**Emplacements.** tests/threat-map.test.mjs:1049, tests/threat-map-equivalence.test.mjs:199, tests/threat-map.test.mjs:1010, tests/reachable-cells.test.mjs:351

**Effet.** Un développeur qui corrige la recharge ou les PT/PM verra ces tests échouer et pourrait conclure à une régression ; à l'inverse, la suppression ou le maintien du filtre de dominance n'est protégé par aucun test.

## Travail demandé

**Pour le constat 1.** Dans `EnemyMemory.enemyInputs`, pour les puces offensives et de boost : prête si `chip.currentCooldownOf(enemy) <= 1` (30 ops par puce retenue, moins de 300 ops par ennemi). Sans la méthode (mocks) : garder le suivi par effets avec la même règle (nouvelle méthode `isChipReadyNextTurn` : reste <= 1), sans toucher à `isChipReady` qui sert à l'attribution du tour passé. Aucun seuil ajouté : c'est une lecture exacte de l'état du moteur. Mettre à jour docs/strategies.md (ligne « Cooldowns ») et docs/observation-et-faisceau.md.

**Pour le constat 2.** Dans le commit de la recharge : réécrire l'assertion Venin (82,5, puis absente seulement quand la valeur lue est >= 2). Dans le commit des PT/PM : remplacer les trois tests du maximum vu par des tests « valeur courante moins buffs expirants ». Dans le commit de la dominance : retirer l'élagage de l'oracle et ajouter le cas pistolet, magnum, flamme (155).

## Tests de régression attendus

- **Constat 1.** tests/threat-map.test.mjs : ennemi à Venin seul (recharge 1) qui relance à chaque tour, avec `currentCooldownOf` rendant 1 : le danger de ma case reste 17,5 x 3 x (1 + magie/100) aux tours 2 à 5 (aujourd'hui 0). Second cas sans `currentCooldownOf` (repli par effets) : même attente. Troisième : puce de recharge 3 lue à 2 : absente de la carte ; lue à 1 : présente.

## Risques et points d'attention

- **Constat 1.** Faible. Le danger monte sur environ 9 % des tours (médiane 17 %) : un peu plus de prudence face aux ennemis à protéine. À faire avant la correction des PT/PM, qui retire de la prudence. L'assertion Venin existante doit être réécrite dans le même commit.

## Fichiers concernés (prévision)

- src/Classes/Context/EnemyMemory.ts
- types/leekwars.d.ts
- tests/ (assertion Venin à réécrire)
- docs/strategies.md
- docs/observation-et-faisceau.md

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `fix(observation): une puce ennemie prête à son prochain tour reste dans la carte de danger`

## Hors périmètre

- Les PT et PM de l'ennemi : fiche 203.

## Critères de fin

- L'assertion Venin qui fige la règle fausse est réécrite, pas supprimée.
- À faire avant la fiche 203.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Moteur relu par GET. classes/ChipClass.java:46-58 : getCooldown(ai, chip_id, Object v) prend l'entité par `ai.getFight().getEntity(id)`, sans contrôle d'équipe, et rend `state.getCooldown(l, chip)`, la valeur brute stockée. state/Entity.java : addCooldown pose C à l'usage ; startTurn (l.989-997) appelle applyCoolDown, et decrementOrRemove (l.1286-1296) RETIRE toute valeur <= 1. Donc valeur lue à mon tour <= 1 = utilisable à son prochain tour, dans les deux ordres de jeu. Recharge d'équipe (décomptée en fin de manche) : seulement les puces de bulbe (chip/get-all), aucune puce de dégâts, de poison ou de boost. resources/polyglot/objects.js:234 : `currentCooldownOf(entity) { return F.getCooldown(this.id, eid(entity)) }` ; doc des fonctions : getCooldown [chip, entity], 30 ops. Sondes relancées (carte-danger/probe_cooldown.mjs, probe_cooldown2.mjs, observation/probe_memory.mjs cas C) : mêmes sorties (Venin 210 puis 0 aux tours 2 à 5 ; protéine 52,5 pour 66,5). Rejeu des 4 800 tours de Kassbi des 406 combats archivés avec le dist actuel (scripts/replay.mjs, positions, PT/PM et recharges reconstruits de fight.json ; cases atteignables identiques au journal dans 4 676 tours sur 4 680) : combat 55084887 tour 8, Venin lancé au tour 7, carte actuelle 0 sur la case où Kassbi finit, 249,4 avec la recharge du moteur, et l'ennemi relance Venin sur cette case au tour 8. Tests : `run()` après `startCooldown` d'une puce de recharge 3 ou 5 reste « pas prête » avec la règle <= 1 ; c'est l'assertion Venin de tests/threat-map.test.mjs:1049-1051 (« Venin en cooldown : arme seule », 45) qui fige la règle fausse, et tests/enemy-memory.test.mjs:214-215 fige `isChipReady` (sens « prête maintenant », à garder).

</details>

<details>
<summary>Constat 2</summary>

(1) tests/threat-map.test.mjs:1049-1051 : `startCooldown(venom)` (recharge 1) puis danger attendu 45, « Venin en cooldown : arme seule » ; d'après state/Entity.java (decrementOrRemove retire toute valeur <= 1 au début du tour du lanceur), Venin est relançable au tour suivant : la valeur juste est 17,5 x 3 + 2 x 15 = 82,5. Ce test a été écrit avec le correctif du poison pur et grave donc le défaut que le rejeu montre au combat 55084887 tour 8 (0 pour 249,4). (2) Copie de tests/threat-map-equivalence.test.mjs lancée contre un dist où `dominates` rend toujours faux (scripts/tme-nodom.test.mjs) : 24 tests sur 24 passent ; l'oracle applique le même élagage (l.199-206) et aucun monde tiré n'atteint le cas. (3) threat-map.test.mjs:1010 et :1013-1021 et reachable-cells.test.mjs:351-354 posent `enemy.tp = 4` ou 0 comme « PT restants » lus à mon tour, situation que le moteur ne produit pas (Entity.endTurn).

</details>
