---
id: "101"
titre: "Quatre correctifs sûrs du livre (plan de soutien jeté, coupure avec bulbe, nom de groupe, pénalité de fuite)"
couloir: FSC
priorite: P1
moteur: sonnet
reflexion: high
taille: S
depend_de: [02]
parallele_avec_precedente: oui
etat: a-faire
---
# 101 · Quatre correctifs sûrs du livre (plan de soutien jeté, coupure avec bulbe, nom de groupe, pénalité de fuite)

| | |
|---|---|
| Moteur | **Sonnet** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (07) | Oui : premier du couloir FSC, indépendant des fiches PREP sauf 02. |
| Dépend de | 02 |
| Débloque | 102, 304 |
| Couloir | FSC — Livre et faisceau (`src/Classes/Plannification/Book*.ts`, `CombatBook.ts`, `AllySupport.ts`, `StrengthBoost.ts`) |
| Priorité | P1 — à faire d'abord |
| Taille | S (moins d'une demi-journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Corriger quatre défauts du livre dont la correction tient en une à quelques lignes et ne change rien hors du cas fautif. Le premier est mesuré en combat : un plan fait du seul soin ou boost d'un allié, lancé sans bouger, est jeté comme « ne fait rien ».

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

### Constat 1 — confirmé avec corrections, gravité majeure, effort S

Source : vérification « plan-jete », verdict 1 ; constats d'audit : livre-preparation-1, execution-repli-budget-2, coherence-docs-code-1, combats-equipe-1.

**Ce qui est établi.** La condition « ce plan ne fait rien » de `planWithBook` (src/Classes/Plannification/BookPlanner.ts:378-379) teste `combo.items`, `boosts`, `supports`, `summon` et `finalCell === me.cell`, mais pas `first.allyAid`. Un meilleur plan fait du seul soin ou boost d'un poireau allié, lancé sans bouger, est donc jeté et le repli `planAct` joue (BookTurn.ts:103, BulbTurn.ts:46), ou le plan du chef pour l'allié devient « none » (TeamPlans.ts:232-241). `allyAid` est le SEUL champ oublié.

**Ampleur.** Mesuré : 6 lignes de journal mais 4 actions réellement perdues, et non 6 (ni « 3 bandages ») : 2 bandages (environ 59 PV) et 2 protéines, dans 4 tours de bulbe sur les 23 où un bulbe a lancé son propre livre (49 tours de bulbe de l'ère du livre, 1 seul combat). Le plan jeté à l'indice 400 a été rattrapé par le bulbe lui-même (bandage lancé à l'action 406 depuis une autre case) ; celui de l'indice 575 est la même action que le tour de bulbe 584. Aucune occurrence sur les 2 488 tours de poireau : aucun combat archivé avec un poireau allié. Supposé plus fréquent avec les poids actuels des bulbes (soin d'allié 2, boost 1,5) : aucun combat archivé depuis.

### Constat 2 — confirmé, gravité mineure, effort S

Source : vérification « plan-jete », verdict 4 ; constats d'audit : faisceau-6.

**Ce qui est établi.** Tour 1 du faisceau coupé par le budget alors qu'un de MES bulbes est sur le terrain : le bloc `catch` de `runBeam` appelle `nextState` (BookBeam.ts:1879), donc `bulbsRound` (ligne 1739) et `playSimBulb` (ligne 1708), qui rappellent `budget.tick` ; `BookCut` est relancée hors du `catch`, `guarded` la rattrape (BookTurn.ts:85) et tout le plan du livre est perdu au profit du repli.

**Ampleur.** Reproduit par script seulement. Mesuré dans l'archive : 0 coupure au niveau 1 sur 238 lignes `SEARCH CUT [livre]` (toutes aux niveaux 2 et 3, ou données tronquées), 0 erreur `BookCut` journalisée. Défaut latent, limité au plan de Kassbi quand un de ses bulbes vit.

### Constat 3 — confirmé, gravité mineure, effort S

Source : vérification « plan-jete », verdict 5 ; constats d'audit : faisceau-7.

**Ce qui est établi.** L'étape de repli d'un groupe « tir + soutien d'allié » est construite sans nom de groupe (BookBeam.ts:1616) : `stepOf` calcule alors `…:<masque de la puce>:a<id allié>` (lignes 656-657) alors que l'étape sur place du même groupe porte `…:0:h<rang>` (ligne 1463). `selectTop` (lignes 774-795) les prend pour deux groupes et garde les deux.

**Ampleur.** Reproduit par script. Mesuré dans l'archive : 24 recherches du livre ont un soutien d'allié en tête du faisceau, 0 avec tir et repli, 0 doublon : jamais produit en combat. Conditions requises : un poireau allié à soutenir (pour Kassbi seul, la liste des alliés est vide) ou le livre d'un bulbe, plus un tir, plus une case de repli. Effet secondaire : le diagnostic `unchosen` ne retrouve pas le groupe du repli (`trace.groups`).

### Constat 4 — confirmé avec corrections, gravité mineure, effort S

Source : vérification « tours-simules », verdict 8 ; constats d'audit : faisceau-4.

**Ce qui est établi.** La pénalité de fuite sans tir (tour 1) est levée quand `outcome.shield` est non nul, donc par n'importe quel reste de bouclier actif sur une case à danger positif, et elle frappe une étape qui recule en soignant ou en boostant un allié. Bug réel, reproduit. Je corrige la gravité : la première moitié ne peut pas se produire avec l'équipement actuel.

**Ampleur.** MESURÉ : 0 occurrence possible du cas « bouclier résiduel » dans 179 combats. La pénalité elle-même apparaît dans les lignes du faisceau de 43 tours récents sur 1 050. DÉDUIT : le défaut deviendra actif le jour où un casque, un bouclier ou un mur entre dans l'équipement.

## Travail demandé

**Pour le constat 1.** Ajouter `first.allyAid === null` à la condition de BookPlanner.ts:378. Aucune règle ajoutée, aucun score changé : le plan le mieux noté est exécuté. À faire tout de suite, sans attendre la suppression de la sortie vers le repli (verdict suivant), qui rendra cette condition inutile.

**Pour le constat 2.** Dans le `catch` du tour 1, ne plus appeler `nextState` : pousser `{ state: root, score: TURN_WEIGHTS[0] × step.score, steps: [step] }`. L'état suivant ne sert pas (la boucle s'arrête), le classement reste cohérent entre étapes (la part des bulbes est omise pour toutes) et plus rien ne compte de budget après la coupure. Variante équivalente essayée : `try/catch` de `BookCut` autour de `nextState` avec repli sur `{ state: root, allies: 0 }`.

**Pour le constat 3.** Passer `group.name` à `stepOf` pour l'étape de repli, comme pour l'étape sur place : `stepOf(env, { ...plan, finalCell, afterMp }, undefined, group.name)` en BookBeam.ts:1616.

**Pour le constat 4.** Tester l'action, pas le résultat : exempter quand `step.supports.length > 0`, `step.allyAid !== null` ou `step.summon !== null`, à la place de `outcome.heal` et `outcome.shield`. C'est une correction de bug dans une règle existante. La pénalité reste une règle posée à côté du score : sa suppression relève de la règle d'or et se décide une fois la valeur de position portée par la recherche (éclaireur d'approche), pas ici.

## Tests de régression attendus

- **Constat 1.** tests/team-support.test.mjs : (1) bulbe aux poids BULB_WEIGHTS, 0 PM, à 2 cases d'un chef à 210/564, bandage prêt, ennemi hors de portée : `playBulbTurn` donne les actions [`bandage>#0`] et aucune ligne « best sequence does nothing » ; (2) Kassbi à 0 PM, allié à 100/300 à 2 cases : actions [`heal:4`]. Les deux échouent aujourd'hui (aucune action).
- **Constat 2.** tests/combat-book-beam.test.mjs : `planBeam` avec `workLimit: 30` et un bulbe à moi vivant ne lève pas, rend `depth 1`, `cut` « work limit » et au moins 1 plan. Échoue aujourd'hui (exception).
- **Constat 3.** tests/combat-book-beam.test.mjs : monde de la sonde (arme de portée 3, anneau de danger, allié blessé, puce de soin) : toutes les étapes candidates avec `allyAid` et tir, sur place ou en repli, portent le même `group` ; le faisceau du tour 1 ne contient qu'une étape de ce groupe. Échoue aujourd'hui.
- **Constat 4.** Scénario de flee-shield2.mjs : avec un effet de bouclier absolu de 5 points actif, le plan retenu doit rester le tir depuis (4,5), comme sans bouclier. Second test : une étape qui recule et soigne un allié ne porte pas de `fleePenalty`.

## Risques et points d'attention

- **Constat 1.** Faible. L'exécution sait déjà lancer un soutien d'allié (TacticalExecution.ts:168). Effet attendu à surveiller : plus de protéines de bulbe sur le chef, y compris quand il ne frappe pas (2 des 4 actions perdues étaient des protéines notées 81,2) ; la survalorisation de ce boost (constat combats-equipe-4, hors de ce lot) deviendra plus visible.
- **Constat 2.** Très faible : chemin dégradé seulement (tour 1 coupé). Sans bulbe, résultat identique à aujourd'hui.
- **Constat 3.** Très faible : pour les groupes sans soutien d'allié le nom calculé est déjà égal à `group.name` (suite de tests inchangée).
- **Constat 4.** Très faible : sans bouclier actif ni allié, aucun comportement ne change. Avec un bouclier actif, la fuite redevient pénalisée, ce qui est le comportement voulu.

## Fichiers concernés (prévision)

- src/Classes/Plannification/BookPlanner.ts
- src/Classes/Plannification/BookBeam.ts
- tests/team-support.test.mjs
- tests/combat-book-beam.test.mjs
- docs/strategies.md

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `fix(livre): un plan de soutien d'allié sans déplacement n'est plus jeté`
- `fix(livre): la coupure du tour 1 ne lève plus avec un bulbe vivant`
- `fix(livre): l'étape de repli d'un groupe tir + soutien garde le nom du groupe`
- `fix(livre): la pénalité de fuite juge l'action, pas un reste de bouclier`

## Hors périmètre

- Supprimer la sortie « ne fait rien » vers le repli : fiche 106, après la fiche 102.
- Supprimer la pénalité de fuite : elle se décide avec la fiche 115.

## Critères de fin

- Un commit par correctif, chacun avec son test qui échoue sans lui.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Refait par script, un cas par processus (refactoring/sondes/plan-jete/champs.mjs, Kassbi à 0 PM, ennemi hors de portée) : rien à faire -> jeté (normal) ; soin d'allié seul -> JETÉ, 10 PT inutilisés ; boost d'allié seul -> JETÉ ; soin sur soi seul -> exécuté ; bouclier sur soi seul -> exécuté ; invocation seule -> exécutée ; marche seule -> exécutée ; boost de force sur soi sans tir -> jamais proposé par le faisceau (note 0, donc « rien » légitime). `follow` ne peut pas exister sans combo. Sondes des auditeurs relancées sur dist/ : même résultat, y compris un bulbe aux poids BULB_WEIGHTS actuels (scénarios G et H). Le repli n'a aucun soin d'allié (aucune occurrence dans Tactical*.ts ni ReservePlan.ts hors exécution). Correctif essayé sur une copie de dist/ (dossier fixA) : bandage et protéine lancés, « rien à faire » toujours reconnu, et les 956 tests donnent le même résultat qu'avant (aucun test ne couvre ce cas ; le test « leader: with no shot possible this turn, the plan heals the ally » ne passe que parce que le poireau a 3 PM et bouge). Journaux recomptés avec mon script (tours.py) : 6 lignes dans le combat 55084891 (version bfae93f), indices 150, 172, 174, 584 (tours de bulbe) et 400, 575 (plans du chef pour un bulbe). L'identité `===` des cases est fiable dans le moteur (cases mises en réserve par `pooledCell`, src/main/resources/polyglot/objects.js).

</details>

<details>
<summary>Constat 2</summary>

Lecture : `nextState` ne consomme du budget que s'il y a des bulbes d'identifiant positif dans l'état (`moveEnemy` ne compte rien). Sondes de l'auditeur relancées (leur copie A est identique à dist/) : avec `workLimit: 30`, sans bulbe « depth 1, cut, 1 plan », avec un bulbe `BookCut` sort de `planBeam` ; garde d'opérations simulée sur 39 instants de coupure : exception dans 14 cas (1 ennemi, 1 bulbe) à 32 cas (2 ennemis, 3 bulbes). `guarded` rend null (Debug.ts:40-47) : pas de plantage, le repli joue. Correctif essayé sur copie (fixA) : plus aucune exception (34 coupures propres sur 39, 5 sans coupure), suite de tests inchangée. Précision : `rootBulbs` ne contient que les bulbes dont `summoner` est le planificateur et seulement s'il a une puce d'invocation (BookPlanner.ts:182-192) ; le plan d'un bulbe, ou le plan du chef pour un bulbe, ne peut donc pas être touché, contrairement à ce que laisse entendre le constat.

</details>

<details>
<summary>Constat 3</summary>

Lecture confirmée et sonde relancée : groupes `2:2:0:0:h0` (sur place) et `2:2:0:1:a7` (repli), tous deux dans le faisceau du tour 1 (61,2 et 21,2). Correctif d'une ligne essayé sur copie (fixA) : même nom `2:2:0:0:h0`, la place libérée revient à un autre candidat, et les 956 tests donnent le même résultat qu'avant (test d'équivalence noté/construit compris). Dans l'exemple de la sonde, la place prise par le doublon n'évinçait que des étapes à note négative.

</details>

<details>
<summary>Constat 4</summary>

LECTURE : BookBeam.ts:1805 teste `outcome.heal`, `outcome.shield` et l'invocation ; `outcome.shield` est le crédit de tous les boucliers actifs (:575-578, :613, :647) ; `allyHeal` et `allyBoost` ne sont pas testés. Aucun appelant ne filtre le cas.
SCRIPT : flee-shield2.mjs relancé. Sans bouclier actif, le tir est choisi (61,8 dégâts, note -38,2). Avec un reste de bouclier absolu de 5 points, la fuite vers une case à danger 10 est choisie (note -3,75), aux profondeurs 1 et 3. ally-group2.mjs relancé : l'étape « sans tir + soin d'allié » est notée -45,6 (pénalité -65,6, soin +20).
CONDITIONS RÉELLES (shields.py, 179 combats avec version publiée) : aucun bouclier relatif ou absolu n'a jamais été posé sur un de mes poireaux. L'équipement de Kassbi et de Poireautecteur n'a aucune puce de bouclier, et le bulbe invoqué n'en donne pas. Aucun combat archivé n'a deux poireaux à moi : la seconde moitié (soutien d'allié) ne joue que pour un bulbe qui soigne son invocateur ou en combat d'équipe.

</details>
