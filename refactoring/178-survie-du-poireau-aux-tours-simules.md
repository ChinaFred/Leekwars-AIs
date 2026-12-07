---
id: "178"
titre: "Ma vie a un prix pour un poireau aussi : après un tour mortel, les tours simulés suivants pèsent ma chance d'y être encore en vie"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [132, 150, 176]
parallele_avec_precedente: non
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 178 · Ma vie a un prix pour un poireau aussi : après un tour mortel, les tours simulés suivants pèsent ma chance d'y être encore en vie

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Non : suit la 176 (même score du faisceau) ; la 177 attend celle-ci. |
| Dépend de | 132 (ma vie a un prix, bulbes), 150 (létalité apprise, `LEEK_DEATH`), 176 (PV des tours simulés à la perte attendue) |
| Couloir | FSC — faisceau, score et coût de la recherche |
| Priorité | P1 (question 1 de l'agent de la 176, 7 décembre ; décision de l'éleveur : ouvrir la fiche ; la 176 et la 325 ne sont déployées qu'avec elle) |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`, les fiches 132, 150 et 176. Aucune constante nouvelle ; une valeur n'est gardée que si la
validation croisée par version la confirme (règle de l'éleveur, fiche 171). Pas de déploiement sans l'accord de l'éleveur.

## Ce qui est établi

- **Code** (lu par l'orchestrateur, à relire) :
  - `BeamNext.nextState` (l. 336) : `alive` (chance d'être encore en vie, `SimState.alive`) n'est posé que si `env.death` existe, c'est-à-dire
    pour un bulbe (fiche 132) : `1 − TurnStep.death` après le premier tour mortel de l'enchaînement, une fois.
  - `BookBeam.childOf` (l. 99 et suivantes) : le score d'un tour simulé est pesé par `TURN_WEIGHTS[k] × (state.alive ?? 1)`, le crédit au-delà
    par `after.state.alive ?? 1`. Pour un poireau, `alive` est absent : **le tour simulé 2 qui suit un tour joué mortel compte en entier**
    (dégâts, mise à mort, victoire, perte attendue), alors que le poireau n'a que 1 − P chances d'être là pour le jouer.
  - `deathOf` (`BeamFacts.ts`, l. 426) : un poireau paie `deathCost` à chaque tour mortel (poids `survival` × P × (`LETHAL_PENALTY` 1 000 +
    excès), `BookObjective.ts` l. 219, `TacticalScore.ts` l. 304) ; un bulbe paie sa valeur au premier tour mortel seulement, les suivants étant
    pesés par `alive`. P : courbe `LEEK_DEATH` (`BookObjective.ts`, l. 196). Doc : `docs/strategies.md` l. 59 (ligne `survival`).
  - Avant la 176, les PV du tour 2 perdaient 0,8 × l'exposition : le tour 2 qui suit un tour mortel était souvent jugé mortel lui aussi, ce qui
    masquait l'absence de pondération [déduit par l'agent de la 176].
- **Mesuré par l'agent de la 176** (banc `--from fd51d9c`, profils réels ; journaux v20 et plus) :
  - 55183452 T3 (fixture J8, profil de référence) : après la 176, stalactite + rockfall sur la case 60, 0,39 de mort au tour joué, puis mise à
    mort de Maignant au tour 2 ; score de l'enchaînement −113,7 → −79,2. Dans le vrai combat, Maignant avait infligé 747 sur cette case. Le
    test `tests/rampart-fight-55183452.test.mjs` (fiche 141) a été réécrit : il vérifie que la case 60 reste jugée mortelle, sans Rempart.
  - Régime létal (exposition / PV de fin de tour entre 1 et 1,5, v20 et plus, n = 45) : 18 morts (0,40) ; la courbe donne 0,39 à 55183452 T3.
  - Tours létaux retenus : v33 validés 9 → 9 ; v32 3 → 4 ; v33 équipe non validés 57 → 58 ; 55449964 (perdu à l'usure) : un de plus (T12, 0,39).
- Scripts de la 176 : `refactoring/sondes/vie-simulee/` (`bench176.mjs`, `run-fight.mjs`, `analyse.py` : banc avant/après avec plan non retenu ;
  `turn.mjs`, `rl.mjs` : rejeu d'un tour ; `chain.py` : enchaînements sondés ; `lethal.py` : régime létal). Chemins du scratchpad d'origine, à
  adapter. Dans un rejeu de variante, la fraction apprise diverge dès le premier tour qui change : ne compter que les tours d'avant.

## Travail demandé

1. **Lire et dire** la forme en espérance : chance d'être en vie au début du tour simulé k = produit des (1 − P) des tours mortels d'avant ;
   chaque tour (score de l'étape, alliés, crédit au-delà, mise à mort et victoire comprises) pesé par elle ; coût de mort de chaque tour mortel
   pesé par la chance d'y arriver vivant. Dire si la règle des bulbes (une seule fois, au premier tour mortel) est cette espérance ou une
   approximation, et laquelle tu appliques au poireau. Les bulbes ne changent pas (hors périmètre) : le dire si leur règle diffère.
2. **Risque à mesurer d'abord** : pondérer le tour 2 par la survie réduit aussi ses termes négatifs (perte attendue, mort au tour 2). Avec un prix
   de la mort fixe (`LETHAL_PENALTY`), mourir pourrait devenir « moins cher » qu'un tour 2 coûteux. **Rejouer avant de coder** (prototype hors
   commit) sur le banc v33 et v32 (tours validés, et tours d'équipe à état certain à part) : tours changés, tours létaux retenus et leur chance
   de mort, dégâts du tour 1, mises à mort au tour joué, tours repères (55183452 T3, 55449964 T12, et ceux de la section ci-dessous). **Si les
   tours létaux retenus augmentent, ou si une mise à mort immédiate est perdue, ne code pas** : présente la mesure.
3. **Changement** (`BeamNext.nextState`, `deathOf`, commentaires de `SimState.alive` et `BeamEnv.death`) ; `LEEK_DEATH`, `LETHAL_PENALTY`, la garde
   létale du tour joué et le rang des tours joués ne changent pas. Aucun seuil.
4. **Tests** qui échouent sans le changement : test unitaire (un poireau, tour 1 mortel à P : le tour 2 compte × (1 − P), le coût de mort du
   tour 2 aussi) ; rejeu de 55183452 T3 (fixture existante) : le score de l'enchaînement pèse le tour 2 par 0,61 ; garder l'intention de la
   fiche 141 (pas de Rempart, case 60 jugée mortelle).
5. **Banc** `--from` l'état de départ sur les combats v33 et v32 (validés ; équipe à part) et les tests v29 à v33 : tours changés, tours létaux
   retenus, dégâts ajoutés ou perdus au tour 1, PT de soin et bouclier sans tir, coût en opérations.
6. **Docs** : `docs/strategies.md` (ligne `survival`, « Tours simulés »), `docs/observation-et-faisceau.md` si le journal change, une ligne au
   ChangeLog (condenser, ne jamais relever un budget).

## Brief du stratège sur la 176 (7 décembre ; scripts `refactoring/sondes/brief-176/`)

- **Mesuré** : aucun tour 1 retenu n'est mortel parmi les 51 tours changés du banc v33 de la 176. Variante « une fois » (règle des bulbes,
  `BeamNext.ts` l. 336, `BeamFacts.ts` l. 427) : un seul tour change, **55452070 T10** (GrosPoivreau, 367 PV, chaînes condamnées : tour 2 à P 0,47
  à 0,65, tour 3 à P 0,78 à 0,95). Elle y crédite un tour 3 joué à 1 PV (P 0,94) de 86 points sans coût de mort (chaîne 189,4) ; avec la survie
  multipliée tour après tour, la même chaîne vaut −42,7. Les deux variantes jouent iceberg* (281 dégâts) au lieu de casque + invocation (0).
- **Forme proposée par le stratège** (à mesurer, pas une consigne) : survie au tour suivant = survie actuelle × (1 − P du tour) ; coût de mort de
  chaque tour mortel × survie au début de ce tour. Il propose la même règle pour les bulbes : la mesurer au banc des bulbes et le dire, sans la
  changer (hors périmètre, décision de l'éleveur).
- **Tour repère** : 55452070 T10, construit sur le journal réel (la mémoire du rejeu diverge dès le tour 4). **Non-régression** : 55449885 T6,
  55456007 T3, 55452080 T4 et 55452112 T2 gardent leur choix. 55449885 T6 n'est pas un cas de la 178 (aucun tour 1 mortel ; la bascule vient du
  coût de mort du tour 2, −526 → 0, classée correcte).
- Le banc v33 de la 176 se relit avec `brief-176/recount.py` : `analyse.py` ne lisait pas 55451887 T3 (tir sur allié) ; dégâts +1,2 %, 25 tours
  plus forts, 14 plus faibles.

## Décisions de l'éleveur après la mesure (7 décembre, second passage)

- Premier passage (`9b6ddfa`, mesuré, non codé ; scripts `refactoring/sondes/survie-178/`) : la survie multipliée M retient un tour mortel de
  plus en classés validés v33 (55452076 T7, où toutes les chaînes ont un tour 2 mortel à 0,56 à 0,63) ; total des tours mortels retenus
  67 → 66, mises à mort égales (+1 en équipe), dégâts classés +595 ; 55452070 T10 tire 281 ; 55183452 T3 revient à la fuite sans tir.
- **Décisions** : (1) **coder M** (espérance : chaque tour pesé par la survie à son début, coût de mort de chaque tour mortel aussi) ; la règle
  d'arrêt de l'étape 2 est levée pour 55452076 T7 seulement : un autre tour mortel ajouté ou une mise à mort immédiate perdue se présente avant
  de conclure. (2) **Même règle pour les bulbes** (fiche 132 : la mort n'y est plus comptée « une fois » ; mesure MB : v33 142/1 730 tours de
  bulbe changés, tours mortels 754 → 698, mises à mort 36 → 38, dégâts −0,4 % ; v32 mortels 58 → 52, mises à mort 6 → 5). (3) **Pondérer aussi
  par la survie** le crédit de la prochaine invocation (`nextSummon`) et la correction de l'invocation lancée (`summoned.delta`), et mesurer
  ce que cela change.
- Tests : le test unitaire préparé (`refactoring/sondes/survie-178/unit-test-draft.mjs`) à faire échouer sans le changement ; 55452070 T10 tire ;
  55183452 T3 (fixture J8) suit M ; non-régression 55449885 T6, 55456007 T3, 55452080 T4, 55452112 T2 ; un test de bulbe (fiche 132 :
  55154091 T2, 55133582 T2) reste vert ou change pour une raison dite.

## Commits attendus

- `fix(livre): …` avec `Version:`, `Stratégie:` (pondération avant/après, tours changés et tours létaux au banc) et `Tests:` ; sinon
  `docs(strategies): …` qui note la mesure sans changer la règle.

## Hors périmètre

- La courbe `LEEK_DEATH`, la valeur de `LETHAL_PENALTY` et les poids `survival` des profils (choix de l'éleveur) ; la valeur de vie d'un bulbe (132) ;
  la vie des tours simulés (176) ; la prime de mise à mort (177) ; `TURN_WEIGHTS` ; le repli gelé.

## Critères de fin

- Mesure présentée avant tout code ; tests ; `npm run typecheck` et `npm test` passent ; empreintes vérifiées sous Node 24 si elles changent ;
  banc présenté.
- Indicateurs en combat : enchaînements « tour joué mortel puis mise à mort au tour 2 » ; tours retenus avec une chance de mort ; garde-fou :
  morts de nos poireaux par tour exposé.
