---
id: "306"
titre: "Trois règles du tour à remettre à leur place : salutation, fuite du coffre, compteurs de passivité et de duel"
couloir: EQP
priorite: P1
moteur: sonnet
reflexion: high
taille: S
depend_de: [02]
parallele_avec_precedente: oui
etat: a-faire
---
# 306 · Trois règles du tour à remettre à leur place : salutation, fuite du coffre, compteurs de passivité et de duel

| | |
|---|---|
| Moteur | **Sonnet** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (305) | Oui pour le développement : ne dépend que de 02 et peut passer avant 304 et 305, qui attendent des mesures. Même couloir : une seule intégration à la fois. |
| Dépend de | 02 |
| Débloque | 307 |
| Couloir | EQP — Équipe, bulbes et déroulé du tour (`src/Team/`, `src/Brain/BookTurn.ts`, `ChestTrap.ts`, `TurnSpeech.ts`) |
| Priorité | P1 — à faire d'abord |
| Taille | S (moins d'une demi-journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Trois défauts du déroulé du tour, chacun corrigé en quelques lignes : la salutation coûte 1 PT avant le plan du tour 1 ; la fuite du coffre déplace le poireau après l'observation et met le livre hors jeu pour le tour ; les compteurs de passivité et de duel comptent les bulbes ennemis non ciblés.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

Vocabulaire de cette fiche :

- « le livre » : le plan du tour par faisceau (`planBeam` et `planWithBook`, `src/Classes/Plannification/BookPlanner.ts`) ;
- « plan conjoint » et « plan B » : les deux étages du repli gelé (`planAct`) ;
- familles de règles posées à côté du score : famille 1, la règle retire des candidats au faisceau ; famille 2, elle joue à la place du faisceau ; famille 3, c'est une garde de budget ;
- « invocation non ciblée » : un bulbe ennemi que la règle des cibles écarte parce qu'il n'a pas pu me toucher (`livingTargets`, `src/Classes/Context/Targets.ts:34-37`).

### Constat 1 — confirmé avec corrections, gravité mineure, effort S

Source : vérification « heuristiques », verdict 4 ; constats d'audit : execution-repli-budget-12.

**Ce qui est établi.** `playBookTurn` (`src/Brain/BookTurn.ts`) appelle `greetOnce(me)` à la ligne 57, avant l'observation (ligne 65) et avant le plan (ligne 85). Dans le moteur, `say` retire 1 PT (`classes/EntityClass.java`, `say`, lignes 356-380 : `useTP(1)`, avant même le test des 2 `say` par tour ; sans PT, `say` rend faux). Le plan du tour 1 dispose donc de 9 PT au lieu de 10, et la ligne `[History]` du tour 1 affiche `TP x/9`.

**Ampleur.** Mesuré : 1 PT au tour 1 de chaque combat (179 tours 1 joués par le livre dans l'archive, tous à `TP x/9`). Mesuré : l'effet sur le plan n'est constaté que dans 1 de ces 179 tours ; une première estimation donnait 39 tours « contraints », le recomptage en garde 1 (dans les 38 autres, le 10e PT n'achetait rien : plus petit coût 3). Supposé, pour l'équipement actuel : protéine 3 + bulbe 6 + équipement 1 = 10 PT, impossible au tour 1 avec 9 PT ; aucun combat archivé ne porte une version où l'invocation est au plan.

### Constat 2 — confirmé avec corrections, gravité mineure, effort S

Source : vérification « heuristiques », verdict 3 ; constats d'audit : execution-repli-budget-5, observation-7, coherence-docs-code-7, observation-11.

**Ce qui est établi.** `springChestTrap` (`src/Brain/ChestTrap.ts`, appelé à `BookTurn.ts:70`, après l'observation et avant le plan) contient une branche de fuite, lignes 115-120. Quand aucun coffre n'est à piéger, si un coffre intact est proche et qu'un ennemi peut le frapper ce tour (`chestEnemyCouldWake`, lignes 72-90), elle appelle `me.moveAwayFrom`. Ce déplacement périme la zone atteignable et la carte de danger du tour : `planBeam` rend null sans message (`BookPlanner.ts:160-163`), le plan conjoint s'arrête sur « stale/inconsistent data » (`TacticalPlanner.ts:156`) et le plan B joue avec « danger unknown ». Les PM dépensés ne passent pas par `track` : ils manquent à la ligne `[History]`. La règle est de la famille 2, et elle est redondante : le danger forfaitaire du coffre est déjà dans la carte de danger (`src/Classes/Context/ChestDanger.ts`, ajouté par `EnemyMemory.updateThreatMap`), et le livre le relit (`BookPlanner.ts:198-205` et `:309`).

**Ampleur.** Mesuré : 0 occurrence dans l'archive (aucune ligne `moved away` dans 443 combats ; 14 combats et 118 tours avec coffre ; 4 tours `[ChestTrap]` dans 3 combats, tous des tirs de piège). C'est un défaut latent : quand la branche se déclenche, tous les PM partent sans lecture du danger et le livre est hors jeu pour le tour. Mesuré par sonde (coffre à 3 cases, 3 PM) : avec la règle, 3 PM dépensés pour rester dans la zone du coffre, 0 dégât, 10 PT inutilisés ; sans elle, le livre joue (2 PM, sortie de zone prévue au tour suivant), 0 dégât aussi. Un gain de « 44 dégâts et 8 PT » a été avancé : il compare avec un monde sans coffre, ce n'est pas le gain de la correction.

### Constat 3 — confirmé avec corrections, gravité mineure, effort S

Source : vérification « heuristiques », verdict 5 ; constats d'audit : observation-6.

**Ce qui est établi.** `observeStagnation` (`src/Brain/TurnObservation.ts:58-67`, appelée à la ligne 274) calcule la somme des PV, la distance au plus proche et le nombre d'ennemis sur tous les ennemis vivants, invocations non ciblées comprises. Un bulbe proche fixe alors le minimum `closest` du compteur, et une approche du poireau ennemi sans dégât est comptée comme un tour passif (`src/Classes/Context/StagnationTracker.ts:124`).

**Ampleur.** Mesuré : 0 occurrence démontrée dans l'archive (dans 55082497, les trois déclenchements de l'approche passive ne viennent pas des bulbes ; aucun déclenchement dans 55082494, 55082499 et 55082504). Sur le chemin principal, le compteur n'agit aujourd'hui que par l'approche passive : le livre ne lit pas `stagnation`, seuls `TacticalPlanner.ts` (ligne 209) et `PassiveApproach.ts` (ligne 26) le lisent. L'étude notait ce correctif « sans objet si l'approche passive est remplacée par le score » ; or la fiche 307, qui la remplace, prévoit de faire lire ce même compteur par le score du livre : le correctif garde son objet.

### Constat 4 — confirmé avec corrections, gravité mineure, effort S

Source : vérification « heuristiques », verdict 6 ; constats d'audit : livre-preparation-11.

**Ce qui est établi.** Le compteur de duel (`StandoffTracker`, `src/Classes/Plannification/BookStandoff.ts`) est nourri à `BookTurn.ts:77` avec `aliveEnemies()`. Les PV des bulbes posés pendant la fenêtre de 6 tours s'ajoutent à la somme adverse (`BookStandoff.ts:45-46`) et masquent une baisse réelle des PV du poireau ennemi : un duel est constaté à tort.

**Ampleur.** Mesuré : au plus 3 tours sur 130 (2 %), dans 3 combats (55055183, 55060929, 55084887), soit l'ordre de grandeur de l'erreur du rejeu ; non démontré sur le combat d'invocateur 55082504, où les 24 tours de duel restent un duel sans les bulbes. Effet quand le défaut se produit : poids du danger × 0,5 puis 0, limite létale jusqu'à 2 × mes PV.

## Travail demandé

Trois commits, dans cet ordre. Pour chacun : écris le test d'abord, vois-le échouer, puis corrige (voir « Tests de régression attendus »). Incrémente `// file version: N` dans chaque `.ts` modifié. Relis les numéros de ligne avant de modifier : la fiche 02, intégrée avant celle-ci, a pu les décaler.

### Commit 1 — `fix(tour): la salutation se dit après le plan, avec les PT restants`

1. Dans `src/Brain/BookTurn.ts`, `playBookTurn` : retire l'appel `greetOnce(me)` de la ligne 57. Laisse `startTurnSpeech()` (ligne 56) en début de tour.
2. Dis la salutation en fin de tour, à l'endroit où `tellLeekLife` est appelé (ligne 121) : après `equipOpeningWeapon` (ligne 105) et après `actionHistory.end()` (ligne 119), juste avant le récit. La salutation passe la première ; le récit prend les `say` qui restent (`MAX_SAYS_PER_TURN` = 2, `src/Brain/TurnSpeech.ts:7`). Garde l'appel protégé par `guarded`.
3. Dans `src/Brain/TurnSpeech.ts`, `greetOnce` (lignes 23-30) : ne dis la salutation que s'il reste au moins 1 PT, et ne la marque comme dite (`greeted`) que lorsqu'elle l'est. Sans PT, elle est reportée au premier tour où il en reste.
4. Ne réserve aucun PT pour la salutation. N'en fais ni un candidat du faisceau, ni un terme du score : c'est une décision cosmétique.
5. Mets à jour le commentaire d'en-tête de `playBookTurn` (`BookTurn.ts:38`, « salutation au tour 1 ») et le point « Paroles » de `docs/strategies.md`.

### Commit 2 — `fix(coffre): retire la fuite du coffre, la carte de danger porte déjà son forfait`

1. Dans `src/Brain/ChestTrap.ts`, `springChestTrap` : supprime la branche de fuite (lignes 115-120). Quand `contestedChest` rend null, la fonction rend `false` sans rien faire.
2. Supprime ce qui n'a plus d'appelant : `chestEnemyCouldWake` (lignes 72-90), `enemyShotRange` (lignes 63-70) et l'import de `CHEST_REACH` (ligne 3). Vérifie par une recherche qu'aucun autre fichier de `src/` ne s'en sert (c'est le cas au commit `791ed05`).
3. N'ajoute aucun terme, ni au score ni à la carte de danger : le forfait du coffre y est déjà, le score choisit la case.
4. Ne touche pas au tir de piège (lignes 113 et 123-128 du même fichier).
5. Dans `tests/chest-trap.test.mjs`, réécris le test des lignes 110-115 (il attend `["flee:20"]`) : même monde, aucun déplacement attendu. Garde son intention, et dis-le dans le commit.
6. Dans `docs/strategies.md`, retire la phrase « Fuite du coffre » (fin du paragraphe « Piège du coffre »).
7. Dans le même commit, dans `src/Classes/Plannification/BookPlanner.ts`, `planBeam` : fais journaliser la cause de chaque retour null aujourd'hui muet. Il y en a deux : celui des lignes 160-163 (aucun ennemi visé, zone ou carte absente, tronquée ou périmée, carte d'une autre entité ou d'un autre tour, `candidateCells` différent de `reachable.size`, plus de place pour exécuter) et celui de la ligne 202 (danger d'une case inconnu, non fini ou négatif). Écris une ligne `[Book]` (contexte `PLANNING`) qui nomme la cause, sur le modèle des lignes 152 et 156. Le comportement ne change pas : `planBeam` rend toujours null. C'est une garde (famille 3) rendue visible, pas une règle nouvelle.
8. Décris la nouvelle ligne de journal dans `docs/observation-et-faisceau.md`.

