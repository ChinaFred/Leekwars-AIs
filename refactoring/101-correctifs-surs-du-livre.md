---
id: "101"
titre: "Quatre correctifs sûrs du livre (plan de soutien jeté, coupure avec bulbe, nom de groupe, pénalité de fuite)"
couloir: FSC
priorite: P1
moteur: sonnet
reflexion: high
taille: S
depend_de: [02, 06]
parallele_avec_precedente: oui
autres_couloirs: []
decision_eleveur: non
etat: a-faire
---
# 101 · Quatre correctifs sûrs du livre (plan de soutien jeté, coupure avec bulbe, nom de groupe, pénalité de fuite)

| | |
|---|---|
| Moteur | **Sonnet** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (07) | Oui : premier du couloir FSC. Attend 02 et 06. |
| Dépend de | 02, 06 |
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

Chemins abrégés : `BookPlanner.ts` et `BookBeam.ts` sont sous `src/Classes/Plannification/`, `BookTurn.ts` sous `src/Brain/`, `BulbTurn.ts` et `TeamPlans.ts` sous `src/Team/`. Les combats cités sont dans `LWGarden/Data/fights/<id>/` (`fight.json`, `logs.json`). « Relecture » désigne un essai fait le 29 novembre 2026 sur une copie de `dist/` modifiée hors du dépôt (non conservée) : les tests de cette fiche le refont.

### Constat 1 — confirmé avec corrections, gravité majeure, effort S

Source : vérification « plan-jete », verdict 1 ; constats d'audit : livre-preparation-1, execution-repli-budget-2, coherence-docs-code-1, combats-equipe-1.

**Ce qui est établi.** `planWithBook` jette le plan quand le tour 1 du meilleur enchaînement « ne fait rien » (`BookPlanner.ts:378-382`). La condition lit `combo.items`, `boosts`, `supports`, `summon` et `finalCell === me.cell`, mais pas `allyAid`. Un tour 1 fait du seul soin ou boost d'un poireau allié, lancé sans bouger, est donc jeté. Le repli `planAct` joue alors à sa place (`BookTurn.ts:103`, `BulbTurn.ts:46`), et il n'a aucun soin d'allié ; quand c'est le chef qui calcule le plan d'un allié, ce plan devient « none » (`TeamPlans.ts:232-241`). `allyAid` est le seul champ oublié : un soin sur soi, un bouclier sur soi, une invocation ou une marche seuls sont exécutés. L'exécution sait déjà lancer un soutien d'allié (`src/Classes/Plannification/TacticalExecution.ts:168`).

