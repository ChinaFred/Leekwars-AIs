---
id: "06"
titre: "Rendre `docs/strategies.md` lisible, à jour, et modifiable par plusieurs fiches à la fois"
couloir: PREP
priorite: P1
moteur: opus
reflexion: high
taille: L
depend_de: []
parallele_avec_precedente: oui
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 06 · Rendre `docs/strategies.md` lisible, à jour, et modifiable par plusieurs fiches à la fois

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (05) | Oui pour le développement. À intégrer avant toute fiche de couloir : toutes modifient `docs/strategies.md`, déjà à 250 lignes sur 250. |
| Dépend de | aucune |
| Débloque | 101, 104, 105, 107, 110, 112, 114, 201, 202, 204, 205, 206, 301, 306, 401 |
| Couloir | PREP — Préparation : mesure, outillage, documents (fiches toutes parallèles entre elles) |
| Priorité | P1 — à faire d'abord |
| Taille | L (plusieurs sessions) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Le document de stratégie tient son budget de 250 lignes avec des lignes de 15 000 caractères : deux fiches qui le modifient en parallèle entrent en conflit à coup sûr, et plusieurs valeurs y sont périmées. Le restructurer (le livre en tête, une règle par ligne, le repli gelé en annexe courte) et corriger les valeurs fausses.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier. Les six constats de cette fiche viennent de l'audit seul. À la relecture de la fiche, chaque emplacement cité a été relu dans le code, les documents, l'archive et les sources officielles : ils sont exacts, avec les corrections dites ci-dessous.

### Constat 1 — audit, gravité majeure (prouve-par-lecture)

Source : constat d'audit coherence-docs-code-4, non repris par un vérificateur : relire le code avant d'agir.

**Ce qui est établi.** `docs/strategies.md` tient son budget de 250 lignes (`scripts/check-doc-budget.mjs:9`) en allongeant les lignes, et le livre n'y a pas de section.

- Taille, recomptée comme le fait le script de budget (en caractères) : 250 lignes exactement, 80 322 caractères. 39 lignes dépassent 400 caractères ; la ligne 32 en fait 14 904 et la ligne 120 en fait 11 078. Une première mesure donnait 15 359 et 11 388 : c'étaient des octets. Le script ne fixe `maxLineLength` que pour `ChangeLog.md` (ligne 10) : pour ce document, le budget ne voit pas la longueur des lignes.
- Structure : six sections décrivent le repli gelé (plan conjoint, score, stagnation, bornes, plan B, boosts). Le livre est décrit dans la ligne 120, sous « Bornes et budget d'opérations » du « Plan conjoint ». Équipe, bulbes et invocation sont dans la ligne 32. Le sommaire (lignes 6 à 9) n'a aucune entrée pour eux.
- Règles du skill `doc-light` enfreintes (`.claude/skills/doc-light/SKILL.md`, lignes 19 à 25). « Décris l'état actuel, pas le chemin » : l'en-tête (ligne 3) annonce « sans historique », mais le texte contient 16 « avant : », 10 parenthèses « (avant … ) » et cite 40 combats différents. « Une information vit à un seul endroit ».
- Restes de code supprimé : l'ancre `#seuils-par-stratégie-strategyts` du sommaire (ligne 8) est morte, la section s'appelle « Poids des plans … » (ligne 160) ; la ligne 246 cite `BALANCED` et `AGGRESSIVE`, qui ne sont plus des noms du code (ils ne survivent que dans des commentaires).
- « Limites connues » écrites pour le repli et fausses pour le livre : ligne 242, critiques « non simulés », alors que le livre applique `criticalFactorOf` (`src/Classes/Plannification/BookBeam.ts:1145`) ; ligne 247, « soin et bouclier dépendent des seuils de vie », alors que la ligne 162 dit que le livre n'a pas de seuil.

**Ampleur.** Aucun effet direct en combat. Déduit : le document de référence ne peut plus être relu ni tenu cohérent ; les agents qui s'y fient lisent d'abord le repli gelé ; les divergences des constats 2 et 3 en découlent. Déduit du recomptage : les 39 lignes longues totalisent 58 221 caractères, soit au moins 146 lignes de 400 caractères ; avec les 211 autres lignes, le contenu actuel demande environ 357 lignes avant tout retrait.

### Constat 2 — audit, gravité majeure (prouve-par-lecture)

Source : constat d'audit coherence-docs-code-2, non repris par un vérificateur : relire le code avant d'agir.

**Ce qui est établi.** Le tableau des poids (`docs/strategies.md`, lignes 164 à 173) donne aux bulbes l'ancien profil kamikaze. Colonne « Bulbe » : `attack` 1, `kill` 0,5, `allyHeal` 1, `allyBoost` 1. Code (`BULB_WEIGHTS`, `src/Classes/Plannification/BookObjective.ts:89-91`) : `attack` 0,4, `kill` 0,2, `allyHeal` 2, `allyBoost` 1,5. Quatre valeurs sont fausses, sur les huit lignes du tableau. Le reste de la colonne (`defense` 0, `shield` 0, `selfHeal` 0, `progress` 1,25, `survival` 0) et les colonnes « Kassbi » et « Poireautecteur » sont justes (relu contre `DEFAULT_PLAN_WEIGHTS`, ligne 80 du même fichier, et `src/Main/Poireautecteur_Book.ts`). La ligne 32 du document donne les bonnes valeurs (« soin d'allié 2, boost 1,5, attaque 0,4, mise à mort 0,2 ») : le document se contredit. `ChangeLog.md:7` confirme le code.

