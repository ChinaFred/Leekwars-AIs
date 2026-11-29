---
id: "206"
titre: "Quatre petites exactitudes de la carte de danger"
couloir: ENN
priorite: P2
moteur: sonnet
reflexion: high
taille: S
depend_de: [205]
parallele_avec_precedente: non
etat: a-faire
---
# 206 · Quatre petites exactitudes de la carte de danger

| | |
|---|---|
| Moteur | **Sonnet** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (205) | Non : même couloir. |
| Dépend de | 205 |
| Débloque | 207 |
| Couloir | ENN — Modèle de l'ennemi et carte de danger (`src/Classes/Context/`, `src/Brain/TurnObservation.ts`) |
| Priorité | P2 — après les premières mesures |
| Taille | S (moins d'une demi-journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Quatre défauts vrais mais rares, chacun d'une ligne à quelques lignes : nombre d'ennemis vivants passé au repli, plafond de cases porté à la taille de la carte, filtre de « dominance » supprimé, ennemi mort retiré de la carte calculée pour un allié.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

### Constat 1 — confirmé, gravité mineure, effort S

Source : vérification « modele-ennemi », verdict 5 ; constats d'audit : observation-9, carte-danger-14.

**Ce qui est établi.** `ThreatMap.enemyCount` vaut le nombre d'ennemis ARMÉS passés à `buildThreatMap` (`enemyInputs` saute ceux sans item offensif prêt), alors que le repli gelé le compare au nombre d'ennemis VIVANTS : dès qu'un vivant n'est pas armé, le plan conjoint lève « stale/inconsistent enemy count » et le plan B traite le danger comme inconnu. Le livre ne lit pas ce champ.

**Ampleur.** MESURÉ : 3 replis dans 3 combats sur 443 ; les 14 tours récents sans effet (le livre a joué). Ne touche que le repli gelé (correction de bug permise). Se cumule avec le défaut de recharge : un ennemi au seul Venin cru en recharge sort de la carte et fait tomber le compte.

### Constat 2 — confirmé, gravité mineure, effort S

Source : vérification « modele-ennemi », verdict 8 ; constats d'audit : observation-13.

**Ce qui est établi.** `MAX_REACHABLE_CELLS` = 500 est inférieur aux 613 cases de la carte : une zone ennemie de plus de 500 cases est marquée tronquée, `ThreatMap.inputsTruncated` devient vrai et le livre rend la main (« truncated data ») à chaque tour tant que l'ennemi garde ces PM.

**Ampleur.** MESURÉ : 0 troncature dans l'archive ; marge de 10 cases dans un seul combat. Défaut latent, effet nul aux niveaux joués ; contre un boss à très gros PM sur une carte peu encombrée, repli gelé à tous les tours.

### Constat 3 — confirmé avec corrections, gravité mineure, effort S

Source : vérification « modele-ennemi », verdict 6 ; constats d'audit : carte-danger-6.

**Ce qui est établi.** Le filtre `dominates` (ThreatMap.ts:526-533, appliqué l.639-643) écarte une arme sur la comparaison des dégâts de chaque arme SEULE, alors que le plan réel est un sac à dos arme plus puces : une arme écartée, y compris l'équipée, peut laisser des PT qu'une puce remplit. Le défaut de logique est réel ; son effet en conditions réelles est nul dans l'archive, contrairement à l'impact annoncé (« sur l'équipement le plus courant »).

**Ampleur.** MESURÉ : 0 tour sur 4 800 ; 7 équipements réels sur 222 exposés en théorie, au plus 16 %. Sens dangereux mais marginal aux niveaux joués.

### Constat 4 — confirmé, gravité mineure, effort S

Source : vérification « modele-ennemi », verdict 4 ; constats d'audit : observation-8, carte-danger-7.

**Ce qui est établi.** `updateAllyContext(ally, turn, null, …)`, appelé par le chef en fin de tour pour le plan d'un allié ou d'un bulbe, repart de `threatInputs` (ennemis du DÉBUT de mon tour) sans retirer ceux que je viens de tuer : leur part de danger reste dans la carte de l'allié, et le faisceau de l'allié ne la retire jamais (le mort n'est pas dans son état).

**Ampleur.** MESURÉ dans fight.json : 322 mises à mort pendant un tour de Kassbi ; 49 avec d'autres ennemis encore vivants ; 1 seule avec un allié ou un bulbe vivant pour qui un plan est calculé (55084979). Sens : danger surestimé pour l'allié (recul ou protection inutile, case jugée mortelle à tort pour un bulbe à peu de PV), jamais dangereux. DÉDUIT : avec un bulbe invoqué à chaque combat, plafond de l'ordre de 1 % des tours (les 49 cas).

## Travail demandé

**Pour le constat 1.** Passer à `buildThreatMap` le nombre d'ennemis vivants distincts reçus par `updateThreatMap` / `updateAllyContext` (option `enemyCount`, défaut `enemies.length`) ; le nombre d'armés reste dans `ThreatUpdate.enemies` pour la ligne `[Threat]`. Les lecteurs gelés ne changent pas.

**Pour le constat 2.** Porter le plafond à 613 (ou à la taille réelle de la carte) : une zone qui couvre toute la carte est complète. Mettre à jour le commentaire qui justifie 500.

**Pour le constat 3.** Supprimer le filtre (et `weaponOnlyDamage`) plutôt que de le raffiner : c'est le plus simple et la carte devient exacte sur ce point ; retirer le même élagage de l'oracle `naiveBest` de tests/threat-map-equivalence.test.mjs et la mention de docs/strategies.md:223. À faire en passant, pas en priorité.

**Pour le constat 4.** Dans la branche `enemies === null`, ne garder de `threatInputs` que les ids encore vivants : `contextForAlly` passe déjà `aliveEnemies()` dans `field`, en extraire l'ensemble d'ids. Une ligne de filtre.

## Tests de régression attendus

- **Constat 1.** Poireau ennemi armé et bulbe de soin vivant : `getThreatMap().enemyCount` = 2 et `evaluateTacticalPlans` ne lève plus « stale/inconsistent enemy count ».
- **Constat 2.** tests/reachable-cells.test.mjs : entité à 60 PM sur une carte vide de 613 cases : `truncated` faux et 613 cases (aujourd'hui tronquée à 500).
- **Constat 3.** buildThreatMap : ennemi à 11 PT, force 100, pistolet équipé, magnum en réserve, flamme, à distance 4 : danger 155 (flamme x 2 + pistolet), 130 aujourd'hui.
- **Constat 4.** tests/enemy-memory ou team-plans : le chef calcule sa carte, un ennemi passe à 0 PV, puis `updateAllyContext(ally, turn, null, …)` : aucune part de cet ennemi dans `breakdownAt` de la case de l'allié (aujourd'hui 52,5).

## Risques et points d'attention

- **Constat 1.** Faible : le repli gelé retrouve le plan conjoint dans des tours où il jouait le plan B ; deux assertions de tests de coffres à ajuster (0 devient 1).
- **Constat 2.** Nul en comportement. Un ennemi à plus de 500 cases de tir coûte cher à la carte de danger (paires proportionnelles aux cases de tir) : le plafond d'opérations de la carte coupera à sa place, avec le même repli. À dire dans le commentaire.
- **Constat 3.** Coût en opérations : quelques plans de plus par signature (paires et lignes de vue inchangées ; +17 % de temps processeur sous Node sur le rejeu, bruit compris ; non mesuré en opérations du jeu). Aucun test existant ne casse.
- **Constat 4.** Nul sur le chemin du chef. Coût en opérations en baisse (un parcours ennemi de moins).

## Fichiers concernés (prévision)

- src/Classes/Context/ThreatMap.ts
- src/Brain/TurnObservation.ts
- tests/threat-map-equivalence.test.mjs
- docs/strategies.md

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `fix(danger): le nombre d'ennemis de la carte est celui des vivants`
- `fix(danger): plafond de cases à la taille de la carte`
- `fix(danger): retire le filtre de dominance des armes`
- `fix(danger): un ennemi tué ce tour sort de la carte d'un allié`

## Hors périmètre

- L'attribution des frappes à plusieurs ennemis (posture) : ne rien faire.

## Critères de fin

- Le quatrième commit est sans objet si la fiche 304 supprime les plans calculés pour les bulbes : le dire et le sauter.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Code relu : EnemyMemory.ts:363-365 (`continue`), ThreatMap.ts:1170 (`enemyCount: enemies.length`), commentaire du champ l.306 qui dit le contraire, TacticalPlanner.ts:164, ReservePlan.ts:216. Sonde observation/probe_memory.mjs cas A relancée : 2 vivants, enemyCount 1, plan conjoint null. Journaux recomptés (scripts/logscan.py et un second script) : 17 tours sur 4 974 ont moins d'armés que de vivants (5 combats : 54931579, 54931870, 54982229, 55085310, 55085315) ; 3 lignes « stale/inconsistent enemy count ». Des tests figent le comptage actuel : tests/chest-danger-fights.test.mjs:201 et tests/chests-planning.test.mjs:146 (enemyCount 0 avec un ennemi sans item).

</details>

<details>
<summary>Constat 2</summary>

Code relu : ReachableCells.ts:17 et :169-172, ThreatMap.ts:1123-1125, BookPlanner.ts:155-158. Journaux recomptés (scripts/logscan.py, 4 985 lignes `[Reachable]`) : plus grande zone 490 cases (« enemy#9 », 48 PM, combat de boss 54979777), aucune zone tronquée. 613 = 35 x 18 - 17, vérifié.

</details>

<details>
<summary>Constat 3</summary>

Sondes relancées (probe_dominance2.mjs : 59 cas sur 4 000 tirages ALÉATOIRES d'armes, pire 130 pour 155). J'ai copié dist/ dans mon dossier et neutralisé `dominates` (dist-nodom) : le pire cas de l'auditeur donne bien 130 avec, 155 sans. Puis conditions réelles : (1) rejeu des 4 800 tours de Kassbi : AUCUNE case ne change sans le filtre ; (2) scripts/dom_check.mjs : sur les 222 équipements ennemis distincts à 2 armes de dégâts ou plus de l'archive, 7 seulement sont sensibles dans au moins une configuration (arme équipée, PT, distance 1 à 12), chacun vu dans 1 ou 2 combats, écart maximal 16 % (pistolet, magnum, flamme à 11 PT, combat 55084846), surtout aux distances 1 et 2. Coût : paires (554 229) et lignes de vue (465 449) identiques avec et sans filtre ; le filtre ne rapporte donc rien de mesurable. Tests : la copie du test d'équivalence lancée contre dist-nodom passe 24 sur 24 : ni la présence ni l'absence du filtre n'est couverte (l'oracle l'applique aussi, l.199-206).

</details>

<details>
<summary>Constat 4</summary>

Code relu : EnemyMemory.ts:402-405 (branche `enemies === null` : `this.threatInputs?.map(...)` sans filtre de vie), TurnObservation.ts:368-376 (`contextForAlly`), TeamPlans.ts:230-232. BookBeam.ts:501-505 : `stateDanger` ne retire que les parts de `facts.dead`, ennemis morts DANS l'état simulé ; BookPlanner.ts:206-209 construit `root.enemies` avec les vivants seulement. Sondes relancées : carte-danger/probe_ally.mjs (52,5 après la mort de B, 0 dans la carte que l'allié calcule lui-même) et observation/probe_memory.mjs cas D (146,3 avant et après).

</details>