**Ampleur.** Mesuré : dans le combat 55084891 (version `bfae93f`), 6 lignes « best sequence does nothing » jettent un plan de soutien, aux indices 150, 172, 174 et 584 (tours de bulbe) et 400, 575 (plans du chef pour un bulbe). Cela fait 4 actions réellement perdues : 2 bandages (environ 59 PV) et 2 protéines, dans 4 tours de bulbe sur les 23 où un bulbe a lancé son propre livre (49 tours de bulbe depuis que le livre existe, 1 seul combat). Une première estimation comptait 6 actions perdues, dont 3 bandages ; le recomptage en retire 2 : le plan jeté à l'indice 400 a été rattrapé par le bulbe lui-même (bandage lancé à l'action 406 depuis une autre case), et celui de l'indice 575 est la même action que le tour de bulbe 584. Aucune occurrence sur les 2 488 tours de poireau : aucun combat archivé n'a de poireau allié. Supposé : plus fréquent avec les poids actuels des bulbes (`BULB_WEIGHTS` : soin d'allié 2, boost 1,5), qu'aucun combat archivé ne porte.

### Constat 2 — confirmé, gravité mineure, effort S

Source : vérification « plan-jete », verdict 4 ; constats d'audit : faisceau-6.

**Ce qui est établi.** Quand le budget coupe le tour 1 du faisceau, le bloc `catch` de `runBeam` garde les étapes déjà construites et appelle `nextState` pour chacune (`BookBeam.ts:1878-1881`, appel ligne 1879). Si un de mes bulbes est sur le terrain, `nextState` appelle `bulbsRound` (ligne 1739), donc `playSimBulb` (ligne 1708), qui compte encore du budget (`budget.tick`). `BookCut` est alors levée une seconde fois, hors du `try`, et sort de `planBeam`. `guarded` la rattrape (`BookTurn.ts:85`, `src/Toolbox/Debug.ts:40-47`) : le plan vaut null, le repli joue et tout le plan du livre est perdu. Sans bulbe, `nextState` ne compte rien et la coupure rend bien un plan. Seul le plan d'un poireau qui a une puce d'invocation et un bulbe vivant est touché : `rootBulbs` ne contient que les bulbes dont `summoner` est celui qui planifie (`BookPlanner.ts:182-193`). Le plan d'un bulbe, ou le plan du chef pour un bulbe, ne l'est pas.

**Ampleur.** Reproduit par script (non conservé) : avec `workLimit: 30`, sans bulbe « depth 1, cut, 1 plan » ; avec un bulbe, `BookCut` sort de `planBeam`. Avec une garde d'opérations simulée sur 39 instants de coupure : exception dans 14 cas (1 ennemi, 1 bulbe) à 32 cas (2 ennemis, 3 bulbes) ; avec le correctif, 34 coupures propres et 5 tours non coupés. Mesuré dans l'archive : 0 coupure au niveau 1 sur 238 lignes `SEARCH CUT [livre]` (toutes aux niveaux 2 et 3, ou données tronquées), 0 erreur `BookCut` journalisée. Défaut latent. Relecture, monde de test avec un bulbe à moi : toute limite de travail de 2 à 256 fait sortir l'exception ; avec le correctif, aucune.

### Constat 3 — confirmé, gravité mineure, effort S

Source : vérification « plan-jete », verdict 5 ; constats d'audit : faisceau-7.

**Ce qui est établi.** Au tour 1, un groupe « tir + soutien d'allié » porte deux noms. L'étape sur place reçoit le nom `<nom du tir>:h<rang du soutien>`, par exemple `…:0:h0` (`BookBeam.ts:1463`, passé à `stepOf` ligne 1470). L'étape de repli du même groupe est construite sans nom (ligne 1616) : `stepOf` le calcule alors lui-même (lignes 656-658) et obtient `…:<masque de la puce>:a<id de l'allié>`. `selectTop` (lignes 774-795) garde d'abord le meilleur de chaque groupe : il prend ces deux étapes pour deux groupes et garde les deux. Effet secondaire : `trace.groups` est rangé sous le nom de l'étape sur place (ligne 1621), et le diagnostic `unchosen` (`BookPlanner.ts:427-442`) ne retrouve pas le groupe d'une étape de repli.

**Ampleur.** Reproduit par script (non conservé) : groupes `2:2:0:0:h0` (sur place, 61,2) et `2:2:0:1:a7` (repli, 21,2), tous deux dans le faisceau du tour 1 ; dans cet exemple le doublon n'évinçait que des étapes à note négative. Mesuré dans l'archive : 24 recherches du livre ont un soutien d'allié en tête du faisceau, 0 avec tir et repli, 0 doublon : jamais produit en combat. Conditions requises : un poireau allié à soutenir (pour Kassbi seul, la liste des alliés est vide) ou le livre d'un bulbe, plus un tir, plus une case de repli.

### Constat 4 — confirmé avec corrections, gravité mineure, effort S

Source : vérification « tours-simules », verdict 8 ; constats d'audit : faisceau-4.

**Ce qui est établi.** Au tour 1, `penalizeFleeNoShot` (`BookBeam.ts:1798-1809`) baisse le score de toute étape sans dégât et en recul (pénalité de fuite), sauf si elle soigne, protège ou invoque. La condition de la ligne 1805 lit le résultat (`outcome.heal`, `outcome.shield`), pas l'action. Deux erreurs en sortent. (a) `outcome.shield` est le crédit de tous les boucliers actifs (lignes 575-578, 613 et 647) : un reste de bouclier déjà actif, sur une case à danger positif, lève la pénalité sans qu'aucune protection soit lancée. (b) `allyHeal` et `allyBoost` ne sont pas lus : une étape qui recule en soignant ou en boostant un allié est pénalisée. Aucun appelant ne filtre ces cas.

**Ampleur.** Reproduit par script (flee-shield2.mjs et ally-group2.mjs, non conservés) : sans bouclier actif le tir est choisi (61,8 dégâts, note −38,2) ; avec un reste de bouclier absolu de 5 points, la fuite vers une case à danger 10 est choisie (note −3,75), aux profondeurs 1 et 3 ; une étape « sans tir + soin d'allié » est notée −45,6 (pénalité −65,6, soin +20). Mesuré (`refactoring/sondes/tours-simules/shields.py`, 179 combats avec version publiée) : 0 occurrence possible du cas (a), aucun bouclier relatif ou absolu n'a jamais été posé sur un de mes poireaux ; ni Kassbi ni Poireautecteur n'ont de puce de bouclier. La pénalité elle-même apparaît dans les lignes du faisceau de 43 tours récents sur 1 050. Déduit : le cas (a) deviendra actif le jour où un casque, un bouclier ou un mur entre dans l'équipement. Le cas (b) ne joue que pour un bulbe qui soigne son invocateur ou en combat d'équipe : aucun combat archivé n'a deux poireaux à moi. La gravité a été ramenée à « mineure » pour cette raison : le défaut est réel et reproduit, mais sa première moitié ne peut pas se produire avec l'équipement actuel.

## Travail demandé

Quatre correctifs, quatre commits, dans cet ordre. Pour chacun : écrire le test, le voir échouer, corriger, incrémenter `// file version: N` du fichier `.ts` modifié, mettre les documents à jour dans le même commit, ajouter une ligne à `ChangeLog.md`. `docs/strategies.md` est à 250 lignes pour un budget de 250 : modifier les phrases en place, ne pas ajouter de ligne.

### Commit 1 — `fix(livre): un plan de soutien d'allié sans déplacement n'est plus jeté`

1. Écrire les tests A et B du constat 1 dans `tests/team-support.test.mjs` et les voir échouer.
2. Dans `planWithBook` (`BookPlanner.ts`, condition des lignes 378-379), ajouter `first.allyAid === null` aux conditions du « ne fait rien ». Rien d'autre : aucune règle ajoutée, aucun score changé, le plan le mieux noté est exécuté.
3. Dans `docs/observation-et-faisceau.md`, section « Choix du meilleur plan », préciser la phrase « Si la meilleure suite ne fait rien ce tour-ci… » : un tour 1 fait du seul soutien d'un allié est exécuté.
4. Ne pas supprimer la sortie « ne fait rien » elle-même : c'est la fiche 106, qui rendra cette condition inutile. Ne pas attendre la fiche 106 pour faire ce correctif.

### Commit 2 — `fix(livre): la coupure du tour 1 ne lève plus avec un bulbe vivant`

1. Écrire le test du constat 2 dans `tests/combat-book-beam.test.mjs` et le voir échouer (exception).
2. Dans `runBeam` (`BookBeam.ts`), bloc `catch`, branche du tour 1 (lignes 1878-1881) : ne plus appeler `nextState`. Pour chaque étape gardée par `selectTop`, pousser `{ state: root, score: (TURN_WEIGHTS[0] ?? 1) * step.score, steps: [step], key: step.key, group: step.group }`.
3. Ne rien changer d'autre dans ce bloc. Ce qui rend le correctif sûr : la boucle s'arrête juste après (`break`), donc l'état suivant ne sert pas ; la part des bulbes (`after.allies`) est omise pour toutes les étapes, donc le classement reste cohérent entre elles ; plus rien ne compte de budget après la coupure.
4. Dans `docs/observation-et-faisceau.md`, section « Profondeur et budget », dire en une phrase qu'un tour 1 coupé garde ses étapes déjà construites, sans jouer le tour de mes bulbes.

### Commit 3 — `fix(livre): le repli d'un groupe tir + soutien garde le nom du groupe`

1. Écrire le test du constat 3 dans `tests/combat-book-beam.test.mjs` et le voir échouer.
2. Dans `expandTurn` (`BookBeam.ts:1616`), passer le nom du groupe à `stepOf` pour l'étape de repli, comme pour l'étape sur place : `stepOf(env, { ...plan, finalCell: found.finalCell, afterMp: found.afterMp }, undefined, group.name)`.
3. Ne pas toucher aux appels de `stepOf` dans `bestSupport` et `bestSummon` (lignes 909 et 947) : leurs étapes portent un soin, un bouclier ou une invocation en plus et forment bien un autre groupe.
4. Document : seulement si une phrase de `docs/observation-et-faisceau.md` (« Raffinement », « Sélection ») devient fausse ; sinon le dire dans le commit.

### Commit 4 — `fix(livre): la pénalité de fuite juge l'action, pas un reste de bouclier`

1. Écrire les tests A et B du constat 4 dans `tests/combat-book-beam.test.mjs` et les voir échouer.
2. Dans `penalizeFleeNoShot` (`BookBeam.ts:1805`), garder `outcome.damage === 0 && outcome.progress < 0` et remplacer `outcome.heal === 0 && outcome.shield === 0 && !sink[i]!.summon` par un test sur l'action : l'étape est pénalisée seulement si `supports.length === 0`, `allyAid === null` et `summon === null`.
3. Mettre à jour les commentaires qui décrivent la règle (`FLEE_NO_SHOT_WEIGHT` lignes 56-61, `penalizeFleeNoShot` lignes 1793-1797).
4. Réécrire le test existant « flee penalty: only a retreat without damage, heal or shield at turn 1 » (`tests/combat-book-beam.test.mjs`, ligne 488), sans le supprimer : voir la section des tests.
5. Régénérer les valeurs figées de `tests/book-beam-equivalence.test.mjs` pour le seul monde qui change (voir la section des tests) et le dire dans le commit.
6. Dans `docs/strategies.md`, section « Livre », corriger en place la phrase « Fuite sans tir au tour 1 (`penalizeFleeNoShot`…) : une étape à 0 dégât, en recul, sans soin ni bouclier… » : l'exemption vaut pour un soin, un bouclier, un soutien d'allié ou une invocation lancés ce tour.
7. Ne pas supprimer la pénalité et ne pas changer `FLEE_NO_SHOT_WEIGHT`. Ce commit corrige un bug dans une règle existante. La pénalité reste une règle posée à côté du score : sa suppression relève de la règle d'or et se décide après la fiche 115 (éclaireur d'approche), avec la fiche 307, quand la recherche portera la valeur de position (voir `refactoring/DECISIONS.md`).

