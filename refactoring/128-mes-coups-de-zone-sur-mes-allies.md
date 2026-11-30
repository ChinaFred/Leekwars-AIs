---
id: "128"
titre: "Mes coups de zone comptent les dégâts qu'ils font à mes alliés"
couloir: FSC
priorite: P1
moteur: opus
reflexion: high
taille: M
depend_de: [125, 213]
parallele_avec_precedente: non
autres_couloirs: [ENN, EQP]
decision_eleveur: prise
etat: a-faire
---
# 128 · Mes coups de zone comptent les dégâts qu'ils font à mes alliés

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (127) | Non : même couloir, une fiche à la fois. |
| Dépend de | 125, 213 |
| Couloir | FSC — livre et faisceau |
| Priorité | P1 |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite par l'orchestrateur le 30 novembre 2026, à la demande de l'éleveur,
sans relecture contre le code par un tiers : relire chaque emplacement cité.

## Mission

**Demande de l'éleveur (30 novembre 2026)** : un bulbe doit rester à plus d'une case des poireaux et bulbes amis, « éclair
actuellement ». Kassbi porte `flash` (éclair : zone de rayon 1, `area` 3, dégâts cibles 31, alliés compris) : un éclair tiré sur un
ennemi voisin de mon bulbe ou de Poireautecteur les touche aussi. La fiche 125 a laissé ce cas de côté (« les dégâts de zone sur mes
alliés lors d'un tir direct ne sont pas comptés »). Règle d'équipement : exact pour tout item de zone, sans constante de distance.

## Ce qui est établi

- **Table des items** : `flash` `area` 3, portée 1 à 10, vue requise, dégâts cibles 31 ; `laser` `area` 2 (ligne : son cas est déjà
  traité, le plan est écarté si les alliés touchés coûtent plus que les ennemis ne rapportent, `laserAllies`).
- **Ce qui existe** : depuis la fiche 125, un item n'est lu que sur les cibles de ses effets (`reachesTarget`, `multipliedTargets`,
  `countsEntity`), et les effets sur moi me coûtent mes PV (`BookItem.onMe`, `TurnOutcome.self`, `sureLoss`) ; le camp de chaque
  entité (fiche 213, `sideOf`).

## Travail demandé

1. **Mesurer d'abord**, hors dépôt, sur l'archive : tirs de Kassbi (et de mes bulbes) dont la zone a touché un allié ; PV perdus par
   cet allié ; le ou les tours où le livre a choisi un tel tir.
2. **Collatéral sur mes alliés, dans le livre.** Pour chaque tir de zone d'un enchaînement, les dégâts sur les entités amies vivantes
   de la zone (alliés poireaux, mes bulbes, ceux d'un allié ; exact par la zone, les cibles des effets et le camp, critique et
   boucliers comme pour la cible) sont une perte sûre au prix d'un PV d'allié du profil pour un poireau, et à la valeur du bulbe pour
   un bulbe. Une seule règle pour tout item de zone, qui remplace le traitement à part du laser si c'est la même chose (le dire).
3. **Ce qui ne change pas** : un tir sans allié dans sa zone ; Kassbi seul sans bulbe.
4. **Coût** : la zone d'un tir est déjà lue pour les cibles (fiche 125) ; mesurer par `bench:ops` et le dire.
5. Tests (`tests/book-own-shots.test.mjs` ou `tests/book-item-exactness.test.mjs`) :
   - éclair sur un ennemi voisin de mon bulbe : la valeur du tir retire les dégâts du bulbe ; échoue aujourd'hui ;
   - éclair sur un ennemi sans allié voisin : valeur inchangée (garde) ;
   - laser : comportement de `laserAllies` inchangé ou expliqué.
6. Banc de rejeu sur `ad5441b`, `8423fa7` et `f877e74`.

## Commits attendus

- `fix(livre): mes coups de zone comptent les dégâts sur mes alliés`

Documents : `docs/strategies.md` (règle des tirs), `docs/observation-et-faisceau.md` si le journal change, une ligne dans `ChangeLog.md`.

## Hors périmètre

- Les coups de zone ennemis sur mes alliés voisins (fiche 215).
- L'objectif des bulbes (fiche 308).

## Critères de fin

- Les chiffres de l'étape 1, avec leur étiquette (mesuré, déduit, supposé).
- Les tests de l'étape 5, le premier échouant sans le changement.
- Les chiffres du banc et du coût.
- `npm run typecheck` et `npm test` passent.
- Indicateur à suivre en combat : PV que mes tirs font perdre à mes alliés.
