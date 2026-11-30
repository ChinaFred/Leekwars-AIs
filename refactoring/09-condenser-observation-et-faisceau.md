---
id: "09"
titre: "Condenser `docs/observation-et-faisceau.md` pour redonner de la marge à son budget"
couloir: PREP
priorite: P1
moteur: sonnet
reflexion: high
taille: S
depend_de: [06]
parallele_avec_precedente: non
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 09 · Condenser `docs/observation-et-faisceau.md` pour redonner de la marge à son budget

| | |
|---|---|
| Moteur | **Sonnet** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (08) | Non : à lancer quand aucune autre fiche en cours ne modifie ce document. |
| Dépend de | 06 |
| Couloir | PREP — préparation |
| Priorité | P1 |
| Taille | S |
| Agents | `developpeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`.

## Mission

`docs/observation-et-faisceau.md` est à 400 lignes pour un budget de 400 (`scripts/check-doc-budget.mjs`), et presque chaque fiche
doit y décrire son changement. **Décision de l'éleveur (30 novembre 2026) :** garder le budget et faire une passe de condensation
unique, qui ramène le document vers 340 lignes sans rien perdre de ce qui est vrai aujourd'hui.

## Travail demandé

1. Lire le document en entier, puis le code qu'il décrit quand une phrase paraît périmée (`src/Brain/TurnObservation.ts`,
   `src/Classes/Plannification/BookPlanner.ts`, `BookBeam.ts`, `TacticalExecution.ts`, `src/Team/BulbTurn.ts`, `src/Toolbox/Debug.ts`).
2. Retirer : l'historique (« avant : », « (avant … ) », récits de combat, mesures datées qui ne sont pas des règles), les doublons
   avec `docs/strategies.md` (y renvoyer par le titre de section), et les détails de mise en œuvre qui se lisent dans le code.
3. Garder : chaque ligne de journal décrite avec son format exact (les agents et `LWGarden/src/FightSummary.py` s'en servent),
   l'ordre des phases du tour, les règles de budget, et la section « Lire un tour dans un journal ».
4. Corriger en passant toute phrase que le code contredit, en le disant dans le message de commit.
5. Garder les titres de section (`## 1.` à `## 4.` et leurs `###`) : d'autres fiches s'y réfèrent.
6. Viser 340 lignes ou moins, aucune ligne de plus de 400 caractères. Ne pas toucher au budget dans `scripts/check-doc-budget.mjs`.

## Commits attendus

- `docs(faisceau): condense le document d'observation et de faisceau` (aucun changement de comportement)

## Hors périmètre

- Modifier `docs/strategies.md`, `docs/repli-gele.md` ou du code.

## Critères de fin

- `npm run docs:check` passe ; le document fait 340 lignes ou moins.
- Chaque format de ligne de journal présent avant est encore décrit après (le vérifier par une liste avant et après, rendue dans
  la réponse).
- `npm run typecheck` et `npm test` passent.
