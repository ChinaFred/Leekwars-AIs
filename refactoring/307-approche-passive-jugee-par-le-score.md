---
id: "307"
titre: "L'approche passive n'écarte plus le livre : le score décide d'avancer"
couloir: EQP
priorite: P1
moteur: fable
reflexion: xhigh
taille: L
depend_de: [306, 115, 106, 401, 04]
parallele_avec_precedente: non
autres_couloirs: [FSC]
decision_eleveur: prise
etat: a-faire
---
# 307 · L'approche passive n'écarte plus le livre : le score décide d'avancer

| | |
|---|---|
| Moteur | **Fable** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente (306) | Non : même couloir, une fiche à la fois. |
| Dépend de | 306, 115, 106, 401, 04 |
| Débloque | aucune |
| Couloir | EQP — Équipe, bulbes et déroulé du tour (`src/Team/`, `src/Brain/BookTurn.ts`, `ChestTrap.ts`, `TurnSpeech.ts`) |
| Priorité | P2 — après les premières mesures |
| Taille | L (plusieurs sessions) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Après 3 tours passifs, une règle à seuil joue une marche à la place du livre, sans employer un PT, puis confie le tir au repli gelé (43 tours dans 11 combats ; 208 PT inemployés sur 20 marches). Retirer ce court-circuit et faire porter l'avance par le score. À ne faire qu'après l'éclaireur d'approche (fiche 115) : retirée trop tôt, la règle laisse un livre qui n'avance pas.

## Ajout du 30 novembre 2026 : depuis la fiche 301, l'approche passive pilote le suiveur

L'analyse des combats de J2 (`37e41a9`, agent `stratege`) fait de cette fiche une priorité.