## Tests de régression attendus

- **Constat 1, test A** — `tests/team-support.test.mjs` (existe). Monde `bulbWorld` du fichier : bulbe aux poids `BULB_WEIGHTS` (exportés par `BookObjective.ts`), 0 PM, chef « Kassbi » à 210/564 à 2 cases (`allyAt: [5, 7]`), puce de soin prête (`giveHeal`), ennemi hors de portée (`enemyAt: [25, 5]`). Attendu : `playBulbTurn` donne une seule action, le soin du chef (`heal:0` avec `giveHeal`), et aucune ligne « best sequence does nothing ». Échoue aujourd'hui : aucune action (relecture).
- **Constat 1, test B** — même fichier. Kassbi (`kassbi.turn`) à 0 PM, allié à 100/300 à 2 cases, puce de soin prête, ennemi hors de portée. Attendu : actions `["heal:4"]`. Échoue aujourd'hui : aucune action (relecture). Le test voisin « leader: with no shot possible this turn, the plan heals the ally » (ligne 105) ne couvre pas ce cas : il passe parce que le poireau a 3 PM et bouge.
- **Constat 2** — `tests/combat-book-beam.test.mjs` (existe). Monde avec une puce d'invocation et un bulbe à moi vivant (aides `bulbOnField` et `summonBeam`, lignes 651-669 ; `Fight.getAllies` doit rendre le bulbe), `planBeam` avec `depth: 1` et `workLimit: 30`. Attendu : pas d'exception, `result.depth` égal à 1, `result.cut` égal à « work limit », au moins 1 plan dans `result.beam`. Échoue aujourd'hui : `BookCut` sort de `planBeam`.
- **Constat 3** — même fichier. Monde : arme de portée 1 à 3, danger 60 sur les cases proches de l'ennemi et 0 derrière (une case de repli existe), 3 PM, poireau allié blessé à 2 cases passé par l'option `allies`, puce de soin prête ; `planBeam` avec `depth: 1`. Attendu : parmi `run.trace.candidates`, les étapes qui portent ce soutien d'allié et un tir, sans soin, bouclier ni invocation ajoutés, sur place ou en repli, ont toutes le même `group` ; `run.result.beam` ne contient qu'une étape de ce groupe. Échoue aujourd'hui : deux groupes (`2:1:0:0:h0` sur place, `2:1:0:1:a7` en repli) et tous deux dans le faisceau (relecture, monde de ce type).
- **Constat 4, test A** — même fichier, sur le modèle du test « flee without a shot loses against a non-lethal shot… » (ligne 475, `allowHiding = false`) : moi en (4,5), ennemi en (10,5), danger 150 sur les cases x ≥ 4 et 10 sur les cases x ≤ 3, bouclier absolu de 5 points actif sur moi (`effects: [{ type: Effect.ABSOLUTE_SHIELD, value: 5, turns: 2 }]`). Attendu : le tour 1 retenu reste le tir depuis (4,5), comme sans bouclier, aux profondeurs 1 et 3. Échoue aujourd'hui : la fuite en (3,5) est retenue, note −3,75 (relecture).
- **Constat 4, test B** — même fichier, même monde sans bouclier, avec un allié blessé à portée de soin depuis les cases de recul. Attendu : une étape qui recule et soigne cet allié a `fleePenalty` égal à 0. Échoue aujourd'hui : ces étapes sont toutes pénalisées (17 sur 17 à la relecture).
- **Constat 4, test existant à réécrire** — `tests/combat-book-beam.test.mjs`, « flee penalty: only a retreat without damage, heal or shield at turn 1 » (ligne 488). Ses étapes factices n'ont ni `supports`, ni `allyAid`, ni `summon` : il lève une erreur de type après le correctif. Il attend aussi qu'un `shield: 8` sans puce lancée lève la pénalité, ce qui est le bug. Garder son intention (seul un recul sans dégât ni action de protection est pénalisé) avec des étapes complètes : `supports: []`, `allyAid: null`, `summon: null` par défaut ; un soin ou un bouclier lancé (`supports` non vide), un soutien d'allié et une invocation exemptent ; un reste de bouclier (`outcome.shield` > 0, `supports` vide) n'exempte plus.
- **Constat 4, valeurs figées** — `tests/book-beam-equivalence.test.mjs`, monde « active shield and boost carried over ». Mesuré à la relecture : seul le hachage des candidats du tour 1 change (`candidates.hash`) ; meilleur enchaînement, faisceau, groupes et unités de travail restent identiques ; les 12 autres mondes ne changent pas. Régénérer avec la variable d'environnement `DUMP_BOOK_BEAM` (voir la fin du fichier) et nommer ce monde dans le commit.

