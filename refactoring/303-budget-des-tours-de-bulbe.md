---
id: "303"
titre: "Tour de bulbe : observation à la demande et plafond de carte relatif au compteur d'entrée"
couloir: EQP
priorite: P1
moteur: opus
reflexion: high
taille: M
depend_de: [302]
parallele_avec_precedente: non
etat: a-faire
---
# 303 · Tour de bulbe : observation à la demande et plafond de carte relatif au compteur d'entrée

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (302) | Non : même couloir. |
| Dépend de | 302 |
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

### Constat 1 — confirmé avec corrections, gravité moyenne, effort M

Source : vérification « bulbes-compteur », verdict 1 ; constats d'audit : execution-repli-budget-4, mesures-ops-1, combats-equipe-5.

**Ce qui est établi.** Au tour d'un bulbe, la fonction passée à summon s'exécute sur l'objet IA et le contexte JS de l'INVOCATEUR. System.operations n'y repart pas de zéro : il vaut le cumul des opérations HÔTE (fonctions de combat, accesseurs, builtins facturés) dépensées depuis le début du tour de l'invocateur, bulbes précédents compris, plus les instructions JS du seul tour en cours x 0,6 (elles, remises à zéro à chaque tour de bulbe). System.maxOperations est celui de l'invocateur (3 000 000). Correction du constat : tous les plafonds ne sont pas en cause. Le plafond global (0,95) et la garde d'exécution sont absolus A BON DROIT (la limite du moteur porte sur ce même compteur cumulé) ; les parts du livre, du plan conjoint et du plan B sont déjà relatives à leur entrée. Le seul plafond inadapté est celui de la carte de danger du bulbe (THREAT_MAP 0,60 absolu, observeForBulb sans ceilingFraction), et rien ne mesure le tour d'un bulbe.

**Ampleur.** MESURE : 132 tours de bulbe dans 6 combats, 0 action 1002 pendant un tour de bulbe, 1 seule coupure due au report (55084891 T10, 3e bulbe, sans effet car le plan du chef a été exécuté tel quel) ; lecture la plus haute dans un tour de bulbe 2 082 103 (69 %). Rang de jeu : 75 tours au rang 1, 37 au rang 2, 20 au rang 3 (49 tours pilotés par le livre : 35 / 13 / 1). DEDUIT : report au premier bulbe au plus 35 % (55084979 T2) à 56-65 % (55084891, 7 tours) de la fin de tour du chef, borne basse inconnue (observation et plan conjoint du bulbe non journalisés) ; un bulbe qui cherche ajoute environ 0,44 M au suivant. SUPPOSE : avec le code actuel (plans d'alliés jusqu'à 95 %), dégradation à partir du 2e ou 3e bulbe sans plan exécutable. Le « dépassement des 100 % probable » de mesures-ops-1 est exagéré : le plafond global absolu arrête la recherche avant, et le bulbe chétif (recharge 4, cooldown d'équipe) n'a jamais eu plus de 3 exemplaires vivants. Le titre « tous les plafonds » de execution-repli-budget-4 est trop large.

### Constat 2 — confirmé, gravité moyenne, effort S

Source : vérification « bulbes-compteur », verdict 3 ; constats d'audit : observation-10, mesures-ops-2.

**Ce qui est établi.** playBulbTurn calcule l'observation complète du bulbe (parcours du bulbe, un parcours par ennemi, carte de danger) avant de lire le plan du chef. Quand ce plan s'exécute tel quel, ni la zone ni la carte ne sont lues. Cette carte est en plus la seconde pour le même bulbe : le chef l'a déjà calculée en fin de tour (contextForAlly), et les deux, faites surtout d'appels hôte, se reportent sur le compteur des bulbes suivants.

**Ampleur.** MESURE : 26 tours sur 49 (53 %) paient une observation jamais lue. DEDUIT : coût d'une carte de bulbe 0,1 à 0,3 M ; borne recalculée : à 55084979 le résidu du tour du chef (son observation + la carte de l'allié + exécution + fin) vaut 270 129 en médiane avec un plan d'allié (90 407 à 377 024). Non mesurable directement : aucune ligne dans un tour de bulbe. Effet en combat observé : nul (opérations seulement).

### Constat 3 — nouveau, trouvé pendant la vérification

Source : vérification « equipe-protocole », constat nouveau 1.

**Ce qui est établi.** Au tour d'un bulbe, le compteur d'opérations ne repart pas de zéro : il garde le cumul des appels natifs du chef et des bulbes précédents de la manche, et les plafonds absolus coupent le dernier bulbe

**Emplacements.** src/Team/BulbTurn.ts:26-48, src/Brain/TurnObservation.ts:340-346, src/Toolbox/Budgets.ts:25, src/Classes/Plannification/BookBudget.ts:36-60, src/Team/AllyPlanReserve.ts:20-21