- **Mesuré** (55109807, défaite en combat d'éleveur) : au tour 8, le livre de Poireautecteur joue un bandage à danger 0. Au tour 9,
  `[Tactical] passive approach: 3 turns without damage (threshold 3); book search skipped` : il marche vers une case de danger 229,6,
  acceptée parce qu'elle reste sous la garde de 0,75 × 324 PV = 243 ; au tour 10, nouvelle marche (danger 173,9). Aucun PT dépensé
  (0/12 puis 0/10), 56 puis 180 PV perdus, mort au tour 12. Ses trois tours « passifs » étaient des soins sur Kassbi : le compteur ne
  repart à zéro que sur un dégât infligé (`StagnationTracker.ts`). Même règle dans 55109808 (tours 7-8) et 55109809 (tours 10-12).
- **Mesuré** : 7 marches forcées sur 38 tours de Poireautecteur en J2, contre 13 sur 245 en `7ed890c` (p = 0,009). En `7ed890c`, le plan
  du chef court-circuitait la règle ; depuis la fiche 301, `team.plan` reste nul pour un suiveur (`BookTurn.ts`,
  `team?.plan ? null : passiveApproach(...)`).
- **Mesuré** : toutes marches forcées confondues, 47 en J2 suivies de 1 701 PV perdus (36 par marche), contre 23 en J1 et 15 en
  `7ed890c` (p = 0,18) ; 29 % des PT utilisés sur ces tours.
- **Déduit** : la garde de 0,75 × PV était sûre tant que la carte gonflait le danger ; depuis la fiche 203, le subi vaut 0,27 du prévu
  sur ces marches (0,18 en J1) : la même garde laisse marcher plus loin dans le danger.
- **Test de régression attendu** : monde de 55109807 tour 9 (Poireautecteur à 324 PV, compteur passif à 3, plan du livre = bandage à
  danger 0) : aujourd'hui la marche est jouée sans recherche ; après, le plan du livre est joué, sauf si le score préfère la marche.
- **Indicateurs** : PV perdus par marche (36 en J2), tour de mort du suiveur en combat d'équipe, nuls et combats de 40 tours ou plus.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

Vocabulaire de cette fiche :

- « le livre » : le plan du tour par faisceau (`planBeam` et `planWithBook`, `src/Classes/Plannification/BookPlanner.ts` ; recherche dans `BookBeam.ts`, score dans `BookObjective.ts`) ;
- « repli gelé » : `planAct`, c'est-à-dire le plan conjoint (`TacticalPlanner.ts`) puis le plan B (`ReservePlan.ts`) ;
- « tour passif » : tour où aucune de mes actions n'a fait perdre de PV à sa cible, hors tours d'approche (`StagnationTracker.passiveTurns`, `src/Classes/Context/StagnationTracker.ts`) ;
- familles de règles posées à côté du score : famille 1, la règle retire des candidats au faisceau ; famille 2, elle joue à la place du faisceau ; famille 3, c'est une garde de budget.

### Constat 1 — confirmé avec corrections, gravité moyenne, effort L

Source : vérification « heuristiques », verdict 2 ; constats d'audit : execution-repli-budget-6, combats-equipe-6, objectifs-en-combat-8, livre-preparation-16, carte-danger-15, observation-11.

**Ce qui est établi.** À partir de 3 tours passifs (`PASSIVE_APPROACH_TURNS`, `src/Classes/Plannification/PassiveApproach.ts:15`, test ligne 26), `passiveApproach` rend une marche calculée par `stagnationEscape` (ligne 50 ; garde : danger < 0,75 × mes PV). `src/Brain/BookTurn.ts:84-85` joue alors cette marche et ne lance pas le livre. La marche ne porte aucun PT : ni boost, ni soin, ni tir. Si elle arrive en zone de tir avec des PT, `BookTurn.ts:98-101` confie le tir au plan B du repli gelé. Ce plan B compte les dégâts bruts (`ReservePlan.ts:304` et `:368`), ne lance ses puces que depuis la case courante et retient le tir au moindre coût de marche (`ReservePlan.ts:286`). C'est une règle de la famille 2 : elle joue à la place du faisceau.

Quatre faits de sonde précisent ce que le score fait dans le même état (monde du test `tests/passive-approach-fight-55039476.test.mjs`) :

- La case de l'approche passive est déjà un candidat du faisceau (un candidat finit sur la case 151, noté −2,5). Le score la classe derrière parce que son progrès est compté en distance de Manhattan vers l'ennemi (−2 cases), alors que la distance de marche vers la zone de tir baisse (7 → 5). « En faire un candidat du faisceau » ne change donc rien tel quel.
- Boosts en recharge : le livre avance de lui-même (cases 169 ou 152) avec un tir promis (52,8 ; 113,4 contre un ennemi à PV pleins). Boosts prêts : le faisceau de largeur 5 est saturé de variantes à 0,0 et rend « ne fait rien » (largeur 10 : 54,0).
- Bande exposée (danger 100 sur toute case sauf la mienne, 339 PV) : l'approche passive la traverse sans un PT ; le livre de largeur 5 rend 0,0 ; à largeur 20 il traverse déjà (44,9) ; avec le poids du danger × 0,5 il vaut 84,9, et × 0 il vaut 124,9, avec rocher + protéine puis deux rafales.
- Le plan B d'après-marche lit bien la carte de danger du début du tour depuis le commit `0555ff1` : « plan B sans carte de danger » est périmé.

**Ampleur.** Mesuré : 43 tours dans 11 combats (34 Kassbi, 9 Poireautecteur), soit 1,7 % des 2 490 tours de livre, et 25 tours sur 745 (3,4 %) sur les versions récentes (`51a215f..2f97ffa`). Mesuré : 20 marches seules, 0 PT employé sur 208 (55085902 T13, T14, T19 : bandage prêt non lancé à 188, 188 et 192 PV sur 218) ; 23 tours tirés par le plan B, 210 PT sur 232, 1 199 dégâts, dont 6 tours à 0 dégât (55055291 T6-T8 et 55084891 T11-T13 : 54 PT d'étincelles sur un bouclier absolu). Déduit par différence de médianes (50 tours contre 691, à 3 000 000 d'opérations) : une tentative refusée coûte environ 150 000 opérations (354 894 contre 201 064 hors planification). Non mesurable sans moteur local : l'effet sur l'issue des combats. Une comparaison « 52 contre 95 dégâts par tour » a circulé : elle compare deux populations, ne t'en sers pas.

### Constat 2 — confirmé, gravité mineure, effort S

Source : vérification « heuristiques », verdict 9 ; constats d'audit : coherence-docs-code-12.

**Ce qui est établi.** Le repli dit « gelé » a reçu cinq commits depuis sa déclaration : `a627a9e`, `1290bf4`, `b4a0c6f`, `cb144b8` et `0555ff1`. Les trois premiers sont des corrections ou des plafonds ; les deux derniers font évoluer l'approche passive. De plus `stagnationEscape` (`src/Classes/Plannification/TacticalStagnation.ts`) est appelé par `passiveApproach` (`PassiveApproach.ts:50`) avant le livre : une partie du code gelé est sur le chemin principal.

**Ampleur.** Mesuré : 43 tours (1,7 %) décidés par ce code hors de son rôle de repli.

## Travail demandé

Ne commence pas avant que les fiches 306, 115, 106 et 401 soient intégrées. Ce que chacune apporte ici :

- 115 : un candidat d'approche (« éclaireur ») au tour 1 du faisceau. Sans lui le livre rend « ne fait rien » quand le faisceau est saturé de variantes de boost à score égal.
- 106 : un meilleur enchaînement qui attend est exécuté tel quel, sans repli.
- 401 : le plan B tire sur les dégâts nets et ne tire plus à 0. C'est le premier temps du constat 1 : ne le refais pas ici.
- 306 : le compteur de passivité ne compte plus les bulbes ennemis non ciblés.

En attendant cette fiche, `docs/strategies.md` doit dire que `TacticalStagnation` et `PassiveApproach` sont sur le chemin principal : cette note d'attente est portée par la fiche 401, pas par celle-ci (voir l'étape 9 du commit 2).

