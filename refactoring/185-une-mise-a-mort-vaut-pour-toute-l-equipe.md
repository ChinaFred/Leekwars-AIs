---
id: "185"
titre: "Une mise à mort vaut pour toute l'équipe : le score compte les dégâts que l'ennemi tué ne fera plus à nos autres entités"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [119, 128, 146, 176, 178, 179, 181, 184]
parallele_avec_precedente: non
autres_couloirs: [EQP]
decision_eleveur: prise
etat: a-faire
---
# 185 · Une mise à mort vaut pour toute l'équipe : le score compte les dégâts que l'ennemi tué ne fera plus à nos autres entités

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Non : après la 119 (certitude d'une mise à mort sur les jets), avant de rejouer la 177 (même terme du score). |
| Dépend de | 119 (certitude d'une mise à mort), 128 (prix d'un PV ami), 146 (protection d'un allié), 176 (PV des tours simulés), 178 (survie), 179 (fraction de perte d'un bulbe), 181 (deux mondes), 184 (diagnostic des coups de grâce) |
| Couloir | FSC — faisceau, score et coût de la recherche (touche le jeu des bulbes : EQP) |
| Priorité | P1 (question 2 de l'agent de la 184, 7 décembre ; décision de l'éleveur : ouvrir la fiche, après la 119, puis rejouer la 177 ; 8 décembre : la 119, intégrée, part avec elle en version 40) |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`, les fiches 119, 177, 179 et 184. Une valeur n'est gardée que si la validation croisée par
version la confirme, estimée par moindres carrés (règle de l'éleveur, fiche 171). Pas de déploiement sans l'accord de l'éleveur.

## Ce qui est établi

- **Prime de mise à mort** (`objectiveOf`, `BookObjective.ts`) : `w.kill × part × PV ôtés aux cibles tuées` (`TurnOutcome.killed`) ; `KILL`
  (`WeightLevels.ts`), un bulbe au niveau `faible` (0,2). Elle ne dépend ni du danger de la cible ni de qui la cible menace.
- **Ce qu'une mise à mort ôte au planificateur lui-même** est déjà compté : aux tours simulés, l'ennemi mort ne frappe plus, et ma perte
  attendue, mes PV simulés et ma chance de mort se lisent à ma fraction (poireau : apprise par ennemi, fiche 116 ; bulbe : `BULB_LOSS_FRACTION`
  0,051, fiche 179).
- **Ce qui n'est pas compté** (fiche 184, version 39) : ce que l'ennemi tué ne fera plus à **nos autres entités** (poireaux alliés, autres
  bulbes, mon invocateur). Pour un bulbe, tuer une invocation à 6 ou 9 PV ne vaut que 1,2 à 1,8 point (prime) ; avant la 179, ses morts
  simulées imaginaires (fraction 0,5) le poussaient à l'achever. Cas repères (v33, archive `hq-fights`) : **55451518 T25** (glacé #4,
  invocation #6 à 9 PV épargnée : elle inflige ensuite 213 PV, dont 149 au rocheux #8 et 42 à GrosPoivreau), **55451566 T24** (invocation #14
  à 6 PV épargnée : 90 PV au glacé #16), **55451566 T11** (48 PV). Écarts à combler : 1,2 à 4,9 points. Outils :
  `refactoring/sondes/coup-de-grace-184/` (`dec184.py` décompose un tour, `after.py` lit ce que fait un ennemi épargné).
- **Fiche 119, intégrée et non déployée** (`e89bd03`, 8 décembre) : une mise à mort est sûre quand le jet minimal tue (`BeamKill.sureKill`) ;
  sinon sa chance P se lit sur le jet (`BeamKill.killOdds`), mais **seule la mise à mort du dernier ennemi** reçoit P (`TurnStep.win` : P ×
  monde gagné + (1 − P) × monde raté). Une mise à mort incertaine d'un ennemi qui n'est pas le dernier ne vaut donc plus rien : son danger reste
  entier (`BeamStep`, `withoutFallen` et `fallenOf` sur `sure` seulement), alors qu'avant la 119 elle comptait pour sûre dès que la moyenne
  passait 1,1 × PV. Au banc de la 119 (v29 à v36, contre l'état d'avant elle), 3 mises à mort au tour joué perdues pour 23 gagnées :
  **55487811 T24** (AIcoleek, équipe : stalactite sur #13 à 175 PV, plus sûre, remplacée par rockfall* à 123,9), **55487810 T11**
  (GrosPoivreau, équipe : axe+axe sur #3 à 1 268 PV pour une tentative à P 0,25 deux tours plus tard, au lieu de tuer #11 à 493 PV),
  **55427139 T3** (Kassbi : l'ancienne étape tuait #2 à 0 dégât, douteuse). Ops modélisées de la 119 : +5,5 % en v29 (COUPURE 402 -> 394),
  +1,2 % en v34 (COUPURE 734 -> 746). Outils : `refactoring/sondes/chance-119/` (banc à plusieurs côtés, `ana2.py`, `cost.py`).
- **Lectures existantes à réutiliser** : la part du danger de chaque ennemi par case (`ThreatMap`, `breakdownAt`, carte du chef et du bulbe),
  la protection d'un allié (`AllyGuard` : chaque perte à la fraction de celui qui la subit), le prix d'un PV ami (`friendsOf`, fiche 128), le
  poids des tours (`TURN_WEIGHTS`) et la survie (178).

## Travail demandé

1. **Mesurer** sur l'archive (v15 et plus, par version) ce qu'un ennemi vivant inflige ensuite à nos entités autres que le planificateur,
   rapporté à sa part du danger sur leurs cases au tour de la décision : moindres carrés, validation croisée par version. Chercher la forme la
   plus simple que la validation confirme (une fraction par victime, poireau ou bulbe ; un horizon en tours). Si aucune ne tient, ne rien
   changer et le dire.
2. **Changement**, par le score : la valeur d'une mise à mort (planificateur poireau ou bulbe) ajoute ce que l'ennemi tué ne fera plus à nos
   autres entités, chaque perte lue à la fraction de celui qui la subit, au prix d'un de ses PV, pesée par les tours et la certitude de la
   mise à mort (la 119). Pas de double compte avec ma propre perte (déjà dans mes tours simulés) ni avec la protection d'allié. Aucun seuil,
   aucune règle « achève d'abord ». Mesurer le coût : Kassbi est à 91 % de ses opérations.
   **Mise à mort incertaine d'un ennemi qui n'est pas le dernier** (décision de l'éleveur du 8 décembre) : elle vaut à sa chance P, comme celle
   du dernier, pour ce qu'elle m'ôte (danger de ma case) comme pour ce qu'elle ôte à l'équipe ; P lu par `killOdds`, déjà calculé. Choisir la
   forme la moins chère qui reste exacte au premier ordre (mélange des deux mondes, ou part du danger de la cible ôtée à P) et dire pourquoi ;
   le rang et la létalité restent ceux du monde raté (aucune mise à mort incertaine n'est promue). Rejouer les 3 pertes de la 119 ci-dessus.
3. **Tests** qui échouent sans le changement : rejeu de 55451518 T25 (le glacé achève l'invocation #6, si le score le confirme), un test
   unitaire du terme (une invocation qui menace un allié vaut plus à tuer qu'une qui ne menace personne), et un cas où le terme ne change
   rien (ennemi sans danger sur nos autres entités).
4. **Banc** (rejeu complet de tous les tours, poireaux et bulbes, v33 à v39 selon les combats copiés), contre la **version 39 déployée**
   (`1ca42d1`, sans la 119 : c'est ce que la version 40 remplacera) et contre l'état de départ (avec la 119) pour séparer les deux : mises à mort
   prévues perdues et gagnées, lancers des bulbes sur les poireaux et les invocations, dégâts prévus, chance de mort, tours de poireau changés,
   ops (pics et médiane) et lignes COUPURE.
5. **Docs** : `docs/strategies.md` (score : valeur d'une mise à mort), `docs/observation-et-faisceau.md` si le journal change, une ligne au
   ChangeLog (condenser, ne jamais relever un budget).

## Commits attendus

- `feat(score): …` avec `Version:`, `Stratégie:` (forme mesurée, valeurs avant/après, mises à mort et lancers au banc) et `Tests:` ; ou aucun
  commit de code si la mesure ne confirme aucune forme.

## Hors périmètre

- La règle de certitude (`sureKill`, jet minimal) et le calcul de P (`killOdds`), faits par la 119 ; la prime de la 177, rejouée après cette fiche ; `BULB_LOSS_FRACTION`, `BULB_DEATH`,
  `BULB_WEIGHTS` et les profils (choix de l'éleveur) ; le repli gelé.

## Critères de fin

- Forme mesurée et confirmée hors version, ou absence de forme dite, chiffres à l'appui.
- Signaux rouges de l'éleveur mesurés au banc contre la version 39 (119 et 185 ensemble) : aucune mise à mort immédiate perdue, lancers
  des bulbes sur les poireaux sans baisse, ops et COUPURE sans hausse nette. Sinon, le dire en tête du compte rendu.
- `npm run typecheck` et `npm test` passent ; documents au budget.
