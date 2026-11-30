---
id: "04"
titre: "Banc d'essai hors ligne : rejouer les décisions des combats archivés"
couloir: PREP
priorite: P1
moteur: fable
reflexion: high
taille: L
depend_de: []
parallele_avec_precedente: oui
autres_couloirs: []
decision_eleveur: non
etat: a-faire
---
# 04 · Banc d'essai hors ligne : rejouer les décisions des combats archivés

| | |
|---|---|
| Moteur | **Fable** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (03) | Oui. |
| Dépend de | aucune |
| Débloque | 05, 106, 113, 114, 116, 117, 120, 307 |
| Couloir | PREP — Préparation : mesure, outillage, documents (fiches toutes parallèles entre elles) |
| Priorité | P1 — à faire d'abord |
| Taille | L (plusieurs sessions) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Construire un banc qui reconstruit l'état de chaque début de tour d'un de nos poireaux à partir de `fight.json`, rejoue la décision avec le code compilé courant, et compare deux versions du code sur les mêmes états. Il sert à juger un réglage du faisceau sans attendre vingt combats par variante.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier. Les emplacements cités ont été relus dans le code, et les comptages sur l'archive (443 combats) refaits, à la relecture de cette fiche.

### Constat 1 — nouveau, trouvé pendant la vérification

Source : vérification « budget-recherche », constat nouveau 1.

**Ce qui est établi.** Le dépôt n'a aucun banc d'essai hors ligne. `scripts/` contient quatre scripts de dépôt, `LWGarden/src/FightSummary.py` résume les combats, et les tests ne rejouent que des tours recopiés à la main (par exemple `tests/combat-book-standoff-fight-55005067.test.mjs`) ou des mondes figés (`tests/book-beam-equivalence.test.mjs`). Pourtant tout ce qu'il faut pour rejouer une décision existe déjà :

- `LWGarden/Data/fights/<id>/fight.json` (par exemple `55085491`) : carte, obstacles, caractéristiques et équipement de chaque entité (`data.leeks[].equipment`), toutes les actions (`data.actions`) ;
- `LWGarden/Data/fights/<id>/logs.json` : au tour 1 la ligne `Version : <commit>`, puis à chaque tour `[Reachable] me:N …`, `[Threat] … danger max … min …`, `[Book] profile … depth D, … N work units`, `[Book] beam …` et `[Book] chosen: …` ;
- le code : `observeTurn` (`src/Brain/TurnObservation.ts:264`), `planBeam` (`src/Classes/Plannification/BookPlanner.ts:136`) et ses options `BookOptions` (même fichier, lignes 36 à 81), qui exposent déjà `width`, `depth`, `workLimit` et `budget`.

**Ampleur.**

- Déduit : sans banc, aucun réglage du faisceau (largeur, profondeur, seuils, poids) ne peut être jugé avant d'avoir joué et archivé au moins 20 combats par variante.
- Mesuré à la relecture : les dix dernières publications (de `c3f338b` à `7ed890c`) n'ont aucun combat dans l'archive.
- Mesuré pendant l'étude : sur les 13 mondes figés des tests, aucune variante de largeur (8, 12 ou 40 parents) ni de raffinement ne change le tour 1 (sonde `refactoring/sondes/budget-recherche/cases13.mjs` : 0 sur 13) ; sur 2 000 mondes tirés au hasard, 8 parents le changent dans 7,4 % des cas. Un monde aléatoire dit si une décision change, pas si elle est meilleure en combat.
- Mesuré à la relecture, sur les 443 combats de l'archive : 416 donnent l'équipement de tous les poireaux (27 non) ; 157 journaux nomment le commit qui a joué (ligne `Version : <commit>`), 2 disent « locale » et 284 n'ont pas cette ligne ; 21 combats ont une invocation ; 3 ont plus de deux poireaux.

## Travail demandé

Un seul commit. Le banc est un outil : il ne modifie aucun fichier de `src/` et ne change aucune décision de l'IA.

**Points de départ.** Les scripts sous `refactoring/sondes/` sont des essais de l'étude, non maintenus. Leurs chemins absolus pointent vers un répertoire qui n'existe plus, et ils lisent des fichiers qui n'ont pas été gardés (table des armes et des puces, copie modifiée de `dist/`). Reprends leurs idées, pas leur code tel quel.