**Ampleur.** Aucun effet en combat. Déduit : le tableau est l'endroit où l'on lit les poids ; un lecteur, humain ou agent stratège, raisonne sur un bulbe qui frappe d'abord, alors que le code en fait un soutien.

### Constat 3 — audit, gravité moyenne (prouve-par-lecture)

Source : constat d'audit coherence-docs-code-3, non repris par un vérificateur : relire le code avant d'agir.

**Ce qui est établi.** Trois passages des documents donnent d'anciens plafonds d'opérations (75, 70 et 80 % au lieu de 95 %) :

- `docs/observation-et-faisceau.md:218` : « Le faisceau dispose de 75 % des opérations du tour (70 % en duel) ; aucune recherche ne dépasse 80 % ». Code : `BOOK_SEARCH_FRACTION` et `BOOK_DUEL_SEARCH_FRACTION` valent 0,95 (`src/Classes/Plannification/BookBudget.ts:9` et `:12`), `OPS_BUDGET.SEARCH_GLOBAL` aussi (`src/Toolbox/Budgets.ts:34`). La ligne 291 du même document dit 95 %.
- `docs/strategies.md:127` : plan B limité « aux 80 % globaux ». Code : `ReservePlan.ts:152` lit `searchGlobalCap()` (0,95 moins la réserve du chef). La ligne 138 dit 95 %.
- `docs/strategies.md:155` : boost de PM `unlock` si « opérations < 80 % ». Code : `hasSearchRoom` (`src/Brain/StrengthBoost.ts:229`) lit `searchGlobalCap()`.

Quatre commentaires de code sont périmés de la même façon :

- `src/Toolbox/Budgets.ts:13` : « SEARCH_GLOBAL (0,80) » ;
- `src/Classes/Plannification/ExecutionBudget.ts:12` : « 800 000 sur 1 000 000 » ;
- `src/Classes/Plannification/BookPlanner.ts:129` : « 0,75 ; 0,70 en duel AGGRESSIVE » ;
- `src/Classes/Plannification/BookBeam.ts:29` : le 2e tour simulé « seulement si le duel est actif… », alors que `worthDeepening` (ligne 1789) l'ouvre toujours, sauf `deepen: false`.

**Ampleur.** Aucun effet en combat. Déduit : une analyse d'opérations appuyée sur `docs/observation-et-faisceau.md` se trompe d'environ 20 points sur les plafonds.

### Constat 4 — audit, gravité moyenne (prouve-par-lecture)

Source : constat d'audit coherence-docs-code-11, non repris par un vérificateur : relire le code avant d'agir.

**Ce qui est établi.** Les sources officielles lèvent plusieurs « non vérifié » des documents et contredisent le coût supposé d'une ligne de vue. Les trois sources ont été relues par GET à la relecture.

- Fichier de types officiel (`https://raw.githubusercontent.com/leek-wars/leek-wars/master/public/leekwars.d.ts`) : il déclare `Debug.log(value, color?)`, la couleur de `markText`, `Effect.SUMMON` et les `Effect.RAW_BUFF_*`. Le fichier local `types/leekwars.d.ts` les dit encore « non confirmés » (commentaire des lignes 170 à 172 ; membres optionnels des lignes 271 à 288). Chaque membre du fichier local existe dans l'officiel avec le même ordre d'arguments, et aucune fonction appelée n'y manque (comparaison par un script de l'étude, non conservé). Un seul écart de type : `Effect.caster`, `item` et `target` sont `… | number` en local (lignes 44, 47 et 48) et `… | null` dans l'officiel. Le code gère `null` (`idOf`, `src/Classes/Context/EnemyMemory.ts:697`) : sans effet.
- Constantes officielles (`https://leekwars.com/api/constant/get-all`) : `EFFECT_SUMMON` 14, `EFFECT_RAW_BUFF_STRENGTH` 38, `EFFECT_RAW_BUFF_TP` 32, `EFFECT_RAW_BUFF_MP` 31, `EFFECT_RAW_BUFF_AGILITY` 41, `EFFECT_RAW_BUFF_RESISTANCE` 42, `EFFECT_RAW_BUFF_WISDOM` 44, `SUMMON_LIMIT` 8, `MESSAGE_CUSTOM` 13, `AREA_LASER_LINE` 2, `EFFECT_TARGET_CASTER` 4, `CRITICAL_FACTOR` 1,3. `docs/strategies.md` en range encore parmi les « hypothèses non vérifiées » (ligne 120) ou « non confirmé dans la doc officielle, inaccessible » (ligne 244).
- Coûts officiels (`https://leekwars.com/api/function/get-all`, champ `operations`) : `lineOfSight` coûte 31 opérations. `src/Toolbox/Budgets.ts:19` écrit « 886 lignes de vue (≈ 1 500 ops chacune) ». Déduit : 886 × 31 = 27 466 opérations, soit 1,4 % d'un tour de 2 000 000. Le coût était dans la boucle des paires, pas dans l'appel natif.
- `getCellsToUseWeapon` et `getCellsToUseChip` coûtent 25 834 opérations chacun. `focusInReach` (`src/Team/TeamOrders.ts:140-157`) en appelle un par arme (ligne 145) et un par puce de dégâts prête (lignes 148 et 154), sans filtre de portée avant. Déduit : 6 items hors de portée = 155 000 opérations, soit 5 % d'un tour de 3 000 000.
- `docs/strategies.md:243` dit encore « Les coûts en opérations sont estimés, pas mesurés sur le moteur ».

