---
id: "154"
titre: "Un groupe sans candidat ne fait plus planter la recherche du livre"
couloir: FSC
priorite: P0
moteur: opus
reflexion: high
taille: S
depend_de: [139, 147]
parallele_avec_precedente: oui
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 154 · Un groupe sans candidat ne fait plus planter la recherche du livre

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (150) | Oui : la 150 travaille en même temps dans `BeamExpand.ts` ; garder ici le plus petit changement possible. |
| Dépend de | 139, 147 |
| Couloir | FSC — livre et faisceau |
| Priorité | P0 (question 35 : « Oui vas-y ») |
| Taille | S |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite par l'orchestrateur le 3 décembre 2026 sur le bilan du plan (question 35),
sans relecture contre le code par un tiers : relire chaque emplacement cité. Aucun changement de décision hors des tours qui plantaient.

## Ce qui est établi

- **Journaux (vérifié par l'orchestrateur)** : `planWithBook` lève `TypeError: Cannot read property 'built' of null` (pile : `refineGroups`,
  `BeamRefine.js:227`) ou `Cannot read property 'direct' of null` (pile : `leadersOf`, `BeamRefine.js:189`, appelé par `expandTurn`) ; le
  tour passe alors au repli gelé. Combats : 55283235, 55283311, 55317914, 55317939 (`de569fe`), 55319922 (`307c08c`), 55324880
  (`d4edf84`) ; 13 tours en tout selon le bilan du plan (mesuré), aucun en J7 ni en J8.
- **Code (relu par l'orchestrateur)** : `BeamExpand.ts`, `expandTurn` : `readOf` crée le groupe d'un tir à sa première lecture
  (`newGroup`, `best: null`) ; `noteBuilt` et `noteDirect` posent `group.best`. `BeamRefine.ts` déréférence `group.best!` dans `leadersOf`
  (ligne 190), `refineGroups` (lignes 236, 250, 253).
- **Déduit, non reproduit** : un groupe peut naître d'une lecture sans qu'aucun candidat n'y soit noté (lecture de `alternativesOf` pour
  un tir qui me blesse ou touche un ami, `wounds`, depuis la fiche 139 ou 141), et reste sans meilleur.

## Travail demandé

1. **Reproduire** : rejouer au banc (`npm run bench`, cache `scratchpad`) les tours fautifs des combats ci-dessus ; dire lesquels
   plantent avec le build actuel, et la cause exacte (quel chemin crée le groupe sans candidat).
2. **Corriger à la racine**, par le plus petit changement : un groupe ne naît qu'avec son premier candidat noté, ou bien la recherche
   ignore un groupe sans meilleur. Garder celle des deux qui ne change aucune décision ailleurs. Relire les autres `best!` et `stay!`.
3. **Ne pas régresser** : banc de rejeu sur `d4edf84` et `de569fe` : 0 tour changé hors des tours qui plantaient (listés, avec la
   décision du livre qui remplace celle du repli) ; coût par `bench:ops` (attendu : nul).
4. Tests : l'état reproduit d'un tour fautif donne un plan du livre sans exception (échoue aujourd'hui) ; garde : un tour ordinaire inchangé.

## Commits attendus

- `fix(livre): un groupe sans candidat ne fait plus planter la recherche`

Documents : une ligne dans `ChangeLog.md` ; `docs/strategies.md` seulement si une règle change.

## Hors périmètre

- Tout changement de notation ; tout fichier du repli gelé.

## Critères de fin

- Cause reproduite (ou dite non reproductible, avec ce qui a été essayé) ; test ; banc et coût ; `npm run typecheck` et `npm test` passent.
- Indicateur en combat : lignes `Cannot read property` dans les journaux (J9 à J9.2 : 13) ; tours joués par le repli gelé.