### Commit 3 — `fix(observation): passivité et duel comptés sur les cibles, pas sur les bulbes non ciblés`

1. Dans `src/Brain/TurnObservation.ts`, `observeStagnation` (lignes 58-67) : calcule la somme des PV, la distance au plus proche et le nombre d'ennemis sur les cibles, pas sur tous les vivants. Les cibles sont celles de la règle commune : `livingTargets(hitMe).targets` (`src/Classes/Context/Targets.ts`), avec `hitMe` = `enemyMemory.mayHaveHitMe` (déjà exposé par `teamTargetRule`, ligne 352 du même fichier). Tu peux appliquer `targetEnemies` à la liste du tour déjà lue (`living()`) : même résultat, et la liste des ennemis n'est pas redemandée au jeu.
2. Ne change pas la clé des positions (`noteEnemyPositions`, ligne 64) : le constat ne porte que sur la distance, les PV et le nombre.
3. Dans `src/Brain/BookTurn.ts`, ligne 77 : nourris `standoff.observe` avec `livingTargets(hitMe).targets` au lieu de `aliveEnemies()` (`hitMe` est défini ligne 72). Retire l'import de `aliveEnemies` (ligne 14) s'il ne sert plus.
4. Ne modifie ni `StagnationTracker.ts` ni `BookStandoff.ts` : seules leurs entrées changent.
5. Mets à jour `docs/observation-et-faisceau.md` (étape « Stagnation » de l'observation, point « Cibles ») et `docs/strategies.md` (points « Invocations ennemies » et « Passivité ») : passivité et duel comptent les cibles.

## Tests de régression attendus

Les mondes de test partagent des compteurs de module (`greeted`, `stagnation`, le compteur de duel de `BookTurn.ts`) : un fichier de test est un processus, mets chaque scénario de tour complet dans un fichier neuf.

- **Commit 1, tour complet.** Nouveau fichier `tests/greeting-after-plan.test.mjs`, monde `tests/helpers/turn-world.mjs`. Situation : tour 1, 10 PT, et un `say` qui retire 1 PT comme le moteur (l'aide actuelle a `say = () => {}`, ligne 15 : sans ce retrait le test passe déjà). Attendu : la ligne `[History]` affiche `TP x/10` ; le `say` de la salutation vient après le plan, et seulement s'il reste au moins 1 PT. Second cas : plan qui emploie les 10 PT, aucune salutation ce tour, salutation au tour suivant. Échoue aujourd'hui : la ligne affiche `TP x/9`.
- **Commit 1, tests existants.** `tests/turn-speech.test.mjs` (premier test : ordre salutation puis récit) est à adapter. Relance `tests/turn-robustness.test.mjs` (lignes 11-27 et 39) et `tests/logging.test.mjs` (ligne 386 et ordre des dernières lignes) : adapte-les seulement si l'ordre des lignes change, en gardant leur intention.
- **Commit 2, unité.** `tests/chest-trap.test.mjs`, test des lignes 110-115 réécrit : moi à 2 cases du coffre, ennemi à 6 qui peut le frapper. Attendu : `springChestTrap` rend `false` et aucun événement (`[]`). Échoue aujourd'hui : `["flee:20"]`.
- **Commit 2, tour complet.** Nouveau fichier `tests/chest-no-flee-turn.test.mjs`. Situation : coffre intact à 3 cases, 3 PM, ennemi pouvant le frapper. Attendu : `moveAwayFrom` n'est jamais appelé avant le plan, une ligne `[Book] chosen` existe, aucune ligne `stale/inconsistent data`, et `[History]` compte les PM dépensés. Échoue aujourd'hui (sonde : `moved away 3 cell(s)`, `plan none`, `[History] T3 TP 0/10 MP 0/3`). Point de départ : `refactoring/sondes/heuristiques/probe_chest.mjs`.
- **Commit 2, journal.** Dans `tests/combat-book-beam.test.mjs` ou le fichier ci-dessus : zone atteignable périmée passée à `planBeam`. Attendu : retour null et une ligne `[Book]` qui nomme la cause. Échoue aujourd'hui : aucun message.
- **Commit 3, passivité.** Nouveau fichier `tests/target-counters.test.mjs`, par `observeTurn` et `stagnation` de `dist/Brain/TurnObservation.js`. Situation : le poireau ennemi approche à 15, 11, 7 puis 3 cases, un bulbe non ciblé reste à 2 cases, aucun dégât infligé. Attendu : `passiveTurns` reste à 0. Échoue aujourd'hui : le bulbe fixe `closest` à 2 et chaque tour compte comme passif.
- **Commit 3, duel.** Nouveau fichier `tests/standoff-targets.test.mjs`, par `turn()` de `dist/Main/Kassbi_Book.js` (le compteur de duel de `BookTurn.ts` n'est pas exporté). Situation : le poireau ennemi passe de 500 à 300 PV en 6 tours sous mes tirs, deux bulbes de 100 PV sont posés entre-temps, mes PV ne baissent pas. Attendu : le duel reste inactif (la ligne `[Book] profile` ne porte pas `duel +`). Échoue aujourd'hui (sonde relancée : duel actif avec les deux bulbes, inactif sans).

## Risques et points d'attention

- **Constat 1.** La salutation est reportée d'un tour quand le plan emploie tout. Si le tour s'arrête avant sa fin (limite d'opérations pendant `planForAllies`, `BookTurn.ts:107-117`), elle est reportée aussi : c'est l'étape 3 du commit 1 qui évite de la perdre.
- **Constat 2.** Faible. Dans une zone entièrement « létale » (forfait du coffre ≥ mes PV), le livre ne tire pas pendant qu'il sort (sonde : 0 dégât au tour 1, alors que tirer puis marcher vers la même case finale était possible). C'est une limite du faisceau, une seule case finale par groupe d'actions (constat d'audit « faisceau-2 », dont part la fiche 115), indépendante de cette règle. Ne la corrige pas ici.
- **Constat 2, journal.** `tests/logging.test.mjs` compare des lignes exactes : relance-le après l'ajout des lignes de cause.
- **Constat 3.** Faible : un bulbe qui devient cible change le nombre d'ennemis vus, ce qui est voulu. Le compteur corrigé est aussi lu par le repli gelé (`TacticalPlanner.ts:209`) : c'est une correction de bug, alignée sur la règle des cibles que le repli applique déjà (`TacticalPlanner.ts:162`). Dis-le dans la ligne `Stratégie:` du commit.
- **Constat 4.** Aucun mesuré.
- **Documents.** `docs/strategies.md` est à 250 lignes pour un budget de 250 : toute ligne ajoutée se compense en condensant.
- **Sondes.** `probe_chest.mjs`, `summon_passive.py` et `duel.py` sont sous `refactoring/sondes/heuristiques/`. Ce sont des points de départ non maintenus : chemins absolus à adapter. Les `.py` lisent un fichier `rows.pkl` produit par `counts.py` à partir d'un module `loadlogs` qui n'a pas été conservé : ils ne tournent pas tels quels.

## Fichiers concernés (prévision)

Vérifiés au commit `791ed05`.

- src/Brain/BookTurn.ts — commits 1 et 3 (couloir EQP)
- src/Brain/TurnSpeech.ts — commit 1 (EQP)
- src/Brain/ChestTrap.ts — commit 2 (EQP)
- src/Classes/Plannification/BookPlanner.ts — commit 2, journal des retours nuls (couloir FSC)
- src/Brain/TurnObservation.ts — commit 3 (couloir ENN)
- tests/greeting-after-plan.test.mjs — nouveau, commit 1
- tests/turn-speech.test.mjs — commit 1, à adapter
- tests/turn-robustness.test.mjs, tests/logging.test.mjs — commits 1 et 2, à relancer, à adapter si l'ordre des lignes change
- tests/chest-trap.test.mjs — commit 2, un test réécrit
- tests/chest-no-flee-turn.test.mjs — nouveau, commit 2
- tests/target-counters.test.mjs, tests/standoff-targets.test.mjs — nouveaux, commit 3
- docs/strategies.md — les trois commits (« Paroles », « Piège du coffre », « Invocations ennemies », « Passivité »)
- docs/observation-et-faisceau.md — commits 2 (journal) et 3 (stagnation, cibles)
- ChangeLog.md — une ligne par commit qui change le jeu (contrat, sections 3 et 6)

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `fix(tour): la salutation se dit après le plan, avec les PT restants`
- `fix(coffre): retire la fuite du coffre, la carte de danger porte déjà son forfait`
- `fix(observation): passivité et duel comptés sur les cibles, pas sur les bulbes non ciblés`

## Hors périmètre

- Retirer l'approche passive : fiche 307.
- Le tir de piège sur le coffre et l'arme d'ouverture : enjeu nul, laissés.

## Critères de fin

- Avec le commit du coffre : `planBeam` journalise la cause de ses retours nuls aujourd'hui muets.
- Touche `src/Brain/TurnObservation.ts` (couloir ENN) et `BookPlanner.ts` (couloir FSC) : petites retouches, à intégrer quand ces couloirs n'ont rien en cours.
- `BookTurn.ts` est aussi modifié par les fiches 02, 106, 301 et 302 : rebase attendu sur les lignes 57 à 121 (contrat, section 3).
- `docs/strategies.md` reste dans son budget de 250 lignes (il y est déjà au commit `791ed05`).
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

Chemin : les scripts nommés ci-dessous (`probe_chest.mjs`, `summon_passive.py`, `duel.py`) sont dans `refactoring/sondes/heuristiques/` ; la « sonde P5 » et la « sonde de l'auditeur » n'ont pas été conservées.

<details>
<summary>Constat 1</summary>

Moteur relu (classes/EntityClass.java, `say`, lignes 356-380) : `ai.getEntity().useTP(1)` avant même le test de `SAY_LIMIT_TURN` (2, state/Entity.java:46). La doc officielle (function/get-all) ne donne pour `say` que 30 opérations, pas le coût en PT : c'est le moteur qui fait foi. Recompte : 179 tours de salutation, tous au tour 1, tous à `TP x/9`. Correction : « contraignant dans 39 tours » est exagéré. Sur les 39 tours sans PT restant, 38 sont bottes + motivation + protéine + équipement (3 + 4 + 3 + 1 − 2 PT gagnés = 9) : le 10e PT n'achetait rien (plus petit coût 3) ; un seul (bottes + protéine + étincelle) aurait pu équiper l'arme.

</details>

<details>
<summary>Constat 2</summary>

Lecture confirmée et sonde de l'auditeur relancée (mêmes lignes : `moved away 3 cell(s)`, `plan none`, `[History] T3 TP 0/10 MP 0/3`). Ma sonde (probe_chest.mjs) neutralise la règle dans le MÊME monde (`moveAwayFrom` simulé qui ne bouge pas). Coffre à 3 cases, 3 PM : avec la règle, 3 PM dépensés pour finir à 6 cases du coffre, donc toujours dans sa zone (`steps = min(PM, 8 − distance)`), 0 dégât, 10 PT inutilisés ; sans la règle le livre joue (`[Book] chosen: [158>158 - …]`, 2 PM, sortie de zone prévue au tour 2), 0 dégât aussi. Le gain « 44 dégâts et 8 PT » d'execution-repli-budget-5 compare avec un monde SANS coffre : ce n'est pas le gain de la correction. Coffre à 5 cases, 5 PM : le livre seul sort de la zone et tire deux fois (44 dégâts).

</details>

<details>
<summary>Constat 3</summary>

Lecture confirmée. La sonde de l'auditeur appelle le compteur seul avec un bulbe collé à 2 cases dès le tour 1 : monde artificiel. Recompte sur les combats réels à invocations non ciblées (summon_passive.py : distance au poireau, à l'invocation, passivité vue, par tour) : dans 55082497 les trois déclenchements de l'approche passive (T6, T15, T24) ont lieu à 16, 13 et 17 cases d'un poireau qui s'éloigne, à distance comparable des bulbes : le bulbe n'en est pas la cause ; dans 55082494, 55082499 et 55082504, aucun déclenchement. L'auditeur le disait (« lien de cause non isolé »).

</details>

<details>
<summary>Constat 4</summary>

Lecture confirmée, sonde P5 relancée (duel actif avec deux bulbes de 100 PV posés, inactif sans). J'ai rejoué `StandoffTracker` sur toute l'archive (duel.py), avec tous les ennemis vivants puis sans les invocations ; mon rejeu retrouve 128 des 130 tours où le journal affiche `duel +`. Faux duel (journal oui, sans invocations non) : 3 tours sur 130, dans 3 combats (55055183, 55060929, 55084887), soit l'ordre de grandeur de l'erreur du rejeu. Dans 55082504, l'invocateur cité, les 24 tours de duel restent un duel sans compter les bulbes.

</details>