**Ampleur.** Aucun effet en combat par les documents. Déduit : la liste des hypothèses à vérifier est plus longue qu'elle ne devrait ; les optimisations sont pensées en « lignes de vue évitées », alors que l'appel natif coûte 31 opérations ; le vrai poste natif, les listes de cases de tir, n'apparaît nulle part dans les documents.

### Constat 5 — audit, gravité mineure (mesure-dans-journaux)

Source : constat d'audit coherence-docs-code-13, non repris par un vérificateur : relire le code avant d'agir.

**Ce qui est établi.** Huit petites divergences entre les documents et le code :

1. Exécution. `README.md:21` (« un échec arrête la séquence ») et `docs/strategies.md:28` (« un échec l'arrête »). Le code (`src/Classes/Plannification/TacticalExecution.ts`, lignes 138 à 162) saute une puce refusée et poursuit. Seuls l'échec du boost de PM (lignes 102 à 114) et celui de l'approche (lignes 121 à 128) arrêtent le plan. `docs/observation-et-faisceau.md` (lignes 285 et 286) et `docs/strategies.md:45` le disent correctement.
2. Piège du coffre. `docs/strategies.md:31` dit « une seule fois » et « un coffre déjà blessé n'est plus tiré ». Mesuré au combat 55054704 : tir au tour 4 (`chest HP 4969/4998`), puis nouveau tir au tour 5, où le journal montre le coffre à `4998/4998 HP`. Le coffre se soigne (action de soin dans `fight.json`) et redevient « intact » : un tir par tour, 3 PT à chaque fois. Dans ce combat, le coffre a tué l'ennemi au tour 5.
3. `docs/strategies.md:21` : `Kassbi_Book.ts`, « seule déclaration du fichier ». Le fichier en a deux (`leekProfile`, `bulbProfile`), et la ligne 162 le dit.
4. `docs/strategies.md:233` : « coupure de la zone atteignable à 481 cases ». Le code coupe à `MAX_REACHABLE_CELLS` = 500 (`src/Classes/Context/ReachableCells.ts:17`), comme l'écrit la ligne 203.
5. `README.md:53` cite `tests/strategy.test.mjs`, qui n'existe pas.
6. `CLAUDE.md:49` annonce « Trois documents seulement », puis la ligne 51 en décrit un quatrième, sans budget.
7. `docs/observation-et-faisceau.md:138` : « un seul candidat par case » sans tir. Le code en fait un par case et par variante de boost (`src/Classes/Plannification/BookBeam.ts:1099`).
8. `docs/observation-et-faisceau.md`, lignes 226 et 227 : égalités départagées par « danger plus bas, moins de PT dépensés, moins de PM ». `selectNodes` (`BookBeam.ts:1899-1902`) classe ainsi : tour 1 non mortel d'abord, puis le score, puis le danger du tour 1. Ni les PT ni les PM n'y entrent.

**Ampleur.** Faible, point par point (déduit). Le point 2 touche une hypothèse tactique (« une blessure suffit ») que le journal nuance : mesuré, sur un seul combat.

### Constat 6 — audit, gravité mineure (prouve-par-lecture)

Source : constat d'audit equipe-communication-12, non repris par un vérificateur : relire le code avant d'agir.

**Ce qui est établi.** Des commentaires et des documents sont en retard sur les sources officielles, et `src/Main/Probe_Team.ts` n'a plus d'objet :

1. `src/Team/TeamChannel.ts:9-16` : le commentaire ne dit pas le coût de `getMessages` (100 opérations, plus 100 par message) et décrit `sendTo` comme un envoi « vers un seul allié ». Côté moteur, un ennemi peut aussi écrire par `sendTo` : l'auteur d'un message n'est pas forcément un allié.
2. `src/Team/TeamRoles.ts:9` : « `Registers` (non confirmé en TypeScript…) », alors que le fichier de types officiel documente `Registers` (lignes 1133 à 1161 : stockage par entité, conservé d'un combat à l'autre).
3. `src/Team/TeamPlans.ts:34` et la ligne 32 de `docs/strategies.md` rangent parmi les hypothèses non vérifiées l'ordre de jeu, la réception des messages et la valeur de `Message.Type.CUSTOM`. Le moteur les donne (contrat, section 8).
4. `docs/strategies.md:32` se contredit : « PT/PM d'un allié = `maxTP`/`maxMP` », puis « PT = plus grand `tp` vu, la doc TypeScript n'a pas de PT totaux ». Le code lit `maxTP` et `maxMP`, et à défaut le plus grand `tp` vu (`src/Classes/Plannification/AllySupport.ts:21-32`).
5. `bindPlan` rend le motif « chip not ready » pour une case de tir ou une case finale inconnue (`src/Team/TeamPlans.ts:353-354`).
6. `src/Main/Probe_Team.ts` (fonction `turn`, lignes 51 à 69) ne joue aucune action et écrit `Registers.set` à chaque tour. `README.md:30` le liste parmi les points d'entrée déployés. Aucune IA active n'utilise `Registers` (recherche refaite à la relecture).

Seuls les points 3 et 4 sont à faire ici, et seulement dans `docs/strategies.md`. Le reste est du code du couloir EQP : le second commit de la fiche 305 le porte (voir « Hors périmètre »).

**Ampleur.** Aucun effet en combat par les documents. Déduit : des hypothèses du protocole restent écrites comme ouvertes alors qu'elles sont tranchées. Supposé, jamais observé : un poireau équipé de la sonde, restée déployée sur le site, perdrait son combat sans jouer d'action.

## Travail demandé

Un seul commit est attendu (voir « Commits attendus »). Cette fiche ne change aucune règle, aucune constante et aucune ligne de code exécutée : elle touche des documents, le script de budget, un test et des commentaires.

Avant de commencer, lis en entier `docs/strategies.md`, `.claude/skills/doc-light/SKILL.md` et `scripts/check-doc-budget.mjs`. Regarde aussi ce que les fiches déjà intégrées ont changé dans `docs/strategies.md` : leurs apports doivent survivre à la restructuration.

### A. Restructurer `docs/strategies.md` (constat 1)

1. Nouveau plan, une section par domaine, dans cet ordre : chaîne de décision ; le livre (candidats, score, poids, profondeur, invocation) ; équipe et bulbes ; observation ; carte de danger ; budgets d'opérations ; journalisation ; limites connues ; puis le repli gelé en annexe courte (plan conjoint, score, stagnation, bornes, plan B, boosts).
2. Une règle par ligne, avec sa constante et son fichier source. Vérifie chaque seuil dans le code au moment de l'écrire (règle du skill `doc-light`, ligne 26). Si le document et le code se contredisent sur un point que cette fiche ne cite pas, le code fait foi : corrige le document et donne la liste de ces corrections dans ta réponse.
3. Supprime les « avant : », les parenthèses « (avant … ) » et les récits de combat. Ne les recopie nulle part : l'historique est déjà dans `ChangeLog.md` et dans `git log`.
4. Refais le sommaire : retire l'ancre morte `#seuils-par-stratégie-strategyts`, ajoute les entrées du livre et de l'équipe.
5. Corrige « Limites connues » : la ligne 242 (le livre applique les critiques par `criticalFactorOf`), la ligne 246 (`BALANCED` et `AGGRESSIVE` ne sont plus des noms du code), la ligne 247 (le livre n'a pas de seuil de vie pour le soin et le bouclier : dis ce qui vaut pour le livre et ce qui vaut pour le repli gelé).
6. Ne retire aucune règle en vigueur. Garde retrouvables les termes que les tests et les autres fiches citent (« Recul sans tir », « Équipe, chef et bulbes », noms des constantes).

### B. Budget de longueur de ligne (constat 1)

7. Dans `scripts/check-doc-budget.mjs`, ajoute `maxLineLength` à l'entrée `docs/strategies.md` (ligne 9 ; proposition : 400) et une entrée pour `docs/observation-et-faisceau.md` (349 lignes aujourd'hui ; deux lignes y dépassent 400 caractères, la 97 et la 244). Le script ne compte pas la longueur des lignes de titre.
8. Mets à jour le tableau des budgets de `.claude/skills/doc-light/SKILL.md` (lignes 8 à 15) et la liste des documents de `CLAUDE.md` (lignes 49 à 52). `CLAUDE.md` est la consigne que l'éleveur donne aux agents : ne le modifie que si l'orchestrateur te confirme son accord ; sinon laisse le fichier et donne le texte proposé dans ta réponse. S'il est modifié : lance `npm run agents:sync` et ajoute `.github/copilot-instructions.md` au commit. `CLAUDE.md` a lui-même un budget de 80 lignes (77 aujourd'hui).
9. Si le contenu utile ne tient pas dans 250 lignes de 400 caractères après l'étape 3 : ne relève pas le budget, ne retire pas de règle, ne commite pas (le hook `pre-commit` refuserait). Rends la main avec le document restructuré sur ta branche, sa taille, et une proposition de découpage chiffrée. La décision revient à l'éleveur.