- `refactoring/sondes/modele-ennemi/scripts/replay.mjs` : rejoue les actions de `fight.json` jusqu'à chaque début de tour de Kassbi (grille, obstacles, positions, effets, recharges, arme en main), puis calcule la carte de danger. Il ne suit pas les PV, n'appelle ni `observeTurn` ni `planBeam`, et écrit un fichier de sortie : trois points à refaire.
- `refactoring/sondes/accesseurs-ops/vworld.mjs` (`makeFightWorld`) : simulacre de l'API du jeu (`Fight`, `Field`, entités, armes, puces, `Network`, `System`) posé sur la carte d'un combat archivé. `replay_turn.mjs`, dans le même dossier, y joue un tour entier.
- Dans les tests : `tests/helpers/engine-sight.mjs` (`engineLineOfSight`, la ligne de vue du moteur) et `buildGrid` dans `tests/combat-book-standoff-fight-55005067.test.mjs` (grille et obstacles à partir de `data.map`).

**Étapes.**

1. Crée `scripts/bench/` (fichiers `.mjs`, aucune dépendance à installer) et un script `bench` dans `package.json`. Le banc n'appelle jamais `npm run build`, `npm test` ni `npm run test:only` : ils effacent `dist/`.
2. Table des armes et des puces. `fight.json` ne donne que des identifiants : `equipment.chips` (champ `id` d'une puce), `equipment.weapons` (champ `item` d'une arme), et le modèle (`template`) dans les actions 12 et 13. Relu à la relecture sur le combat 55085491 : puce `id` 8 et `template` 24 pour `protein`, arme `item` 45 et `template` 5 pour `magnum`. Lis la table par GET sur l'API publique (`https://leekwars.com/api/chip/get-all` et `https://leekwars.com/api/weapon/get-all` : lecture seule, sans clé). Garde-la en cache hors de Git, par exemple sous `node_modules/.cache/kassbi/` (dossier déjà utilisé par `scripts/tests-state.mjs`). Une fois le cache rempli, le banc tourne sans réseau.
3. Reconstruis l'état au début de chaque tour d'un de nos poireaux (il se reconnaît par `farmer_id` et `account` de `meta.json`), en rejouant `data.actions` :
   - tours : action 6 (manche), 7 (début du tour d'une entité), 8 (fin de tour ; elle porte les PT et PM de l'entité, la sonde s'en sert pour contrôler ceux qu'elle a reconstruits) ;
   - positions : action 10 ; invocation : action 9 ; mort : action 5 ;
   - PV : actions 101, 103 et 108 à 111 ;
   - arme en main : action 13 ;
   - recharge des puces : action 12 et la recharge de base lue dans la table (champ `cooldown` ; la table a aussi `initial_cooldown`, la recharge au début du combat, et `team_cooldown`, la recharge d'équipe qui se décompte à la manche, contrat section 8) ;
   - effets (boosts, boucliers, poison) : actions 301 à 304, avec le décompte du contrat, section 8.

   Ces codes ont été relus dans `action/Action.java` du moteur officiel (adresse au contrat, section 7).
4. Traite aussi les actions que cette liste ne couvre pas et que l'archive contient, ou marque le tour « non reproduit » : 14 (effet empilé, 275 fois dans l'archive), 104 (vitalité, 85), 105 (résurrection, 8), 107 (dégâts nova, 16), 112 (vitalité nova, 34), 306 à 308. Même règle pour une puce qui déplace sans action 10 (téléportation, inversion, grappin : la sonde marque ces tours incertains).
5. Pose un simulacre de `Fight` et de `Field` (avec les entités, les armes et les puces) sur l'état reconstruit, puis appelle les vraies fonctions du code compilé : `observeTurn`, puis `planBeam`. N'en recopie et n'en réécris aucune. Rejoue les tours d'un combat dans l'ordre, dans un processus neuf par combat et par version : le code garde de la mémoire d'un tour à l'autre (voir « Risques »).
6. Auto-validation. Avec le build du commit qui a joué le combat (ligne `Version : <commit>` du journal), le rejeu doit redonner les lignes `[Reachable]` et `[Threat]`, le nombre d'unités de travail (`N work units` de la ligne `[Book] profile`) et la ligne `[Book] chosen` du journal. Un tour qui ne les redonne pas est exclu des comparaisons et compté. Le banc affiche ce compte, avec la cause quand il la connaît.
7. Comparaison de deux versions du code sur les mêmes états validés. Bâtis chaque commit dans un dossier à part (par exemple `git worktree add` hors du dépôt, puis `tsc -p tsconfig.build.json --outDir` vers le cache), jamais dans le `dist/` du dépôt. Sortie par variante : part des tours où le tour 1 change (clé, actions), écart de total à horizon égal, unités de travail, et liste des tours changés (combat, tour) pour le stratège.
8. Écris en tête du script les limites du banc : ce que `fight.json` ne donne pas, et ce que le banc ne voit pas (voir « Risques »).
9. Le banc affiche ses résultats. Il n'écrit aucun fichier suivi par Git.
10. Écris le test de la section suivante. Ajoute l'usage du banc à `.claude/skills/profil-ops/SKILL.md` (section « Comparer deux versions ») et la commande au bloc de commandes de `README.md` (lignes 49 à 56 ; budget 120 lignes, 98 aujourd'hui).

