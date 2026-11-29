---
id: "307"
titre: "L'approche passive n'écarte plus le livre : le score décide d'avancer"
couloir: EQP
priorite: P2
moteur: fable
reflexion: xhigh
taille: L
depend_de: [306, 115, 106, 401]
parallele_avec_precedente: non
etat: a-faire
---
# 307 · L'approche passive n'écarte plus le livre : le score décide d'avancer

| | |
|---|---|
| Moteur | **Fable** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente (306) | Non : même couloir que 306, et elle attend le couloir FSC. |
| Dépend de | 306, 115, 106, 401 |
| Débloque | aucune |
| Couloir | EQP — Équipe, bulbes et déroulé du tour (`src/Team/`, `src/Brain/BookTurn.ts`, `ChestTrap.ts`, `TurnSpeech.ts`) |
| Priorité | P2 — après les premières mesures |
| Taille | L (plusieurs sessions) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Après 3 tours passifs, une règle à seuil joue une marche à la place du livre, sans employer un PT, puis confie le tir au repli gelé (43 tours dans 11 combats ; 208 PT inemployés sur 20 marches). Retirer ce court-circuit et faire porter l'avance par le score. À ne faire qu'après l'éclaireur d'approche (fiche 115) : retirée trop tôt, la règle laisse un livre qui n'avance pas.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

### Constat 1 — confirmé avec corrections, gravité moyenne, effort L

Source : vérification « heuristiques », verdict 2 ; constats d'audit : execution-repli-budget-6, combats-equipe-6, objectifs-en-combat-8, livre-preparation-16, carte-danger-15, observation-11.

**Ce qui est établi.** À partir de 3 tours passifs (`PASSIVE_APPROACH_TURNS`, PassiveApproach.ts:15 et :26), `passiveApproach` rend une marche (garde : danger < 0,75 × mes PV) et BookTurn.ts:84-85 ne lance pas le livre ; la marche ne porte aucun PT ; arrivé en zone de tir, BookTurn.ts:98-101 confie le tir au plan B gelé, qui compte les dégâts bruts. Famille 2 : la règle joue À LA PLACE du faisceau.