## Risques et points d'attention

- **Constat 1.** Faible. Aucun test existant ne change (relecture : 962 tests sur 962). Effet attendu à surveiller : plus de protéines de bulbe sur le chef, y compris quand il ne frappe pas (2 des 4 actions perdues étaient des protéines notées 81,2). La survalorisation de ce boost deviendra plus visible ; elle est traitée par la fiche 109, pas ici.
- **Constat 2.** Très faible : chemin dégradé seulement (tour 1 coupé). Sans bulbe, résultat identique à aujourd'hui. Aucun test existant ne change (relecture).
- **Constat 3.** Très faible : pour un groupe sans soutien d'allié, le nom calculé est déjà égal à `group.name`. Aucun test existant ne change, test d'équivalence compris (relecture). La place libérée dans le faisceau revient à un autre candidat.
- **Constat 4.** Très faible : sans bouclier actif ni allié, aucun comportement ne change. Avec un bouclier actif, la fuite redevient pénalisée : c'est le comportement voulu. Deux tests existants changent (relecture) : celui de la ligne 488 et un monde du test d'équivalence ; les deux sont décrits plus haut.
- **Documents.** La section « Livre » de `docs/strategies.md` tient sur une seule ligne très longue (ligne 120) : un conflit au rebase y est probable si la fiche 06 a été intégrée entre-temps. Règle du contrat : garder les deux apports.
- **Sondes.** Les scripts de `refactoring/sondes/` sont des points de départ non maintenus (chemins absolus à adapter). `refactoring/sondes/plan-jete/champs.mjs` rejoue les cas du constat 1 ; les scripts des constats 2 à 4 n'ont pas été conservés : les tests ci-dessus les remplacent.

