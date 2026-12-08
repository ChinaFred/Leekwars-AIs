---
id: "195"
titre: "Une victoire presque sûre vaut la victoire : le monde gagné d'une tentative sur le dernier ennemi"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [119, 181, 186, 190, 193]
parallele_avec_precedente: oui
autres_couloirs: []
decision_eleveur: prise
etat: fait
---
# 195 · Une victoire presque sûre vaut la victoire : le monde gagné d'une tentative sur le dernier ennemi

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Oui : la 194 (coût) tourne en parallèle, sur d'autres fichiers. |
| Dépend de | 119 (chance P), 181 (deux mondes), 186 (monde raté du dernier ennemi), 190 (chance de vie), 193 (base de la prime) |
| Couloir | FSC — faisceau, score et coût de la recherche |
| Priorité | P1 (8 décembre : combat réel v40, stratège de la session parallèle ; ouverte par l'orchestrateur) |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` et les fiches 119, 181 et 186. Pas de déploiement par l'agent.

## Ce qui est établi

- **55581121 T7** (Poireautecteur seul, v40, 330/639 PV ; dernier ennemi à 125 PV) : `machine_gun+flash+spark … s 265.3 win 0.99` écarté pour
  `boost:knowledge support:cure heal 225.3 s 352.3`, même case, même danger 162,6. Le même combo tue au T8. Le combat est copié dans
  `LWGarden/Data/hq-fights`.
- **Règle de rang de l'éleveur (30 novembre)** : seule une victoire sûre passe devant tout (`winsFight`, `BeamRank.ts`) ; une victoire
  incertaine se juge au score, et la lecture prudente garde : une tentative depuis une case mortelle n'est pas jouée s'il existe un plan non
  mortel. Ces règles restent.
- Au score, une victoire incertaine vaut P × monde gagné + (1 − P) × monde raté. Le monde gagné finit le combat : ses tours suivants
  n'ajoutent rien, alors que les chaînes concurrentes accumulent dégâts et soins sur 3 tours [déduit, à vérifier dans le code : `BeamEnd`,
  `winChance`, monde gagné de `BeamStep`]. Une victoire presque sûre peut donc valoir moins qu'un soin.
- La piste du stratège (« monde gagné ≥ meilleure étape concurrente ») ne suffit pas : avec W = V*, la tentative ne passe devant V* que si son
  monde raté vaut déjà plus que V* [déduit]. Gagner doit valoir plus que tout ce qui ne gagne pas.

## Travail demandé

1. **Lire** ce que vaut aujourd'hui le monde gagné d'une tentative sur le dernier ennemi (étape, suite, tours simulés, fin du combat).
2. **Valeur de la victoire en unités du score**, sans seuil, cohérente avec la règle de rang : par exemple la valeur des tours restants
   d'un combat gagné (aucune perte, tous les gains de l'horizon acquis), ou une mesure sur l'archive (ce que valent au score les chaînes des
   tours qui précèdent une victoire). Moindres carrés et validation croisée par version si une constante est mesurée.
3. **Changement** : le monde gagné prend cette valeur. Le rang et la lecture prudente ne changent pas. Une tentative à P faible ne doit pas
   passer devant une mise à mort sûre ou un plan sûr par un effet de levier : le vérifier au banc.
4. **Tests** qui échouent sans le changement : rejeu de 55581121 T7 (fixture comme `tests/fixtures/fights/55428082/`) qui tire et peut
   gagner ; un test unitaire du mélange des deux mondes pour le dernier ennemi.
5. **Banc** contre la version 41 (référence v33 à v39) : mises à mort au tour joué et victoires tentées par tranche de P, tours changés,
   corrigés et dégradés, dégâts, chance de mort, tirs des bulbes, ops et COUPURE. Rejouer aussi les tours de dernier ennemi des combats v40.
6. **Docs** : `docs/strategies.md` (victoire incertaine), `docs/observation-et-faisceau.md` si le journal change, ChangeLog (condenser).

## Commits attendus

- `fix(score): …` avec `Version:`, `Stratégie:` (avant/après au banc) et `Tests:` ; aucun commit de code si le banc perd une mise à mort au tour
  joué ou fait tenter des victoires à P faible au prix d'un plan sûr (présenter la mesure à la place).

## Hors périmètre

