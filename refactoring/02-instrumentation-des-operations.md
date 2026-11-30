---
id: "02"
titre: "Journaliser le coût de l'observation, du tour de bulbe et des phases non comptées du faisceau"
couloir: PREP
priorite: P1
moteur: opus
reflexion: medium
taille: S
depend_de: []
parallele_avec_precedente: oui
autres_couloirs: []
decision_eleveur: non
etat: fait
---
# 02 · Journaliser le coût de l'observation, du tour de bulbe et des phases non comptées du faisceau

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **moyen (`medium`)** |
| Parallèle avec la fiche précédente (01) | Oui. Les couloirs FSC, ENN et EQP attendent cette fiche (elle touche un peu de chacun de leurs fichiers). |
| Dépend de | aucune |
| Débloque | 05, 101, 104, 105, 107, 110, 112, 114, 201, 202, 204, 205, 206, 301, 306 |
| Couloir | PREP — Préparation : mesure, outillage, documents (fiches toutes parallèles entre elles) |
| Priorité | P1 — à faire d'abord |
| Taille | S (moins d'une demi-journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Ajouter trois mesures au journal de combat, sans changer aucune décision : le coût de l'observation du tour, le compteur d'opérations à l'entrée et à la fin d'un tour de bulbe, et les deux phases du faisceau qui n'ont pas de compteur. Toutes les fiches de performance et de budget lisent ces lignes.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier. Les emplacements cités ont été relus dans le code à la relecture de cette fiche, au même commit.

### Constat 1 — confirmé, gravité mineure, effort S

Source : vérification « accesseurs-ops », verdict 9 ; constats d'audit : mesures-ops-6, observation-14.

**Ce qui est établi.** Aucune ligne de journal n'isole le coût de l'observation du tour : `[Book] planning ops` démarre son compteur après `observeTurn` (`src/Brain/BookTurn.ts:82`, `before = operations()`). Dans le faisceau, deux phases n'ont pas de compteur : la mise en place d'un nœud (dans `expandTurn`, tout ce qui précède le repère `let mark = budget.ops()` de `src/Classes/Plannification/BookBeam.ts:1375`, posé après les variantes et la zone) et le passage au niveau suivant (dans `runBeam`, ce qui suit `expandTurn`). Le tour d'un bulbe n'a aucune ligne d'opérations : `playBulbTurn` (`src/Team/BulbTurn.ts:26`) n'appelle pas `logTurnOperations`. Le champ `operations` d'une carte de danger n'est rempli que par `buildTargetZone` (`src/Classes/Context/ThreatMap.ts:1626`).

**Ampleur.** Aucun gain direct : c'est une mesure. Mesuré pendant l'étude, sur des rejeux : l'observation vaut 9 à 12 % du tour (maximum 49 %) et la part non attribuée du faisceau 12,4 % du tour. Mesuré à la relecture, sur 776 lignes `[Book] ops` de l'archive (niveaux non coupés) : la part sans compteur vaut 24 % des opérations du faisceau en médiane. Déduit du moteur : la mesure coûte quelques lectures de `System.operations` et une ligne (100 opérations + 1 par caractère), environ 200 opérations par tour.

### Constat 2 — confirmé avec corrections, gravité mineure, effort M

Source : vérification « accesseurs-ops », verdict 6 ; constats d'audit : faisceau-13.

**Ce qui est établi.** Dans la boucle des candidats d'`expandTurn` (`BookBeam.ts:1424-1511`), une case sans tir est reclassée pour chaque variante de boost alors que sa note n'en dépend pas : la note est calculée une fois (`idleScore`), mais le groupe, la sonde, `betterStep` et `rankOrder` sont refaits par variante. `tpSpent` et `boostsCast` ne sont lus par aucun objectif (`src/Classes/Plannification/BookObjective.ts:34-36`) ; ils sont pourtant écrits à chaque candidat dans `scratch` (`BookBeam.ts:1494-1495`) et dans `followScratch` (l. 1545-1546). Enfin 12 à 15 % du tour, à l'intérieur du faisceau, n'ont aucun compteur : c'est le seul point traité par cette fiche.

**Ampleur.** Modélisé (déduit) : borne supérieure de 13 % du tour en phase d'approche avec deux boosts prêts, si les variantes en plus ne coûtaient rien ; nul quand aucun boost n'est prêt. Gain réel non mesuré, inférieur à cette borne. Une première estimation donnait un surcoût d'un facteur 4 ; la mesure donne 1,33 : sur 39 états réels sans tir au tour 1 (profondeur 3 des deux côtés), la boucle des candidats avec 4 variantes coûte 1,33 fois celle à une seule variante. Parts modélisées : boucle des candidats 33 à 43 % du tour, non attribué 12,4 %, cohérent avec les 41 % et 14,6 % des journaux.

### Constat 3 — confirmé avec corrections, gravité moyenne, effort M

Source : vérification « bulbes-compteur », verdict 1 ; constats d'audit : execution-repli-budget-4, mesures-ops-1, combats-equipe-5.

**Ce qui est établi.** Au tour d'un bulbe, la fonction passée à `summon` s'exécute sur l'objet IA et dans le contexte JavaScript de l'invocateur. `System.operations` n'y repart pas de zéro : il vaut le cumul des opérations hôte (fonctions de combat, accesseurs, fonctions natives facturées) dépensées depuis le début du tour de l'invocateur, bulbes précédents compris, plus 0,6 par instruction JavaScript du seul tour en cours (elles repartent de zéro à chaque tour de bulbe). `System.maxOperations` est celui de l'invocateur (3 000 000). Tous les plafonds ne sont pas en cause. Le plafond global (0,95) et la garde d'exécution sont absolus à bon droit : la limite du moteur porte sur ce même compteur cumulé. Les parts du livre, du plan conjoint et du plan B sont déjà relatives à leur entrée. Le seul plafond inadapté est celui de la carte de danger du bulbe : `observeForBulb` (`src/Brain/TurnObservation.ts:340`) ne passe pas de `ceilingFraction`, la carte s'arrête donc à `OPS_BUDGET.THREAT_MAP` (0,60 du total, absolu). Et rien ne mesure le tour d'un bulbe.

**Ampleur.** Mesuré : 132 tours de bulbe dans 6 combats, aucune action 1002 (erreur d'IA) pendant un tour de bulbe ; une seule coupure due au report (55084891, tour 10, 3e bulbe : `SEARCH CUT [carte de danger] ops=1813824/3000000`), sans effet car le plan du chef a été exécuté tel quel ; lecture la plus haute dans un tour de bulbe : 2 082 103 (69 %). Rang de jeu des bulbes : 75 tours au rang 1, 37 au rang 2, 20 au rang 3 (49 tours pilotés par le livre : 35, 13 et 1). Déduit : le report au premier bulbe va d'au plus 35 % (55084979, tour 2) à 56-65 % (55084891, 7 tours) de la fin de tour du chef ; la borne basse est inconnue, car l'observation et le plan conjoint du bulbe ne sont pas journalisés ; un bulbe qui cherche ajoute environ 0,44 M d'opérations au suivant. Supposé : avec le code actuel (plans d'alliés jusqu'à 95 %), dégradation à partir du 2e ou 3e bulbe sans plan exécutable. Deux estimations de départ étaient trop fortes. « Dépassement des 100 % probable » : le plafond global absolu arrête la recherche avant, et le bulbe chétif (recharge 4, recharge d'équipe) n'a jamais eu plus de 3 exemplaires vivants. « Tous les plafonds sont en cause » : un seul l'est.

### Constat 4 — nouveau, trouvé pendant la vérification

Source : vérification « bulbes-compteur », constat nouveau 1.

**Ce qui est établi.** Une ligne `Operations:` écrite au tour du bulbe fausserait les opérations du chef dans `FightSummary`. Pour chaque tour, `LWGarden/src/FightSummary.py:206-210` prend les lignes de journal d'index `start` à `end + 1` et garde la dernière ligne `Operations: n/m (`. Or les premières lignes du premier bulbe tombent sur l'index `end + 1` du chef (55084891, tour 10 : fin du chef à l'action 194, lignes du bulbe #4 à l'index 195).

**Emplacements.** `LWGarden/src/FightSummary.py:206-210`, `src/Team/BulbTurn.ts:26`.

**Effet.** Mesuré par injection sur une copie du combat 55084891 (script non conservé) : une ligne `Operations: 111111/3000000 (3.7%)` ajoutée à l'index 195 fait passer le tour 10 du chef de « ops 72 % » à « ops 4 % ». Écrite telle quelle, l'instrumentation fausserait la mesure même qu'elle doit fournir. La ligne du bulbe porte donc un autre préfixe.

## Travail demandé

Un seul commit. Aucune décision de jeu ne change : tu ajoutes des lectures de `System.operations` et des lignes de journal, rien d'autre.

1. **Tests d'abord.** Écris les tests de la section suivante et vois-les échouer.
2. **Observation (constat 1).** Dans `observeTurn` (`src/Brain/TurnObservation.ts`, l. 264), lis `System.operations` avant `observeEnemies`, après `observeChests`, après `observeReachableCells` et après `observeThreatMap`. Écris une ligne `[Observe] ops: memory <a>, reachable <b>, threat <c>` au contexte `LOG_CONTEXT.OPERATIONS`, avec un texte paresseux (`log(() => …)`). `a` = ennemis et coffres, `b` = cases atteignables, `c` = carte de danger. Une ligne par tour de poireau ; aucune quand le contexte `operations` est coupé. Hors jeu (`System` absent) la lecture vaut 0, comme `operations()` de `src/Brain/BookTurn.ts:31`. Les affichages de zone sont inactifs par défaut : ne cherche pas à les isoler. `observeForBulb` n'écrit pas cette ligne.
3. **Tour de bulbe (constats 3 et 4).** Dans `playBulbTurn` (`src/Team/BulbTurn.ts`, l. 26) :
   - première instruction de la fonction, avant `releaseAllyPlansReserve()` : lis `System.operations`. C'est `E`, l'entrée : exactement le report hôte, puisque les instructions JavaScript viennent d'être remises à zéro ;
   - entoure tout le corps actuel d'un `try { … } finally { … }` placé hors de `guarded`. Dans le `finally`, lis `System.operations` (`F`) et écris au contexte `LOG_CONTEXT.OPERATIONS` la ligne `[Bulb] #<id> ops: entry <E>, end <F>/<max> (<p> %), leader ended at <X>`. `<max>` = `System.maxOperations` ; `<p>` = `F` sur `max`, en pour cent ; `<X>` = la valeur mémorisée à l'étape 4. La ligne est écrite même quand le tour lève ;
   - le début de la ligne, jusqu'à `(<p> %)`, est un format figé : la fiche 03 le lit. La ligne ne contient jamais le texte `Operations:` (constat 4).
4. **Fin de tour du poireau.** Dans `playBookTurn` (`src/Brain/BookTurn.ts`), à l'endroit où `logTurnOperations()` est appelé (l. 123), mémorise dans le module la valeur de `System.operations` : c'est le `<X>` de l'étape 3 (fin de tour du poireau qui possède ce module). N'ajoute aucune autre ligne.
5. **Faisceau (constats 1 et 2).** Ajoute deux champs à `BeamMeter` (`src/Classes/Plannification/BookBeam.ts`, l. 113) :
   - `setup` : opérations d'`expandTurn` (l. 1118) entre son entrée et le repère `let mark = budget.ops()` (l. 1375) ;
   - `next` : opérations de `runBeam` (l. 1816) entre le retour d'`expandTurn` et la fin du traitement du nœud (`penalizeFleeNoShot`, `selectTop`, `nextState`).
   Reporte-les dans `levelOf` (l. 1825), dans le littéral `meter` de `src/Classes/Plannification/BookPlanner.ts:240` et dans la ligne `[Book] ops` (`BookPlanner.ts:327-329`). Quelques lectures par appel, jamais par candidat. Ne déplace aucune ligne existante : `selectNodes`, en fin de niveau, s'exécute après le calcul de `level.ops` ; laisse-le où il est et dis dans ta réponse quelle part reste sans compteur.
6. **Tests qui construisent un `meter` à la main.** Ajoute `setup: 0, next: 0` dans `tests/book-follow-up.test.mjs:210`, `tests/combat-book-beam.test.mjs:826` et `tests/book-focus.test.mjs:153`.
7. **Documents.** `docs/observation-et-faisceau.md` : partie 1, « Ce qui est journalisé et comment » (lignes `[Observe] ops` et `[Bulb] … ops`) ; partie 2 (ligne `[Book] ops` avec `setup` et `next`). Une ligne dans `ChangeLog.md`. `// file version: N` incrémenté dans chaque `.ts` modifié.
8. **Validation.** `npm run typecheck`, puis `npm test`.

### Ce qu'il ne faut pas faire

- Ne rends relatifs ni le plafond global ni la garde d'exécution : ce serait autoriser le dépassement des 100 %.
- N'ajoute pas de réserve « bulbes » chez le chef, et ne bascule pas vers « le bulbe planifie seul », avant d'avoir les mesures de l'étape 3. La bascule rend au chef 12 à 28 % de ses opérations, mais chaque bulbe qui cherche reporte environ 0,44 M sur le suivant.
- N'écris ni `Operations:` ni `TURN END` au tour du bulbe.
- Ne touche pas à la boucle des candidats (reclassement par variante, écritures de `tpSpent` et de `boostsCast`) : voir « Hors périmètre ».

Il n'est pas nécessaire d'attendre 20 combats pour lire ces coûts : le monde instrumenté de `refactoring/sondes/accesseurs-ops/` (`instrument.mjs`, `vworld.mjs`, `replay_turn.mjs`) donne le coût hors ligne à 1-3 % près. Ces scripts sont des points de départ non maintenus, avec des chemins absolus à adapter ; la fiche 05 les rend réutilisables.

## Tests de régression attendus

- **`tests/logging.test.mjs` (existe).** Un tour complet de `Kassbi_Book` écrit exactement une ligne qui commence par `[Observe] ops: memory `, au contexte `operations`. Ajoute ce préfixe au filtre `LOG_CONTEXT.OPERATIONS` de `CONTEXT_LINES` (l. 370) : sans cela le test « turn() with every context enabled » échoue sur une ligne sans contexte. Le test en boucle « turn() with only operations disabled » prouve alors que la ligne disparaît avec le contexte. Échoue aujourd'hui : la ligne n'existe pas. C'est la modification d'un test existant parce que le journal attendu change : dis-le dans le commit (contrat, section 5).
- **`tests/team-bulbs.test.mjs` (existe ; `tests/team-plans.test.mjs` joue aussi `playBulbTurn`).** Un tour de bulbe joué avec `System.operations` non nul à l'entrée écrit une seule ligne `[Bulb] #<id> ops: entry <E>, end <F>/<max> (` ; `E` est la valeur lue à l'entrée ; aucune ligne du tour ne correspond à `/\bOperations: \d+\/\d+ \(/`. Échoue aujourd'hui : la ligne n'existe pas.
- **Même fichier.** La ligne `[Bulb] … ops` est écrite aussi quand une étape du tour lève. Échoue aujourd'hui.
- **Même fichier.** Après un tour de poireau (`playBookTurn`) puis un tour de bulbe, `leader ended at <X>` porte la valeur de `System.operations` lue à la fin du tour du poireau. Échoue aujourd'hui.
- **`tests/combat-book-beam.test.mjs` (existe).** À côté du test « levels: each level reports the ops of its candidate loop… » (l. 616, budget de test où `ops()` vaut `work × 250`) : chaque niveau porte `setup` et `next`, nombres finis et positifs ou nuls, et `candidates + retreat + support + summon + setup + next <= ops`. Vise `setup > 0` sur au moins un niveau ; si le compteur du test n'avance pas pendant la mise en place, dis-le. Échoue aujourd'hui : les deux champs n'existent pas.
- **`tests/book-beam-equivalence.test.mjs` (existe).** Inchangé et vert : c'est la preuve qu'aucun plan ne change.

## Risques et points d'attention

- **Constat 1.** Risque nul en combat. La mesure coûte environ 200 opérations par tour : écris-le dans `Stratégie:` (« aucun changement de comportement ; environ 200 opérations de plus par tour »).
- **Constat 2.** La boucle des candidats n'est pas touchée ici. Le reclassement par variante est différé parce que son risque est élevé : une erreur d'ordre change le faisceau sans erreur visible.
- **Constat 3.** Environ 200 opérations par tour de bulbe pour la mesure. Aucun changement de comportement. Pour mémoire (fiche 303) : avec un plafond relatif, à entrée haute la carte peut prendre presque toute la place restante et le livre est alors coupé d'entrée ; le plafond global borne le tout, sans dépassement.
- **Constat 4.** Tant que la fiche 03 n'est pas intégrée, `FightSummary` ignore la ligne du bulbe (son expression régulière cherche `Operations: `) : les opérations du chef restent justes, celles du bulbe restent « ? ».
- **Sondes.** `refactoring/sondes/bulbes-compteur/` (`timeline.py`, `bulbscan.py`, `probe_bulb_entry.mjs`) a servi à ces mesures : scripts non maintenus, chemins absolus à adapter.

## Fichiers concernés (prévision)

- `src/Brain/TurnObservation.ts` — `observeTurn` (couloir ENN)
- `src/Team/BulbTurn.ts` — `playBulbTurn` (couloir EQP)
- `src/Brain/BookTurn.ts` — fin de `playBookTurn` (couloir EQP)
- `src/Classes/Plannification/BookBeam.ts` — `BeamMeter`, repère d'`expandTurn`, `levelOf` et boucle des nœuds de `runBeam` (couloir FSC)
- `src/Classes/Plannification/BookPlanner.ts` — littéral `meter` (l. 240) et ligne `[Book] ops` (l. 327-329) (couloir FSC)
- `src/Toolbox/Debug.ts` — seulement si tu y ranges la mise en forme de la ligne du bulbe, à côté de `formatOperationsLine` (aucun couloir)
- `tests/logging.test.mjs`, `tests/team-bulbs.test.mjs`, `tests/combat-book-beam.test.mjs`, `tests/book-follow-up.test.mjs`, `tests/book-focus.test.mjs`
- `docs/observation-et-faisceau.md`, `ChangeLog.md`

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `feat(journal): coût de l'observation, du bulbe et du faisceau` (Stratégie : aucun changement de comportement)

## Hors périmètre

- Toute optimisation : cette fiche mesure, elle ne réduit rien.
- Le plafond relatif de la carte du bulbe et l'observation à la demande : fiche 303.
- Les points 2 et 3 du constat « boucle des candidats » (équivalence délicate) : différés.
- Précision sur ces deux points différés : ne plus reclasser une case sans tir pour chaque variante de boost. Leur test irait dans `tests/book-beam-equivalence.test.mjs` (mondes aléatoires avec 0, 1 et 2 boosts prêts, compteur d'itérations sans tir par nœud). Gain borné, équivalence délicate (numérotation `seq`, entrée dans les 5 meilleurs).
- Retirer les écritures de `tpSpent` et de `boostsCast` (`BookBeam.ts:1494-1495`, et 1545-1546 pour `followScratch`), que la vérification proposait de faire ici : c'est une baisse d'opérations, pas une mesure. Elle demande un commit `perf` à part, dont la ligne `Stratégie:` dit que moins d'opérations ouvre plus souvent le 3e tour simulé (contrat, section 4). À rattacher à une fiche de performance du livre (104) ou à décider par l'orchestrateur.
- Le test « `playBulbTurn` avec `System.operations` partant de 0,62 × max rend le même plan qu'à l'entrée 0 » : fiche 303, avec le plafond relatif (`ceilingFraction = THREAT_MAP + (entrée/max) × (1 − THREAT_MAP/SEARCH_GLOBAL)`, soit 0,60 à l'entrée 0 et 0,82 à 60 %). Il échoue aujourd'hui : `SEARCH CUT [carte de danger] … cases=0/23`, puis le bulbe marche 3 PM sans lancer sa protéine (sonde `refactoring/sondes/bulbes-compteur/probe_bulb_entry.mjs`).
- Lire la ligne `[Bulb] … ops` dans `LWGarden/src/FightSummary.py`, borner la fenêtre d'un tour et écrire le test Python : fiche 03.

## Critères de fin

- Format exact de la ligne du bulbe : `[Bulb] #<id> ops: entry <E>, end <F>/<max> (<p> %)`, sous un préfixe autre que `Operations:` (la fiche 03 la lit).
- Une ligne `[Observe] ops: memory <a>, reachable <b>, threat <c>` par tour de poireau.
- Aucune décision ne change : la suite complète passe sans modifier une valeur attendue de plan.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.
- Le format exact ci-dessus vaut pour le début de la ligne du bulbe : elle se poursuit par `, leader ended at <X>` et ne contient jamais le texte `Operations:`.
- La ligne `[Book] ops` porte `setup` et `next` pour chaque niveau.
- Fichiers d'autres couloirs touchés : `src/Brain/TurnObservation.ts` (ENN), `src/Team/BulbTurn.ts` et `src/Brain/BookTurn.ts` (EQP), `src/Classes/Plannification/BookBeam.ts` et `BookPlanner.ts` (FSC). Intégrer cette fiche avant le départ de ces trois couloirs, ou quand aucun d'eux n'a de fiche en cours d'intégration.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Lu : BookTurn.ts:82 (`before = operations()` pris après observeTurn), BookBeam.ts:1375 (repère posé après les variantes et la zone), ThreatMap.ts:1626 (`operations` rempli seulement par buildTargetZone), BulbTurn.ts (pas d'appel à logTurnOperations). Dans mes rejeux, l'observation vaut 9 à 12 % du tour (maximum 49 %) et la part non attribuée du faisceau 12,4 %.

</details>

<details>
<summary>Constat 2</summary>

Lu : BookBeam.ts:1424-1511 ; la note sans tir est calculée une fois (idleScore), mais le groupe, la sonde, betterStep et rankOrder sont refaits par variante. tpSpent et boostsCast ne sont lus par aucun objectif (BookObjective.ts:34-36). Mesure sur 39 états réels sans tir au tour 1, profondeur 3 des deux côtés : cand avec 4 variantes vaut 1,33 fois cand avec une seule, pas 4 (les tirs des tours simulés et les recharges des boosts lancés diluent l'effet). Parts modélisées : cand 33 à 43 % du tour, non attribué 12,4 % : cohérent avec les 41 % et 14,6 % des journaux.

</details>

<details>
<summary>Constat 3</summary>

MOTEUR relu par GET (copies dans (sources du moteur non conservées : les relire par GET)). fight/Fight.java l.415-427 : le tour d'un bulbe appelle runTurn sur son BulbAI ; EntityAI.runTurn l.524 fait resetCounter() sur CET objet (le BulbAI, compteur inutilisé) ; BulbAI.runIA l.44-62 exécute mAIFunction.run(mOwnerAI) et ne remet le compteur de l'invocateur à zéro que pour un réveil de plante. polyglot/TypeMarshaller.wrapGuestFunction l.108-127 route vers PolyglotEntityAI.runGuestCallback l.1984-1999, qui appelle beginCounterTurn l.2087-2095 : statementCounter.execute("turn", getMaxOperations(), opsFactor, super.getOperations()). StatementCounter.java l.126-131 : cell[0]=0 (instructions à zéro), host = compteur hôte de l'invocateur, limite = (budget - host)/facteur ; total() l.111 = host + compte x facteur ; opsFactor js = 0,6 (PolyglotEntityAI l.273-278). resources/polyglot/objects.js l.592-593 : operations lu côté invité, maxOperations = F.getMaxOperations() de l'IA propriétaire. Dépassement : mapException l.2388-2391 rend TOO_MUCH_OPERATIONS sans fermer le contexte ; l'erreur est attribuée au bulbe, seul son tour est perdu.
JOURNAUX recomptés (timeline.py, bulbscan.py du même dossier). 55084891 T9 : chef `Operations: 1831801` ; bulbe #3 (rang 1) lit current 1 641 620 après 490 893 ops de travail journalisé (livre 319 524 + plan B 171 369) ; bulbe #2 (rang 2) lit 2 082 103 après le même travail (320 316 + 172 093) : +440 483 d'un bulbe au suivant. T10 : chef 2 151 310 ; #4 joue son livre (406 847), #3 exécute le plan du chef, puis #2 est coupé DANS sa carte : `SEARCH CUT [carte de danger] ops=1813824/3000000 paires=230 cases=20/22`. Sur 193 tours solo à 3 M avec 150 à 400 paires, tout le hors-planification (observation + exécution + fin) vaut 189 142 en médiane et 442 191 au plus : 230 paires ne coûtent pas 1,8 M, donc l'entrée de #2 était entre 1,37 M et 1,8 M : ni zéro, ni la fin du chef (2,15 M). 55084979 T2 : chef 1 878 691, bulbe à 1 203 951 dont 547 247 journalisés : entrée au plus 656 704 (35 %).
SONDE probe_bulb_entry.mjs (dist actuel, playBulbTurn avec un compteur d'entrée) : entrée 0, 1,0 M, 1,7 M : même plan (protéine sur le chef) ; entrée 1,81 M : `SEARCH CUT [carte de danger] ... cases=0/23`, livre refusé (truncated data), plan B géométrique : le bulbe marche 3 PM vers l'ennemi sans rien lancer ; entrée 2,86 M : aucune action.

</details>

<details>
<summary>Constat 4</summary>

FightSummary prend pour chaque tour les lignes d'index start à end + 1 et garde la DERNIERE ligne `Operations: n/m (`. Or les lignes du premier bulbe tombent souvent sur l'index end + 1 du chef (55084891 T10 : fin du chef à l'action 194, lignes du bulbe #4 à l'index 195). Preuve par injection, sur une copie du combat dans le dossier temporaire refactoring/sondes/bulbes-compteur/ (script fs_inject non conservé) : une ligne `Operations: 111111/3000000 (3.7%)` ajoutée à l'index 195, puis `FightSummary.py --data <copie> --fight 55084891 --turns` : le tour 10 du chef passe de « ops 72 % » à « ops 4 % ». Le dépôt n'a pas été modifié.

</details>

## Suivi

- 30 novembre 2026 : intégrée (commit `d9652f4`, fusion `792d4cf`). Écart accepté par l'orchestrateur : `BeamMeter` porte un seul champ `rest` au lieu de `setup` et `next`. Les séparer coûterait une lecture du compteur par nœud et casserait l'horloge de deux tests de `tests/team-plans.test.mjs`. Les fiches qui citent `setup` et `next` lisent `rest`.