### C. Tableau des poids (constat 2)

10. Corrige la colonne « Bulbe » : `attack` 0,4, `kill` 0,2, `allyHeal` 2, `allyBoost` 1,5.
11. Ajoute le test qui compare le tableau au code (section « Tests de régression attendus »). Le constat proposait aussi de générer le tableau depuis `DEFAULT_PLAN_WEIGHTS`, `BULB_WEIGHTS` et les fichiers de `src/Main/` : le test est retenu ici, il ne demande pas de générateur à maintenir.

### D. Plafonds d'opérations (constat 3)

12. Corrige les trois passages : `docs/observation-et-faisceau.md:218`, `docs/strategies.md:127` et `docs/strategies.md:155`. Cite la constante au lieu de recopier sa valeur : `BOOK_SEARCH_FRACTION` et `BOOK_DUEL_SEARCH_FRACTION` (`BookBudget.ts`), `OPS_BUDGET.SEARCH_GLOBAL` (`Budgets.ts`), `searchGlobalCap()` (`ExecutionBudget.ts`).
13. Corrige les quatre commentaires de code, sans toucher à une ligne exécutée : `src/Toolbox/Budgets.ts:13`, `src/Classes/Plannification/ExecutionBudget.ts:12`, `src/Classes/Plannification/BookPlanner.ts:129`, `src/Classes/Plannification/BookBeam.ts:29`. Incrémente `// file version: N` dans chacun des quatre fichiers.