## Fichiers concernés (prévision)

- `src/Classes/Plannification/BookPlanner.ts` (commit 1)
- `src/Classes/Plannification/BookBeam.ts` (commits 2, 3 et 4)
- `tests/team-support.test.mjs` (commit 1)
- `tests/combat-book-beam.test.mjs` (commits 2, 3 et 4 ; un test existant réécrit au commit 4)
- `tests/book-beam-equivalence.test.mjs` (commit 4 : valeurs figées d'un monde)
- `docs/strategies.md` (commit 4)
- `docs/observation-et-faisceau.md` (commits 1 et 2 ; commit 3 si une phrase devient fausse)
- `ChangeLog.md` (une ligne par commit)

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `fix(livre): un plan de soutien d'allié sans déplacement n'est plus jeté`
- `fix(livre): la coupure du tour 1 ne lève plus avec un bulbe vivant`
- `fix(livre): le repli d'un groupe tir + soutien garde le nom du groupe`
- `fix(livre): la pénalité de fuite juge l'action, pas un reste de bouclier`

## Hors périmètre

- Supprimer la sortie « ne fait rien » vers le repli : fiche 106, après la fiche 102.
- Supprimer la pénalité de fuite : aucune fiche ne la porte ; elle se décide avec la fiche 307 (voir `refactoring/DECISIONS.md`).
- Constat 2, autre voie : entourer `nextState` d'un `try/catch` de `BookCut` avec repli sur `{ state: root, allies: 0 }`. Essayée, équivalente, plus lourde : non retenue.
- La valeur donnée à la protéine d'un bulbe sur le chef : fiche 109.

## Critères de fin

- Un commit par correctif, chacun avec son test qui échoue sans lui.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.
- Le test existant « flee penalty… » est réécrit, pas supprimé ; le monde du test d'équivalence dont les valeurs figées changent est nommé dans le commit 4.
- Aucun fichier d'un autre couloir n'est touché.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Refait par script, un cas par processus (refactoring/sondes/plan-jete/champs.mjs, Kassbi à 0 PM, ennemi hors de portée) : rien à faire -> jeté (normal) ; soin d'allié seul -> JETÉ, 10 PT inutilisés ; boost d'allié seul -> JETÉ ; soin sur soi seul -> exécuté ; bouclier sur soi seul -> exécuté ; invocation seule -> exécutée ; marche seule -> exécutée ; boost de force sur soi sans tir -> jamais proposé par le faisceau (note 0, donc « rien » légitime). `follow` ne peut pas exister sans combo. Sondes des auditeurs relancées sur dist/ : même résultat, y compris un bulbe aux poids BULB_WEIGHTS actuels (scénarios G et H). Le repli n'a aucun soin d'allié (aucune occurrence dans Tactical*.ts ni ReservePlan.ts hors exécution). Correctif essayé sur une copie de dist/ (dossier fixA) : bandage et protéine lancés, « rien à faire » toujours reconnu, et les 956 tests donnent le même résultat qu'avant (aucun test ne couvre ce cas ; le test « leader: with no shot possible this turn, the plan heals the ally » ne passe que parce que le poireau a 3 PM et bouge). Journaux recomptés avec mon script (refactoring/sondes/plan-jete/tours.py) : 6 lignes dans le combat 55084891 (version bfae93f), indices 150, 172, 174, 584 (tours de bulbe) et 400, 575 (plans du chef pour un bulbe). L'identité `===` des cases est fiable dans le moteur (cases mises en réserve par `pooledCell`, src/main/resources/polyglot/objects.js).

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
SCRIPT : flee-shield2.mjs (script non conservé) relancé. Sans bouclier actif, le tir est choisi (61,8 dégâts, note -38,2). Avec un reste de bouclier absolu de 5 points, la fuite vers une case à danger 10 est choisie (note -3,75), aux profondeurs 1 et 3. ally-group2.mjs (script non conservé) relancé : l'étape « sans tir + soin d'allié » est notée -45,6 (pénalité -65,6, soin +20).
CONDITIONS RÉELLES (refactoring/sondes/tours-simules/shields.py, 179 combats avec version publiée) : aucun bouclier relatif ou absolu n'a jamais été posé sur un de mes poireaux. L'équipement de Kassbi et de Poireautecteur n'a aucune puce de bouclier, et le bulbe invoqué n'en donne pas. Aucun combat archivé n'a deux poireaux à moi : la seconde moitié (soutien d'allié) ne joue que pour un bulbe qui soigne son invocateur ou en combat d'équipe.

</details>