- La règle de rang et la lecture prudente (décision de l'éleveur) ; P et c_k ; la base de la prime (193) ; le coût (194) ; les poids de profil ;
  la courbe de mort d'un poireau et la part de la perte (session parallèle) ; le repli gelé.

## Critères de fin

- 55581121 T7 tente la victoire à P 0,99 ; aucune mise à mort au tour joué perdue contre la version 41 ; pas de hausse nette d'ops ni de
  COUPURE ; `npm run typecheck` et `npm test` passent ; empreintes sous Node 24 si elles changent ; documents au budget.

## Mesure (8 décembre)

**Règle d'arrêt déclenchée : aucun code.** La valeur essayée corrige 55581121 T7. Mais au banc contre la version 41, elle perd 2 mises à
mort au tour joué (deux tentatives à P 0,00 et 0,04) et fait tenter 5 victoires à P ≤ 0,29 que la version 41 ne tentait pas, dont 3 depuis
une case mortelle à la place d'un plan sans mort. Le prototype, ses tests et la fixture du combat restent hors du dépôt.

### Ce que vaut le monde gagné en version 41 (lu dans le code)

- `stepOf` (`src/Classes/Plannification/BeamStep.ts`) : une tentative sur le dernier ennemi vaut P × monde gagné + (1 − P) × monde raté. Le
  monde gagné compte les PV de la cible en dégâts, la prime, le soin crédité de l'étape, ni danger ni bouclier, moins ma mort par mes propres
  tirs et mes pertes sûres. Il n'a pas de tour suivant : l'état suivant est le monde raté, pesé par 1 − P. `won` n'entre pas dans le score.
- Une chaîne qui ne gagne pas ajoute ses tours simulés (× 0,6 puis × 0,4). Un soin peut donc valoir plus que la victoire. 55581121 T7 :
  monde gagné 267,5 ; tentative 265,3 ; connaissance + soin 352,3 [mesuré, vidage du faisceau].

### Valeur essayée (prototype W, hors commit)

- Dans le monde gagné, mes PV manquants que la chaîne n'a pas rendus (`unhealedOf`) comptent comme soignés : le combat s'arrête, plus aucune
  perte. C'est le plus grand soin qu'une chaîne qui ne gagne pas puisse créditer (fiche 130). Pas de seuil, pas de constante. Même valeur dans
  la notation élaguée (`BeamExpand.ts`) et dans le plafond des groupes (`BeamRefine.ts`). Rang et lecture prudente inchangés.
- 55581121 T7 : monde gagné 795,0, tentative 785,8 ; W tire (mitrailleuse, éclair, étincelle ; win 0,99) [mesuré]. Le rejeu de T7 (fixture
  et profil du combat, horizon du combat) et deux tests unitaires (mélange des deux mondes ; victoire presque sûre devant un soin) échouaient
  sur la version 41 et passaient avec W.

### Chiffres du banc (mesurés ; ops modélisées)

Banc de référence : combats v33 à v39 et 55427139 (422 poireaux), version 41 contre W. Puis les 45 poireaux des combats v40.

| | v33 à v39 | v40 |
|---|---|---|
| tours fidèles de poireau ; changés | 6 907 ; 23 | 703 ; 7 |
| corrigés / dégradés / égaux (espérance de mise à mort, puis dégâts prévus) | 13 / 5 / 5 | 5 / 2 / 0 |
| mises à mort au tour joué perdues ; gagnées | 2 (P 0,00 et 0,04) ; 6 | 0 ; 3 (P 0,99, 0,07 et 0,07) |
| espérance des mises à mort au tour joué (sûre 1, tentative P) | 407,92 → 409,46 | 33,68 → 34,80 |
| victoires tentées au tour joué, P < 0,25 ; < 0,5 ; < 0,75 ; < 0,9 ; ≥ 0,9 | 64, 13, 8, 8, 6 → 66, 14, 8, 8, 6 | 7, 1, 2, 0, 1 → 9, 1, 2, 0, 2 |
| tentatives depuis une case mortelle | 10 → 13 | 0 → 0 |
| Σ chance de mort des poireaux (dont tours changés) | 150,3 → 151,8 (0,45 → 1,93) | 14,0 → 14,0 |
| dégâts prévus au tour joué | 610 086 → 611 386 (+0,21 %) | 66 672 → 67 134 |
| tours de bulbe changés ; lancers des bulbes sur les poireaux | 0 ; 237 = 237 | 1 ; 34 = 34 |
| ops par tour de poireau : moyenne ; médiane des pics | 4,436 → 4,434 M ; 6,447 → 6,449 M | 4,325 → 4,329 M ; 6,380 M |
| lignes COUPURE | 5 322 → 5 324 | 924 → 924 |

### Les tours qui déclenchent la règle (mesuré)

Chaîne a : celle de la version 41 ; chaîne b : celle de W. « a − b » : écart de leurs scores, version 41 → W (vidage et décomposition des
deux chaînes dans chaque build).

| Combat, tour, poireau | Version 41 | W | a − b | Terme qui bascule |
|---|---|---|---|---|
| 55487844 T21 Kassbi | saut, danger 141,6, mort 0 | laser × 2, P 0,29, mort 0,38 | +81,1 → −59,2 | monde gagné −140,4 |
| 55528834 T9 GrosPoivreau | rockfall*, mort 0 | stalactite + rockfall, P 0,07, mort 0,41 | +90,2 (2 tours) → −5,6 (3 tours) | monde gagné, tour de plus |
| 55528835 T7 GrosPoivreau | rockfall + régénération (660,8 PV), mort 0 | hache × 2, P 0,00, mort 0,65 ; destroyer × 2 au tour 2 (P 0,79) | +32,5 → −29,8 | monde gagné −62,3 |
| 55452106 T14 Kassbi (équipe) | invocation | épée, P 0,14, sans mort | | |
| 55452508 T21 GrosPoivreau (équipe) | saut | iceberg + casque, P 0,12, sans mort | | |
| 55528838 T5 GrosPoivreau | hache × 2, P 0,00 (526,4) | destroyer + stalactite (439,2) | | mise à mort perdue |
| 55528902 T11 Kassbi | laser + éclair, P 0,04 (316,0) | laser + saut (198,3) | | mise à mort perdue |

### Deux mécanismes (déduit des décompositions)

1. **Levier direct.** Au tour joué, la tentative gagne P × mes PV manquants × `selfHeal`. 55487844 T21 : 140,4 à P 0,29, soit environ 484
   points dans le monde gagné. Ce gain ne regarde pas le risque : la tentative part d'une case à 0,38 de mort.
2. **Soin escompté.** Avant une victoire prévue à un tour simulé (c_k × P), un soin rend des PV que le monde gagné compte déjà : il perd une
   part de sa valeur. 55528835 T7 laisse une régénération de 660,8 PV pour une tentative à P 0,00. Mondes aléatoires de
   `tests/support-subsets-cost.test.mjs` : 15 sur 80 changés, tour 1 du meilleur enchaînement changé dans 4 (graines 11 et 21 : le vaccin du
   tour 1 est laissé pour une victoire au tour 2 à 0,79) ; travail 538 526 → 534 668.

### Ce que cela dit de la valeur cherchée (déduit)

- Toute valeur V ajoutée au monde gagné ajoute P × V à chaque tentative. Pour corriger 55581121 T7, il faut V ≥ (352,3 − 265,3) / 0,99 ≈ 88.
  55487844 T21 bascule dès V ≈ 81,1 / 0,29 ≈ 280. Une constante entre les deux passerait ces deux tours, sans garantie pour les autres : ce
  serait un réglage, pas une mesure.
- Les PV manquants donnent ici V ≈ 530 (T7 : 795,0 − 267,5), bien au-delà du besoin. Ils grandissent quand je suis blessé, donc quand tenter
  est le plus risqué.
- Journaux réels v40 (35 combats) : 11 tentatives sur le dernier ennemi écartées au tour joué ; 8 pour une victoire sûre, 3 pour un plan qui ne
  gagne pas (P 0,00 ; 0,24 ; 0,99). 55581121 T7 est le seul cas d'une victoire presque sûre laissée [mesuré].

### Pistes (non faites, décision de l'éleveur)

- Valeur relative : la victoire vaut au moins la meilleure étape qui ne gagne pas, plus la mise à mort. Elle n'ajoute presque rien à une
  tentative à P faible, mais elle touche le rang et l'élagage (plafonds des groupes, notation élaguée).
- Règle de rang : une victoire presque sûre passe devant tout plan qui ne gagne pas. C'est un seuil sur P, que cette fiche exclut.

Outils (prototype, rejeu de T7, banc, analyses) : hors dépôt, dans le scratchpad de la session ; liste dans le retour de l'agent.
