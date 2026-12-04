---
id: "155"
titre: "Le repli regarde sa sortie : la case de repli de chaque groupe d'actions vaut aussi la perte de sa meilleure sortie, et un bulbe paie la sortie qu'il ferme à son chef"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: L
depend_de: [151, 152, 153]
parallele_avec_precedente: non
autres_couloirs: [EQP]
decision_eleveur: prise
etat: remplacée
---
# 155 · Le repli regarde sa sortie : la case de repli de chaque groupe d'actions vaut aussi la perte de sa meilleure sortie, et un bulbe paie la sortie qu'il ferme à son chef

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Non : elle reprend la branche de la 151 sur la version 2. |
| Dépend de | 151 (commit `17fdbdd`, non intégré), 152, 153 |
| Couloir | FSC — livre et faisceau (tour de bulbe : EQP) |
| Priorité | P1 (question 37 : « prends les bonnes décisions et déploie ») |
| Taille | L |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` et la fiche 151. Fiche écrite par l'orchestrateur le 4 décembre 2026 sur le résultat de la
151, sans relecture contre le code par un tiers : relire chaque emplacement cité. Pas de déploiement sans l'accord de l'éleveur : présenter le banc.

## Ce qui est établi

- **Fiche 151, commit `17fdbdd` (branche `refactoring/151-les-sorties-comptent`, base `668540d`), non intégré** : `BeamExit.ts` retranche au
  dernier niveau la perte attendue de la meilleure sortie de la case finale. Mesuré par l'agent (J9 et J9.2, 1 467 tours de Kassbi) : la
  perte de la meilleure case atteignable au tour suivant prédit les PV perdus aux 2e et 3e phases adverses mieux que la perte de la case finale
  (Spearman 0,47 contre 0,29) et les morts dans les 3 phases (aire 0,92 contre 0,80).
- **Pourquoi elle n'est pas intégrée (mesuré au banc)** : 55324908 T52 et 55324915 T13 inchangés ; cases finales en coin parmi les 37 tours
  changés : 0 avant, 0 après ; danger final moyen des tours changés 130,9 → 30,1 (J9.2) mais 102,9 → 122,7 (J9) ; des tours échangent
  davantage (55207980 T3 danger 0 → 481) ; 55214489:1 et 55208012:8 n'invoquent plus ; coût modélisé +3,6 % par tour.
- **Cause (déduite par l'agent, rejeux)** : le coin est choisi au niveau 1, à l'intérieur de son groupe d'actions. `bestRetreat`
  (`BeamRefine.ts`) donne à chaque groupe une seule case de repli, celle de moindre danger puis de moindre coût ; une case un peu plus exposée
  mais ouverte n'est jamais candidate. Dans T52, les 5 chaînes finales partagent le tour 1 ; un terme du dernier niveau ne peut pas le changer.
- **Limite connue** : le danger des tours simulés mesure la capacité de l'ennemi déplacé en distance de Manhattan, sans obstacle ni ligne de
  vue. Au niveau 1, la carte réelle (`enemyMemory.getThreatMap()`, `mapGuardDanger`) est disponible.
- **Partie bulbe de la 151 (non faite)** : passer le profil du chef à `playBulbTurn` (`BookTurn.ts`), refaire la zone du chef avec une case
  bloquée en plus (`computeReachableCells` ne sait qu'ignorer des entités), retrancher le coût aux endroits où `env.collateral` l'est
  (`BeamStep.stepOf`, notation élaguée de `BeamExpand`). Exemple : 55324909 T8, le casque du bulbe en 395 ferme la seule sortie de Kassbi ;
  T9 et T10 `[Threat] 1/1 cells`, mort T11.

## Travail demandé

1. **Repartir de la version 2** : reporter le commit `17fdbdd` sur la branche indiquée par l'orchestrateur (version 2) ; garder son terme du
   dernier niveau seulement si le banc final le justifie, sinon le dire et le retirer.
2. **Mesurer d'abord** sur 55324908 T52 et 55324915 T13 (rejeu) : pour chaque case que le groupe joué atteint, danger de la case et perte
   attendue de sa meilleure sortie (carte réelle) ; dire quelle case l'emporte quand les deux comptent.
3. **Repli de groupe** : dans `bestRetreat`, au niveau 1 (carte réelle), la case retenue est celle de moindre perte attendue de la case PLUS
   celle de sa meilleure sortie au tour suivant (même unité, poids `defense` de l'objectif et `TURN_WEIGHTS` du tour suivant ; aucun seuil).
   Garde de budget chiffrée : sortie lue pour au plus N cases par groupe (N mesuré : les N cases de moindre danger), sautée et journalisée
   (`COUPURE` en clair) quand il ne reste pas assez d'opérations. Aux niveaux 2 et 3, garder la règle actuelle sauf si la mesure montre un gain.
4. **Le bulbe paie la sortie qu'il ferme** (tour réel du bulbe seulement) : la carte du chef du début de son tour suffit (ses cases au-delà
   se lisent sur la case connue la plus proche) ; au plus 2 parcours de la zone du chef par case finale distincte du bulbe. Le bulbe simulé
   (`playSimBulb`) reste hors périmètre.
5. **Journal** : la ligne `[Book] exit` de la 151 ; au tour d'un bulbe, la sortie qu'il ôte à son chef. Mettre à jour
   `docs/observation-et-faisceau.md`.
6. **Ne pas régresser** : 129, 131, 140, 150, 152, 153, 154. Banc sur `d4edf84` et `de569fe` (base : version 2) et sur les combats de la
   version 2 s'ils sont archivés : tours changés, cases finales en coin avant / après, tours qui échangent davantage (danger 0 → > 0) avec les
   PV réellement perdus aux 3 phases suivantes quand la mémoire est fidèle, invocations perdues ; coût par `bench:ops`.
7. Tests : 55324908 T52 et 55324915 T13, la case ouverte bat le coin à tir égal (échouent aujourd'hui) ; bulbe de 55324909 T8 : il ne
   choisit pas 395 si une autre case permet le même casque ; garde : terrain ouvert, décision inchangée.

## Commits attendus

- `feat(livre): le repli de chaque groupe regarde sa sortie`
- `feat(equipe): un bulbe paie la sortie qu'il ferme à son chef`

Documents : `docs/strategies.md`, `docs/observation-et-faisceau.md`, une ligne par commit dans `ChangeLog.md` (condenser, ne jamais relever
un budget).

## Hors périmètre

- Allonger l'horizon ; changer `TURN_WEIGHTS` ; le bulbe simulé ; le duel ; le repli gelé.

## Critères de fin

- Chiffres de l'étape 2 avec étiquette ; tests ; banc et coût ; `npm run typecheck` et `npm test` passent ; présenter le banc à l'éleveur.
- Indicateurs en combat : replis en coin (J9.2 : 7 sur 445) ; morts de Kassbi après un tour en coin (5 sur 8) ; tours où Kassbi est enfermé
  par ses bulbes (15) ; résultats contre Radio.
