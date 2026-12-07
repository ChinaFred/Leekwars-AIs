---
id: "183"
titre: "Le contact d'un bulbe se mesure, et sa vie le lit : le chef n'invoque plus trop tôt, le bulbe vivant ne se croit plus déjà au contact"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [132, 171, 172, 177, 182]
parallele_avec_precedente: non
autres_couloirs: [EQP]
decision_eleveur: prise
etat: en-cours
---
# 183 · Le contact d'un bulbe se mesure, et sa vie le lit : le chef n'invoque plus trop tôt, le bulbe vivant ne se croit plus déjà au contact

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Non : après l'intégration de la 177 (même couloir), avant la 179 (elle change sa base). |
| Dépend de | 132 (vie d'un bulbe), 171 (taux tirés de l'archive par moindres carrés), 172 (valeur d'un bulbe vivant), 177, 182 |
| Couloir | FSC — faisceau, score et coût de la recherche (touche le jeu des bulbes : EQP) |
| Priorité | P1 (brief du stratège sur la distance des bulbes, faille 1, 7 décembre ; décision de l'éleveur : ouvrir, après la 177, avant la 179) |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`, les fiches 132, 171 et 172. Une valeur n'est gardée que si la validation croisée par
version la confirme, estimée par moindres carrés (règle de l'éleveur, fiche 171). Pas de déploiement sans l'accord de l'éleveur.

## Ce qui est établi

- **Code** (lu par l'orchestrateur, à relire) :
  - `bulbContactOf` (`BeamSummon.ts`, l. 257) : écart en distance de **Manhattan** (sans vue ni obstacle) moins la portée du bulbe et ses PM,
    fermé chaque tour par les PM du bulbe **et** ceux de l'ennemi (l'ennemi est supposé venir au contact).
  - `BookSummonValue.ts` : le caillou d'un bulbe invoqué est compté de `bulbContact` à l'horizon 4, pesé par `BULB_SURVIVAL` = [1 ; 0,88 ;
    0,63 ; 0,63] (soit 3,14 tours au contact 0, 2,14 au contact 1, 1,26 au contact 2, 0,63 au contact 3). `BulbLifeFacts` (l. 401) ne porte pas
    `bulbContact` : `bulbLifeValue` (l. 415) compte le caillou dès ce tour. Lecteurs de cette valeur : coût de mort du bulbe (`BookPlanner.ts`,
    `bulbLifeOf`), prix de ses PV dans mes coups de zone (`BookEntities.friendsOf`), protection d'un allié (`AllyGuard`).
  - La case d'invocation (`chooseSummonCell`, `BookSummon.ts`) prend déjà la plus proche : elle n'est pas en cause.
- **Mesuré par le stratège** (combats classés v33 à v35, tests v33 ; copie `fights36` pour v34 et v35 ; scripts `refactoring/sondes/bulbes-distance/`) :
  - Tours de bulbe hors de portée dus au **moment** de l'invocation : 51 à 75 % en v33 et v34, 32 à 39 % en v35 (surtout aux âges 0 à 2) ; à
    l'**approche** : 55 à 61 % en v35 (âge 4 et plus), retenue surtout par un coût de mort légitime.
  - Invocation au tour 3 en médiane (glacé v35), à 14 cases de l'ennemi le plus proche (rocheux 13,5) ; aucun tir possible au tour de
    l'invocation (0 sur 33 et 0 sur 16). Contact prévu : âge 1 en médiane ; premier tir réellement possible : âge 3 (glacé v35, retard +2 en
    médiane, +4,2 en moyenne), âge 2 (rocheux v35, +1) ; v34 +1 et +0,5 ; v33 0 à 1.
  - Morts avant tout tir possible : 3 glacés en v35, 7 en v34 ; dégâts subis avant le premier tir possible : 1 628 sur 5 277 (glacé v35).
  - Valeur médiane d'un bulbe vivant (tours de bulbe v35) : 27,3 ; 10,9 avec le contact calculé depuis sa case et décalé de 2 tours.
  - Variante « contact + 2 » (approximation, non calibrée) : invocations v35 51 → 42 (10 retirées, 1 ajoutée, 2 déplacées), v34 25 → 20 ;
    dégâts prévus du chef sur les tours changés +161 (v35) et +172 (v34) ; tours de bulbe glacé v35 hors de portée : 29 plus près, 3 plus loin,
    tirs possibles au tour suivant 12 → 15 sur 98, Σp (chances de mort prévues) 20,19 → 24,38 ; unités de travail −0,5 % à l'invocation.
  - Sans calibration, faire lire le contact actuel à la vie ne fait presque rien : il vaut 0 ou 1 dans 606 tours de bulbe v35 sur 625.

## Travail demandé

1. **Mesurer le contact** : âge du premier tir possible contre contact prévu, par version (v15 et v20 si l'archive le permet, v29 à v35 ; seul
   et en équipe ; glacé et rocheux), par moindres carrés, avec validation croisée par version. Formes comparées au moins : vitesse = PM du bulbe
   + λ × PM de l'ennemi ; distance de marche (`WalkGrid`) au lieu de Manhattan ; les deux. Garder la forme que la validation confirme ; si
   aucune ne tient d'une version à l'autre, ne rien changer et le dire.
2. **Changement** : `bulbContactOf` reçoit la forme retenue ; `BulbLifeFacts` porte `bulbContact` ; `bulbLifeOf` le calcule depuis la case
   actuelle du bulbe ; dire ce que deviennent les autres lecteurs (`friendsOf`, `AllyGuard`). `BULB_DEATH`, `BULB_SURVIVAL`, `BULB_WEIGHTS`
   et la survie ne changent pas. Aucun seuil.
3. **Tests** qui échouent sans le changement : test unitaire (`bulbLifeValue` au contact 2 < au contact 0, rapport du caillou 1,26 / 3,14) ;
   rejeu d'un tour de bulbe **55489061 T8, glacé #7** (au contact ajusté, il quitte la case 373 pour une case de tir comme 338 ; au contact 1,
   il reste : le test lit le contact ajusté) ; rejeu d'une invocation **55489062 T6** (le chef ne lance pas le rocheux en case 94, à 14 cases,
   et prend cure + vaccine). Fixtures à l'état réel du tour, comme `tests/fixtures/fights/55446392/`.
