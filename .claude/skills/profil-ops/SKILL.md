---
name: profil-ops
description: Mesurer et réduire le coût en opérations de l'IA Kassbi, et comparer deux versions sur des données. À utiliser pour toute optimisation de performance, tout dépassement de budget d'ops, ou avant d'ajouter un cache.
---

# Mesurer avant d'optimiser

Le jeu limite les opérations par tour. Les tests locaux tournent sous Node sans `System` : ils vérifient la
correction, pas le coût. La seule mesure réelle vient des logs de combat.

## Où lire les mesures

Lignes que le journal écrit à chaque tour (contexte `OPERATIONS`, sauf mention) :

- Fin de tour : `Operations: <utilisées>/<max> (<x>%)` (`logTurnOperations`, `src/Toolbox/Debug.ts`). Plus de ligne `RAM:` depuis
  la fiche 313 : lire `System.usedRAM` fait parcourir le tas au moteur, calcul non payé qui use son budget de 15 s par combat.
- Observation : `[Observe] ops: memory <a>, reachable <b>, threat <c>` (`observeTurn`, `src/Brain/TurnObservation.ts`) :
  mémoire des ennemis et coffres, zone atteignable, carte de danger.
- Faisceau (contexte `PLANNING`) : `[Book] ops: prepare <n>, beam <n> (units are not ops), levels <k>:<nœuds>n/<ops>`
  avec, par niveau, `cand`, `retreat`, `support`, `summon` (puce d'invocation équipée), `rest` et `LoS`
  (`src/Classes/Plannification/BookPlanner.ts`) ; `!` après les ops : niveau coupé.
- Planification du tour : `[Book] planning ops: <n>, plan <found|none|leader plan|passive approach>` (`src/Brain/BookTurn.ts`).
- Coupure d'une recherche (contexte `ERROR`) : `SEARCH CUT [<origine>] cause=<cause> ops=<utilisées>/<max> …` (`logSearchCut`).
- Tour d'un bulbe : `[Bulb] #<id> ops: entry <E>, end <F>/<max> (<p> %), leader ended at <X>` (`logBulbOperations`) ; le
  compteur d'un bulbe part des opérations de son invocateur.
- Plafonds : `src/Classes/Plannification/ExecutionBudget.ts` (`SEARCH_GLOBAL_FRACTION`).

`npm run fights:summary -- --fight <id>` donne les ops par tour ; `--grep "\[Book\] ops"` (ou une autre ligne
ci-dessus) donne le détail par phase. `data/resume.md` (généré sur la copie de HQ, `npm run fights:copy`) donne le pic et la médiane par version.

Hors combat : `npm run bench:ops -- --build <commit>` (`scripts/bench/ops.mjs`) rejoue les tours copiés de HQ avec une copie
instrumentée du build et donne, par tour et par phase, un coût **modélisé** (coûts officiels des fonctions du jeu + 0,6 par
nœud d'expression), pas mesuré. Écart mesuré au journal (en tête de l'outil) : le modèle sous-estime d'environ 10 %
(planification 0,89 du journal, déciles 0,88 à 0,91), de façon stable. Il sert à comparer un avant et un après sur les mêmes
tours (`--build A`, puis `--build B`) ; `--turn <combat>:<tour>` détaille un tour par famille (coordonnées, items, grille…).

## Démarche

1. Mesure : quel tour, quelle phase, combien. Sans chiffre, ne change rien.
2. Trouve le point chaud : presque toujours une boucle sur cases × ennemis × armes, ou un calcul refait à
   chaque itération (chemin, ligne de vue, portée).
3. Réduis dans cet ordre : ne pas calculer (élaguer tôt, sortir dès qu'un meilleur score est impossible), calculer
   une fois (sortir l'invariant de la boucle, mémoriser pour le tour), calculer moins cher (structure plus simple,
   appel natif plutôt que boucle écrite à la main).
4. Garde le comportement : un test d'équivalence sur quelques cas (ancien résultat = nouveau résultat), comme
   `tests/threat-map-equivalence.test.mjs`. Un seul fichier, quelques cas. Puis `npm run bench:exact -- --from Master --to dist`
   (`scripts/bench/exact.mjs`) : les tours d'équipe copiés de HQ rejoués sans plafond par les deux builds doivent donner les mêmes
   décisions ; il donne aussi le coût modélisé par phase, et par fonction avec `--functions` (où chercher le point chaud).
5. Mesure à nouveau en combat. Le message de commit `perf(...)` donne les chiffres avant/après, ou dit que le
   gain n'est pas encore mesuré.

## Comparer deux versions

- Compare les mêmes indicateurs (taux de victoire, pic d'ops, médiane des pics, durée des défaites) sur des
  échantillons de taille proche.
- Moins de 20 combats par version : ne conclus pas sur le taux de victoire.
- Un gain d'ops ne vaut que s'il est réinvesti (recherche plus profonde) ou s'il évite un abandon de plan.
- Avant de jouer des combats : `npm run bench -- --from <commit A> --to <commit B>` rejoue hors ligne les tours des combats
  archivés et donne la part des tours où la décision change, avec la liste `combat:tour`. Il ne voit ni les opérations ni qui
  gagne (limites en tête de `scripts/bench/bench.mjs`) : il trie les variantes, les combats tranchent. Le coût modélisé des
  mêmes tours vient de `npm run bench:ops` (ci-dessus).

## À ne pas faire

- Inventer un coût en ops : le coût d'une primitive native se lit dans la table officielle des coûts
  (`https://leekwars.com/api/function/get-all`, champ `operations`), il ne se devine pas.
- Ajouter un cache sans mesure, ni optimiser une phase qui pèse moins de 5 % du tour.
- Changer un seuil tactique sous couvert d'optimisation : c'est un autre commit.
