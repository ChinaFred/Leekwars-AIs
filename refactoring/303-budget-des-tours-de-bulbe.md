---
id: "303"
titre: "Tour de bulbe : observation à la demande et plafond de carte relatif au compteur d'entrée"
couloir: EQP
priorite: P1
moteur: opus
reflexion: high
taille: M
depend_de: [301]
parallele_avec_precedente: non
autres_couloirs: [ENN]
decision_eleveur: non
etat: a-faire
---
# 303 · Tour de bulbe : observation à la demande et plafond de carte relatif au compteur d'entrée

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (302) | Non : même couloir, une fiche à la fois. |
| Dépend de | 301 |
| Débloque | 304 |
| Couloir | EQP — Équipe, bulbes et déroulé du tour (`src/Team/`, `src/Brain/BookTurn.ts`, `ChestTrap.ts`, `TurnSpeech.ts`) |
| Priorité | P1 — à faire d'abord |
| Taille | M (une journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Au tour d'un bulbe le compteur d'opérations ne repart pas de zéro : il garde les opérations hôte du chef et des bulbes précédents (1 à 1,6 M sur 3 M à l'entrée). Le bulbe calcule pourtant toute son observation avant de savoir s'il exécute le plan du chef (26 tours sur 49 pour rien), et le plafond de sa carte est une part du total.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

Chemins abrégés : `BulbTurn.ts`, `TeamPlans.ts` et `AllyPlanReserve.ts` sont sous `src/Team/` ; `TurnObservation.ts` sous `src/Brain/` ; `Budgets.ts` sous `src/Toolbox/` ; `BookBudget.ts` et `TacticalExecution.ts` sous `src/Classes/Plannification/` ; `ThreatMap.ts` et `EnemyMemory.ts` sous `src/Classes/Context/`. Les combats cités sont dans `LWGarden/Data/fights/<id>/`.

### Constat 1 — confirmé avec corrections, gravité moyenne, effort M

Source : vérification « bulbes-compteur », verdict 1 ; constats d'audit : execution-repli-budget-4, mesures-ops-1, combats-equipe-5.

**Ce qui est établi.** Au tour d'un bulbe, la fonction passée à `summon` s'exécute sur l'objet IA et le contexte JavaScript de l'invocateur. `System.operations` n'y repart pas de zéro. Il vaut le cumul des opérations hôte (fonctions de combat, accesseurs) dépensées depuis le début du tour de l'invocateur, bulbes précédents compris, plus les instructions JavaScript du seul tour en cours × 0,6 (elles sont remises à zéro à chaque tour de bulbe). `System.maxOperations` est celui de l'invocateur, 3 000 000 (contrat, section 8). Tous les plafonds ne sont pas en cause. Le plafond global (0,95) et la garde d'exécution sont absolus à bon droit : la limite du moteur porte sur ce même compteur cumulé. Les parts du livre (`BookBudget.ts:58-62`), du plan conjoint et du plan B sont déjà relatives à leur entrée. Le seul plafond inadapté est celui de la carte de danger du bulbe : `observeForBulb` (`TurnObservation.ts:340-346`) ne passe pas de `ceilingFraction`, donc la carte s'arrête à `OPS_BUDGET.THREAT_MAP`, 0,60 du total (`Budgets.ts:25`, `ThreatMap.ts:43-47` et `:1134`). Au commit `791ed05`, rien ne mesure le tour d'un bulbe.

**Ampleur.** Mesuré : 132 tours de bulbe dans 6 combats, aucune action 1002 (erreur d'IA) pendant un tour de bulbe ; une seule coupure due au report (55084891, tour 10, 3e bulbe), sans effet car le plan du chef a été exécuté tel quel ; lecture la plus haute dans un tour de bulbe : 2 082 103 (69 %). Rang de jeu dans la manche : 75 tours au rang 1, 37 au rang 2, 20 au rang 3 (pour les 49 tours pilotés par le livre : 35, 13 et 1). Déduit : à l'entrée du premier bulbe, le report vaut au plus 35 % de la fin de tour du chef (55084979 tour 2 : au plus 656 704 pour un chef à 1 878 691) et jusqu'à 56-65 % (55084891, 7 tours) ; la borne basse est inconnue, car l'observation et le plan conjoint du bulbe ne sont pas journalisés. Un bulbe qui cherche ajoute environ 0,44 M au suivant. Supposé : avec le code actuel (plans d'alliés jusqu'à 95 %), dégradation à partir du 2e ou 3e bulbe sans plan exécutable. Une première lecture annonçait un dépassement des 100 % « probable » : c'est exagéré, le plafond global absolu arrête la recherche avant, et le bulbe chétif (recharge 4, recharge d'équipe) n'a jamais eu plus de 3 exemplaires vivants.

### Constat 2 — confirmé, gravité moyenne, effort S

Source : vérification « bulbes-compteur », verdict 3 ; constats d'audit : observation-10, mesures-ops-2.

**Ce qui est établi.** `playBulbTurn` calcule toute l'observation du bulbe (son parcours, un parcours par ennemi, sa carte de danger : `BulbTurn.ts:32`) avant de lire le plan du chef (`BulbTurn.ts:33-34`). Quand ce plan s'exécute tel quel, ni la zone ni la carte ne sont lues : `followerPlanning` rend la main dès que `bindPlan` accepte (`TeamPlans.ts:407-408`), `bindPlan` (`TeamPlans.ts:284-370`) ne lit ni l'une ni l'autre, et `TacticalExecution.ts` n'importe ni `EnemyMemory` ni `ThreatMap`. La zone ne sert qu'à `followerFocus` et `focusInReach` (`TeamPlans.ts:409-411`), quand aucun plan n'est exécutable. Cette carte est en plus la seconde pour le même bulbe : le chef l'a déjà calculée en fin de tour (`contextForAlly`, appelé à `TeamPlans.ts:230`). Les deux sont surtout faites d'appels hôte : elles se reportent sur le compteur des bulbes suivants.

**Ampleur.** Mesuré : 26 tours de bulbe sur 49 (53 %) paient une observation jamais lue (49 tours pilotés par le livre dans 55084891 et 55084979 : 26 « executed as is », 22 « none received », 1 « chip not ready »). Déduit : une carte de bulbe coûte 0,1 à 0,3 M d'opérations ; dans 55084979, le résidu du tour du chef (son observation, la carte de l'allié, l'exécution et la fin) vaut 270 129 en médiane avec un plan d'allié (90 407 à 377 024). Non mesurable directement au commit `791ed05` : aucune ligne dans un tour de bulbe. Effet observé en combat : nul (opérations seulement).

### Constat 3 — nouveau, trouvé pendant la vérification

Source : vérification « equipe-protocole », constat nouveau 1.

**Ce qui est établi.** Une autre vérification établit le même mécanisme à partir des journaux. Combat 55084891 : après un chef à 1 831 801, le 1er bulbe de la manche lit 1 641 620 (action 172) et le 2e 2 082 103 (action 174), soit 0,44 M de plus. Manche 10, le 3e bulbe est coupé dans sa carte : `SEARCH CUT [carte de danger] cause=operations ceiling ops=1813824/3000000 paires=230/16000` (action 206). C'est le plafond `THREAT_MAP` de 60 % du total. 13 relevés de tours de bulbe vont de 1 203 951 à 2 082 103. Sans carte de danger, le livre refuse de jouer et le bulbe passe au plan B. Cette vérification citait aussi le plafond de recherche de 95 % ; le constat 1 établit qu'il doit rester absolu.

**Emplacements.** `BulbTurn.ts:26-48`, `TurnObservation.ts:340-346`, `Budgets.ts:25`, `BookBudget.ts:36-62`, `AllyPlanReserve.ts:20-21` (commentaire sur le bulbe : il ne dit rien du compteur reporté, à compléter).

**Ampleur.** Mesuré : chaque bulbe qui cherche lui-même (22 tours de bulbe sur 49) part d'un compteur entamé de 1 à 1,6 M sur 3 M, et chaque bulbe de plus dans la manche part plus haut. Le plafond de carte se déclenche alors qu'il reste de la place : le 3e bulbe perd sa carte, donc son livre. Reproduit par script (`refactoring/sondes/bulbes-compteur/probe_bulb_entry.mjs`) : entrée 0, 1,0 M ou 1,7 M : même plan (protéine sur le chef) ; entrée 1,81 M : `SEARCH CUT [carte de danger] … cases=0/23`, livre refusé (données tronquées), plan B : le bulbe marche 3 PM vers l'ennemi sans rien lancer ; entrée 2,86 M : aucune action. Ce point conditionne la décision de la fiche 304 (bulbe qui cherche seul) : sans correction, elle se dégrade à 3 bulbes vivants.

## Travail demandé

Préalables, à vérifier dans le code avant de commencer :

- La fiche 02 est intégrée : la première ligne de `playBulbTurn` lit `System.operations` (c'est le report hôte, la valeur d'entrée), et le tour écrit la ligne `[Bulb] #<id> ops: entry <E>, end <F>/<max> (<p> %), leader ended at <X>`. Cette fiche n'écrit pas l'instrumentation : elle s'en sert. Si elle manque, arrête-toi et dis-le.
- La fiche 301 est intégrée : seuls les bulbes reçoivent encore un plan du chef.

Deux commits, dans cet ordre. Pour chacun : écris le test, vois-le échouer, corrige, incrémente `// file version: N` dans chaque `.ts` modifié, mets les documents à jour dans le même commit, ajoute une ligne à `ChangeLog.md`.

### Commit 1 — `perf(bulbes): observation du bulbe calculée s'il cherche lui-même`

1. Écris les tests A et B (section suivante). Le test A doit échouer.
2. Dans `playBulbTurn` (`BulbTurn.ts:26-48`), lis le plan du chef avant d'observer. Si le plan se lie (`followLeaderPlan` rend un plan), exécute-le (`executeTacticalPlan`) et sors, sans appeler `observeForBulb`.
3. Sinon seulement, appelle `observeForBulb(me)`, puis le livre comme aujourd'hui (`planWithBook`, sinon `planAct`).
4. Si `followerPlanning` calcule encore une cible ou un soutien (`followerFocus`, `focusInReach` : c'est le cas tant que le second commit de la fiche 302 n'est pas intégré), découpe-le en deux temps : « plan du chef » d'abord, « intention » ensuite. La seconde partie a besoin de la zone : elle passe après l'observation.
5. `logTeamMessages` reste appelé une fois par tour de bulbe. La ligne `[Team] bulb #…` et l'ordre des lignes du journal changent : adapte les tests qui lisent cet ordre.
6. N'applique pas ce découpage à un poireau suiveur. Depuis la fiche 301 il ne lit plus de plan du chef, et son observation nourrit la mémoire des ennemis.
7. Aucune décision ne change : même plan exécuté, mêmes entrées du livre quand le bulbe cherche. Prouve-le : les tests existants des tours de bulbe donnent les mêmes actions.
8. Document : `docs/observation-et-faisceau.md`, paragraphe « Tour d'un bulbe » (ligne 328).
9. Dans le message de commit, la ligne `Stratégie:` dit que les décisions du bulbe sont inchangées, et que les bulbes suivants de la manche partent d'un compteur plus bas (0,1 à 0,3 M par carte évitée, déduit) : leur recherche peut aller plus profond (contrat, section 4).

### Commit 2 — `fix(bulbes): plafond de carte du bulbe relatif à son compteur`

1. Écris les tests C, D et E. Les tests C et D doivent échouer.
2. Écris la part du plafond dans une fonction pure exportée, par exemple à côté de `OPS_BUDGET` dans `Budgets.ts` : `part = THREAT_MAP + (entrée / max) × (1 − THREAT_MAP / SEARCH_GLOBAL)`. Elle vaut 0,60 à l'entrée 0 (inchangé), 0,82 à une entrée de 60 % et 0,95 à une entrée de 95 %. Aucune nouvelle constante.
3. `observeForBulb` (`TurnObservation.ts:340-346`) reçoit cette part et la passe à `updateAllyContext` comme `ceilingFraction`, à la place de l'objet vide d'aujourd'hui. Le paramètre existe déjà (`EnemyMemory.ts:392-395`, `limits`). `playBulbTurn` la calcule avec la valeur d'entrée lue sur sa première ligne.
4. Ne rends relatifs ni le plafond global (`searchGlobalCap()`), ni la garde d'exécution, ni la part du livre. `ThreatMap.ts:43-47` borne déjà la carte par le plafond global : n'y touche pas.
5. Commentaires : `Budgets.ts` (lignes 17 à 25, `THREAT_MAP` : dire que la carte d'un bulbe a un plafond relatif à son entrée), `BulbTurn.ts` (lignes 16 à 25), `AllyPlanReserve.ts` (lignes 20 et 21 : le bulbe ne repart pas d'un compteur à zéro).
6. Documents : `docs/observation-et-faisceau.md`, paragraphe « Tour d'un bulbe » (ligne 328) ; `docs/strategies.md`, ligne du tableau « Arrêt de la recherche (global) » (ligne 113, elle cite le plafond de 60 % de la carte) et phrase sur l'observation du bulbe (ligne 32). C'est un changement de plafond : le contrat (section 6) demande les deux documents.

## Tests de régression attendus

Aides disponibles dans `tests/team-plans.test.mjs` (existe) : `teamWorld`, `playAs`, `playBulb`, `withClock` (ligne 237, horloge d'opérations simulée). `tests/team-bulbs.test.mjs` existe aussi, sans ces aides.

- **Commit 1, test A** — `tests/team-plans.test.mjs`. Kassbi joue (`kassbi.turn`) : un plan valable est posé sur le tableau pour le bulbe #9. Relève la carte du bulbe (`enemyMemory.getAllyThreatMap(ally.id)`), puis fais jouer le bulbe. Attendu : mêmes actions qu'aujourd'hui (ligne `leader plan for #9: executed as is`, au moins un tir), et la carte du bulbe est le même objet qu'avant son tour (non recalculée) ; à défaut, zéro appel à `Field.lineOfSight` pendant son tour. Échoue aujourd'hui : la carte est recalculée à chaque tour de bulbe (lecture du code, `BulbTurn.ts:32`).
- **Commit 1, test B** — même fichier. Plan du chef non exécutable (ennemi déplacé après le tour du chef, comme le test de la ligne 148). Attendu : la carte du bulbe est reconstruite à ce tour et le livre joue (`[Book] chosen`, un tir). Passe déjà : il protège le chemin sans plan.
- **Commit 2, test C** — même fichier, avec `withClock`. `playBulbTurn` sans plan du chef, `System.operations` partant de 0,62 × max (1 860 000 sur 3 000 000, horloge croissante). Attendu : le même plan qu'à l'entrée 0 ; la carte de danger est construite et le livre rend un plan. Échoue aujourd'hui : `SEARCH CUT [carte de danger] … cases=0/23`, livre refusé, puis marche de 3 PM sans protéine (sonde `probe_bulb_entry.mjs`, entrée 1,81 M).
- **Commit 2, test D** — fonction pure du plafond : 0,60 à l'entrée 0 ; 0,82 à 0,60 ; 0,95 à 0,95 ; jamais au-dessus de `SEARCH_GLOBAL`. Échoue aujourd'hui : la fonction n'existe pas.
- **Commit 2, test E** — même monde que le test C, entrée à 95 % du total ou plus. Attendu : aucune recherche ne démarre (plafond global absolu), comme aujourd'hui (sonde : entrée 2,86 M, aucune action). Passe déjà : il prouve que le plafond global n'est pas devenu relatif.
- **Hors de cette fiche.** Le test « la ligne `[Bulb] … ops` est écrite, y compris quand le tour lève » appartient à la fiche 02.

## Risques et points d'attention

- À VÉRIFIER AVANT D'AGIR : la fiche d'origine listait l'instrumentation comme première étape du travail, tout en la plaçant hors périmètre (« déjà livrée par la fiche 02 »). Au commit `791ed05`, la première ligne de `playBulbTurn` est `releaseAllyPlansReserve()` (`BulbTurn.ts:27`) : aucune lecture de l'entrée. Cette relecture suit le « hors périmètre » : la fiche 02 livre la lecture et la ligne `[Bulb] … ops`. Vérifie sa présence avant de commencer.
- À VÉRIFIER AVANT D'AGIR : la fiche d'origine disait « aucun changement de comportement quand l'entrée est sous 60 % ». La formule dit autre chose : le plafond monte dès que l'entrée n'est pas nulle (0,71 à une entrée de 30 %). Le comportement ne change pas tant que la carte finissait déjà sous 60 % du total ; il change dès qu'elle était coupée, même pour une entrée basse. C'est l'effet voulu, mais dis-le dans la ligne `Stratégie:`.
- **Deux formules dans l'étude.** Le constat 3 proposait une « part de ce qui reste » pour la carte et pour le livre. La formule retenue est celle du constat 1 (aussi citée par la fiche 02) : elle atteint exactement le plafond global à une entrée de 95 % et ne touche pas au livre, déjà relatif à son entrée.
- **Commit 2, entrée haute.** La carte peut prendre presque toute la place restante ; le livre est alors coupé d'entrée. Le plafond global borne le tout : pas de dépassement.
- **Commit 1, mémoire.** `observeForBulb` relève aussi les PM des ennemis dans la mémoire du chef (`updateAllyContext`, `EnemyMemory.ts:401`). Sans observation, ce relevé n'a pas lieu à ce tour de bulbe. Aucun ennemi ne joue entre le chef et son bulbe : effet attendu nul. Vérifie-le par les tests existants.
- **Commit 1, journal.** L'ordre des lignes `[Team] …` change. Effet sur le plan choisi : aucun (même livre, mêmes entrées quand il cherche).
- **Sondes.** Les scripts de `refactoring/sondes/bulbes-compteur/` (`probe_bulb_entry.mjs`, `timeline.py`, `bulbscan.py`, `bulbstats.py`) sont des points de départ non maintenus : chemins absolus à adapter, `dist/` compilé pour le `.mjs`.

## Fichiers concernés (prévision)

- `src/Team/BulbTurn.ts` (commits 1 et 2)
- `src/Team/TeamPlans.ts` (commit 1, seulement si `followerPlanning` doit être découpé)
- `src/Brain/TurnObservation.ts` (commit 2 : `observeForBulb` ; fichier du couloir ENN)
- `src/Toolbox/Budgets.ts` (commit 2 : fonction pure et commentaire de `THREAT_MAP`)
- `src/Team/AllyPlanReserve.ts` (commit 2 : commentaire)
- `tests/team-plans.test.mjs` (commits 1 et 2 ; `tests/team-bulbs.test.mjs` si tu préfères y ranger les tests de bulbe)
- `docs/observation-et-faisceau.md` (commits 1 et 2)
- `docs/strategies.md` (commit 2)
- `ChangeLog.md` (une ligne par commit)

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `perf(bulbes): observation du bulbe calculée s'il cherche lui-même`
- `fix(bulbes): plafond de carte du bulbe relatif à son compteur`

## Hors périmètre

- Rendre relatifs le plafond global ou la garde d'exécution : ce serait autoriser le dépassement des 100 %.
- L'instrumentation : déjà livrée par la fiche 02.
- Rendre relative la part du livre (« part de ce qui reste », proposée par le constat 3) : elle est déjà comptée depuis l'entrée du livre (`BookBudget.ts:61`).
- Une réserve « bulbes » chez le chef, ou la bascule « le bulbe planifie seul » : fiche 304, après les mesures de la ligne `[Bulb] … ops`. La bascule rendrait au chef 12 à 28 % de ses opérations, mais chaque bulbe qui cherche reporte environ 0,44 M sur le suivant.

## Critères de fin

- Aucun changement de décision pour le premier commit.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.
- Touche `src/Brain/TurnObservation.ts` (couloir ENN, commit 2 : `observeForBulb`) : ne pas intégrer pendant une fiche ENN en cours.
- La fiche 02 est intégrée avant de commencer (lecture de l'entrée et ligne `[Bulb] … ops`).

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`). Scripts conservés sous `refactoring/sondes/bulbes-compteur/` : `timeline.py`, `bulbscan.py`, `bulbstats.py`, `probe_bulb_entry.mjs`.

<details>
<summary>Constat 1</summary>

MOTEUR relu par GET (copies dans (sources du moteur non conservées : les relire par GET)). fight/Fight.java l.415-427 : le tour d'un bulbe appelle runTurn sur son BulbAI ; EntityAI.runTurn l.524 fait resetCounter() sur CET objet (le BulbAI, compteur inutilisé) ; BulbAI.runIA l.44-62 exécute mAIFunction.run(mOwnerAI) et ne remet le compteur de l'invocateur à zéro que pour un réveil de plante. polyglot/TypeMarshaller.wrapGuestFunction l.108-127 route vers PolyglotEntityAI.runGuestCallback l.1984-1999, qui appelle beginCounterTurn l.2087-2095 : statementCounter.execute("turn", getMaxOperations(), opsFactor, super.getOperations()). StatementCounter.java l.126-131 : cell[0]=0 (instructions à zéro), host = compteur hôte de l'invocateur, limite = (budget - host)/facteur ; total() l.111 = host + compte x facteur ; opsFactor js = 0,6 (PolyglotEntityAI l.273-278). resources/polyglot/objects.js l.592-593 : operations lu côté invité, maxOperations = F.getMaxOperations() de l'IA propriétaire. Dépassement : mapException l.2388-2391 rend TOO_MUCH_OPERATIONS sans fermer le contexte ; l'erreur est attribuée au bulbe, seul son tour est perdu.
JOURNAUX recomptés (timeline.py, bulbscan.py du même dossier). 55084891 T9 : chef `Operations: 1831801` ; bulbe #3 (rang 1) lit current 1 641 620 après 490 893 ops de travail journalisé (livre 319 524 + plan B 171 369) ; bulbe #2 (rang 2) lit 2 082 103 après le même travail (320 316 + 172 093) : +440 483 d'un bulbe au suivant. T10 : chef 2 151 310 ; #4 joue son livre (406 847), #3 exécute le plan du chef, puis #2 est coupé DANS sa carte : `SEARCH CUT [carte de danger] ops=1813824/3000000 paires=230 cases=20/22`. Sur 193 tours solo à 3 M avec 150 à 400 paires, tout le hors-planification (observation + exécution + fin) vaut 189 142 en médiane et 442 191 au plus : 230 paires ne coûtent pas 1,8 M, donc l'entrée de #2 était entre 1,37 M et 1,8 M : ni zéro, ni la fin du chef (2,15 M). 55084979 T2 : chef 1 878 691, bulbe à 1 203 951 dont 547 247 journalisés : entrée au plus 656 704 (35 %).
SONDE probe_bulb_entry.mjs (dist actuel, playBulbTurn avec un compteur d'entrée) : entrée 0, 1,0 M, 1,7 M : même plan (protéine sur le chef) ; entrée 1,81 M : `SEARCH CUT [carte de danger] ... cases=0/23`, livre refusé (truncated data), plan B géométrique : le bulbe marche 3 PM vers l'ennemi sans rien lancer ; entrée 2,86 M : aucune action.

</details>

<details>
<summary>Constat 2</summary>

Code relu : src/Team/BulbTurn.ts:32 (observeForBulb) précède :34 (followerPlanning) ; src/Team/TeamPlans.ts:407-408 rend la main dès que bindPlan accepte, et bindPlan (l.284-370) ne lit ni reachable ni carte ; src/Classes/Plannification/TacticalExecution.ts n'importe ni EnemyMemory ni ThreatMap (imports l.3-12). reachable ne sert qu'à followerFocus et focusInReach (l.409-411), sans plan exécutable. Recompte (bulbstats.py) : 49 tours de bulbe pilotés par le livre (55084891, 55084979), 26 « executed as is », 22 « none received », 1 « chip not ready ». Le cas de 55084891 T10 est exactement celui-là : la carte coupée à 1 813 824 précède « leader plan for #2: executed as is ».

</details>

<details>
<summary>Constat 3</summary>

Source du moteur, relue par GET. fight/entity/BulbAI.java l.44-52 : la fonction du bulbe s'exécute sur l'IA de l'invocateur, dont le compteur n'est remis à zéro que pour un réveil de plante. polyglot/PolyglotEntityAI.java runGuestCallback (l.1984-1999) : `beginCounterTurn()` puis `context.resetLimits()`, sans `resetCounter()`. beginCounterTurn (l.2087-2096) : `statementCounter.execute("turn", getMaxOperations(), opsFactor, super.getOperations())`. polyglot/StatementCounter.java l.84-90 et 126-131 : « début de tour, compte à zéro », `host = …`, « le total du tour est hôte + compte × facteur ». Donc, au tour d'un bulbe : instructions du script remises à zéro, appels natifs (accesseurs de l'API, facturés à leur coût officiel) cumulés depuis le début du tour du chef. Journaux, combat 55084891 (mes relevés) : après un chef à 1 831 801, le 1er bulbe de la manche lit 1 641 620 (action 172) et le 2e 2 082 103 (action 174), soit 0,44 M de plus ; manche 10, le 3e bulbe : `SEARCH CUT [carte de danger] cause=operations ceiling ops=1813824/3000000 paires=230/16000` (action 206), coupé par le plafond THREAT_MAP de 60 % du total. 13 relevés de tours de bulbe entre 1 203 951 et 2 082 103. Ni « compteur partagé » ni « compteur neuf » (les deux hypothèses de l'audit equipe-communication-9) n'expliquent ces valeurs ; le cumul hôte les explique toutes.

</details>