### E. Ce que les sources officielles confirment (constat 4)

14. `docs/strategies.md` (lignes 120 et 244) : retire des hypothèses non vérifiées ce que les sources officielles confirment (constantes et membres listés au constat 4).
15. `types/leekwars.d.ts` : retire « non confirmé » des commentaires (lignes 170 à 172 et 271 à 288) et rends non optionnels les sept membres de `Effect` concernés (`SUMMON` et les six `RAW_BUFF_*`). Ne touche pas aux autres membres optionnels (`maxTP`, `launchType`, `currentCooldownOf` et les autres : ils sont optionnels parce que les objets factices des tests ne les ont pas). Ne retire pas les valeurs de repli du code (`src/Classes/Context/ShotPlan.ts`, `src/Team/BulbSummoning.ts:43`) : les tests posent un `Effect` sans ces noms. Essayé à la relecture sur une copie hors du dépôt : `tsc --noEmit` passe avec ces sept membres non optionnels, sans autre changement.
16. `src/Toolbox/Budgets.ts:19` : remplace « ≈ 1 500 ops chacune » par le coût officiel (31 opérations par ligne de vue ; le coût venait de la boucle des paires). Commentaire seul.
17. `docs/strategies.md:243` : remplace « Les coûts en opérations sont estimés… » par un court tableau des coûts natifs officiels, avec sa source (`https://leekwars.com/api/function/get-all`, champ `operations`). Mets-y au moins les coûts cités dans cette fiche et au contrat, section 8. Relis chaque valeur à la source avant de l'écrire.

### F. Petites divergences (constat 5)

18. Corrige les huit passages, dans l'ordre du constat 5 : `README.md:21` et `docs/strategies.md:28` (exécution) ; `docs/strategies.md:31` (coffre) ; `docs/strategies.md:21` ; `docs/strategies.md:233` ; `README.md:53` ; `CLAUDE.md:49` (avec l'étape 8) ; `docs/observation-et-faisceau.md:138` ; même document, lignes 226 et 227.
19. Pour le coffre, écris « un tir par tour tant qu'il redevient intact ». Cherche dans l'archive (`LWGarden/Data/fights/*/logs.json`, lignes `[ChestTrap]` et `[Chest]`) si le coffre frappe après chaque blessure. Écris ce que tu mesures, avec le nombre de combats ; sans mesure, garde l'hypothèse et marque-la « non mesurée ».

### G. Paragraphe « Équipe, chef et bulbes » (constat 6)

