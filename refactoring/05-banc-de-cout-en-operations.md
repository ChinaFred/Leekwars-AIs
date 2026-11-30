---
id: "05"
titre: "Mesurer le coût en opérations hors ligne et retirer les aides de mesure mortes"
couloir: PREP
priorite: P2
moteur: opus
reflexion: high
taille: M
depend_de: [04, 02]
parallele_avec_precedente: non
autres_couloirs: []
decision_eleveur: oui
etat: a-faire
---
# 05 · Mesurer le coût en opérations hors ligne et retirer les aides de mesure mortes

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (04) | Non : s'intègre après 04 (mêmes fichiers sous `scripts/bench/`). |
| Dépend de | 04, 02 |
| Débloque | 207 |
| Couloir | PREP — Préparation : mesure, outillage, documents (fiches toutes parallèles entre elles) |
| Priorité | P2 — après les premières mesures |
| Taille | M (une journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Rendre réutilisable le modèle de coût validé pendant l'étude (coûts natifs officiels + 0,6 par nœud d'expression, écart de 1 à 3 % sur trois phases d'un tour réel) pour qu'une fiche de performance chiffre son gain avant et après sans combat. Retirer les aides de mesure que plus rien n'appelle et réécrire le skill `profil-ops` autour des lignes de journal réelles.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier. Les emplacements cités ont été relus dans le code, et les coûts officiels relus à leur source, à la relecture de cette fiche.

### Constat 1 — confirmé, gravité mineure, effort S

Source : vérification « accesseurs-ops », verdict 10 ; constats d'audit : mesures-ops-15.

**Ce qui est établi.** `src/Toolbox/Debug.ts` exporte cinq aides qu'aucun code de combat n'appelle : la classe `Operations` (lignes 138 à 164) et les fonctions `debugBeginTurn` (ligne 171), `debugEndTurn` (182), `debugSet` (190) et `debugMap` (201). Dans `src/` hors `_oldLeekScript/`, seules leurs définitions répondent à la recherche. Leurs appelants sont trois fichiers de tests : `tests/logging.test.mjs` (lignes 247 à 289), `tests/toolbox.test.mjs` (lignes 30 à 48) et `tests/marker.test.mjs` (lignes 377 à 411). Le skill `.claude/skills/profil-ops/SKILL.md` présente pourtant la classe `Operations` comme l'outil de mesure par phase (lignes 15 et 16) et renvoie à `--grep "# Operations"` (ligne 19).

Relevé à la relecture :

- `debugPause` (lignes 166 à 169) n'est appelée que par `debugEndTurn` ; le drapeau `DEBUGS.OPERATIONS` (ligne 9) n'est lu que par `Operations` ; l'import `COLORS` (ligne 3) ne sert qu'à `Operations`.
- `tests/logging-policy.test.mjs:177` contient le texte `debugOperations()` dans une chaîne analysée, pas un appel.

**Ampleur.** Aucun effet en combat (déduit de la lecture : aucun appelant).

### Constat 2 — confirmé avec corrections, gravité moyenne, effort L

Source : vérification « accesseurs-ops », verdict 1 ; constats d'audit : observation-1.

**Ce qui est établi.**

- Les objets de l'API du jeu n'ont pas de champs : coordonnées de case, obstacles et caractéristiques d'armes et de puces passent par des accesseurs natifs, facturés à chaque lecture. Coûts officiels (relus sur `https://leekwars.com/api/function/get-all`) : `cell.x` et `cell.y` 5 opérations, portées et type de lancer 15, `features` 125.
- Ces appels natifs ne font que 25 à 31 % des opérations d'un tour (39 % de l'observation). Le reste est le JavaScript, facturé 0,6 opération par nœud d'expression.
- La part des « données fixes » (coordonnées, caractéristiques d'items) vaut 20 à 25 % du tour. Une première estimation donnait environ 30 % ; le recomptage donne 20 à 25 %. Elle est surtout dans le faisceau (`expectedHealOf`, `nearestKnownOf`, `bestRetreat`, `summonCells`), pas dans la carte de danger (3 à 5 % du tour ; plus de 5 % seulement au-delà d'environ 300 paires).
- Ces chiffres viennent d'un modèle de coût : coûts natifs officiels, plus 0,6 par nœud d'expression. L'étude l'a comparé au journal du tour 1 du combat 55085491 : `prepare` 44 389 modélisé contre 44 843 au journal (−1 %), `cand` du niveau 1 50 804 contre 52 552 (−3 %), `support` 634 contre 640 (−1 %). C'est ce modèle que cette fiche rend réutilisable. Les retouches du code que le constat propose sont le travail des fiches 202 et 207 (voir « Hors périmètre »).