**Ce que le banc permet de juger.** Il suffit pour le nombre de parents, l'arrêt sur unanimité et le seuil des boosts. Un changement de largeur ou de profondeur doit en plus passer par des combats réels avant d'être déployé (voir « Hors périmètre »).

## Tests de régression attendus

- **`tests/bench-replay.test.mjs` (nouveau ; nom proposé).** Reconstruction du combat `tests/data/fight-55005067.json` (déjà dans le dépôt), avec une petite table d'items fournie par le test : aucun accès au réseau. Attendu, au début des tours 5 et 36 de Kassbi : Kassbi sur la case 444 avec 244 PV ; l'ennemi sur la case 570, avec 263 PV au tour 5 et 209 PV au tour 36. Ce sont les valeurs relevées à la main dans `tests/combat-book-standoff-fight-55005067.test.mjs` (tableau `TURNS`), retrouvées à la relecture en rejouant les actions 10, 101 et 103. Le même tableau donne les PT de Kassbi (10 puis 12), la recharge de `protein` (1 au tour 5) et de `motivation` (3 au tour 36), le bouclier absolu de l'ennemi (15 au tour 36) : vérifie-les aussi. Échoue aujourd'hui : le banc n'existe pas.
- **Même fichier.** Un tour que le banc ne sait pas reproduire (par exemple une action 105 ajoutée à la liste) est compté « non reproduit » et sort des comparaisons, au lieu de donner un état faux.
- Aucun test de comportement de l'IA : `src/` ne change pas. `npm test` ne doit dépendre ni du réseau ni du cache.

## Risques et points d'attention

- **Le banc ne voit pas les opérations.** Hors du jeu, `System` n'existe pas : `BookBudget` ne coupe jamais (`src/Classes/Plannification/BookBudget.ts:37` et `:59-65`). En combat, la profondeur atteinte dépend des opérations. Exemple, combat 55085491, tour 1 : `SEARCH CUT [livre] … profondeur=3 niveau_atteint=2`, puis `depth 2, 5 plans, 9120 work units`. Pour l'auto-validation, impose la profondeur lue dans le journal (`BookOptions.depth`). Un tour coupé au milieu d'un niveau est « non reproduit », sauf si `workLimit` le redonne. Les comparaisons se font à horizon égal. Le banc ne dit rien du coût d'une variante : c'est l'objet de la fiche 05.
- **Mémoire entre les tours.** `enemyMemory`, `chestMemory` et `stagnation` (`src/Brain/TurnObservation.ts:18-24`), `actionHistory` (`src/Classes/Context/StagnationTracker.ts:251`), le compteur de duel (`src/Brain/BookTurn.ts:27`), le livre gardé (`src/Classes/Plannification/BookCatalog.ts:88`) et les tableaux de `src/Team/` vivent au niveau du module. Un tour rejoué seul, ou après un autre combat dans le même processus, part d'une mémoire fausse.
- **Ce qui précède la recherche dans le tour réel** (`playBookTurn`, `src/Brain/BookTurn.ts:49`). Au commit `791ed05`, la salutation du tour 1 coûte 1 PT avant le plan (la fiche 306 change ce point). Le piège du coffre peut tirer avant le plan (ligne `[ChestTrap]`). L'approche passive et le plan reçu du chef remplacent la recherche du livre (ligne `[Book] planning ops: …, plan passive approach` ou `leader plan`). Ces tours sont à reproduire, ou à exclure et compter.
- **Versions.** 284 journaux sur 443 n'ont pas de ligne `Version :` : pas d'auto-validation pour eux. Un commit ancien peut ne pas avoir les mêmes modules (`planBeam`, `observeTurn`) : compte-le « version non rejouable », n'adapte pas le banc à chaque ancienne version.
- **Ce que `fight.json` ne donne pas.** Les messages d'équipe (`Network`), donc le plan qu'un suiveur a reçu ; la mémoire de l'IA ; les opérations. 27 combats sur 443 n'ont pas l'équipement.
- **Bulbes et coffres.** 21 combats ont une invocation. Les entités de `data.leeks` ont un champ `type`. Mesuré à la relecture sur l'archive : 0 pour un poireau (910 entités), 1 pour un bulbe (104, toutes avec `summon: true`), 3 pour un coffre (27 : `iron_chest`, `wood_chest`, `diamond_chest`), 5 une seule fois (une invocation `prototaxite`). Donne les coffres à `observeTurn` comme des coffres : il les traite à part (`aliveChests`).
- **Taille.** L'étude estimait le banc à environ 400 lignes de `.mjs` (supposé). La sonde de départ fait 225 lignes et ne couvre ni les PV ni l'appel du livre.

