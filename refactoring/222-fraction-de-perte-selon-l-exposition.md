---
id: "222"
titre: "Fraction de perte selon l'exposition : une case très exposée n'est plus payée au taux d'un ennemi qui s'est retenu"
couloir: ENN
priorite: P1
moteur: opus
reflexion: xhigh
taille: L
depend_de: [116, 220, 221]
parallele_avec_precedente: oui
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 222 · Fraction de perte selon l'exposition : une case très exposée n'est plus payée au taux d'un ennemi qui s'est retenu

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Oui : touche `EnemyProfile.ts`, `EnemyMemory.ts`, `rateOfEntry` et `lossRateOf` de `BookPlanner.ts`, la ligne `[EnemyMemory] losses` de `TurnObservation.ts` ; la 166 (en même temps) touche `mpZoneFor` de `TurnObservation.ts`, `ThreatMap.ts` et l'appel de `mpZone` de `BookPlanner.ts` ; la 322 touche `BookTargetCap.ts`. |
| Dépend de | 116 (perte apprise par ennemi), 220 (mesure), 221 (modèle en rapport de PV, version 17) |
| Couloir | ENN — modèle de l'ennemi et carte de danger |
| Priorité | P1 (analyse des combats de la version 20, 5 décembre ; décision de l'éleveur : « les trois en parallèle ») |
| Taille | L |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`, `refactoring/221-modele-de-la-perte-attendue.md` et `refactoring/220-perte-attendue-remesuree.md`.
Fiche écrite par l'orchestrateur le 5 décembre 2026, chiffres relevés par le stratège et l'orchestrateur sur les 20 combats de la version 20 (code
de la version 17). Une variante n'est **gardée que si la validation croisée par version la confirme**. Pas de déploiement sans l'accord de l'éleveur.

## Ce qui est établi

- **Code** (lu) : `lossFraction` (`EnemyProfile.ts`) rend un taux unique par ennemi, (PV pris + `LOSS_PRIOR_WEIGHT` 1 000 × a priori) /
  (exposition annoncée + 1 000), quelle que soit l'exposition de la case jugée ; `observeLosses` (`EnemyMemory.ts`) mêle toutes les phases ;
  `rateOfEntry` (`BookPlanner.ts`) applique ce taux à chaque part `part.damage` de la case.
- **Mesuré, version 20** (20 combats, toutes nos entités, perte prévue sur la case finale du tour t contre perte apprise au début du tour t+1 ;
  script du stratège `scratchpad/v20/scripts/calib2.py`, de l'orchestrateur `scratchpad/v20m/criteres.py`) :

  | Exposition | Phases | Prévu | Subi | Subi / prévu |
  |---|---|---|---|---|
  | < 200 | 67 | 3 242 | 1 994 | 0,61 |
  | < 200, fraction effective < 0,3 | 20 | 687 | 52 | 0,08 |
  | 200 à 400 | 61 | 6 314 | 6 516 | 1,03 |
  | ≥ 400 | 20 | 3 534 | 6 171 | 1,75 |
  | ≥ 400, fraction effective < 0,3 | 9 | 1 011 | 2 571 | 2,54 |

  GrosPoivreau seul, exposition ≥ 200 : subi / prévu 1,51 [1,19 ; 1,83] (bootstrap sur les combats) ; versions 11 à 15, même mesure : 1,00
  [0,69 ; 1,30]. Les adversaires diffèrent : indice, pas preuve d'une régression.
- **Exemples** : 55408686 T14 (Torseur ne prend rien sur 6 phases annoncées de 185 à 297, fraction 0,238 ; GrosPoivreau avance sur la case 126,
  exposé 595,5, prévu 141,6, subi 719, 780 → 61 PV ; l'éclaireur case 92, danger 309,6, score −64,5, était là) ; 55408641 T11 et T18 (Kassbi,
  Carlson ne prend rien sur 12 phases, fraction 0,18 ; T18 exposé 953, prévu 235, subi 964 ; ces deux tours sont aussi en mode duel, risque ×0) ;
  55408643 T19 (Poireautecteur, fraction de Glavio 0,094, exposé 405, prévu 38, subi 457).
- **Déduit** : l'ancien modèle (phases et tirs comptés, avant la 221) tombait aussi (environ 0,20 dans le cas de 686 T14) : ce n'est pas une
  régression de la 221. La 220 avait mesuré que la part des tirs monte avec l'exposition annoncée (0,43 sous 25 PV, 0,86 de 350 à 500) et que la
  part prise baisse (1,49 à 0,69) : le produit des deux n'est pas forcément monotone, **à remesurer** avant tout choix de forme.
- **Autre biais, hors de cette fiche** : des phases où la perte dépasse l'exposition annoncée (55408690 : Σ perdu / Σ annoncé 1,16) ; une
  fraction ne peut pas le corriger. Le compter, le dire, ne pas le traiter.

## Travail demandé

1. **Mesurer d'abord** (extracteur de la 220 et de la 221 à reprendre, versions J9 à 20) : la fraction réelle (perdu / annoncé) par tranche
   d'exposition de la phase, seul et en équipe, et selon ce que l'ennemi a fait avant (retenu, a frappé un allié). Dire si la dépendance à
   l'exposition est réelle et sa forme.
2. **Variantes à comparer par validation croisée par version** (erreur quadratique par ennemi, subi / prévu par tranche, intervalle par bootstrap
   sur les combats), contre le modèle de la 221 :
   - fraction par tranche d'exposition et par ennemi (2 tranches, puis 3), chaque phase ne mettant à jour que sa tranche, a priori par tranche
     mesuré, poids appris par pli ;
   - un seul taux, mais une phase pesée selon l'exposition de la case jugée (par exemple un rapport appris en PV par tranche) ;
   - toute autre forme que la mesure de l'étape 1 désigne, sans seuil posé à côté du score.
   Garder la meilleure que la validation confirme, hors de l'intervalle du modèle actuel ; sinon ne rien coder et le dire.
3. **Coder seulement ce qui est gardé** : le livre lit la fraction de la case qu'il juge (`lossRateOf(enemyId, exposition)` ou équivalent) ; la
   ligne `[EnemyMemory] losses` montre la fraction par tranche ; test de régression qui échoue sans le changement (par exemple : un ennemi annoncé
   1 100 PV de 185 à 297 sans rien prendre, interrogé à 596, ne descend pas sous l'a priori mesuré de la tranche haute ; aujourd'hui 0,238).
4. **Docs** : `docs/strategies.md` (ligne « Perte attendue »), `docs/observation-et-faisceau.md` (ligne `[EnemyMemory] losses`) ; une ligne au
   ChangeLog (condenser, ne jamais relever un budget).
5. **Banc de décision** `--from` l'état de départ sur les combats des versions 20, 15 et 11 : tours changés et leur sens (plus prudent, plus
   offensif), tours sans action et dégâts prévus avant et après ; rejeu de 55408686 T14 : la case 126 n'est plus choisie, ou sa perte prévue
   dépasse 400.

## Commits attendus

- Par variante gardée : `feat(ennemi): …` avec `Version:`, `Stratégie:` (valeurs avant et après, subi / prévu par tranche) et `Tests:`.

## Hors périmètre

- Le mode duel (risque ×0, `BookStandoff.ts`) ; les a priori de la 221 en dehors de leur découpage ; l'exposition annoncée elle-même (carte de
  danger) ; le repli gelé ; la recherche du livre (fiche 166) ; la tourelle (fiche 322).

## Critères de fin

- Mesure de l'étape 1 et validation croisée par variante, avec intervalle ; variantes gardées et écartées, avec la raison ; `npm run typecheck`
  et `npm test` passent ; banc présenté.
- Indicateurs en combat : subi / prévu entre 0,8 et 1,2 dans chaque tranche d'exposition ; PV perdus aux phases ≥ 400 ; tours sans action de
  Kassbi au plus 18 % (4 % en version 20) ; dégâts par tour de Kassbi au moins 76 (104,8 en version 20).
