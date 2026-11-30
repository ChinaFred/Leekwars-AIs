---
id: "201"
titre: "Lire la recharge exacte des puces ennemies"
couloir: ENN
priorite: P1
moteur: opus
reflexion: high
taille: S
depend_de: [02, 06]
parallele_avec_precedente: oui
autres_couloirs: []
decision_eleveur: non
etat: a-faire
---
# 201 · Lire la recharge exacte des puces ennemies

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (120) | Oui : premier du couloir ENN, indépendant du couloir FSC. Attend 02 et 06. |
| Dépend de | 02, 06 |
| Débloque | 203 |
| Couloir | ENN — Modèle de l'ennemi et carte de danger (`src/Classes/Context/`, `src/Brain/TurnObservation.ts`) |
| Priorité | P1 — à faire d'abord |
| Taille | S (moins d'une demi-journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

La carte de danger retire à tort une puce ennemie qui sera prête à son prochain tour (Venin relancé au combat 55084887 tour 8 : danger annoncé 0, 249 PV subis). Lire la recharge avec `chip.currentCooldownOf(ennemi)` : prête si la valeur est inférieure ou égale à 1.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

Chemins abrégés : `EnemyMemory.ts` et `EnemyProfile.ts` sont sous `src/Classes/Context/`, `BookSummon.ts` sous `src/Classes/Plannification/`. Les combats cités sont dans `LWGarden/Data/fights/<id>/` (`fight.json`, `logs.json`). « C » est la recharge de base d'une puce (`chip.cooldown`), « R » le tour où l'ennemi la lance.

### Constat 1 — confirmé avec corrections, gravité majeure, effort S

Source : vérification « modele-ennemi », verdict 1 ; constats d'audit : observation-3, carte-danger-1.

**Ce qui est établi.**

- La mémoire suit elle-même la recharge d'une puce ennemie. Elle pose C au tour où j'observe l'usage (`EnemyProfile.startCooldown`), retire 1 par tour (`advanceTo`) et ne dit la puce prête qu'à 0 (`isChipReady`).
- Le moteur retire toute recharge inférieure ou égale à 1 au début du tour du lanceur. Une valeur de 1 ou moins lue à mon tour veut donc dire « utilisable à son prochain tour », dans les deux ordres de jeu.
- La carte de danger prévoit ce prochain tour, mais elle filtre les puces avec `isChipReady` (`EnemyMemory.enemyInputs`, lignes 359 et 362). Elle retire donc à tort une puce de recharge 1 juste après chaque usage (Venin : danger 0), et une puce de recharge C au tour exact où elle revient.
- Le jeu donne la valeur exacte : `chip.currentCooldownOf(entité)`, 30 opérations, sans contrôle d'équipe côté moteur. La méthode est déjà déclarée, optionnelle, dans `types/leekwars.d.ts` (ligne 107), et déjà employée pour mes bulbes dans `BookSummon.ts` (ligne 139).
- Dans l'autre sens, une puce à dégâts instantanés (stalactite, plasma, météorite) n'est jamais suivie par la mémoire : elle est comptée prête même quand elle est en recharge.
- Les tests existants de puce en recharge (`tests/threat-map.test.mjs`, tests des lignes 630, 886 et 1024 : recharges 3 et 5) ne figent pas le décalage. Ils restent vrais avec la règle « 1 ou moins ».
- Motivation (4 PT dépensés pour 2 PT gagnés) ne peut pas augmenter les dégâts du tour. Le défaut ne compte que pour les boosts de force et les poisons (déduit).

**Ampleur.**

- Mesuré dans `fight.json`, 443 combats (`refactoring/sondes/modele-ennemi/scripts/cooldown_count.py`) : 980 usages ennemis d'une puce de la carte à recharge 1 ou plus, détectables par la mémoire. 577 relances ont lieu exactement au tour R + C, dans 123 combats : protéine 411 (puce lancée par un ennemi dans 165 combats), motivation 154, stéroïde 6, venin 5 (venin : 6 combats, 13 usages).
- Mesuré par rejeu des 4 800 tours de Kassbi de 406 combats archivés (`refactoring/sondes/modele-ennemi/scripts/replay.mjs`) : la recharge exacte change au moins une case dans 426 tours (8,9 %, 122 combats), 412 fois à la hausse (le sens dangereux), écart relatif médian 17 %.
- Mesuré, même rejeu, sur la case où Kassbi finit son tour : 117 tours (2,4 %, 68 combats), médiane +17 dégâts (11 %), 9e décile +51. Deux tours passent de 0 à un danger réel : 55084887 tour 8 (249,4, coup réalisé) et 55080653 tour 8 (157,5, coup non réalisé).
- Mesuré, sens inverse (puces instantanées comptées prêtes à tort) : 31 tours ennemis, 18 tours de carte.
- Limite : les puces des bulbes ennemis ne sont pas dans `fight.json`. Ces chiffres sont des minorants.

### Constat 2 — nouveau, trouvé pendant la vérification

Source : vérification « modele-ennemi », constat nouveau 1.

**Ce qui est établi.** Un test existant impose la règle de recharge fausse. Dans `tests/threat-map.test.mjs`, le test « a ready pure poison chip (Venom) counts mean x turns x (1 + magic / 100)… » (ligne 1038) pose la recharge du Venin (recharge 1) par `startCooldown(venom)` (ligne 1052), puis attend un danger de 45 avec le message « Venin en cooldown : arme seule » (ligne 1054). D'après le moteur, le Venin est relançable au tour suivant : la valeur juste est 17,5 × 3 + 2 × 15 = 82,5. Ce test grave le défaut que le rejeu montre au combat 55084887 tour 8 (0 annoncé, 249,4 avec la recharge du moteur).

**Emplacement.** `tests/threat-map.test.mjs`, lignes 1052 à 1054.

**Effet.** Qui corrige la recharge voit ce test échouer et peut conclure à une régression.

Le même constat de l'étude relève deux autres tests, qui ne sont pas à traiter ici : les trois tests du « maximum vu » des PT et PM (fiche 203), et l'oracle du test d'équivalence de la carte, qui applique le même élagage de dominance que le code (fiche 206).

## Travail demandé

Un seul commit. La fiche 02 doit être intégrée avant de commencer.

1. Écrire d'abord les tests de la section suivante dans `tests/threat-map.test.mjs`. Les voir échouer.
2. Dans `EnemyProfile.ts`, ajouter une méthode `isChipReadyNextTurn(chip)` : vraie quand la recharge suivie (`getCooldown(chip)`) vaut 1 ou moins.
3. Ne pas toucher à `isChipReady`, `getCooldown`, `startCooldown` ni `advanceTo`. `isChipReady` veut dire « prête maintenant » : elle sert à attribuer le coup du tour passé (`EnemyMemory.attributeDamage`, ligne 660) et reste figée par `tests/enemy-memory.test.mjs` (lignes 214-215).
4. Dans `EnemyMemory.enemyInputs` (lignes 347 à 381), remplacer `profile.isChipReady(chip)` dans les deux filtres, celui des puces offensives (ligne 359) et celui des boosts (ligne 362), par « prête à son prochain tour » :
   - si `chip.currentCooldownOf` est une fonction et rend un nombre : prête quand `chip.currentCooldownOf(enemy) <= 1` ;
   - sinon (objets factices des tests, valeur non numérique) : `profile.isChipReadyNextTurn(chip)`.
   Le test `typeof chip.currentCooldownOf === "function"` de `BookSummon.ts` (ligne 139) sert de modèle.
5. Garder la lecture de la recharge en dernier dans chaque filtre, après le test sur les caractéristiques de la puce : la lecture coûte 30 opérations par puce retenue, moins de 300 par ennemi.
6. Ne rien ajouter d'autre : ni seuil, ni marge. C'est une lecture exacte de l'état du moteur.
7. `types/leekwars.d.ts` : rien à ajouter, `currentCooldownOf` y est déjà (ligne 107). La laisser optionnelle, les objets factices des tests ne l'ont pas.
8. Réécrire l'assertion Venin décrite au constat 2 (voir « Tests de régression attendus »). Ne pas la supprimer.
9. Corriger le commentaire de `EnemyMemory.updateThreatMap` qui dit « puces = connues, prêtes (`isChipReady`) » (ligne 308).
10. Documents, dans le même commit :
    - `docs/strategies.md`, section « Mémoire de l'adversaire », ligne « Cooldowns » (ligne 193), et section « Carte de danger », lignes « Puces » et « Boosts adverses » (lignes 214-215, « prêtes selon la mémoire ») ;
    - `docs/observation-et-faisceau.md`, section 1, étape 4 « Carte de danger ».
    `docs/strategies.md` est à 250 lignes pour un budget de 250 : modifier en place, sans ajouter de ligne.
11. Incrémenter `// file version: N` de `EnemyMemory.ts` et de `EnemyProfile.ts`. Ajouter une ligne à `ChangeLog.md` (200 caractères au plus).

## Tests de régression attendus

Tous dans `tests/threat-map.test.mjs` (existe). Les aides `memoryScenario` et `run` du fichier (lignes 968 à 989) suffisent. Une puce factice reçoit la valeur du moteur par un champ `currentCooldownOf: () => valeur`.

- **Venin relancé à chaque tour, valeur du moteur.** Ennemi dont la seule puce est le Venin (poison 15-20 sur 3 tours, 4 PT, recharge 1). À chaque tour la mémoire note l'usage (`startCooldown`) et `currentCooldownOf` rend 1. Attendu : le danger de ma case reste 17,5 × 3 × (1 + magie/100) aux tours 2 à 5. Échoue aujourd'hui : 0 (établi par la sonde de l'étude).
- **Même scénario sans `currentCooldownOf`** (repli sur la recharge suivie par la mémoire). Même attente. Échoue aujourd'hui : 0.
- **La valeur du moteur passe devant la recharge suivie, dans les deux sens.** Puce de recharge 3 : usage noté par la mémoire (recharge suivie à 3) et `currentCooldownOf` qui rend 1, la puce est dans la carte ; aucun usage noté et `currentCooldownOf` qui rend 2, la puce est absente de la carte. Échoue aujourd'hui dans les deux cas (déduit par lecture du code : seule la recharge suivie est lue).
- **Test existant à réécrire.** Test de la ligne 1038, assertions des lignes 1052 à 1054. Après `startCooldown(venom)`, attendre 82,5 (17,5 × 3 + 2 tirs × 15), et non 45. Ajouter le cas où la valeur lue vaut 2 ou plus (`currentCooldownOf: () => 2`) : le Venin est alors absent et le danger vaut 45, l'arme seule.
- **Tests qui doivent rester verts sans y toucher.** `tests/threat-map.test.mjs`, tests des lignes 630, 886 et 1024 (recharges 3 et 5 posées par `startCooldown` : la puce reste absente) ; `tests/enemy-memory.test.mjs` lignes 214-215 (`isChipReady`) ; `tests/next-turn-value-fight-54965081.test.mjs` ligne 153 (protéine adverse en recharge).

## Risques et points d'attention

- **Effet attendu : faible et dans le sens prudent.** Le danger monte sur environ 9 % des tours (médiane 17 %, mesuré par rejeu) : un peu plus de prudence face aux ennemis à protéine. Dans l'autre sens, une puce instantanée réellement en recharge sort de la carte (18 tours de carte dans l'archive).
- **Ordre.** À faire avant la fiche 203 (PT et PM de l'ennemi), qui retire de la prudence.
- **Un seul chemin.** `enemyInputs` sert aussi à la carte calculée au tour d'un bulbe (`updateAllyContext`). La règle y est la même : hors du tour de l'ennemi, une valeur de 1 ou moins veut dire « prête à son prochain tour ».
- **Non vérifié en combat.** `currentCooldownOf` n'a servi jusqu'ici que pour mes propres bulbes. Pour un ennemi, la preuve est la lecture du moteur (`ChipClass.getCooldown` prend l'entité sans contrôle d'équipe) : c'est déduit, pas mesuré. Dire dans la réponse finale ce qu'il faut regarder au premier combat : un danger non nul face à une puce prête.
- **Sondes.** Les scripts de `refactoring/sondes/modele-ennemi/scripts/` sont des points de départ non maintenus : chemins absolus à adapter, module d'aide `lib.py` non conservé, copie modifiée de `dist/` et fichiers d'items lus par `replay.mjs` non conservés. Ils ne tournent pas tels quels ; les tests ci-dessus les remplacent.

## Fichiers concernés (prévision)

- `src/Classes/Context/EnemyMemory.ts` (`enemyInputs`, commentaire de `updateThreatMap`)
- `src/Classes/Context/EnemyProfile.ts` (`isChipReadyNextTurn`)
- `tests/threat-map.test.mjs` (trois cas ajoutés, assertion Venin réécrite)
- `docs/strategies.md`
- `docs/observation-et-faisceau.md`
- `ChangeLog.md`

`types/leekwars.d.ts` n'est pas à modifier : `currentCooldownOf` y est déjà déclarée.

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `fix(observation): une puce ennemie prête au prochain tour reste comptée`

## Hors périmètre

- Les PT et PM de l'ennemi : fiche 203.
- Les tests du « maximum vu » des PT et PM (fiche 203) et l'oracle du test d'équivalence de la carte (fiche 206), relevés par le même constat.
- Le suivi des recharges par la mémoire (`startCooldown`, `advanceTo`, `isChipReady`) : il reste tel quel, il sert à l'attribution des coups du tour passé et de repli sans `currentCooldownOf`.

## Critères de fin

- L'assertion Venin qui fige la règle fausse est réécrite, pas supprimée.
- À faire avant la fiche 203.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.
- Aucun fichier d'un autre couloir n'est touché.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Moteur relu par GET. classes/ChipClass.java:46-58 : getCooldown(ai, chip_id, Object v) prend l'entité par `ai.getFight().getEntity(id)`, sans contrôle d'équipe, et rend `state.getCooldown(l, chip)`, la valeur brute stockée. state/Entity.java : addCooldown pose C à l'usage ; startTurn (l.989-997) appelle applyCoolDown, et decrementOrRemove (l.1286-1296) RETIRE toute valeur <= 1. Donc valeur lue à mon tour <= 1 = utilisable à son prochain tour, dans les deux ordres de jeu. Recharge d'équipe (décomptée en fin de manche) : seulement les puces de bulbe (chip/get-all), aucune puce de dégâts, de poison ou de boost. resources/polyglot/objects.js:234 : `currentCooldownOf(entity) { return F.getCooldown(this.id, eid(entity)) }` ; doc des fonctions : getCooldown [chip, entity], 30 ops. Sondes relancées (carte-danger/probe_cooldown.mjs, probe_cooldown2.mjs, observation/probe_memory.mjs cas C ; scripts non conservés) : mêmes sorties (Venin 210 puis 0 aux tours 2 à 5 ; protéine 52,5 pour 66,5). Rejeu des 4 800 tours de Kassbi des 406 combats archivés avec le dist actuel (refactoring/sondes/modele-ennemi/scripts/replay.mjs, positions, PT/PM et recharges reconstruits de fight.json ; cases atteignables identiques au journal dans 4 676 tours sur 4 680) : combat 55084887 tour 8, Venin lancé au tour 7, carte actuelle 0 sur la case où Kassbi finit, 249,4 avec la recharge du moteur, et l'ennemi relance Venin sur cette case au tour 8. Tests : `run()` après `startCooldown` d'une puce de recharge 3 ou 5 reste « pas prête » avec la règle <= 1 ; c'est l'assertion Venin de tests/threat-map.test.mjs:1052-1054 (« Venin en cooldown : arme seule », 45) qui fige la règle fausse, et tests/enemy-memory.test.mjs:214-215 fige `isChipReady` (sens « prête maintenant », à garder).

</details>

<details>
<summary>Constat 2</summary>

(1) tests/threat-map.test.mjs:1052-1054 : `startCooldown(venom)` (recharge 1) puis danger attendu 45, « Venin en cooldown : arme seule » ; d'après state/Entity.java (decrementOrRemove retire toute valeur <= 1 au début du tour du lanceur), Venin est relançable au tour suivant : la valeur juste est 17,5 x 3 + 2 x 15 = 82,5. Ce test a été écrit avec le correctif du poison pur et grave donc le défaut que le rejeu montre au combat 55084887 tour 8 (0 pour 249,4). (2) Copie de tests/threat-map-equivalence.test.mjs lancée contre un dist où `dominates` rend toujours faux (scripts/tme-nodom.test.mjs, script non conservé) : 24 tests sur 24 passent ; l'oracle applique le même élagage (l.199-206) et aucun monde tiré n'atteint le cas. (3) threat-map.test.mjs:1010 et :1013-1021 et reachable-cells.test.mjs:351-354 posent `enemy.tp = 4` ou 0 comme « PT restants » lus à mon tour, situation que le moteur ne produit pas (Entity.endTurn).

</details>
