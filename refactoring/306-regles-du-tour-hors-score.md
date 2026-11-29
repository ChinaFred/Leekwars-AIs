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

### Constat 1 — confirmé avec corrections, gravité mineure, effort S

Source : vérification « heuristiques », verdict 4 ; constats d'audit : execution-repli-budget-12.

**Ce qui est établi.** La salutation (`greetOnce`, BookTurn.ts:57) est dite avant l'observation et le plan ; `say` coûte 1 PT : le plan du tour 1 dispose de 9 PT au lieu de 10.

**Ampleur.** MESURÉ : 1 PT au tour 1 de chaque combat ; effet constaté dans 1 tour sur 179. SUPPOSÉ pour l'équipement actuel : protéine 3 + bulbe 6 + équipement 1 = 10 PT devient impossible au tour 1 ; aucun combat archivé des versions où l'invocation est au plan.

### Constat 2 — confirmé avec corrections, gravité mineure, effort S

Source : vérification « heuristiques », verdict 3 ; constats d'audit : execution-repli-budget-5, observation-7, coherence-docs-code-7, observation-11.

**Ce qui est établi.** `springChestTrap` (BookTurn.ts:70), branche fuite (ChestTrap.ts:115-120), appelle `me.moveAwayFrom` après l'observation et avant le plan : zone atteignable périmée, `planBeam` rend null sans message (BookPlanner.ts:160-163), plan conjoint « stale/inconsistent data », plan B « danger unknown » ; les PM dépensés ne sont pas dans l'historique. Famille 2, redondante : le danger forfaitaire du coffre est déjà dans la carte.

**Ampleur.** MESURÉ : 0 occurrence (aucune ligne `moved away` dans 443 combats ; 14 combats et 118 tours avec coffre ; 4 tours `[ChestTrap]` dans 3 combats, tous des tirs de piège). Défaut latent : quand il se déclenche, tous les PM partent sans lecture du danger et le livre est hors jeu pour le tour.

### Constat 3 — confirmé avec corrections, gravité mineure, effort S

Source : vérification « heuristiques », verdict 5 ; constats d'audit : observation-6.

**Ce qui est établi.** `observeStagnation` (TurnObservation.ts:58-65, appelée ligne 274) reçoit tous les ennemis vivants, invocations non ciblées comprises : un bulbe proche fixe le minimum `closest`, et une approche du poireau ennemi sans dégât compte alors comme tour passif (StagnationTracker.ts:124).

**Ampleur.** MESURÉ : 0 occurrence démontrée. Sur le chemin principal le compteur n'agit que par l'approche passive (le livre ne lit pas `stagnation` : seuls TacticalPlanner et PassiveApproach le lisent).

### Constat 4 — confirmé avec corrections, gravité mineure, effort S

Source : vérification « heuristiques », verdict 6 ; constats d'audit : livre-preparation-11.

**Ce qui est établi.** Le compteur de duel est nourri par `aliveEnemies()` (BookTurn.ts:77) : les PV des bulbes posés pendant la fenêtre s'ajoutent à la somme adverse (BookStandoff.ts:45-46) et masquent une baisse réelle du poireau ennemi, d'où un duel constaté à tort.

**Ampleur.** MESURÉ : au plus 3 tours sur 130 (2 %) ; non démontré sur le combat cité. Effet quand il se produit : poids du danger × 0,5 puis 0, limite létale jusqu'à 2 × mes PV.

## Travail demandé

**Pour le constat 1.** Dire la salutation après le plan, avec les PT restants, par la mécanique de `tellLeekLife` (BookTurn.ts:121), au premier tour où il en reste. Décision cosmétique : ni candidat du faisceau, ni terme de score.

**Pour le constat 2.** Supprimer la branche de fuite (ChestTrap.ts:115-120) : la carte de danger porte déjà le forfait du coffre (ChestDanger.ts, relu par `planBeam` aux lignes 198-205 et 309), le score choisit la case. Aucun terme nouveau. Mettre à jour tests/chest-trap.test.mjs:114 et la phrase de docs/strategies.md. À part (famille 3) : faire journaliser à `planBeam` la cause de ses retours null muets.

**Pour le constat 3.** Passer `livingTargets(hitMe).targets` à `observeStagnation` (distance, PV, nombre). Sans objet si l'approche passive est remplacée par le score.

**Pour le constat 4.** Nourrir le compteur avec `livingTargets(hitMe).targets` : même correctif d'une ligne que pour la passivité, à faire dans le même commit.

## Tests de régression attendus

- **Constat 1.** Tour 1 à 10 PT : la ligne `[History]` affiche `TP x/10` et `say` n'est appelé pour la salutation que s'il reste au moins 1 PT après le plan.
- **Constat 2.** Tour complet, coffre intact à 3 cases, ennemi pouvant le frapper : `moveAwayFrom` n'est jamais appelé avant le plan, une ligne `[Book] chosen` existe, aucune ligne `stale/inconsistent data`, et `[History]` compte les PM dépensés.
- **Constat 3.** Approche du poireau ennemi à 15, 11, 7 puis 3 cases avec un bulbe non ciblé à 2 cases : `passiveTurns` reste à 0.
- **Constat 4.** Cas P5 : poireau ennemi de 500 à 300 PV en 6 tours, deux bulbes de 100 PV posés entre-temps : `standoff.active` reste faux.

## Risques et points d'attention

- **Constat 1.** Salutation reportée d'un tour quand le plan emploie tout ; tests/turn-speech.test.mjs à adapter.
- **Constat 2.** Faible. Dans une zone entièrement « létale » (forfait ≥ PV) le livre ne tire pas pendant qu'il sort (sonde : 0 dégât au tour 1 alors que tirer puis marcher vers la même case finale était possible) : limite du faisceau à une case par groupe d'actions (faisceau-2), indépendante de cette règle.
- **Constat 3.** Faible : un bulbe qui devient cible change le nombre d'ennemis vus, ce qui est voulu.
- **Constat 4.** Aucun mesuré.

## Fichiers concernés (prévision)

- src/Brain/BookTurn.ts
- src/Brain/TurnSpeech.ts
- src/Brain/ChestTrap.ts
- src/Brain/TurnObservation.ts
- src/Classes/Plannification/BookPlanner.ts (journal des retours nuls)
- tests/turn-speech.test.mjs
- tests/chest-trap.test.mjs
- docs/strategies.md
- docs/observation-et-faisceau.md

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
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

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