Deux commits, dans cet ordre. Pour chacun : écris le test d'abord, vois-le échouer, puis corrige. Incrémente `// file version: N` dans chaque `.ts` modifié.

### Commit 1 — `feat(livre): le progrès se mesure en distance de marche`

1. Repère la mesure actuelle. `TurnOutcome.progress` (`BookObjective.ts:25-26`) est la distance de Manhattan gagnée vers l'ennemi visé le plus proche. Elle est calculée dans `BookBeam.ts` : `nearestTarget` (lignes 352-357), `stepOf` (ligne 648), `expandTurn` (lignes 1132, 1383-1389, 1399 et 1584). Elle est pesée par `objectiveOf` (`BookObjective.ts:110-111`), seulement quand le tour n'inflige aucun dégât.
2. Remplace cette mesure par la distance de MARCHE gagnée vers une case de tir : distance de marche de la case de départ à la zone de tir sur la cible, moins celle de la case finale.
3. Ne change ni le poids (`PROGRESS_WEIGHT` = 1,25), ni la condition « seulement sans dégât ». N'ajoute aucun terme nouveau au score.
4. Si le calcul a besoin d'une donnée préparée une fois par tour, c'est `planBeam` (`BookPlanner.ts`) qui la fournit au faisceau par `BeamEnv`. Compte ses opérations dans le budget du livre et lis le coût sur la ligne `[Book] ops`.
5. Dis dans le commit comment la distance est obtenue aux tours simulés (l'ennemi y est déplacé par le modèle) et ce qui est approché.
6. Vérifie les lecteurs du progrès : la pénalité de fuite sans tir lit son signe (`penalizeFleeNoShot`, `BookBeam.ts:1798-1809`), et l'éclaireur de la fiche 115 choisit le candidat de plus grand progrès. Ils doivent garder leur sens avec la nouvelle mesure.
7. Mets à jour le commentaire de `TurnOutcome.progress`, `docs/strategies.md` (ligne `progress` du tableau des poids) et `docs/observation-et-faisceau.md` (formule du score du faisceau, « progrès vers… »).
8. Si des scores changent, régénère les valeurs figées de `tests/book-beam-equivalence.test.mjs` et dis dans le commit lesquelles et pourquoi (contrat, section 3).

### Commit 2 — `fix(tour): l'approche passive ne remplace plus le livre`

1. Fais d'abord passer par le livre seul les tests des deux combats de référence (55039476 et 55085902, voir « Tests de régression attendus »). Tant qu'ils ne passent pas, garde la règle et dis ce qui manque : ne la retire pas.
2. Fais entrer la passivité dans le score par le crochet existant : `riskScale` = min(facteur du duel, `StagnationTracker.riskFactor`). Le crochet est `DuelState.riskScale` (`BookBeam.ts:93-99`), appliqué au danger exposé aux lignes 652, 1402, 1482 et 1542. Il est construit dans `planBeam` (`BookPlanner.ts:167-168`), aujourd'hui seulement quand le duel est actif. Le compteur est déjà dans le contexte du tour (`context.stagnation`, `BookTurn.ts:74`) ; le livre ne le lit pas encore.
3. Ne change pas la limite létale pour autant : hors duel, `accept` reste à 1.
4. Écris l'hypothèse de modèle dans `docs/strategies.md` : « chaque tour sans dégât infligé réduit le poids du danger exposé », avec sa justification (le danger est un majorant) et ses constantes (`PASSIVE_TURNS_AT_FULL_RISK` = 2, `PASSIVE_RISK_STEP` = 0,5 : poids plein jusqu'à 2 tours passifs, moitié au 3e, nul au 4e).
5. Dans `src/Brain/BookTurn.ts` : retire l'appel à `passiveApproach` (ligne 84), la variable `approach` (lignes 84-85 et 91) et le `planAct` d'après-marche (lignes 96-101). Le livre joue toujours. `planAct` ne reste qu'au cas où le livre ne rend pas de plan (ligne 103).
6. Supprime `src/Classes/Plannification/PassiveApproach.ts` et son import (`BookTurn.ts:12`) une fois qu'il n'a plus d'appelant dans `src/`. Ne garde pas la règle « au cas où » derrière le livre.
7. Ne modifie pas le repli gelé. `stagnationEscape` ne sert alors plus qu'au repli (`TacticalPlanner.ts`). `startThreat` (`TacticalTypes.ts:37`, lu par `ReservePlan.ts:206-209`) n'a plus d'appelant : laisse-le et signale-le dans ta réponse.
8. Réécris les tests qui décrivent la règle retirée, en gardant leur intention (liste dans « Tests de régression attendus »).
9. Mets à jour les documents. `docs/strategies.md` : phrase sur le repli gelé en tête de la chaîne de décision, « Invocations ennemies », « Passivité », « Approche passive », « Après une marche d'approche passive ». `docs/observation-et-faisceau.md` : point « Avant le livre » de la préparation, point « Cibles ». Si `docs/strategies.md` porte une note d'attente disant que `TacticalStagnation` et `PassiveApproach` sont sur le chemin principal (demandée par la fiche 401), remplace-la : après ce commit, le code gelé ne sert plus qu'au repli.

