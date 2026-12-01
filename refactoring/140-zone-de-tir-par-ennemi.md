---
id: "140"
titre: "Une zone de tir par ennemi visé, pesée par le meilleur tir sur lui : reculer loin de la vraie cible coûte des pas"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [137, 138, 139, 314]
parallele_avec_precedente: non
autres_couloirs: [EQP]
decision_eleveur: prise
etat: a-faire
---
# 140 · Une zone de tir par ennemi visé, pesée par le meilleur tir sur lui : reculer loin de la vraie cible coûte des pas

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente (139) | Non : même couloir, une fiche à la fois. |
| Dépend de | 137, 138, 139, 314 |
| Couloir | FSC — livre et faisceau |
| Priorité | P1 (J8, question 24) |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite par l'orchestrateur le 1er décembre 2026 sur la question 1 de l'agent de la
fiche 138, à la demande de l'éleveur (question 24 : « OK vas-y »), sans relecture contre le code par un tiers : relire chaque emplacement cité.

## Ce qui est établi

- **Mesuré par l'agent de la fiche 138** : le nul 55176457 (J7, Evoleektion, soigneur ; 41 allers-retours de T24 à T64, retour sur 378 après
  3 étincelles depuis 432) n'est pas corrigé par la 138. Le progrès vaut 0 à 378 comme à 432 : `walkOf` (`BeamWalk.ts`) construit **une seule**
  zone de tir pour tous les ennemis visés (`firingCells(env, grid, targets)`), et le bulbe #5 d'Evoleektion (case 539, 9 PV) est à 9 cases de
  378, à portée d'étincelle (10) : 378 est « dans la zone ».
- **Mesuré par l'agent de la fiche 139** : les bulbes #5 (9 PV) et #6 (3 PV) restent visés de T19 à T64 sans mourir.
- **Code** : `zoneValues` donne à la zone de tir la valeur du meilleur tir du tour réel sur un ennemi visé vivant (`bestShotOn`, net de ses
  boucliers, plafonné à ses PV, prime de mise à mort comprise) ; `progressOf` fait la moyenne des pas gagnés vers chaque zone, pesée par leur
  valeur (fiche 137) ; la 138 compte, sur une étape qui tire, les pas de la case de tir à la case finale (`shotProgress`) ; la 314 ajoute la
  zone « soin reçu ». Les zones de soutien sont déjà une par allié.
- **Mesuré par l'agent de la fiche 314** : sa zone ne départage jamais deux cases de tir ; avec une zone de tir unique, un repli qui reste
  « dans la zone » grâce à un ennemi secondaire ne paie rien.

## Travail demandé

1. **Mesurer d'abord** sur J6, J6.1 et J7 : les tours où la zone de tir unique contient la case finale grâce à un ennemi autre que celui qui
   porte la plus grande valeur, et ce que vaudrait le progrès avec une zone par ennemi (pour Kassbi, Poireautecteur et les bulbes).
2. **Une zone de tir par ennemi visé vivant** : ses cases sont celles d'où un item du livre le touche (même règle que `firingCells`, appliquée
   à sa seule case), sa valeur le meilleur tir sur lui (`bestShotOn`, plafonné à ses PV, prime de mise à mort comprise). Les zones sont pesées
   avec les zones de soutien et de soin reçu par `progressOf`, sans autre changement de règle. Avec un seul ennemi visé, la marche est
   identique à aujourd'hui. Aucun seuil ; une seule règle pour tous les profils (bulbes compris, `BulbTurn.ts`).
3. **Coût** : un parcours en largeur par ennemi visé, mémoïsé par sa case comme le champ de tir actuel (`memo.fire`) ; mesurer par
   `bench:ops`, surtout sur les combats à invocations nombreuses (55176457, 55167564). Si le coût dépasse 5 % du tour, proposer une réduction
   exacte (par exemple, réunir les ennemis dont les zones sont identiques).
4. **Ne pas régresser** : faille N1 (cases finales dans le danger d'un ennemi sur les tours changés) et cas de la fiche 131 (55154104, mise à
   mort du T12).
5. Tests :
   - 55176457 T25 (état rejoué à la profondeur du journal, comme l'a fait l'agent de la 138) : Kassbi ne finit plus sur 378 après ses tirs, ou
     le dire chiffres à l'appui si le score garde 378 ; échoue aujourd'hui ;
   - un monde à deux ennemis (une cible forte loin, une invocation faible près de la case de repli) : le repli après le tir paie les pas perdus
     vers la cible forte ; échoue aujourd'hui ;
   - garde : un seul ennemi visé, décision et unités de travail inchangées.
6. Banc de rejeu sur `b473dad`, `64ad7bd`, `fc4719c` ; rejeu instrumenté des combats d'éleveur avec messages injectés (fiches 136, 137).

## Commits attendus

- `feat(livre): une zone de tir par ennemi visé, pesée par le meilleur tir sur lui`

Documents : `docs/strategies.md` (terme `progress`, marche pesée par zone), `docs/observation-et-faisceau.md` (ligne `[Book] walk zones`),
une ligne dans `ChangeLog.md`.

## Hors périmètre

- Le choix des cibles (`bookTargets`), le repli choisi par le score (`bestRetreat`) : questions en attente.
- Toute règle « ignorer une invocation à moins de x PV » : seuil à côté du score.

## Critères de fin

- Chiffres de l'étape 1 avec étiquette ; tests de l'étape 5 ; banc, rejeu d'éleveur et coût ; `npm run typecheck` et `npm test` passent.
- Indicateurs à suivre en combat : allers-retours non punis (J7 : 63 sur 70), avances à découvert pour peu de dégâts (J7 : 9 sur 255 tours),
  fins de tour de Kassbi blessé hors de portée du soin (J7 : 18 sur 33).