4. **Banc** sur les états réels v33 à v35, sans enchaîner les tours (rejeu complet de `refactoring/sondes/decoupage-182/` pour les tours de
   bulbe) : invocations retirées, ajoutées, déplacées ; tours de bulbe plus près ; tirs possibles au tour suivant ; Σp ; dégâts du chef ;
   unités de travail et opérations.
5. **Docs** : `docs/strategies.md` (invocation, valeur d'un bulbe), `docs/observation-et-faisceau.md` si le journal change, une ligne au
   ChangeLog (condenser, ne jamais relever un budget).

## Commits attendus

- `fix(bulbes): …` avec `Version:`, `Stratégie:` (contact avant/après, forme et paramètre mesurés, invocations et tours changés au banc) et
  `Tests:` ; sinon `docs(strategies): …` qui note la mesure sans changer la règle.

## Hors périmètre

- `BULB_DEATH` et sa calibration (179) ; la fraction de perte et le collatéral des bulbes (179) ; `BULB_WEIGHTS` et le profil des bulbes ;
  l'ordre « protect » qui retient le rocheux (faille 3 du brief, plus tard) ; la case d'invocation ; le repli gelé.

## Critères de fin

- Mesure par version présentée ; tests ; `npm run typecheck` et `npm test` passent ; empreintes vérifiées sous Node 24 si elles changent ; banc.
- Indicateurs en combat (version suivante contre les classés v35) : âge médian au premier tir possible (glacé 3, rocheux 2) en baisse ; part
  des tours de bulbe hors de portée (glacé 35 %, rocheux 37 %) en baisse ; dégâts infligés par bulbe invoqué (glacé 271, rocheux 157) en
  hausse ; garde-fou : morts avant le premier tir possible (glacé v35 : 3) pas en hausse, bulbes morts par tour exposé.