## Tests de régression attendus

- **Commit 1, progrès.** `tests/combat-book-beam.test.mjs`, ou un nouveau fichier `tests/book-walk-progress.test.mjs`. Monde de `tests/helpers/fight-54940819-world.mjs` (`world({ turn: 16, … })`, aides `firingZone` et `walkDistances`), comme dans `refactoring/sondes/heuristiques/probe_passive.mjs`. Attendu : le candidat sans tir qui finit sur la case 151 a un progrès de +2 (distance de marche à la zone de tir 7 → 5). Échoue aujourd'hui : progrès −2 en distance de Manhattan, note −2,5.
- **Commit 2, tour complet.** `tests/passive-approach-fight-55039476.test.mjs` (existe ; son dernier test, lignes 84-105, attend aujourd'hui `book search skipped`). Situation : monde de ce fichier, 3 tours passifs ou plus, danger 100 sur toute case sauf la mienne. Attendu : `turn()` journalise `[Book] chosen`, sans `book search skipped` ni `[Reserve]` ; la distance de marche à la zone de tir diminue ; un boost ou un soin prêt figure au plan. Échoue aujourd'hui : l'approche passive joue et le livre n'est pas lancé.
- **Commit 2, passivité dans le score.** Même monde, par `planBeam` avec un compteur à 2, 3 puis 4 tours passifs. Attendu : score inchangé à 2 tours passifs ; au 3e le danger exposé est multiplié par 0,5 dans le score de l'étape, au 4e par 0 ; la limite létale ne bouge pas. Échoue aujourd'hui : le livre ne lit pas le compteur. Ordre de grandeur donné par la sonde `probe_passive3.mjs` dans la bande exposée : 44,9 à poids plein, 84,9 à × 0,5, 124,9 à × 0.
- **Commit 2, tests existants à réécrire en gardant leur intention.** `tests/passive-approach-fight-55039476.test.mjs` (seuil, garde de survie, préférence d'exposition : ils appellent `passiveApproach`) ; `tests/reserve-after-walk.test.mjs`, lignes 131-142 (câblage approche passive puis plan B) ; `tests/summon-targets-fallback.test.mjs`, lignes 9 et 93-95 (route de l'approche vers le poireau, pas vers le bulbe). Dis dans le commit ce que chacun vérifie désormais.
- **Banc.** Combats 55039476 (cycle de 64 tours, nul) et 55085902 (aucun tir du livre en 22 tours) rejoués sur le banc de la fiche 04 : le livre avance (voir « Critères de fin »).
- Le test « plan B : cible à bouclier absolu 90, étincelle seule à portée, aucun lancer » appartient à la fiche 401 : ne le réécris pas ici.

## Risques et points d'attention

- **Constat 1, ordre.** Retirer le court-circuit AVANT que le faisceau sache avancer rouvre le cycle de 55039476 (64 tours, nul) et laisse Poireautecteur sans un tir (55085902 : sans la règle, le livre ne décide aucun tir en 22 tours, les 159 dégâts du combat viennent des trois tours passifs). Garde la règle tant que les tests de ces deux combats ne passent pas par le livre seul.
- **Constat 1, coût.** Une recherche du livre (médiane 22 % du maximum d'opérations) remplace la route de marche (médiane 197 000 opérations). Le coût de la distance de marche dans le livre n'est pas mesuré ; la fiche 115 a écarté une variante voisine du progrès (voir « Hors périmètre ») en partie pour le coût d'un parcours inverse par cible et par tour. Mesure-le.
- **Facteur de passivité, utilité.** La sonde montre que le livre traverse déjà la bande exposée sans ce facteur dès que le faisceau est assez large (44,9 à largeur 20). Mesure d'abord les deux combats de référence avec l'éclaireur de la fiche 115 et le commit 1 seuls, et rapporte ce que le facteur ajoute.
- **Facteur de passivité, crochet.** `factsOf` éteint le duel sous 50 % de mes PV max (`BookBeam.ts:491`, `MIN_LIFE_RATIO_FOR_BOOST`) : passé par ce crochet, le facteur de passivité s'éteindrait aussi sous ce seuil. Dis ce que tu fais de ce cas, et pourquoi. La ligne `[Book] profile` affiche `duel +N` dès que le crochet est rempli (`BookPlanner.ts:324-326`) : distingue la passivité du duel dans le journal.
- **Facteur de passivité, garde.** La règle retirée refusait toute case de danger ≥ 0,75 × mes PV. Dans le livre, à poids nul, il ne reste que la garde létale (danger exposé ≥ mes PV). C'est un changement de comportement : dis-le dans `Stratégie:`.
- **Bulbes et plans d'allié.** Ils n'ont pas de compteur de passivité (`observeForBulb` et `contextForAlly`, `src/Brain/TurnObservation.ts`) : facteur 1 pour eux.
- **Constat 2.** Aucun.
- **Documents.** `docs/strategies.md` est à 250 lignes pour un budget de 250 : toute ligne ajoutée se compense en condensant.
- **Sondes.** `probe_passive.mjs`, `probe_passive3.mjs`, `probe_passive_turn.mjs`, `counts.py` et `passive.py` sont sous `refactoring/sondes/heuristiques/`. Ce sont des points de départ non maintenus : chemins absolus à adapter. Les `.py` dépendent d'un module `loadlogs` qui n'a pas été conservé : ils ne tournent pas tels quels.

## Fichiers concernés (prévision)

Vérifiés au commit `791ed05`.

- src/Classes/Plannification/BookBeam.ts — commit 1, calcul du progrès (couloir FSC)
- src/Classes/Plannification/BookObjective.ts — commit 1, sens de `TurnOutcome.progress` (FSC)
- src/Classes/Plannification/BookPlanner.ts — commit 1 (donnée de marche fournie au faisceau) et commit 2 (facteur de passivité, journal) (FSC)
- src/Classes/Plannification/BookStandoff.ts — commit 2, seulement si le facteur y est combiné (FSC)
- src/Brain/BookTurn.ts — commit 2 (couloir EQP)
- src/Classes/Plannification/PassiveApproach.ts — commit 2, supprimé (hors des listes de couloir ; les critères de fin le traitent comme FSC)
- tests/combat-book-beam.test.mjs ou tests/book-walk-progress.test.mjs (nouveau) — commit 1
- tests/book-beam-equivalence.test.mjs — commit 1, valeurs figées si des scores changent
- tests/passive-approach-fight-55039476.test.mjs — commit 2, réécrit
- tests/reserve-after-walk.test.mjs — commit 2, test de câblage réécrit ou retiré
- tests/summon-targets-fallback.test.mjs — commit 2, partie « approche passive » retirée
- docs/strategies.md — les deux commits
- docs/observation-et-faisceau.md — les deux commits
- ChangeLog.md — une ligne par commit (contrat, sections 3 et 6)

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `feat(livre): le progrès se mesure en distance de marche`
- `fix(tour): l'approche passive ne remplace plus le livre`

## Hors périmètre

- Le temps (1) du premier constat (dégâts nets du plan B) : fiche 401.
- Garder la règle « au cas où » derrière le livre : c'est la règle à seuil qu'on retire.
- Créditer le progrès au prorata des dégâts manquants, ou l'ajouter à un tour qui inflige des dégâts : variantes écartées par l'étude (nouveau terme heuristique, fiche 115, second constat).
- Retirer du repli gelé le code que l'approche passive était seule à appeler (`startThreat`) : le repli ne reçoit que des corrections de bug ; à signaler, pas à faire.

## Critères de fin

- Préalables intégrés et mesurés : 115 (éclaireur), 106 (plan vide exécuté), 401.
- Rejouer sur le banc de la fiche 04 les combats 55039476 (cycle de 64 tours, nul) et 55085902 (aucun tir du livre en 22 tours) : le livre avance.
- L'hypothèse « chaque tour sans dégât infligé réduit le poids du danger exposé » est écrite dans `docs/strategies.md` avec sa justification (le danger est un majorant).
- Touche `BookObjective.ts`, `BookBeam.ts` et `PassiveApproach.ts` (couloir FSC) : ne pas intégrer pendant une fiche FSC en cours.
- Touche aussi `BookPlanner.ts` (couloir FSC), où le crochet du duel est construit : même précaution.
- Le coût en opérations de la distance de marche est mesuré sur la ligne `[Book] ops` et rapporté.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.

## À trancher par l'éleveur

Le facteur de passivité (poids du danger plein jusqu'à 2 tours passifs, moitié au 3e, nul au 4e) entre-t-il dans le score du livre comme hypothèse de modèle documentée, ou est-ce un seuil de trop ? La sonde montre que le livre traverse déjà la zone exposée sans lui quand le faisceau est assez large (44,9 à largeur 20). À poids nul, seule la garde létale (danger ≥ mes PV) remplace l'ancienne garde à 0,75 × mes PV.

**Recommandation de l'étude.** Commencer sans le facteur de passivité : mesurer sur le banc le livre avec l'éclaireur (fiche 115) et le progrès en distance de marche, et n'ajouter le facteur que si le livre reste passif.

**Décision de l'éleveur (30 novembre 2026).** Recommandation acceptée.

L'agent applique cette décision. Si elle contredit une étape de « Travail demandé », la décision l'emporte et il le dit dans sa réponse.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

Chemin : les scripts nommés ci-dessous (`counts.py`, `passive.py`, `probe_passive_turn.mjs`, `probe_passive.mjs`, `probe_passive3.mjs`) sont dans `refactoring/sondes/heuristiques/`.

<details>
<summary>Constat 1</summary>

Recompte (counts.py, passive.py) : 43 tours dans 11 combats (34 Kassbi, 9 Poireautecteur), 1,7 % des 2 490 tours de livre, 25 sur 745 (3,4 %) sur 51a215f..2f97ffa. 20 marches seules : 0 PT sur 208. 23 tours tirés par le plan B : 210 PT sur 232, 1 199 dégâts, dont 6 tours à 0 dégât (55055291 T6-T8 et 55084891 T11-T13 : 54 PT d'étincelles sur un bouclier absolu). Chiffres des auditeurs exacts. Quatre corrections. (a) « Plan B sans carte de danger » est périmé : depuis 0555ff1 le plan B d'après-marche lit la carte du début de tour ; rejoué sur dist/ (probe_passive_turn.mjs) : `[Reserve] start; danger modeled (all enemies; map of the turn start, after the walk)`. Restent vrais : dégâts bruts (ReservePlan.ts:304 et :368), puces depuis la case courante seulement, tir retenu au moindre coût de marche (:286). (b) « 52 contre 95 dégâts par tour » compare deux populations (les tours du livre sont triés sur dégâts > 0). (c) « En faire un candidat du faisceau » ne change rien tel quel : la case de l'approche passive EST déjà un candidat (probe_passive.mjs : un candidat finit en 151, noté −2,5) ; le score la classe derrière parce que son progrès est en distance de Manhattan (−2 cases) alors que la distance de marche vers la zone de tir baisse (7 -> 5). (d) Sans la règle le livre ne se bat pas toujours : dans 55085902 il ne décide aucun tir en 22 tours, les 159 dégâts du combat viennent des trois tours passifs. Ce que le score choisit dans l'état de déclenchement (monde du test du dépôt passive-approach-fight-55039476) : boosts en recharge, le livre avance de lui-même (cases 169 ou 152) avec un tir promis (52,8 ; 113,4 ennemi à PV pleins) ; boosts prêts, faisceau de largeur 5 saturé de variantes à 0,0, « ne fait rien » (largeur 10 : 54,0). Bande exposée (danger 100 partout, 339 PV, probe_passive3.mjs) : approche passive vers 116 sans PT ; livre largeur 5 : 0,0 ; largeur 20 : 44,9 (le score préfère DÉJÀ traverser) ; avec le facteur de risque que le faisceau lit déjà (`DuelState.riskScale`) à 0,5 : 84,9, à 0 : 124,9, avec rocher + protéine puis deux rafales.

</details>

<details>
<summary>Constat 2</summary>

`git show --stat` relu pour les cinq commits : a627a9e (TacticalStagnation, Budgets : plafonds), 1290bf4 (ReservePlan, TacticalPlanner : puce de zone), b4a0c6f (ReservePlan, TacticalPlanner, TacticalTypes : règle des cibles), cb144b8 (TacticalStagnation +46/−25 : deux niveaux de destination), 0555ff1 (ReservePlan +14, TacticalTypes +17 : carte du début de tour après la marche). Les trois premiers sont des corrections ou des plafonds ; les deux derniers font évoluer l'approche passive. PassiveApproach.ts:50 appelle bien `stagnationEscape`.

</details>
