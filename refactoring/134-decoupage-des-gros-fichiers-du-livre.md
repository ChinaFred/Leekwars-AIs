---
id: "134"
titre: "Découper les gros fichiers du livre (BookBeam, BookPlanner, CombatBook) en modules de 50 Ko au plus"
couloir: FSC
priorite: P1
moteur: opus
reflexion: high
taille: L
depend_de: [133]
parallele_avec_precedente: non
autres_couloirs: [ENN]
decision_eleveur: prise
etat: a-faire
---
# 134 · Découper les gros fichiers du livre en modules de 50 Ko au plus

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (133) | Non : même couloir, une fiche à la fois. |
| Dépend de | 133 |
| Couloir | FSC — livre et faisceau |
| Priorité | P1 (J7, avant toute autre fiche du livre) |
| Taille | L |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite par l'orchestrateur le 1er décembre 2026, sur décision de l'éleveur
(« Je ne veux pas d'une traduction js. On va segmenter les gros fichiers »).

## Ce qui est établi (diagnostic du 1er décembre, `refactoring/ORCHESTRATION.md`, section « Erreurs de chargement »)

- Le site transpile chaque `.ts` importé au 1er tour (`ts.transpileModule`, TypeScript 5.8.3, ES2021), **5 s d'horloge par fichier**
  (`TypeScriptTranspiler.java`, `TRANSPILE_TIMEOUT_MS`), sans cache d'un combat à l'autre. Un échec (délai, mémoire, plantage) remplace le
  fichier par `throw new Error(…)` sans export ; la liaison échoue avec « does not provide an export named », l'IA reste inerte le combat.
- Cas observés : `BookBeam.js` (`BEAM_DEPTH`, combat 55129215) et `BookPlanner.js` (`planWithBook`, autre compte de l'éleveur, 2 fois).
- Tailles : `BookBeam.ts` 230 Ko (transpilation 130 à 250 ms sous V8, 1,3 s sans JIT), `BookPlanner.ts` 75 Ko, `CombatBook.ts` 62 Ko. Le temps
  de transpilation suit la taille. Notre graphe n'a aucun cycle à l'exécution (61 modules, 243 arêtes) : le découpage ne doit pas en créer.

## Travail demandé

1. **Découper** `BookBeam.ts`, `BookPlanner.ts` et `CombatBook.ts` en modules de **50 Ko au plus**, une responsabilité par fichier (règle du
   dépôt pour un nouveau fichier : il clarifie la structure), sous `src/Classes/Plannification/` (sous-dossier si utile). Exemples de coupes :
   types et constantes du faisceau, état simulé, étapes (`stepOf`), marche (`walkOf`, `progressOf`), alliés et soutiens, invocation, sélection
   et faisceau (`runBeam`), journal. Les noms exportés restent les mêmes ; les importeurs sont mis à jour.
2. **Aucun cycle d'imports à l'exécution** : le vérifier par un graphe (script hors dépôt ou test) ; les cycles de types seuls sont permis.
3. **Aucun changement de comportement** : banc de rejeu à 0 tour changé (`64ad7bd`, `fc4719c`, `bc1df04`), tests d'équivalence inchangés,
   valeurs figées inchangées.
4. **Coût en opérations** : mesurer par `bench:ops` (un appel entre modules ne doit rien coûter de plus ; le dire).
5. **Transpilation** : mesurer, avec TypeScript 5.8.3 et les options du site (outil existant :
   /tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/load-error/tools/transpile-site.mjs), le temps par
   fichier avant et après ; le plus gros fichier du livre doit passer sous 50 Ko.
6. Chaque nouveau fichier commence par `// @version:5.8` puis `// file version: 1` ; les fichiers modifiés voient leur `file version`
   incrémentée.
7. Documents : `docs/strategies.md` et `docs/observation-et-faisceau.md` (chemins des fonctions citées), `README.md` (structure), une ligne
   dans `ChangeLog.md`.

## Hors périmètre

- Le repli gelé (`TacticalPlanner.ts`, 60 Ko, `ReservePlan.ts`, …) : ne pas y toucher.
- `ThreatMap.ts` et `EnemyMemory.ts` : fiche 216 (couloir ENN), en parallèle.

## Critères de fin

- Plus aucun fichier du livre au-dessus de 50 Ko ; aucun cycle à l'exécution ; 0 tour changé au banc ; `npm run typecheck` et `npm test`
  passent ; temps de transpilation par fichier avant et après.
