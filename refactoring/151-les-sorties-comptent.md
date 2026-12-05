---
id: "151"
titre: "Les sorties comptent : la case finale du dernier tour simulé vaut aussi la perte attendue de sa meilleure sortie, et un bulbe paie la sortie qu'il ferme à son chef"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: L
depend_de: [116, 150, 154, 308]
parallele_avec_precedente: non
autres_couloirs: [EQP]
decision_eleveur: prise
etat: en-cours
---
# 151 · Les sorties comptent : la case finale du dernier tour simulé vaut aussi la perte attendue de sa meilleure sortie, et un bulbe paie la sortie qu'il ferme à son chef

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente (150) | Non : elle part de la version 1 (`2313b85`) avec la 315 intégrée. |
| Dépend de | 116, 150, 154, 308 |
| Couloir | FSC — livre et faisceau (tour de bulbe : EQP) |
| Priorité | P1 (question 35 : « Oui vas-y » ; la plus fréquente des causes de défaite mesurées) |
| Taille | L |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite par l'orchestrateur le 4 décembre 2026 sur l'analyse des failles de J9 et
J9.2 (agent `stratege`, failles 1 et 2, résumé dans `refactoring/ORCHESTRATION.md`, « Bilan de tout ce qui est ouvert »), sans relecture
contre le code par un tiers : relire chaque emplacement cité. Pas de déploiement sans l'accord de l'éleveur : présenter le banc.

## Ce qui est établi

- **Mesuré par le stratège (J9.2 `d4edf84`, J9 `de569fe`)** : un repli de kite qui finit sur une case d'où l'on atteint au plus 20 % des
  cases possibles avec ses PM (indicateur de mesure, pas une règle) : 7 replis sur 445 (J9.2), 15 sur 870 (J9). PV subis dans les 3 tours
  adverses suivants : 234 par repli en coin contre 69 en terrain ouvert (J9 : 208 contre 93). 5 des 8 morts de Kassbi en J9.2 suivent un tour
  à ≤ 20 % de cases ; défaites 55324915, 55324908, 55324898 (J9 : 55265489, 55223060). Les choix sont faits en profondeur 3, hors duel.
- **Exemple vérifié par l'orchestrateur** : 55324908 T52 (Kassbi 415 PV contre Radio) : `[Book] chosen: [35>0 double_gun+double_gun dmg 42.9
  heal 0.0 danger 0 s 42.9]` ; T53 `[Threat] 7/7 cells` ; T54 `[Threat] 3/3 cells, danger max 576.6 min 546.7` ; mort T55. Autre : 55324915 T13
  `chosen: [456>368 … danger 0 s 21.4]`, T14 `turn-2 forecast … predicted 263.2, actual 528.9`, T15 `[Threat] 16/16 cells … min 573.5`, mort T16.
- **Nouvelle faille (stratège)** : les bulbes de Kassbi ferment sa seule sortie : Kassbi enfermé (≤ 3 cases atteignables, ≥ 20 sans ses
  bulbes) 15 tours dans 2 combats (J9.2), 11 dans 2 (J9). 55324909 T8 : Kassbi va en 378 (3 voisines sur 4 sont des obstacles) ; son bulbe :
  `chosen: [395>395 - ally protect:helmet>#0 106.5 … s 135.7]`, la case 395 est la seule sortie ; T9 et T10 `[Threat] 1/1 cells`, PM 0 ; mort T11.
- **Code (cité par le stratège, à relire)** : le faisceau (`BookBeam.runBeam`, `BeamNext.nextState`) note 3 tours, poids `TURN_WEIGHTS`
  1 / 0,6 / 0,4 ; au tour 2 le danger est une moyenne de deux mondes (`BeamKeep.keptFor`, `keepOf` appris) ; rien ne note les sorties de la
  case finale après le dernier tour simulé. Le bulbe joue avec `BULB_WEIGHTS` (défense indifférente, `BookObjective.ts`) et marche vers sa
  zone de soutien (fiche 308) ; le faisceau du chef calcule ses zones des tours 2 et 3 avec les corps à leur place actuelle.
- **Taille** : `BeamTypes.ts` 48,7 Ko, `BookPlanner.ts` 47,1 Ko, `BeamExpand.ts` 46,8 Ko ; un test refuse tout fichier actif de `src/`
  au-dessus de 50 000 octets (`tests/source-size.test.mjs`) : mettre le nouveau calcul dans un nouveau fichier.

## Travail demandé

1. **Mesurer d'abord** sur J9 et J9.2 (et la version 1 si des combats sont archivés) : pour chaque tour, la meilleure perte attendue
   atteignable au tour adverse suivant depuis la case finale (minimum, sur les cases que mes PM atteignent, du danger × fraction apprise),
   comparée à celle de la case finale ; le lien avec les PV réellement perdus aux 2 et 3 tours suivants, et avec les morts. Dire si ce terme
   explique les replis en coin mieux que le danger de la case seule.
2. **Terme de sortie** : au dernier tour simulé du faisceau, ajouter au score la perte attendue de la meilleure sortie de la case finale,
   au poids `defense` de l'objectif et au poids `TURN_WEIGHTS` du tour suivant le dernier (ou du dernier si la mesure le préfère) : même unité
   que le terme de défense, aucun seuil. Le danger des tours au-delà de l'horizon se lit comme celui du dernier tour simulé (carte du tour,
   ennemi à sa case simulée). Garde de budget chiffrée : calcul fait pour les nœuds du dernier niveau seulement ; sauté et journalisé
   (`COUPURE` en clair si la garde coupe) quand il ne reste pas assez d'opérations, avec la mesure de son coût.