20. Dans `docs/strategies.md` (ligne 32 aujourd'hui) : retire des « non vérifié en combat » l'ordre de jeu, la réception des messages et `Message.Type.CUSTOM` = 13. Le moteur les donne (contrat, section 8 ; fichiers `StartOrder`, `NetworkClass` et `FightConstants` du moteur officiel). Corrige les deux phrases contradictoires sur les PT et PM d'un allié : le code lit `maxTP` et `maxMP`, et à défaut le plus grand `tp` vu (`AllySupport.ts:21-32`).

### Pour finir

21. Lance `npm run docs:check`, puis `npm run typecheck` et `npm test`.
22. Message de commit : le sujet de « Commits attendus », avec `Version:`, `Stratégie: aucun changement de comportement` et `Tests:` (le commit touche des commentaires dans `src/`).
23. Dans ta réponse, donne la correspondance entre les anciens numéros de ligne les plus cités (32, 120, 127, 155, 164 à 173) et les nouvelles sections : les autres fiches citent `docs/strategies.md` par numéro de ligne.

## Tests de régression attendus

- **`tests/doc-budget.test.mjs` (nouveau ; nom proposé), budget.** `BUDGETS` de `scripts/check-doc-budget.mjs` a une longueur de ligne maximale pour `docs/strategies.md` et une entrée pour `docs/observation-et-faisceau.md` ; `check` signale une ligne trop longue dans un texte d'essai et laisse passer une ligne de titre. Échoue aujourd'hui : l'entrée de `docs/strategies.md` n'a pas `maxLineLength`, et `docs/observation-et-faisceau.md` n'a pas d'entrée (lignes 7 à 12 du script). Un test importe déjà un script de `scripts/` : `tests/commit-message.test.mjs`.
- **Même fichier, tableau des poids.** Le test lit le tableau des poids dans `docs/strategies.md` et compare les colonnes « Kassbi » et « Bulbe » à `DEFAULT_PLAN_WEIGHTS` et `BULB_WEIGHTS` (`dist/Classes/Plannification/BookObjective.js`). Échoue aujourd'hui : quatre valeurs de la colonne « Bulbe » diffèrent. La colonne « Poireautecteur » se compare au profil de `src/Main/Poireautecteur_Book.ts`, qui n'est pas exporté : lis-le dans le fichier source, ou laisse cette colonne hors du test et dis-le.
- **Commande existante.** `npm run docs:check` (lancée aussi par le hook `pre-commit`) passe sur les documents réels. Elle échoue dès que `maxLineLength` est posé sans la restructuration : 39 lignes de `docs/strategies.md` dépassent 400 caractères.
- Aucun test pour les commentaires de code ni pour les textes. `npm run typecheck` suffit pour `types/leekwars.d.ts`.

## Risques et points d'attention

- **Décision à obtenir : le budget.** Déduit du recomptage : le contenu actuel demande environ 357 lignes de 400 caractères avant tout retrait, pour un budget de 250. Retirer l'historique et les récits en enlève une part non mesurée. Si cela ne suffit pas, applique l'étape 9 : ne relève pas le budget toi-même.
- **Les autres fiches modifient le même document.** Presque toutes les fiches de couloir modifient `docs/strategies.md`, souvent les lignes 32 et 120. Tant que cette fiche n'est pas intégrée, chaque rebase croise ces deux lignes. Une fois intégrée, les numéros de ligne que citent les autres fiches ne valent plus : d'où l'étape 23.
- **Perdre une règle en condensant.** Chaque phrase retirée doit être de l'historique, un récit ou un doublon. Donne dans ta réponse la liste des règles dont le texte a changé de sens (attendu : aucune, hors corrections de cette fiche).
- **Fichiers hors documents.** Cette fiche touche des commentaires dans quatre fichiers de `src/` (dont `BookPlanner.ts` et `BookBeam.ts`, couloir FSC) et `types/leekwars.d.ts` (aussi modifié par les fiches 203, 204 et 301). Conflits attendus sur `// file version: N` : règle du contrat, section 3.
- **Message de commit.** Le hook n'exige `Version:`, `Stratégie:` et `Tests:` que pour les types `feat`, `fix`, `perf` et `refactor`. Le contrat les demande dès que `src/**/*.ts` change : écris-les.
- **Coffre.** Le constat repose sur un seul combat (55054704).
- **Constats d'audit.** Aucun des six constats n'avait été repris par un vérificateur. Leurs emplacements ont été relus à la relecture de cette fiche ; relis quand même le code avant chaque correction.

## Fichiers concernés (prévision)

- `docs/strategies.md`
- `docs/observation-et-faisceau.md` (lignes 138, 218, 226 et 227 ; lignes 97 et 244 si une longueur de ligne lui est fixée)
- `scripts/check-doc-budget.mjs`
- `tests/doc-budget.test.mjs` (nouveau ; nom proposé)
- `.claude/skills/doc-light/SKILL.md` (tableau des budgets)
- `CLAUDE.md` (lignes 49 à 52) et `.github/copilot-instructions.md` (régénéré par `npm run agents:sync`) : seulement avec l'accord de l'éleveur (étape 8)
- `README.md` de la racine du dépôt (lignes 21 et 53)
- Commentaires seuls, sans changer de code : `src/Toolbox/Budgets.ts` (lignes 13 et 19), `src/Classes/Plannification/ExecutionBudget.ts` (ligne 12), `src/Classes/Plannification/BookPlanner.ts` (ligne 129 ; couloir FSC), `src/Classes/Plannification/BookBeam.ts` (ligne 29 ; couloir FSC)
- `types/leekwars.d.ts` (commentaires des lignes 170 à 172 et 271 à 288 ; sept membres de `Effect` rendus non optionnels)
- Pas touchés ici : `src/Team/`, `src/Main/Probe_Team.ts` et la ligne 30 de `README.md` (fiche 305) ; `ChangeLog.md` (aucune version).

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `docs(strategie): le livre en tête, une règle par ligne, valeurs à jour`

## Hors périmètre

- Changer une règle ou une constante du code.
- Relever le budget de lignes sans l'accord de l'éleveur : si le contenu utile ne tient pas, le dire et proposer un découpage.
- Modifier `focusInReach` (`src/Team/TeamOrders.ts:140-157`, couloir EQP) pour tester d'abord la portée de Manhattan entre la zone et la cible, comme le plan conjoint, ou y mettre le test géométrique déjà écrit pour la vue du chef. Le constat 4 le proposait, mais c'est un changement de code et de condition, contraire à la première ligne de cette section. La fiche 302 retire les appelants de cette fonction et demande de ne pas l'optimiser (ajout de la relecture).
- Constat 6, partie code : mettre à jour les commentaires de `TeamChannel.ts`, `TeamRoles.ts` et `TeamPlans.ts`, corriger le motif de `bindPlan` (`TeamPlans.ts:353-354`), retirer `src/Main/Probe_Team.ts` et sa ligne de `README.md:30`. C'est le second commit de la fiche 305 (couloir EQP), qui renvoie déjà à cette fiche (ajout de la relecture).
- Générer le tableau des poids par un script : le test suffit (ajout de la relecture).

## Critères de fin

- Aucune ligne de `docs/strategies.md` ne dépasse la longueur fixée dans `scripts/check-doc-budget.mjs` (proposition : 400 caractères).
- Une section par domaine (observation, carte de danger, livre, équipe et bulbes, budgets, repli gelé) pour que chaque fiche modifie sa section.
- Le tableau des poids correspond au code, vérifié par un test ou généré.
- Décision à demander à l'éleveur si le contenu ne tient pas dans le budget actuel.
- `npm run docs:check` passe ; `docs/observation-et-faisceau.md` a un budget dans `scripts/check-doc-budget.mjs` (ajout de la relecture).
- Fichiers d'un autre couloir touchés, en commentaires seuls : `BookPlanner.ts` et `BookBeam.ts` (FSC). Ne pas intégrer cette fiche pendant qu'une fiche FSC est en cours d'intégration. Fichiers partagés hors couloir : `types/leekwars.d.ts` (fiches 203, 204, 301), `README.md` (fiches 04, 05, 301, 302, 305), `docs/observation-et-faisceau.md` (fiche 02 et la plupart des fiches de couloir) (ajout de la relecture).
- À intégrer avant la première fiche de couloir qui modifie `docs/strategies.md`. Sinon, au rebase, reporter les apports de ces fiches dans les nouvelles sections (ajout de la relecture).
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.

## À trancher par l'éleveur

1) Budget : le contenu actuel de `docs/strategies.md` demande environ 357 lignes de 400 caractères pour un budget de 250. Condenser fort, relever le budget, ou découper en plusieurs documents ? À décider avant de lancer la fiche, sinon l'agent s'arrêtera à l'étape 9. 2) La fiche corrige `CLAUDE.md` (ligne 49, « Trois documents seulement », alors qu'un quatrième est décrit ligne 51) : l'éleveur accepte-t-il qu'un agent modifie ce fichier de consignes ?

