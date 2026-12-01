---
id: "137"
titre: "Le progrès en marche est pesé par zone : chaque pas compte vers ce que chaque zone rapporte"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [126, 312, 135]
parallele_avec_precedente: non
autres_couloirs: [EQP]
decision_eleveur: prise
etat: a-faire
---
# 137 · Le progrès en marche est pesé par zone : chaque pas compte vers ce que chaque zone rapporte

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente (135) | Non : même couloir, une fiche à la fois. |
| Dépend de | 126, 312, 135 |
| Couloir | FSC — livre et faisceau |
| Priorité | P1 (J7) |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite par l'orchestrateur le 1er décembre 2026 (suite des fiches 126 et 312,
questions 1 de leurs agents), à la demande de l'éleveur (question 21).

## Ce qui est établi

- `walkOf`, `progressOf` (`BeamWalk.ts`) : le progrès d'un tour sans tir est le nombre de pas vers la zone **la plus proche** (zone de tir ou de
  soutien), au même poids `PROGRESS.normal` (1,25), sans regarder ce que chaque zone rapporte ; `firingCells` ne lit que la géométrie.
- Mesuré : 55121533 (J3), la zone de tir reste plus proche que la portée de bandage et Poireautecteur s'éloigne de Kassbi blessé (agent 126) ;
  J5.2, 55154142 T6 à T10 : un ennemi hors d'atteinte mais sans bouclier fait valoir le tir (112,9) plus que le bandage de Kassbi (102), et
  Poireautecteur ne va pas vers Kassbi (6 des 44 tours où Kassbi est blessé et Poireautecteur loin, agent 312). Variante de l'agent 126 : un
  champ de marche par zone, le progrès = somme des pas gagnés vers chaque zone, pesée par le poids de l'action qu'elle ouvre.

## Travail demandé

1. **Mesurer d'abord** sur J5.1 à J6.1 : tours sans tir où la zone la plus proche n'est pas celle qui vaut le plus (pour Kassbi, Poireautecteur
   et les bulbes), et ce que chaque zone aurait rapporté.
2. **Progrès pesé par zone** : un champ de marche par zone (tir, soutien d'un allié, objectif du bulbe ou du suiveur), le progrès = somme des pas
   gagnés vers chaque zone × la valeur de l'action qu'elle ouvre (attaque, soin d'allié, boost : termes du score, exacts pour tout item), au
   poids du progrès. Une seule règle pour tous ; aucun seuil.
3. **Coût** : un parcours en largeur par zone, mémoïsé comme `walkOf` ; mesurer par `bench:ops` (les coupures sont déjà hautes en J6.1).
4. Tests : 55154142 T6 (Poireautecteur va vers Kassbi blessé) ; 55121533 T5 (idem) ; Kassbi seul : la marche vers la zone de tir est inchangée
   quand elle est seule (garde).
5. Banc de rejeu et rejeu instrumenté des combats d'éleveur.

## Commits attendus

- `feat(livre): le progrès en marche est pesé par la valeur de chaque zone`

Documents : `docs/strategies.md` (progrès), `docs/observation-et-faisceau.md`, une ligne dans `ChangeLog.md`.

## Critères de fin

- Chiffres de l'étape 1 ; tests ; banc et coût ; `npm run typecheck` et `npm test`.