## Fichiers concernés (prévision)

- `scripts/bench/` (nouveau dossier ; fichiers `.mjs` sans dépendance)
- `tests/bench-replay.test.mjs` (nouveau ; nom proposé)
- `package.json` (script `bench`)
- `.claude/skills/profil-ops/SKILL.md` (section « Comparer deux versions »)
- `README.md` de la racine du dépôt (une ligne dans le bloc des commandes)
- Aucun fichier de `src/`, aucun fichier d'un couloir. Le cache (`node_modules/.cache/`) n'est pas suivi par Git.

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `build(banc): rejeu hors ligne des décisions des combats archivés`

## Hors périmètre

- Jouer des combats entiers contre une IA adverse (moteur officiel en local) : seulement si le rejeu des décisions ne suffit pas.
- Écrire des sorties dans le dépôt : le banc affiche, il n'écrit aucun fichier suivi.
- Détail de ce second banc, cité par le constat (ajout de la relecture, pour mémoire) : combats en boucle fermée sur le moteur officiel, dans un job d'intégration continue avec Docker (effort estimé L) ; scénarios tirés des combats archivés, IA A contre IA B sur N graines et des deux côtés. Il donnerait le taux de victoire et les opérations réelles, donc aussi la mesure d'opérations qui manque aux versions récentes. L'étude ne l'a ni construit ni lancé (il demande Java 25 et une image native de 127 Mo). Il devient nécessaire avant de déployer un changement de largeur ou de profondeur.

## Critères de fin

- `npm run bench -- --from <commit A> --to <commit B>` (ou équivalent documenté) donne : nombre d'états rejoués, part des tours 1 différents, exemples d'identifiants de combat et de tour.
- Point de départ disponible : `refactoring/sondes/modele-ennemi/scripts/replay.mjs` (rejeu de 4 800 tours, chemins à adapter).
- Les limites du banc sont écrites en tête du script (ce que `fight.json` ne donne pas).
- Le banc affiche le nombre de tours exclus (non reproduits) et leur cause (ajout de la relecture).
- Fichiers partagés avec la fiche 05 : `scripts/bench/`, `package.json`, `README.md`, `.claude/skills/profil-ops/SKILL.md`. Aucun n'appartient à un couloir, mais les fiches 04 et 05 s'intègrent l'une après l'autre, jamais en même temps (ajout de la relecture).
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Recherche dans le dépôt : aucun outil de rejeu générique. scripts/ contient 4 scripts de dépôt, LWGarden archive et résume, ExternalTooling/loadout choisit un équipement. Les tests contiennent 9 rejeux écrits à la main (carte, positions et danger recopiés d'un combat) et 13 mondes figés ; sur ces 13 mondes aucune variante de largeur (8, 12, 40) ni de raffinement ne change le tour 1 (refactoring/sondes/budget-recherche/cases13.mjs : 0 sur 13), alors que sur 2 000 mondes tirés au hasard 8 parents le changent dans 7,4 % des cas. Ce qui existe déjà pour un banc : fight.json donne la carte, les obstacles, les statistiques, l'équipement (`leeks[].equipment`) et toutes les actions ; logs.json donne par tour `[Reachable] me:N`, `[Threat] … danger max/min`, le nombre d'unités de travail, les lignes `[Book] beam` et `[Book] chosen` ; `BookOptions` (BookPlanner.ts:36-81) expose déjà `width`, `depth`, `workLimit` et `budget`. Moteur officiel, lu par GET (README, Dockerfile, test/scenario/scenario1.json, PolyglotEntityAI.java:627-629, action/Action.java) : il joue en local un scénario JSON (entités avec IA, statistiques, armes, puces, case de départ ; carte ; graine ; `max_operations_per_entity`) et transpile le TypeScript à plusieurs fichiers. Non vérifié : je n'ai ni construit ni lancé le générateur (il demande Java 25 et une image native de 127 Mo ; cette session a Java 21 et pas de démon Docker).

</details>
