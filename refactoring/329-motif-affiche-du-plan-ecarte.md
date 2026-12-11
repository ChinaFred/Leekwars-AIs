---
id: "329"
titre: "Journal : le motif affiché du plan écarté est celui qui a décidé (total d'enchaînement), sa létalité en complément"
couloir: FSC
priorite: P2
moteur: sonnet
reflexion: medium
taille: S
depend_de: []
parallele_avec_precedente: oui
autres_couloirs: [EQP]
decision_eleveur: prise
etat: a-faire
---
# 329 · Journal : le motif affiché du plan écarté est celui qui a décidé (total d'enchaînement), sa létalité en complément

| | |
|---|---|
| Moteur | **Sonnet** |
| Niveau de réflexion | **moyen (`medium`)** |
| Parallèle avec la fiche précédente | Oui : journal seul, couloir à part de la 328. |
| Dépend de | rien |
| Couloir | FSC — journal du livre |
| Priorité | P2 (ticket #101, traitement validé par l'éleveur le 11 décembre) |
| Taille | S |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Journal seulement : **aucun changement de comportement**, aucune valeur ni seuil. Pas de
déploiement par l'agent.

## Ce qui est établi (11 décembre, orchestrateur)

- Ticket #101 (HQ) : 55699325 T12, la ligne `[Book] unchosen with more damage: [479>498 sword … s -1233.9 lethal 0.94] reason: lethal, death
  chance 0.94 (danger 707.6 >= limit 37.5)` a fait croire que la létalité exclut un plan. Faux : le coût de mort est dans le score ; ce plan
  était au faisceau (`[Book] beam -1292.2: [479>498 sword …]`) et a perdu au total d'enchaînement (−1292,2 contre −1281,2 pour le retenu).
- `unchosen()` (`src/Classes/Plannification/BookJournal.ts`, vers la ligne 206) : quand l'écarté est mortel (`alt.lethal`), le motif est
  « lethal … » (plus « groupe hors des `REFINE_KEEP` », « recul désactivé » ou « aucune case moins dangereuse ») et **jamais** le total
  d'enchaînement (`opened.score` contre `node.score`) ni « non gardé au faisceau » ; ces derniers ne s'affichent que pour un écarté non mortel.
- Mesure (sweep des combats copiés) : 293 lignes « reason: lethal » en version 43 (125 combats), 36 en version 47 (21 combats) ; dans 11 et 3
  d'entre elles l'écarté a même un meilleur score d'étape que le retenu.

## Travail demandé

1. **Motif** : le comparatif qui a décidé vient toujours en tête — total d'enchaînement du nœud que l'écarté ouvre contre le total retenu, ou
   « not kept in the beam (step score …; chosen: …) » — puis, si l'écarté est mortel, sa chance de mort, son danger, sa limite et la raison
   du repli manquant, comme aujourd'hui. Garder le motif `collateral` en tête (fiche 323) et « the chosen turn wins the fight ».
2. **Coût** : la ligne reste bâtie seulement quand le journal est actif (ne rien calculer de plus hors journal).
3. **Lecteurs** : chercher qui lit ce texte (`scripts/fights/`, HQ via les logs, tests) ; adapter les expressions régulières de ce dépôt, et
   noter dans la fiche tout lecteur extérieur (Kass'leek HQ) à prévenir.
4. **Test** qui échoue sans le changement : écarté mortel au faisceau, la ligne contient son total et celui du retenu.
5. **Docs** : `docs/observation-et-faisceau.md` (section du journal du livre) ; une ligne de ChangeLog (condenser, ne pas relever un budget).

## Commits attendus

- `fix(journal): motif du plan écarté, total d'enchaînement d'abord` avec `Version:`, `Stratégie: aucun changement de comportement` et `Tests:`.

## Hors périmètre

- Le score, la courbe de mort, `LETHAL_PENALTY`, la perte attendue ; le repli gelé.

## Critères de fin

- Ligne vérifiée sur un rejeu de 55699325 T12 si le banc le permet (sinon le test unitaire) ; `npm run typecheck` et `npm test` passent ;
  documents au budget.