**Ampleur.**

- Modélisé (monde instrumenté, comparé à trois phases journalisées d'un tour réel, écart de 1 à 3 %) : les accesseurs de données fixes font 20 à 25 % des opérations d'un tour en médiane.
- Modélisé, sur 287 états réels distincts (45 combats, code et équipement actuels) : natif 24,9 % (tout prêt) à 31,1 % (boosts en recharge) ; coordonnées 11,3 à 14,6 % ; items 8,5 à 10,3 % ; grille 0,7 % ; observation 9,4 à 12,1 % du tour.
- Modélisé, gain atteignable par les fiches 202 et 207 : items lus une fois par combat, 7,8 à 9,9 % du tour ; coordonnées, 9 à 12 % si elles deviennent des champs simples de nos propres entrées, environ 3 % seulement derrière des fonctions `cx(cell)` et `cy(cell)` (un appel coûte 8 nœuds, soit 4,8 opérations, contre 6,2 pour l'accesseur). Trois retouches prototypées plus un instantané des items : 17,5 % du tour (1er décile 12, 9e décile 22), profondeur 3 atteinte dans 203 états au lieu de 160. Carte de danger seule : 3 à 5 %.
- Supposé au départ : 30 %. Le recomptage ci-dessus le remplace.

## Travail demandé

Deux commits, dans cet ordre. Le premier ne touche pas à `src/`. Le second ne change aucun comportement.

Avant de commencer, regarde sur la branche d'intégration si `scripts/bench/` existe déjà : la fiche 04 y pose un banc de rejeu, qui reconstruit l'état d'un tour à partir de `fight.json` et garde en cache la table des armes et des puces. S'il existe, sers-toi de sa reconstruction et de son cache au lieu d'en écrire d'autres. Sinon, pars de `makeFightWorld` (ci-dessous).

### Commit 1 — `build(banc): modèle de coût en opérations hors ligne`

**Points de départ.** `refactoring/sondes/accesseurs-ops/` porte le modèle de coût de l'étude. Ces scripts ne sont pas maintenus. Leurs chemins absolus pointent vers un répertoire qui n'existe plus, et ils lisent des fichiers qui n'ont pas été gardés : `functions.json` (coûts officiels), `chips.json` et `weapons.json` (table des items), `turns.json` (liste de tours réels tirée des journaux) et la copie instrumentée `inst/dist`. Tout cela se refait (étapes 2, 3 et 6).

- `instrument.mjs` : écrit une copie de `dist/` où chaque instruction et chaque nœud d'expression exécuté incrémente un compteur.
- `vworld.mjs` (`makeFightWorld`) : monde où chaque accesseur de l'API est facturé à son coût officiel, sur la carte réelle d'un combat archivé.
- `replay_turn.mjs` : joue un tour dans ce monde ; rend le total modélisé, la part native par famille et les phases.
- `batch.py` : lance `replay_turn.mjs` sur une liste de tours réels et compare le modèle au journal.

**Étapes.**

1. Range l'outil dans `scripts/bench/` (fichiers `.mjs` ; seule dépendance : `typescript`, déjà installée) et ajoute un script à `package.json` (nom proposé : `bench:ops`). L'outil n'appelle jamais `npm run build`, `npm test` ni `npm run test:only`, et n'écrit rien dans le `dist/` du dépôt.
2. Instrumenteur. Reprends `instrument.mjs` : à partir d'un `dist/` compilé, écris une copie instrumentée hors des fichiers suivis (par exemple sous `node_modules/.cache/kassbi/`, dossier déjà utilisé par `scripts/tests-state.mjs`). Le compte suit le modèle du moteur : une unité par nœud d'expression évalué et une par instruction.
3. Table des coûts natifs. Lis-la par GET sur `https://leekwars.com/api/function/get-all` (champ `operations`, lecture seule) et garde-la en cache hors de Git. Valeurs relues à la relecture : `getCellX` et `getCellY` 5, `getEntity` 5, portées et type de lancer 15, `getWeaponEffects` et `getChipEffects` 125, `lineOfSight` 31, `getCooldown` 30, `debug` 100. Un coût de −1 (par exemple `getMessages`, `getPathLength`) veut dire « coût variable » : la sonde le compte 0. Écris cette limite en tête de l'outil.
4. Monde à accesseurs facturés. Reprends `vworld.mjs` :
   - chaque lecture d'un accesseur de l'API ajoute son coût officiel ; lire `Fight.me.id` coûte un `getEntity` à chaque fois ;
   - fonctions natives de tableau et de chaîne : 1 opération par élément (du tableau pour `sort`, `fill`, `reverse`, `join`, `copyWithin`, `splice` ; du résultat pour `slice`, `concat`, `flat`, `Array.from`, `JSON.stringify`, `repeat`, `padStart`, `padEnd`) ;
   - une ligne de journal : 100 opérations, plus 1 par caractère ;
   - total modélisé = opérations natives + partie entière de (0,6 × événements JavaScript) (contrat, section 8).

   Corrige deux identifiants faux de la table `EFFECT` de la sonde : `RAW_BUFF_RESISTANCE` vaut 42 et `RAW_BUFF_WISDOM` 44 (la sonde écrit 40 et 42 ; constantes officielles relues sur `https://leekwars.com/api/constant/get-all`). La sonde suppose aussi que notre poireau est l'entité 0 : retrouve-le par `farmer_id` et `account` de `meta.json`.
5. Sortie. Pour un état rejoué (combat, tour), affiche : le total modélisé du tour, la part native, le détail par famille (coordonnées, items, grille, lignes de vue, état, fonctions natives, journal) et les opérations par phase. Les phases se repèrent aux lignes de journal du tour : l'observation jusqu'à `[Threat]`, puis `prepare` et chaque niveau du faisceau (`cand`, `retreat`, `support`, `summon`) de la ligne `[Book] ops`. L'outil n'écrit aucun fichier suivi par Git.
6. Écart annoncé. À chaque exécution, ou en tête de l'outil avec la commande qui le recalcule, donne l'écart du modèle sur un tour réel journalisé. Tour de référence de l'étude : tour 1 du combat 55085491, dont le journal dit `prepare 44843`, niveau 1 `cand 52552` et `support 640`. L'étude modélisait 44 389, 50 804 et 634. Refais la mesure toi-même (voir « Risques », deuxième ligne) et annonce ton chiffre, pas celui de l'étude. Pour les tours 2 à 4, où l'état était approché à la main, l'étude trouvait un coût hors planification modélisé de 1,01 à 1,23 fois le mesuré : un état reconstruit par le banc de la fiche 04 doit faire mieux.
7. Écris le test de la section suivante, et ajoute la commande au bloc de commandes de `README.md` (lignes 49 à 56 ; budget 120 lignes, 98 aujourd'hui).

### Commit 2 — `refactor(outils): retire les aides de mesure sans appelant`

1. Refais la recherche des appelants dans `src/` hors `_oldLeekScript/` avant de retirer quoi que ce soit.
2. Dans `src/Toolbox/Debug.ts`, retire la classe `Operations` et les fonctions `debugBeginTurn`, `debugEndTurn`, `debugSet` et `debugMap`. Retire aussi ce que ce retrait laisse sans usage dans le fichier : le drapeau `DEBUGS.OPERATIONS` et l'import `COLORS`. Incrémente `// file version: N`.
3. Ne retire pas `debugPause` ni `DEBUGS.CONST_DEBUG_PAUSE` : le constat ne les nomme pas. Dis dans ta réponse que `debugPause` n'a plus d'appelant dans `src/`. Ne touche pas à `pauseFight` (`src/Toolbox/Marker.ts:144`), qui garde deux appelants, ni à `logTurnOperations`, `logTurnRam`, `formatOperationsLine`, `formatRamLine` et `operationsPercentage`, qui écrivent les lignes `Operations:` et `RAM:` de fin de tour.
4. Tests. Retire seulement les assertions qui portent sur les aides retirées, et garde le reste de chaque test :
   - `tests/logging.test.mjs`, test « logTurnOperations, begin/end-turn banners, debugSet/debugMap and Operations follow their contexts » (lignes 247 à 289) : garde la partie `logTurnOperations` et `logTurnRam` ;
   - `tests/toolbox.test.mjs`, test « debug helpers report operation use and preserve debug color constants » (lignes 30 à 48) : garde l'assertion sur `COLORS.DEBUG` ;
   - `tests/marker.test.mjs`, test « legacy marks… » (lignes 377 à 411) : garde la partie `debugPause`.

   Renomme un test dont le titre cite une aide retirée. Ne modifie pas `tests/logging-policy.test.mjs`.
5. Réécris la partie « Où lire les mesures » de `.claude/skills/profil-ops/SKILL.md` (lignes 11 à 20) autour des lignes que le journal écrit vraiment :
   - `Operations: <utilisées>/<max> (<x>%)` et `RAM: …` en fin de tour ;
   - `[Book] planning ops: <n>, plan …` (`src/Brain/BookTurn.ts:91`) ;
   - `[Book] ops: prepare …, beam …, levels …` (`src/Classes/Plannification/BookPlanner.ts:327`) ;
   - `SEARCH CUT …` quand une recherche est coupée ;
   - `[Observe] ops` et `[Bulb] … ops` seulement si la fiche 02 est intégrée (voir « Risques », première ligne).

   Retire la classe `Operations`, le drapeau `DEBUGS.OPERATIONS` et `--grep "# Operations"`. Présente l'outil du commit 1 avec son écart annoncé, et dis qu'il donne un chiffre modélisé, pas mesuré. La règle « le coût d'une primitive native se mesure » (ligne 44) devient : il se lit dans la table officielle des coûts.
6. Message de commit : `Version:`, `Stratégie: aucun changement de comportement`, `Tests:` (le commit touche `src/Toolbox/Debug.ts`).

## Tests de régression attendus

- **Commit 1 — `tests/bench-ops.test.mjs` (nouveau ; nom proposé).** Sur un petit module écrit par le test, l'instrumenteur compte un nombre d'événements connu d'avance, et le module instrumenté rend le même résultat que l'original. Échoue aujourd'hui : l'outil n'existe pas.
- **Commit 1 — même fichier.** Dans le monde à accesseurs facturés, avec une table de coûts fournie par le test (aucun accès au réseau) : deux lectures de `cell.x` ajoutent 10 opérations natives, une lecture de `features` en ajoute 125, et le total vaut natif + partie entière de (0,6 × événements). Échoue aujourd'hui : l'outil n'existe pas.
- **Commit 2.** Aucun test de comportement : le code retiré n'a pas d'appelant. `npm run typecheck` prouve qu'il ne reste aucune référence ; `tests/logging.test.mjs`, `tests/toolbox.test.mjs` et `tests/marker.test.mjs` passent après le retrait de leurs seules assertions sur les aides retirées.
- `tests/threat-map-equivalence.test.mjs` et `tests/book-beam-equivalence.test.mjs` passent inchangés : aucun fichier de décision n'est touché.
- `npm run agents:sync` n'a rien à régénérer après la mise à jour du skill : le script ne lit que `CLAUDE.md` et `.claude/agents/` (vérifié dans `scripts/sync-agents.mjs`).

## Risques et points d'attention

- À VÉRIFIER AVANT D'AGIR : la ligne `[Observe] ops` n'existe pas dans le code au commit `791ed05`. Seules `[Book] ops` (`BookPlanner.ts:327`) et `[Book] planning ops` (`BookTurn.ts:91`) existent. `[Observe] ops` et `[Bulb] … ops` arrivent avec la fiche 02. Écris le skill avec les lignes présentes sur la branche d'intégration au moment où tu travailles.
- À VÉRIFIER AVANT D'AGIR : le journal du combat 55085491 a été écrit par le commit `c7da0ca` (sa ligne `Version :`). Entre `c7da0ca` et `791ed05`, 31 fichiers de `src/` ont changé. L'étude ne dit pas quel build elle a instrumenté pour trouver 1 à 3 % d'écart. Pour comparer à ce journal, instrumente le build du commit qui a joué ; pour le code courant, attends un combat de la version courante (fiche 01) ou dis que l'écart n'est pas mesuré.
- **Retrait des aides (commit 2).** Aucun risque en combat. Le seul risque est de retirer trop : les fonctions des lignes `Operations:` et `RAM:` restent.
- **Fichiers partagés.** La fiche 02 peut ranger une mise en forme dans `src/Toolbox/Debug.ts` et ajoute un test dans `tests/logging.test.mjs` (autre endroit du fichier). La fiche 04 écrit dans `scripts/bench/`, `package.json`, `README.md` et le même skill.
- **Sondes.** Points de départ non maintenus (voir `refactoring/sondes/README.md`). Le monde de la sonde simplifie les actions (un tir retire 20 PV, `summon` échoue, `moveAwayFrom` ne bouge pas) : il mesure un coût, il ne simule pas un combat.
- **Pour mémoire, risques des retouches du constat 2 (fiches 202 et 207, pas cette fiche).** À travail égal, aucune décision ne change (prototypes : mêmes cartes, mêmes plans à profondeur égale). Mais moins d'opérations ouvre plus souvent le niveau 3 (seuil de 30 %) : 2 à 7 états sur 287 choisissent un autre plan, plus profond. La ligne `Stratégie:` d'un tel commit ne peut donc pas dire « aucun changement de comportement ». Clés par `cell.id` : des cases factices de test sans id unique se confondraient ; un test (« enemy hypotheses are replaceable functions ») serait à adapter. `WeakMap` par instance : exact, car les items sont des singletons du pool.

## Fichiers concernés (prévision)

- Commit 1 : `scripts/bench/` (instrumenteur, monde à accesseurs facturés, rejeu d'un tour) ; `tests/bench-ops.test.mjs` (nouveau ; nom proposé) ; `package.json` (script, nom proposé `bench:ops`) ; `README.md` de la racine du dépôt (une ligne dans le bloc des commandes).
- Commit 2 : `src/Toolbox/Debug.ts` ; `tests/logging.test.mjs`, `tests/toolbox.test.mjs`, `tests/marker.test.mjs` ; `.claude/skills/profil-ops/SKILL.md`.
- Aucun fichier d'un couloir. Le cache (`node_modules/.cache/`) n'est pas suivi par Git.

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `build(banc): modèle de coût en opérations hors ligne`
- `refactor(outils): retire les aides de mesure sans appelant` (aucun changement de comportement)

## Hors périmètre

- Les optimisations elles-mêmes : fiches 104, 202 et 207.
- Seule la partie « outil » du constat sur les accesseurs est à faire ici.
- Les retouches que propose le constat 2 (ajout de la relecture, pour mémoire ; fiche 202 pour les items, fiche 207 pour les coordonnées). Pas de module global à accesseurs fonctionnels. (1) Items : dans `ShotPlan.ts`, deux fonctions à créer, `featuresOf(item)` et `infoOf(item)` (coût, portées, type de lancer, zone, `needsLos`, `maxUses`, recharge de base) mémorisés par instance dans une `WeakMap`, comme `baseDamageCache` ; les objets de l'API restent passés tels quels (actions natives, identité, `currentCooldown` qui est un état). (2) Coordonnées : champs `x` et `y` posés sur nos entrées là où le parcours les connaît déjà (`ReachableCell`, `ZoneCell`, `KnownDanger`) et clés par `cell.id` (`ReachableCells.byKey`, `ThreatMap.byKey`, `known`, cache de ligne de vue) ; les objets `Cell` sont gelés, rien ne peut y être rangé. Fixe sur un combat : id vers (x, y), obstacles, caractéristiques d'un item. Non fixe : entité sur une case, position, PV, PT et PM, effets, recharge courante, arme en main, listes d'armes et de puces (`setLoadout` existe dans l'API du jeu). Ordre proposé : `nearestKnownOf` ; `featuresOf` (couvre `expectedHeal`) ; `bestRetreat` ; infos d'items dans `summonCells` et `ThreatMap`, tableaux `sx`/`sy` des cases de tir ; géométrie du faisceau ; parcours en largeur.
- Le test « un tour complet lit `features` au plus une fois par item et `cell.x` un nombre borné de fois » : il échoue tant que ces retouches ne sont pas faites, il appartient aux fiches 202 et 207 (ajout de la relecture).
- Se servir une fois de la classe `Operations` pour mesurer l'observation avant de la retirer (autre voie du constat 1) : la fiche 02 pose la ligne `[Observe] ops` par lecture directe de `System.operations` (ajout de la relecture).
- Retirer `debugPause` et `DEBUGS.CONST_DEBUG_PAUSE` : le constat ne les nomme pas ; à signaler seulement (ajout de la relecture).

## Critères de fin

- L'outil donne, pour un état rejoué, les opérations par phase et la part native, et annonce son écart mesuré sur un tour réel journalisé.
- Point de départ : `refactoring/sondes/accesseurs-ops/` (`instrument.mjs`, `vworld.mjs`, `replay_turn.mjs`, `batch.py`).
- Le skill `profil-ops` ne cite plus aucune aide retirée, et ne cite que des lignes de journal présentes dans le code (ajout de la relecture).
- Fichiers partagés, hors couloir : `scripts/bench/`, `package.json`, `README.md` et le skill avec la fiche 04 ; `src/Toolbox/Debug.ts` et `tests/logging.test.mjs` avec la fiche 02. Ne pas intégrer cette fiche pendant que la fiche 02 ou la fiche 04 est en cours d'intégration (ajout de la relecture).
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.

## À trancher par l'éleveur

Après le retrait, `debugPause` et le drapeau `DEBUGS.CONST_DEBUG_PAUSE` n'ont plus d'appelant dans `src/`. La fiche les garde, car le constat ne les nomme pas. L'éleveur s'en sert-il à la main pour mettre un combat en pause, ou peut-on les retirer aussi ?

Sans réponse, l'agent applique la lecture écrite dans « Travail demandé », le dit dans sa réponse, et ne fait rien d'irréversible sur ce point.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Recherche refaite dans src/ hors archive : seules les définitions de src/Toolbox/Debug.ts:138-201 ; les appels sont dans tests/marker, toolbox, logging et logging-policy. .claude/skills/profil-ops/SKILL.md lignes 15 et 19 renvoie à cette classe et à `--grep "# Operations"`.

</details>

<details>
<summary>Constat 2</summary>

Moteur relu par GET. src/main/resources/polyglot/objects.js : `get x() { return F.getCellX(this.id); }`, `get features() { return feats(F.getWeaponEffects(this.id)); }` ; cases, entités et items sont mis en pool puis gelés (Object.freeze), seul `id` est un champ, aucun cache de x/y ; `me.id` est lui-même un accesseur getEntity (5 ops). polyglot/PolyglotAPIBridge.java, makeProxy : `ai.ops(COSTS[name])` à chaque appel. PolyglotEntityAI.java : opérations = hôte + compteur x 0,6 pour JS ; sort, fill, slice, concat, join, JSON.stringify facturés 1 op par élément. StatementCounter.java : instructions + expressions, prélude exclu. leekscript SystemClass.debug : 1 op par caractère en plus des 100. Coûts relus dans FightFunctions.java et api/function/get-all (5, 5, 15, 125, 31).
Le dépôt public est bien ce qui tourne : j'ai instrumenté une copie de dist pour compter les noeuds d'expression (949 tests sur 956 passent comme sur dist, les 5 échecs lisent src/) et rejoué le tour 1 du combat 55085491 sur sa carte réelle (fight.json) : prepare 44 389 modélisé contre 44 843 au journal (-1 %), cand du niveau 1 50 804 contre 52 552 (-3 %), support 634 contre 640, zones 36 et 17 cases identiques. Sans coût natif, prepare vaudrait 22 500. Tours 2 à 4 (état approché) : hors-planification modélisé 1,01 à 1,23 fois le mesuré.
Parts sur 287 états réels distincts (45 combats, code et équipement actuels) : natif 24,9 % (tout prêt) à 31,1 % (boosts en recharge, total médian 844 k contre 808 k mesurés), coordonnées 11,3 à 14,6 %, items 8,5 à 10,3 %, grille 0,7 %. Observation : 9,4 à 12,1 % du tour ; par paire 581 ops dont 271 natives. Sondes de l'auditeur relancées : mêmes chiffres natifs (109 845, 290 960).
Sites par pile d'appel (96 états) : expectedHealOf 4,2 % du tour, nearestKnownOf 3,8 %, bestRetreat 2,3 %, bestThreat 1,3 + 0,5 %, summonCells 1,1 %.
Impact cité périmé : les 4 tours « carte à 60 % » (55041971, 55041992, 55054681, 55055180) sont des versions antérieures à 681ca8d ; les 33 coupures du combat 55084891 sont des cartes de bulbe (compteur partagé, autre lot).

</details>
