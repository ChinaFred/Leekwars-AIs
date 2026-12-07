---
id: "327"
titre: "L'ordre d'un bulbe lit ce qu'il peut toucher ce tour : le poireau touchable garde son ordre face à une invocation hors de portée"
couloir: EQP
priorite: P1
moteur: opus
reflexion: high
taille: S
depend_de: [324, 325, 326]
parallele_avec_precedente: oui
autres_couloirs: []
decision_eleveur: prise
etat: en-cours
---
# 327 · L'ordre d'un bulbe lit ce qu'il peut toucher ce tour : le poireau touchable garde son ordre face à une invocation hors de portée

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente | Oui, avec la 183 (couloir FSC, autres fichiers : contact et vie d'un bulbe). |
| Dépend de | 324 (ordre de chaque bulbe), 325 (le livre du bulbe voit les cibles de son ordre), 326 (invocations de soutien comptées) |
| Couloir | EQP — équipe |
| Priorité | P1 (signal rouge de la version 37, 7 décembre ; décision de l'éleveur : corriger d'abord, puis déployer 182, 326 et cette fiche ensemble) |
| Taille | S |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`, les fiches 324, 325 et 326. Pas de déploiement sans l'accord de l'éleveur.

## Ce qui est établi

- **Code** (lu par l'orchestrateur, à relire) :
  - `followerObjective` (`src/Team/BulbObjectives.ts`, l. 119) : le tir vaut `contactDamage` (l. 92), le meilleur combo **à la meilleure
    distance**, en ligne, vue supposée, plafonné aux PV de la cible, au poids `attack`. Le commentaire d'en-tête le dit : « à portée (la distance
    est le travail de la marche) ». Il ne regarde ni la case du bulbe, ni ses PM, ni la vue.
  - `followerOrder` (l. 193) rend l'ordre que le livre combine avec ses poids (`BookOptions.order`) : l'action ordonnée vaut
    `profile.orderFactor` (× 1,5) fois son poids **au tour joué**. Pour un soin, un boost ou une protection, la marche du tour vise la zone d'où
    la puce atteint l'allié ; pour un tir, non.
  - Le livre du bulbe lit déjà, par cible, ce qu'il peut tirer depuis sa zone de marche (lignes `fire>#X value at N` du journal).
- **Mesuré par l'agent de la 326** (rejeu complet de tous les tours, v33 et v34 à v36 ; outils `refactoring/sondes/cibles-326/`) : inactifs
  devenus tirs 11 et 7, lancers sur invocations 187 → 197, **lancers sur poireaux 196 → 193**. Cause [déduit par l'agent, vu dans les traces] :
  l'objectif choisit une invocation de soutien que `contactDamage` note plus haut mais que le bulbe ne peut pas atteindre ce tour ; le poireau
  touchable perd le facteur d'ordre et le livre choisit autre chose.
- **Question 2 de l'agent de la 326** (tranchée par la recommandation, consigne de l'éleveur pour la version 37) : `orderTargets`
  (`BulbTurn.ts`) lit la part du danger par `breakdownAt` sur la case de **départ** du bulbe et sur la case du chef. En 55489074 T2, l'iced_bulb
  ennemi #8 a une part de 43,2 sur la case finale du livre (338), aucune sur la case de départ (354) ; la carte du chef ne couvre pas sa case
  finale (444), atteinte par un saut, hors de sa zone de marche.

## Travail demandé

1. **Lire et dire** : où le livre du bulbe calcule ce qu'il peut tirer depuis sa zone de marche, à quel coût ; ce que l'ordre apporte quand sa
   cible est hors d'atteinte ce tour (le facteur ne s'applique à rien au tour joué ? la marche ou le tour simulé suivant le lisent-ils ?).
   Retrouver dans le banc de la 326 les tours où un lancer sur un poireau est perdu, et dire pour chacun la cible de l'ordre et sa distance.
2. **Changement**, par le score : la valeur du tir de l'objectif lit ce que le bulbe peut faire ce tour (zone de marche, PM, vue, PT, comme
   son livre la lit), et ce que vaut une cible hors d'atteinte ce tour par le poids du tour où il pourrait l'atteindre, comme le livre pèse ses
   tours (`TURN_WEIGHTS`, survie de la 178), si la lecture le demande. Aucun seuil, aucune priorité « touchable d'abord » posée à côté du
   score. Réutiliser la lecture du livre plutôt qu'en écrire une seconde ; mesurer le coût.
3. **Question 2 de la 326** : mesurer d'abord, sur le même banc, combien de tours de bulbe ont une invocation écartée par la lecture sur la
   case de départ et comptée sur une case de leur zone de marche (ou sur la case réelle du chef) ; si la zone de marche est déjà lue par
   l'étape 2, faire lire la part du danger sur cette zone, gardé seulement si le banc le confirme sans coût en hausse nette. Sinon, le dire.
4. **Tests** qui échouent sans le changement : test unitaire de `followerObjective` (un poireau touchable ce tour et une invocation de
   soutien hors d'atteinte mieux notée à la meilleure distance : l'objectif vise le poireau) ; rejeu d'un des tours du banc de la 326 où le
   lancer sur le poireau est perdu (fixture à l'état réel du tour, comme `tests/fixtures/fights/55446392/`). Le test de 55489057 T2 (fiche
   326 : le glacé #6 lance ice sur le chétif #7, touchable après 3 pas) reste vert.
5. **Banc** comme la 326 (rejeu complet v33 et v34 à v36), contre l'état **d'avant la 326** et contre l'état de départ : tours de bulbe
   changés, inactifs devenus tirs, lancers sur invocations et sur poireaux, dégâts prévus, coût des tours de bulbe (opérations, maximum,
   COUPURE), tours du chef.
6. **Docs** : `docs/strategies.md` (bulbes, objectif), `docs/observation-et-faisceau.md` si le journal change, une ligne au ChangeLog
   (condenser, ne jamais relever un budget).

## Commits attendus

- `fix(bulbes): …` avec `Version:`, `Stratégie:` (valeur de l'objectif avant/après, lancers sur poireaux et invocations au banc) et `Tests:`.

## Hors périmètre

- `BULB_WEIGHTS` et le profil des bulbes ; `orderFactor` ; le contact et la vie d'un bulbe (183) ; la fraction de perte et `BULB_DEATH` (179) ;
  l'ordre « protect » qui retient le rocheux ; l'objectif du poireau suiveur (`others` vide) sauf s'il partage le code ; le repli gelé.

## Critères de fin

- Tests ; `npm run typecheck` et `npm test` passent ; banc présenté.
- **Garde-fou de la version 37** : lancers des bulbes sur les poireaux ennemis au moins égaux à l'état d'avant la 326 (196 au banc de la
  326) ; gains de la 326 gardés (inactifs devenus tirs, lancers sur invocations) ; coût sans hausse nette.
- Indicateurs en combat : lancers des bulbes sur les poireaux, tours de bulbe inactifs avec une cible touchable.