**Effet.** Chaque bulbe qui cherche lui-même (déjà 22 tours de bulbe sur 49 aujourd'hui) part d'un compteur entamé de 1 à 1,6 M sur 3 M, et chaque bulbe de plus dans la manche part plus haut. Les plafonds exprimés en part du total (carte de danger 60 %, recherche 95 %) se déclenchent alors qu'il reste de la place : le 3e bulbe perd sa carte de danger, donc son livre. Ce point conditionne l'architecture recommandée (chaque allié cherche à son tour) : sans correction, elle se dégrade à 3 bulbes vivants. Il invalide aussi le commentaire de AllyPlanReserve.ts sur le bulbe.

## Travail demandé

**Pour le constat 1.** Dans l'ordre. 1) Instrumentation (S) : première ligne de playBulbTurn, lire System.operations (c'est exactement le report hôte, les instructions viennent d'être remises à zéro) ; en fin de tour, dans un try/finally hors de guarded, une ligne au contexte OPERATIONS `[Bulb] #id ops: entry E, end F/max (p %), leader ended at X`. Préfixe distinct de `Operations:` (voir le constat nouveau : FightSummary l'attribuerait au chef). 2) Observation à la demande (verdict suivant). 3) Plafond de la carte du bulbe relatif à son entrée, sans nouvelle constante : ceilingFraction = THREAT_MAP + (entrée/max) x (1 - THREAT_MAP/SEARCH_GLOBAL), soit 0,60 à l'entrée 0 (inchangé) et 0,82 à 60 %. NE PAS rendre relatifs le plafond global ni la garde d'exécution : ce serait autoriser le dépassement des 100 %. 4) Pas de réserve « bulbes » chez le chef, ni de bascule « le bulbe planifie seul » (combats-equipe-5, proposition 2) avant d'avoir les mesures du point 1 : la bascule rend au chef 12 à 28 % de ses ops mais chaque bulbe qui cherche reporte environ 0,44 M sur le suivant. Mettre docs/observation-et-faisceau.md à jour dans le même commit.

**Pour le constat 2.** Dans playBulbTurn : appeler followLeaderPlan d'abord ; si le plan est lié, l'exécuter et sortir ; sinon seulement observeForBulb, puis le calcul de la cible et du soutien (découper followerPlanning en « plan du chef » puis « intention »). Même découpage possible pour un poireau suiveur, mais lui a besoin de son observation pour la mémoire des ennemis : ne le faire que pour la carte. Aucun changement de décision. Mettre docs/observation-et-faisceau.md à jour.

**Pour le constat 3.** Journaliser `System.operations` à l'entrée et à la sortie de `playBulbTurn` (la mesure tranche à chaque combat). Dans un tour de bulbe, exprimer les plafonds par rapport à la valeur lue à l'entrée : part de ce qui RESTE (3 M moins l'entrée) au lieu d'une part du total, pour la carte de danger et pour le livre. C'est une règle de budget, pas une décision tactique : conforme à la règle d'or. Test de régression : `System.operations` simulé à 1,85 M à l'entrée du tour d'un bulbe : la carte de danger est construite et le livre rend un plan.

## Tests de régression attendus

- **Constat 1.** tests/team-plans.test.mjs : playBulbTurn avec System.operations partant de 0,62 x max (horloge croissante) rend le même plan qu'à l'entrée 0 ; aujourd'hui : SEARCH CUT cases=0/23 puis marche de 3 PM sans protéine (sonde probe_bulb_entry.mjs). Second test : la ligne `[Bulb] ... ops` est écrite, y compris quand le tour lève.
- **Constat 2.** tests/team-plans.test.mjs : plan du chef posé sur le tableau et valable, playBulbTurn joue les mêmes actions et enemyMemory.getAllyThreatMap(bulbe) n'a pas été recalculée à ce tour (ou zéro appel à Field.lineOfSight) ; plan non exécutable : la carte est bien construite et le livre joue.

## Risques et points d'attention

- **Constat 1.** Point 3 : à entrée haute la carte peut prendre presque toute la place restante, le livre est alors coupé d'entrée (borné par le plafond global, pas de dépassement). Point 1 : environ 200 ops par tour de bulbe. Aucun changement de comportement quand l'entrée est sous 60 %.
- **Constat 2.** Faible : le journal `[Team] bulb #...` et l'ordre des lignes changent ; vérifier que logTeamMessages reste appelé une fois. Aucun effet sur le plan choisi (même livre, mêmes entrées quand il cherche).

## Fichiers concernés (prévision)

- src/Team/BulbTurn.ts
- src/Brain/TurnObservation.ts
- src/Toolbox/Budgets.ts
- tests/team-bulbs*.test.mjs
- docs/observation-et-faisceau.md

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `perf(bulbes): l'observation du bulbe n'est calculée que s'il cherche lui-même`
- `fix(bulbes): plafond de la carte du bulbe relatif à son compteur d'entrée`

## Hors périmètre

- Rendre relatifs le plafond global ou la garde d'exécution : ce serait autoriser le dépassement des 100 %.
- L'instrumentation : déjà livrée par la fiche 02.

## Critères de fin

- Aucun changement de décision pour le premier commit.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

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
