---
id: "138"
titre: "Le progrès compte aussi sur une étape qui tire : à score égal, Kassbi ne recule plus après ses tirs sans raison"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: S
depend_de: [137]
parallele_avec_precedente: non
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 138 · Le progrès compte aussi sur une étape qui tire : à score égal, Kassbi ne recule plus après ses tirs sans raison

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente (137) | Non : même couloir, une fiche à la fois. La fiche 139 (même couloir) part en parallèle : fichiers distincts. |
| Dépend de | 137 |
| Couloir | FSC — livre et faisceau |
| Priorité | P1 (J8, question 23) |
| Taille | S |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite par l'orchestrateur le 1er décembre 2026 sur le brief du `stratege`
(analyse de J7, faille F1), à la demande de l'éleveur (question 23), sans relecture contre le code par un tiers : relire chaque emplacement cité.

## Ce qui est établi

- **Mesuré (J7, `b473dad`), nul 55176457 contre Evoleektion (soigneur, talent 167)** : de T24 à T64, 41 tours identiques : avance de 3 cases,
  3 étincelles (ou protéine et 2 étincelles), retour de 3 cases sur la case 378, à danger 0. Ligne relue par l'orchestrateur :
  `[Book] chosen: [432>378 spark+spark+spark dmg 63.6 heal 0.0 danger 0 s 63.6]`. Duel : `duel +2 (accept 1.5, risk x0)`. Kassbi inflige
  93,7 par tour en moyenne, Evoleektion se soigne de 82 par tour ; il finit à 98 PV (103 PV dès T18). Evoleektion ne frappe plus Kassbi après
  T15.
- **Mesuré par le stratège** : 70 tours d'aller-retour en J7 (41 en profondeur 1), dont 63 sans coup ennemi ensuite ; 55176524 en compte 2.
- **Déduit par le stratège** : depuis 378, aucune case de tir au double_gun ou au laser n'est atteignable avec 6 PM ; depuis 432, la case 538
  (à 4 cases d'Evoleektion) l'est.
- **Code** (relu par l'orchestrateur) :
  - `src/Classes/Plannification/BookObjective.ts`, `objectiveOf`, score : `(o.damage > 0 ? 0 : w.progress * o.progress)`. Une étape qui
    inflige des dégâts ne vaut rien pour sa case finale.
  - `src/Classes/Plannification/BeamRank.ts`, `betterStep` : `b.score - a.score || a.danger - b.danger || …`. À score égal, la case la
    moins dangereuse l'emporte.
  - En duel, le poids du danger tombe à 0 (`BookStandoff.riskScale`, `PASSIVE_RISK_STEP` 0,5 par tour de duel), mais le départage par le
    danger reste : il décide seul de la case finale.
  - `progressOf` (`BeamWalk.ts`, fiche 137) : pas gagnés de la case de l'état à la case finale, vers chaque zone (tir, soutien), pesés par la
    valeur de chaque zone. Ici, finir en 432 plutôt qu'en 378 gagne 3 pas vers la zone de tir : +3,75 au poids `PROGRESS.normal` (déduit).
- La profondeur 1 de ce combat (48 tours sur 64) a sa propre cause, traitée par la fiche 139 : avec un tour simulé de plus, le faisceau
  verrait peut-être le double_gun depuis 432. Cette fiche ne doit pas compter sur elle.

## Travail demandé

1. **Mesurer d'abord** sur J6, J6.1 et J7 (`fc4719c`, `64ad7bd`, `b473dad`) : les tours où l'étape retenue tire et finit sur une case de
   moindre progrès qu'une autre étape de score égal (ou à ε près), pour Kassbi, Poireautecteur et les bulbes ; ce qui a suivi (coup ennemi à la
   phase suivante ou non). Retrouver dans l'historique (`git log -S "o.damage > 0 ? 0"`, `ChangeLog.md`) pourquoi le progrès est nul sur une
   étape qui tire, et dire si cette raison tient encore depuis la fiche 137.
2. **Le progrès compte aussi sur une étape qui tire**, par le même terme du score (`w.progress × o.progress`), pour tout profil : une seule
   règle, aucun seuil. Comparer au banc deux lectures et garder la meilleure, chiffres à l'appui : (a) le progrès entier sur toute étape ;
   (b) le progrès de la seule case finale vers les zones de tir et de soutien (si (a) double un crédit déjà payé par les dégâts, le montrer).
   Le départage par le danger de `betterStep` reste le dernier recours, après le score.
3. **Pas de régression de la faille N1** (fiche 217) : les cases finales changées ne doivent pas finir dans le danger d'un ennemi plus souvent
   qu'avant ; le mesurer au banc (danger de la case finale avant et après, sur les tours changés).
4. Tests (`tests/combat-book-beam.test.mjs` ou un monde de combat) :
   - monde « soigneur immobile hors de vue, duel à risque ×0, seule l'étincelle à portée » : la case finale est la case de tir (ou plus près
     de la zone de tir), pas la case de repli ; échoue aujourd'hui ;
   - 55176457 T25 si l'état est rejouable par le banc (sinon le dire) ;
   - garde : Kassbi hors duel, la case de repli évite un vrai danger : décision inchangée.
5. Banc de rejeu sur `b473dad`, `64ad7bd`, `fc4719c` ; coût par `bench:ops` (attendu : nul).

## Commits attendus

- `fix(livre): le progrès compte aussi sur une étape qui tire`

Documents : `docs/strategies.md` (terme `progress`, tours passifs, duel), `docs/observation-et-faisceau.md` si le journal change, une ligne
dans `ChangeLog.md`.

## Hors périmètre

- Le coût du niveau 1 et la profondeur 1 (fiche 139) ; la zone « soin reçu » de Kassbi (fiche 314, qui suppose celle-ci).
- Toute règle « en duel, rester sur la case de tir » : seuil à côté du score.

## Critères de fin

- Chiffres de l'étape 1 avec étiquette ; la lecture retenue (a ou b) et pourquoi ; tests de l'étape 4, celui qui doit échouer sans le
  changement échouant ; banc et coût ; `npm run typecheck` et `npm test` passent.
- Indicateurs à suivre en combat : aller-retours non punis (J7 : 63 sur 70), avances à découvert pour peu de dégâts (J7 : 9 sur 255 tours).