**Ampleur.** MESURÉ : 1,7 % des tours (3,4 % récents), 11 combats ; 208 PT inemployés sur 20 marches (55085902 T13, T14, T19 : bandage prêt non lancé à 188, 188 et 192 PV sur 218) ; 54 PT tirés à 0 dégât dans 2 combats. DÉDUIT par différence de médianes (50 tours contre 691, à 3 000 000 d'ops) : une tentative refusée coûte environ 150 000 ops (354 894 contre 201 064 hors planification). Effet sur l'issue des combats : non mesurable sans moteur local.

### Constat 2 — confirmé, gravité mineure, effort S

Source : vérification « heuristiques », verdict 9 ; constats d'audit : coherence-docs-code-12.

**Ce qui est établi.** Le repli dit « gelé » a reçu cinq commits depuis sa déclaration, dont deux ajoutent de la logique, et `stagnationEscape` (TacticalStagnation.ts) est appelé par `passiveApproach` avant le livre : une partie du code gelé est sur le chemin principal.

**Ampleur.** MESURÉ : 43 tours (1,7 %) décidés par ce code hors du rôle de repli.

## Travail demandé

**Pour le constat 1.** Deux temps. (1) S, bug du repli gelé, tout de suite : dégâts du plan B = dégâts nets coup par coup (`netDamage`), aucun tir à 0 net. (2) L, règle d'or : retirer l'appel de BookTurn.ts:84 et le `planAct` de :98-101 ; le livre joue toujours. Ce qui remplace la règle, dans le score : le progrès mesuré en distance de MARCHE vers une case de tir (au lieu de Manhattan), et la passivité comme facteur du poids du danger par le crochet existant (`riskScale` = min(duel, `StagnationTracker.riskFactor`)). Hypothèse de modèle inévitable, à écrire dans docs/strategies.md : « chaque tour sans dégât infligé réduit le poids du danger exposé », le danger étant un majorant. Préalable : la diversité du faisceau (faisceau-2), sans quoi le livre rend « ne fait rien ». `stagnationEscape` ne sert alors plus qu'au repli.

**Pour le constat 2.** Traiter l'approche passive par le score : le code gelé ne sert alors plus qu'au repli. D'ici là, écrire dans docs/strategies.md que TacticalStagnation et PassiveApproach sont sur le chemin principal.

## Tests de régression attendus

- **Constat 1.** Monde de tests/passive-approach-fight-55039476, 3 tours passifs ou plus, danger 100 sur toute case sauf la mienne : `turn()` journalise `[Book] chosen` (ni `book search skipped` ni `[Reserve]`), la distance de marche à la zone de tir diminue et un boost ou un soin prêt figure au plan. Plan B : cible à bouclier absolu 90, étincelle seule à portée : aucun lancer.

## Risques et points d'attention

- **Constat 1.** Retirer le court-circuit AVANT que le faisceau sache avancer rouvre le cycle de 55039476 (64 tours, nul) et laisse Poireautecteur sans un tir (55085902). Garder la règle tant que les tests de ces deux combats ne passent pas par le livre seul. Coût : une recherche du livre (médiane 22 % du maximum) remplace la route de marche (médiane 197 000 ops).
- **Constat 2.** Aucun.

## Fichiers concernés (prévision)

- src/Brain/BookTurn.ts
- src/Classes/Plannification/PassiveApproach.ts
- src/Classes/Plannification/BookObjective.ts
- src/Classes/Plannification/BookBeam.ts
- src/Classes/Plannification/BookStandoff.ts
- tests/
- docs/strategies.md
- docs/observation-et-faisceau.md

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `feat(livre): le progrès se mesure en distance de marche vers une case de tir`
- `fix(tour): l'approche passive ne remplace plus le livre`

## Hors périmètre

- Le temps (1) du premier constat (dégâts nets du plan B) : fiche 401.
- Garder la règle « au cas où » derrière le livre : c'est la règle à seuil qu'on retire.

## Critères de fin

- Préalables intégrés et mesurés : 115 (éclaireur), 106 (plan vide exécuté), 401.
- Rejouer sur le banc de la fiche 04 les combats 55039476 (cycle de 64 tours, nul) et 55085902 (aucun tir du livre en 22 tours) : le livre avance.
- L'hypothèse « chaque tour sans dégât infligé réduit le poids du danger exposé » est écrite dans `docs/strategies.md` avec sa justification (le danger est un majorant).
- Touche `BookObjective.ts`, `BookBeam.ts` et `PassiveApproach.ts` (couloir FSC) : ne pas intégrer pendant une fiche FSC en cours.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Recompte (counts.py, passive.py) : 43 tours dans 11 combats (34 Kassbi, 9 Poireautecteur), 1,7 % des 2 490 tours de livre, 25 sur 745 (3,4 %) sur 51a215f..2f97ffa. 20 marches seules : 0 PT sur 208. 23 tours tirés par le plan B : 210 PT sur 232, 1 199 dégâts, dont 6 tours à 0 dégât (55055291 T6-T8 et 55084891 T11-T13 : 54 PT d'étincelles sur un bouclier absolu). Chiffres des auditeurs exacts. Quatre corrections. (a) « Plan B sans carte de danger » est périmé : depuis 0555ff1 le plan B d'après-marche lit la carte du début de tour ; rejoué sur dist/ (probe_passive_turn.mjs) : `[Reserve] start; danger modeled (all enemies; map of the turn start, after the walk)`. Restent vrais : dégâts bruts (ReservePlan.ts:304 et :368), puces depuis la case courante seulement, tir retenu au moindre coût de marche (:286). (b) « 52 contre 95 dégâts par tour » compare deux populations (les tours du livre sont triés sur dégâts > 0). (c) « En faire un candidat du faisceau » ne change rien tel quel : la case de l'approche passive EST déjà un candidat (probe_passive.mjs : un candidat finit en 151, noté −2,5) ; le score la classe derrière parce que son progrès est en distance de Manhattan (−2 cases) alors que la distance de marche vers la zone de tir baisse (7 -> 5). (d) Sans la règle le livre ne se bat pas toujours : dans 55085902 il ne décide aucun tir en 22 tours, les 159 dégâts du combat viennent des trois tours passifs. Ce que le score choisit dans l'état de déclenchement (monde du test du dépôt passive-approach-fight-55039476) : boosts en recharge, le livre avance de lui-même (cases 169 ou 152) avec un tir promis (52,8 ; 113,4 ennemi à PV pleins) ; boosts prêts, faisceau de largeur 5 saturé de variantes à 0,0, « ne fait rien » (largeur 10 : 54,0). Bande exposée (danger 100 partout, 339 PV, probe_passive3.mjs) : approche passive vers 116 sans PT ; livre largeur 5 : 0,0 ; largeur 20 : 44,9 (le score préfère DÉJÀ traverser) ; avec le facteur de risque que le faisceau lit déjà (`DuelState.riskScale`) à 0,5 : 84,9, à 0 : 124,9, avec rocher + protéine puis deux rafales.

</details>

<details>
<summary>Constat 2</summary>

`git show --stat` relu pour les cinq commits : a627a9e (TacticalStagnation, Budgets : plafonds), 1290bf4 (ReservePlan, TacticalPlanner : puce de zone), b4a0c6f (ReservePlan, TacticalPlanner, TacticalTypes : règle des cibles), cb144b8 (TacticalStagnation +46/−25 : deux niveaux de destination), 0555ff1 (ReservePlan +14, TacticalTypes +17 : carte du début de tour après la marche). Les trois premiers sont des corrections ou des plafonds ; les deux derniers font évoluer l'approche passive. PassiveApproach.ts:50 appelle bien `stagnationEscape`.

</details>