3. **Le bulbe paie la sortie qu'il ferme** : dans le score de l'étape d'un bulbe allié (tour réel et tour simulé par son invocateur), retrancher
   la hausse de perte attendue de son chef au tour suivant causée par le corps du bulbe sur sa case finale (meilleure sortie du chef avec ce
   corps, moins sans lui), au poids `defense` de l'objectif du chef. Garde de budget chiffrée (au plus 2 parcours de la zone du chef par case
   finale distincte du bulbe).
4. **Journal** : une ligne bon marché par tour (contexte PLANNING) : case finale retenue, perte attendue de sa meilleure sortie, et celle de
   la meilleure case non retenue si elle diffère ; au tour d'un bulbe, la sortie qu'il ôte à son chef. Mettre à jour
   `docs/observation-et-faisceau.md`.
5. **Ne pas régresser** : fiches 129 (55133582 T2), 131 (55154104 T10), 140 (55176457 T25), 150 (tests de la chance de mourir), 154. Banc sur
   `d4edf84` et `de569fe` (base : version 1 + 315) : tours changés, cases finales en coin (indicateur du stratège) avant / après, dégâts
   prévus, danger final ; coût par `bench:ops`.
6. Tests : 55324908 T52 et 55324915 T13 : la case en coin perd contre une case ouverte qui permet le même tir (échouent aujourd'hui) ; bulbe
   de 55324909 T8 : il ne choisit pas la case 395 si une autre case permet le même casque (échoue aujourd'hui) ; garde : terrain ouvert, sans
   obstacle proche, décision inchangée.

## Commits attendus

- `feat(livre): la meilleure sortie de la case finale compte au dernier tour`
- `feat(equipe): un bulbe paie la sortie qu'il ferme à son chef`

Documents : `docs/strategies.md` (terme de sortie, score du bulbe), `docs/observation-et-faisceau.md` (journal), une ligne par commit dans
`ChangeLog.md` (condenser d'anciennes lignes, ne pas relever un budget).

## Hors périmètre

- Allonger l'horizon du faisceau ; changer `TURN_WEIGHTS` ; le duel et ses seuils (question à part) ; le repli gelé.

## Critères de fin

- Chiffres de l'étape 1 avec étiquette ; tests ; banc et coût ; `npm run typecheck` et `npm test` passent ; présenter le banc à l'éleveur.
- Indicateurs en combat : replis en coin (J9.2 : 7 sur 445) ; PV subis dans les 3 tours après un repli ; morts de Kassbi après un tour en coin
  (5 sur 8) ; tours où Kassbi est enfermé par ses bulbes (15) ; résultats contre Radio (0 V, 5 N, 4 D).