**Recommandation de l'étude.** Découper : `docs/strategies.md` garde le livre, l'équipe et les budgets ; le repli gelé part dans une annexe à budget propre, puisqu'il ne bouge plus. Sans réponse, l'agent s'arrête avant de dépasser le budget.

**Décision de l'éleveur (30 novembre 2026).** Recommandation acceptée.

L'agent applique cette décision. Si elle contredit une étape de « Travail demandé », la décision l'emporte et il le dit dans sa réponse.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Taille (mesurée par awk) : 250 lignes exactement, soit le budget, mais 82 309 caractères. La ligne 32 fait 15 359 caractères et la ligne 120 en fait 11 388. `check-doc-budget.mjs` ne fixe `maxLineLength` que pour ChangeLog.md : le budget est aveugle.

Règles de doc-light enfreintes :
- « décris l'état actuel, pas le chemin » : l'en-tête annonce « sans historique », mais le texte contient 16 « avant : » et 10 parenthèses « (avant … ) », plus des dizaines de récits de combat ;
- « une information vit à un seul endroit ».

Structure : six sections décrivent le repli gelé (plan conjoint, score, stagnation, bornes, plan B, boosts). Le livre est décrit dans la ligne 120, sous « Bornes et budget d'opérations » du « Plan conjoint ». Équipe, bulbes et invocation sont dans la ligne 32. Le sommaire n'a aucune entrée pour eux.

Restes de code supprimé :
- l'ancre du sommaire `#seuils-par-stratégie-strategyts` est morte (la section s'appelle « Poids des plans … ») ;
- la ligne 246 cite `BALANCED` et `AGGRESSIVE`, qui n'existent plus.

« Limites connues » écrites pour le repli et fausses pour le livre :
- ligne 242 : critiques « non simulés ». Le livre applique `criticalFactorOf` (BookBeam.ts:1145) ;
- ligne 247 : « soin et bouclier dépendent des seuils de vie ». La ligne 162 dit que le livre n'a pas de seuil.

</details>

<details>
<summary>Constat 2</summary>

Colonne « Bulbe » de docs/strategies.md:164-173 : attack 1, kill 0,5, allyHeal 1, allyBoost 1.

Code (`BULB_WEIGHTS`, BookObjective.ts:89-91) : attack 0,4, kill 0,2, allyHeal 2, allyBoost 1,5.

La ligne 32 du même document donne les bonnes valeurs : « soin d'allié 2, boost 1,5, attaque 0,4, mise à mort 0,2 ». Le document se contredit donc lui-même. Le ChangeLog (première entrée du 2026-11-29) confirme le code.

</details>

<details>
<summary>Constat 3</summary>

Trois passages périmés :
- observation-et-faisceau.md:218 : « Le faisceau dispose de 75 % des opérations du tour (70 % en duel) ; aucune recherche ne dépasse 80 % ». Code : `BOOK_SEARCH_FRACTION` = `BOOK_DUEL_SEARCH_FRACTION` = 0,95 et `SEARCH_GLOBAL` = 0,95. La ligne 291 du même document dit 95 %.
- strategies.md:127 : plan B limité « aux 80 % globaux ». Code : ReservePlan.ts:152 lit `searchGlobalCap()` (0,95 moins la réserve). La ligne 138 dit 95 %.
- strategies.md:155 : boost de PM `unlock` si « opérations < 80 % ». Code : StrengthBoost.ts:229 lit `searchGlobalCap()`.

