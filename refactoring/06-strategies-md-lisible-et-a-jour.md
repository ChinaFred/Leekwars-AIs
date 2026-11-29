---
id: "06"
titre: "Rendre `docs/strategies.md` lisible, à jour, et modifiable par plusieurs fiches à la fois"
couloir: PREP
priorite: P1
moteur: opus
reflexion: high
taille: M
depend_de: []
parallele_avec_precedente: oui
etat: a-faire
---
# 06 · Rendre `docs/strategies.md` lisible, à jour, et modifiable par plusieurs fiches à la fois

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (05) | Oui (documents seuls). |
| Dépend de | aucune |
| Débloque | aucune |
| Couloir | PREP — Préparation : mesure, outillage, documents (fiches toutes parallèles entre elles) |
| Priorité | P1 — à faire d'abord |
| Taille | M (une journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Le document de stratégie tient son budget de 250 lignes avec des lignes de 15 000 caractères : deux fiches qui le modifient en parallèle entrent en conflit à coup sûr, et plusieurs valeurs y sont périmées. Le restructurer (le livre en tête, une règle par ligne, le repli gelé en annexe courte) et corriger les valeurs fausses.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

### Constat 1 — audit, gravité majeure (prouve-par-lecture)

Source : constat d'audit coherence-docs-code-4, non repris par un vérificateur : relire le code avant d'agir.

**Ce qui est établi.** docs/strategies.md tient son budget de 250 lignes en allongeant les lignes, et le livre n'y a pas de section

**Emplacements.** docs/strategies.md:3, docs/strategies.md:8, docs/strategies.md:32, docs/strategies.md:120, docs/strategies.md:242, docs/strategies.md:246, docs/strategies.md:247, scripts/check-doc-budget.mjs:9, .claude/skills/doc-light/SKILL.md:16

**Effet.** Le document de référence de la stratégie ne peut plus être relu ni tenu cohérent. Les divergences des constats voisins (tableau du bulbe, plafonds) en sont la conséquence directe. Les agents qui s'y fient lisent d'abord le repli gelé.

### Constat 2 — audit, gravité majeure (prouve-par-lecture)

Source : constat d'audit coherence-docs-code-2, non repris par un vérificateur : relire le code avant d'agir.

**Ce qui est établi.** Le tableau des poids donne au bulbe l'ancien profil kamikaze : 4 valeurs sur 8 sont fausses

**Emplacements.** docs/strategies.md:164, docs/strategies.md:32, src/Classes/Plannification/BookObjective.ts:89

**Effet.** Le tableau est l'endroit où l'on lit les poids. Un lecteur, humain ou agent stratège, raisonne sur un bulbe qui frappe d'abord, alors que le code en fait un soutien.

### Constat 3 — audit, gravité moyenne (prouve-par-lecture)

Source : constat d'audit coherence-docs-code-3, non repris par un vérificateur : relire le code avant d'agir.

**Ce qui est établi.** Plafonds d'opérations périmés dans les deux documents (75 / 70 / 80 % au lieu de 95 %)

**Emplacements.** docs/observation-et-faisceau.md:218, docs/strategies.md:127, docs/strategies.md:155, src/Classes/Plannification/BookBudget.ts:9, src/Toolbox/Budgets.ts:13, src/Classes/Plannification/ExecutionBudget.ts:12, src/Classes/Plannification/BookPlanner.ts:129, src/Classes/Plannification/BookBeam.ts:29

**Effet.** Une analyse d'opérations appuyée sur le document « observation et faisceau » se trompe de 20 points sur les plafonds.

### Constat 4 — audit, gravité moyenne (prouve-par-lecture)

Source : constat d'audit coherence-docs-code-11, non repris par un vérificateur : relire le code avant d'agir.

**Ce qui est établi.** L'API officielle lève plusieurs « non vérifié » des documents et contredit le coût supposé d'une ligne de vue

**Emplacements.** types/leekwars.d.ts:44, types/leekwars.d.ts:172, types/leekwars.d.ts:271, docs/strategies.md:120, docs/strategies.md:244, src/Toolbox/Budgets.ts:19, src/Team/TeamOrders.ts:145, docs/strategies.md:243

**Effet.** La liste des hypothèses à vérifier est plus longue qu'elle ne devrait. Les optimisations sont pensées en « lignes de vue évitées », alors que l'appel natif coûte 31 ops. Le vrai poste natif, les listes de cases de tir, n'apparaît nulle part dans les documents.

### Constat 5 — audit, gravité mineure (mesure-dans-journaux)

Source : constat d'audit coherence-docs-code-13, non repris par un vérificateur : relire le code avant d'agir.

**Ce qui est établi.** Petites divergences entre documents et code : exécution, piège du coffre, fichiers cités

**Emplacements.** README.md:21, docs/strategies.md:28, docs/strategies.md:31, docs/strategies.md:21, docs/strategies.md:233, README.md:53, CLAUDE.md:49, docs/observation-et-faisceau.md:138, docs/observation-et-faisceau.md:226

**Effet.** Faible pris un par un. Le point 2 touche une hypothèse tactique (« une blessure suffit ») que le journal nuance.

### Constat 6 — audit, gravité mineure (prouve-par-lecture)

Source : constat d'audit equipe-communication-12, non repris par un vérificateur : relire le code avant d'agir.

**Ce qui est établi.** Commentaires et documents en retard sur les sources officielles ; Probe_Team.ts n'a plus d'objet

**Emplacements.** src/Team/TeamChannel.ts:9-16, src/Team/TeamRoles.ts:9, src/Team/TeamPlans.ts:34, src/Team/TeamPlans.ts:353-354, docs/strategies.md:32, src/Main/Probe_Team.ts:51-69, README.md:30

**Effet.** Des hypothèses du protocole restent écrites comme ouvertes alors qu'elles sont tranchées ; un fichier de sonde reste déployé sur le site et perd tout combat où il serait équipé.

## Travail demandé

**Pour le constat 1.** Restructurer : placer le livre en tête (candidats, score, poids, profondeur, invocation, équipe) et le repli gelé en annexe courte. Supprimer les « avant : » et les récits, qui ont leur place dans ChangeLog et git log.

Ajouter `maxLineLength` (par exemple 400) à l'entrée docs/strategies.md de check-doc-budget.mjs, et un budget pour docs/observation-et-faisceau.md.

**Pour le constat 2.** Corriger la colonne. Mieux : générer le tableau depuis `DEFAULT_PLAN_WEIGHTS`, `BULB_WEIGHTS` et les fichiers de Main/, ou ajouter un test qui compare le tableau au code.

**Pour le constat 3.** Corriger les trois passages et les quatre commentaires. Pour les plafonds, citer la constante plutôt que recopier sa valeur.

**Pour le constat 4.** - Retirer des hypothèses ce que l'API confirme, et rendre non optionnels les membres confirmés du fichier de types local.
- Remplacer « ≈ 1 500 ops » par le coût officiel.
- Dans `focusInReach`, tester d'abord la portée de Manhattan entre la zone et la cible, comme le plan conjoint, ou utiliser le test géométrique déjà écrit pour la vue du chef.
- Ajouter au document un tableau des coûts natifs officiels à la place de « les coûts sont estimés ».

**Pour le constat 5.** Corriger les huit passages. Pour le coffre, écrire « un tir par tour tant qu'il redevient intact » et vérifier sur d'autres combats si le coffre frappe après chaque blessure.

**Pour le constat 6.** Mettre à jour les commentaires de TeamChannel, TeamRoles, TeamPlans et le paragraphe Équipe de docs/strategies.md avec les faits du moteur (références des fichiers Java) ; corriger le motif de bindPlan ; retirer Probe_Team.ts et sa ligne du README.

## Tests de régression attendus

- À définir par l'agent : un test qui échoue sans le changement (règle du dépôt), ou dire pourquoi aucun test ne s'applique.

## Risques et points d'attention

- Aucun risque particulier relevé par l'étude.

## Fichiers concernés (prévision)

- docs/strategies.md
- docs/observation-et-faisceau.md
- scripts/check-doc-budget.mjs
- .claude/skills/doc-light/SKILL.md
- commentaires périmés cités par les constats (sans changer de code)

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `docs(strategie): le livre en tête, une règle par ligne, valeurs à jour`

## Hors périmètre

- Changer une règle ou une constante du code.
- Relever le budget de lignes sans l'accord de l'éleveur : si le contenu utile ne tient pas, le dire et proposer un découpage.

## Critères de fin

- Aucune ligne de `docs/strategies.md` ne dépasse la longueur fixée dans `scripts/check-doc-budget.mjs` (proposition : 400 caractères).
- Une section par domaine (observation, carte de danger, livre, équipe et bulbes, budgets, repli gelé) pour que chaque fiche modifie sa section.
- Le tableau des poids correspond au code, vérifié par un test ou généré.
- Décision à demander à l'éleveur si le contenu ne tient pas dans le budget actuel.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.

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

Comparaison par script (dts.mjs) avec les types officiels : chaque membre de types/leekwars.d.ts existe dans l'officiel, avec le même ordre d'arguments. Aucune fonction appelée n'est absente.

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

1) TeamChannel : le coût de getMessages (100 + 100 par message) n'est pas dit ; « author : l'entité alliée » est faux côté moteur (un ennemi peut envoyer par sendTo). 2) TeamRoles : « Registers (non confirmé en TypeScript) » alors que leekwars.d.ts officiel documente Registers (l.1132-1161 : stockage par entité, conservé d'un combat à l'autre). 3) TeamPlans et strategies.md listent comme non vérifiés l'ordre de jeu, la réception et la valeur de CUSTOM : le moteur les donne (StartOrder, NetworkClass, FightConstants MESSAGE_CUSTOM = 13). 4) strategies.md, même paragraphe : « PT/PM d'un allié = maxTP/maxMP » puis « PT = plus grand tp vu, la doc TypeScript n'a pas de PT totaux ». 5) bindPlan rend « chip not ready » pour une case de tir ou finale inconnue (probe6, cas 5). 6) Probe_Team.ts (point d'entrée déployé) ne joue aucune action et écrit `Registers.set` à chaque tour (stockage persistant entre combats) ; ses trois questions ont une réponse officielle (Network documenté, Registers par entité, ordre de jeu par StartOrder et `turnOrder`). Aucune IA active n'utilise Registers (grep).

</details>
