---
id: "216"
titre: "Découper les gros fichiers de la carte et de la mémoire ennemie (ThreatMap, EnemyMemory) en modules de 50 Ko au plus"
couloir: ENN
priorite: P1
moteur: opus
reflexion: high
taille: M
depend_de: [215]
parallele_avec_precedente: non
autres_couloirs: [FSC]
decision_eleveur: prise
etat: a-faire
---
# 216 · Découper les gros fichiers de la carte et de la mémoire ennemie en modules de 50 Ko au plus

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (215) | Non : même couloir, une fiche à la fois. |
| Dépend de | 215 |
| Couloir | ENN — modèle ennemi et carte de danger |
| Priorité | P1 (J7) |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite par l'orchestrateur le 1er décembre 2026, sur décision de l'éleveur
(« On va segmenter les gros fichiers »). Même constat que la fiche 134 (transpilation sur le site, 5 s par fichier, échec masqué par
« does not provide an export named », IA inerte tout le combat).

## Travail demandé

1. Découper `src/Classes/Context/ThreatMap.ts` (150 Ko, 3 083 lignes) et `src/Classes/Context/EnemyMemory.ts` (54 Ko) en modules de
   **50 Ko au plus**, une responsabilité par fichier (exemples : types de la carte, options d'un tireur et corps, collatéral, capacité par
   distance `reachOf`, construction de la carte ; mémoire, attribution des coups, observation). Noms exportés inchangés, importeurs à jour.
2. Aucun cycle d'imports à l'exécution (le vérifier par un graphe) ; aucun changement de comportement (banc à 0 tour changé sur `64ad7bd`,
   `fc4719c`, `bc1df04` ; tests d'équivalence de la carte inchangés) ; coût par `bench:ops` ; temps de transpilation par fichier avant et
   après (outil : /tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/load-error/tools/transpile-site.mjs).
3. `// @version:5.8` puis `// file version: 1` pour chaque nouveau fichier ; `file version` incrémentée ailleurs.
4. Documents : chemins dans `docs/strategies.md` et `docs/observation-et-faisceau.md`, `README.md`, une ligne dans `ChangeLog.md`.

## Hors périmètre

- Les fichiers du livre (fiche 134, couloir FSC, en parallèle) et le repli gelé.

## Critères de fin

- Aucun fichier de la carte ou de la mémoire au-dessus de 50 Ko ; aucun cycle ; 0 tour changé au banc ; `npm run typecheck` et `npm test`.
