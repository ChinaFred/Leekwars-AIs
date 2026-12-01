---
id: "314"
titre: "Kassbi blessé marche aussi vers la portée de son soigneur : une zone « soin reçu » dans sa marche"
couloir: EQP
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [136, 137, 138]
parallele_avec_precedente: non
autres_couloirs: [FSC]
decision_eleveur: prise
etat: a-faire
---
# 314 · Kassbi blessé marche aussi vers la portée de son soigneur : une zone « soin reçu » dans sa marche

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente (313) | Non : elle part de la branche de la fiche 138, dont elle a besoin. |
| Dépend de | 136, 137, 138 |
| Couloir | EQP — équipe, bulbes et déroulé du tour (fichiers de la marche : FSC) |
| Priorité | P1 (J8, question 23) |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite par l'orchestrateur le 1er décembre 2026 sur le brief du `stratege`
(analyse de J7, faille F2), à la demande de l'éleveur (question 23), sans relecture contre le code par un tiers : relire chaque emplacement cité.

## Ce qui est établi

- **Mesuré ou déduit par le stratège (J7, `b473dad`, 4 combats d'éleveur)** : Kassbi blessé (50 PV manquants ou plus, érosion comprise) finit
  hors de la portée exacte du soin de Poireautecteur 18 fois sur 33 (J6.1 : 13 sur 25) ; à plus de 10 cases 12 fois (12). Petit échantillon :
  4 combats, quota du jour de l'éleveur atteint.
- **Exemple (mesuré)** : 55176513 T11 à T16, Kassbi a 56 à 334 PV manquants, à 11 à 20 cases de Poireautecteur ; aucune ligne `[Book] beam` de
  Kassbi ne porte ` ally heal`. Poireautecteur est à 0 PT 13 tours sur 16 et oscille entre 526, 491 et 474. Au T13, chez lui :
  `[Team] objective #1: heal:bandage #0 value 102.0`, puis `[Book] chosen: [491>491 - dmg 0.0 heal 0.0 danger 0 s 2.5]` ; au tour précédent
  `walk zones: fire 83.1 at 10, heal:bandage>#0 16.0 at 17`.
- **Mesuré par l'agent de la fiche 136** : Poireautecteur soigne Kassbi blessé à sa portée exacte 111 fois sur 118 (0,94, `ALLY_HEAL_CHANCE`),
  0 sur 102 hors de cette portée ; soin moyen observé 47,8 PV par lancer (modèle : 51). J7 : 13 sur 17 (0,76), l'écart venant surtout de
  55176524 T13 à T15, où Poireautecteur en danger mortel se soigne lui-même (stratège).
- **Code** (relu par l'orchestrateur) :
  - `src/Classes/Plannification/BeamAllyHeal.ts`, `allyHealAfter` : le soin d'un allié soigneur n'est crédité que si ma case finale est dans
    sa portée depuis sa zone du tour réel (`healer.reach(cell)`). Hors de cette zone, 0, sans gradient.
  - `src/Classes/Plannification/BeamWalk.ts`, `walkOf` : zones de la marche = zone de tir, une zone de soutien par allié que **mes** aides
    atteignent (`allyZones`, `env.needy`), ou la zone de l'ordre au tour joué. Aucune zone pour un soin que je **reçois**.
  - Le progrès ne comptait pas sur une étape qui tire ; la fiche 138 le corrige. Sans elle, cette zone ne jouerait que les tours sans tir.

## Travail demandé

1. **Mesurer d'abord** sur les combats d'éleveur de J5.2 à J7 : tours de Kassbi blessé hors de portée du soigneur ; pas qui le séparent de la
   zone d'où le soin l'atteint ; ce que vaudrait cette zone ; ce que Poireautecteur faisait au même moment (marche vers lui, immobile, en danger).
2. **Zone « soin reçu »** dans la marche (`walkOf`) d'une entité qui a des alliés soigneurs (`env.allyHealers`, fiche 136) : les cases où le soin
   prêt d'un allié soigneur m'atteint (`reach`, même règle que `allyHealAfter`), de valeur `ALLY_HEAL_CHANCE` × min(PV manquants au tour réel,
   soin) × le poids de mon soin personnel (`selfHeal`), exacte pour tout item de soin de l'allié. Une zone par allié soigneur, pesée avec les
   autres par `progressOf` (fiche 137). Sans PV manquants : pas de zone. Une seule règle pour tout profil ; aucun seuil de PV ni de distance.
3. **Les deux marches** : dire, chiffres à l'appui, si Kassbi et Poireautecteur se rapprochent l'un de l'autre au rejeu (les deux marches
   visent-elles la même rencontre, ou l'un attend-il l'autre ?). Ne pas changer les poids de Poireautecteur dans cette fiche ; s'il le faut, le
   proposer en question.
4. **Coût** : la zone réutilise la lecture du soigneur de la fiche 136 (une fois par recherche) et un parcours en largeur mémoïsé comme les
   autres zones ; mesurer par `bench:ops`.
5. Tests (`tests/` : un monde de combat) :
   - Kassbi blessé à 14 cases de son soigneur, deux cases de tir équivalentes : il finit sur la plus proche de la portée du soin ; échoue sans
     le changement ;
   - garde : Kassbi indemne, ou Kassbi seul : décision inchangée.
6. Banc de rejeu (Kassbi seul : 0 tour changé attendu) et rejeu instrumenté des combats d'éleveur avec les messages de Poireautecteur
   injectés, comme les fiches 136 et 137 ; indicateur N2 avant et après.

## Commits attendus

- `feat(equipe): Kassbi blessé marche aussi vers la portée de son soigneur`

Documents : `docs/strategies.md` (marche, équipe), `docs/observation-et-faisceau.md` (zone dans `[Book] walk zones`), une ligne dans `ChangeLog.md`.

## Hors périmètre

- Le progrès sur une étape qui tire (fiche 138) ; le coût du niveau 1 (fiche 139).
- Le soin de l'allié dans le score de l'étape avant le tri des étapes gardées (question 2 de l'agent 136, en attente).
- Toute règle « blessé sous x PV, rejoindre le soigneur » : seuil à côté du score.

## Critères de fin

- Chiffres des étapes 1 et 3 avec étiquette ; tests de l'étape 5 ; banc, rejeu d'éleveur et coût ; `npm run typecheck` et `npm test` passent.
- Indicateurs à suivre en combat : fins de tour de Kassbi blessé hors de portée du soin (J7 : 18 sur 33), soins de Poireautecteur sur Kassbi
  par combat (J7 : 166 PV), part des PT de Poireautecteur employés (32,8 %).