Commentaires de code périmés de la même façon : Budgets.ts:13 « SEARCH_GLOBAL (0,80) », ExecutionBudget.ts:12 « 800 000 sur 1 000 000 », BookPlanner.ts:129 « 0,75 ; 0,70 en duel AGGRESSIVE », BookBeam.ts:29 (le niveau 2 « seulement si le duel est actif », alors que `worthDeepening` l'ouvre toujours).

</details>

<details>
<summary>Constat 4</summary>

Comparaison par script (dts.mjs, non conservé) avec les types officiels : chaque membre de types/leekwars.d.ts existe dans l'officiel, avec le même ordre d'arguments. Aucune fonction appelée n'est absente.

Écarts :
- `Effect.caster`, `item` et `target` sont typés `… | number` en local et `… | null` dans l'officiel. Le code gère null (`idOf`, EnemyMemory.ts:697) : pas d'effet ;
- le local dit « non confirmé » pour `Debug.log(value, color)`, la couleur de `markText`, `Effect.SUMMON` et les `RAW_BUFF_*`. Tous sont déclarés dans l'officiel.

Constantes officielles (GET constant/get-all) : EFFECT_SUMMON 14, RAW_BUFF_STRENGTH 38, TP 32, MP 31, AGILITY 41, RESISTANCE 42, WISDOM 44, SUMMON_LIMIT 8, MESSAGE_CUSTOM 13, AREA_LASER_LINE 2, EFFECT_TARGET_CASTER 4, CRITICAL_FACTOR 1,3. strategies.md:120 et :244 les rangent encore en « hypothèses non vérifiées » ou « non confirmé dans la doc officielle, inaccessible ».

Coûts officiels (GET function/get-all) :
- lineOfSight : 31 ops. Budgets.ts:19 affirme « 886 lignes de vue (≈ 1 500 ops chacune) ». Déduit : 886 × 31 = 27 466 ops, soit 1,4 % du tour. Le coût était dans la boucle des paires, pas dans l'appel natif ;
- getCellsToUseWeapon et getCellsToUseChip : 25 834 ops chacun. `focusInReach` (TeamOrders.ts:145-154) en appelle un par arme et par puce de dégâts prête, sans préfiltre de portée. Déduit : 6 items hors de portée = 155 000 ops, soit 5 % d'un tour de 3 000 000.

</details>

<details>
<summary>Constat 5</summary>

1. Exécution. README:21 et strategies:28 disent « un échec arrête la séquence ». Le code (TacticalExecution.ts:142-162, 216) saute une puce refusée et poursuit ; seuls le boost de PM et l'approche arrêtent le plan. observation-et-faisceau.md:285 et strategies:45 le disent correctement.

2. Piège du coffre. strategies:31 dit « une seule fois » et « un coffre déjà blessé n'est plus tiré ». Mesuré au combat 55054704 : tir au tour 4 (`chest HP 4969/4998`), puis nouveau tir au tour 5 (`[Chest] #2 4998/4998 HP`). Le coffre se soigne (action de soin dans fight.json) et redevient « intact » : un tir par tour, 3 PT à chaque fois. Dans ce combat, le coffre a tué l'ennemi au tour 5.

3. strategies:21 : `Kassbi_Book.ts` « seule déclaration du fichier ». Il en a deux (`leekProfile`, `bulbProfile`), et la ligne 162 le dit.

4. strategies:233 : « coupure de la zone atteignable à 481 cases ». Le code coupe à `MAX_REACHABLE_CELLS` = 500, comme l'écrit la ligne 203.

5. README:53 cite `tests/strategy.test.mjs`, qui n'existe pas.

6. CLAUDE.md:49 annonce « Trois documents seulement », puis en décrit un quatrième, sans budget.

7. observation-et-faisceau.md:138 : « un seul candidat par case » sans tir. Le code en fait un par case et par variante.

8. observation-et-faisceau.md:226 : égalités « danger, PT, PM ». `selectNodes` ne départage que par le danger du tour 1.

</details>

<details>
<summary>Constat 6</summary>

1) TeamChannel : le coût de getMessages (100 + 100 par message) n'est pas dit ; « author : l'entité alliée » est faux côté moteur (un ennemi peut envoyer par sendTo). 2) TeamRoles : « Registers (non confirmé en TypeScript) » alors que leekwars.d.ts officiel documente Registers (l.1132-1161 : stockage par entité, conservé d'un combat à l'autre). 3) TeamPlans et strategies.md listent comme non vérifiés l'ordre de jeu, la réception et la valeur de CUSTOM : le moteur les donne (StartOrder, NetworkClass, FightConstants MESSAGE_CUSTOM = 13). 4) strategies.md, même paragraphe : « PT/PM d'un allié = maxTP/maxMP » puis « PT = plus grand tp vu, la doc TypeScript n'a pas de PT totaux ». 5) bindPlan rend « chip not ready » pour une case de tir ou finale inconnue (probe6, cas 5 ; sonde non conservée). 6) Probe_Team.ts (point d'entrée déployé) ne joue aucune action et écrit `Registers.set` à chaque tour (stockage persistant entre combats) ; ses trois questions ont une réponse officielle (Network documenté, Registers par entité, ordre de jeu par StartOrder et `turnOrder`). Aucune IA active n'utilise Registers (grep).

</details>
