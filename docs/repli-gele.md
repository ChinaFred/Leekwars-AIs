# Repli gelé : plan conjoint, plan B et boosts

Annexe de [`docs/strategies.md`](strategies.md). Le repli gelé (`planAct`, `src/Brain/PlanActScenario.ts`) ne joue que si le
livre ne rend pas de plan. Il ne reçoit que des corrections de bug et des baisses de coût à résultat identique : aucune évolution.
Le code fait foi ; chaque constante est suivie de son fichier. L'exécution du plan, commune au livre, est décrite dans
`docs/strategies.md` (« Exécution du plan »).

**Sommaire** — [Plan conjoint](#plan-conjoint-tacticalplannerts) · [Score](#score-et-compromis-explicite) ·
[Seuils du comportement](#seuils-du-comportement-tacticalscorets) · [Stagnation](#sortie-de-stagnation) ·
[Bornes](#bornes-du-repli) · [Plan B](#plan-b-reserveplants) · [Boosts](#boosts-srcbrainstrengthboostts) · [Limites](#limites-du-repli)

## Plan conjoint (`TacticalPlanner.ts`)

Compare en un seul score attaque, boost, protection et déplacement. Un plan = **une cible, une case de tir, au plus une arme**, plus
des puces offensives, de protection et de boost ; l'option sans tir (progression, couvert, support) concourt aussi. Code : recherche
`TacticalPlanner.ts`, types et bornes `TacticalTypes.ts`, score `TacticalScore.ts`, tour suivant `TacticalNextTurn.ts`, stagnation
`TacticalStagnation.ts`, exécution `TacticalExecution.ts`.

- **Conditions** : `ReachableCells` et `ThreatMap` du tour courant, non tronquées, danger connu, fini et ≥ 0 sur chaque case
  atteignable. Sinon le danger est **inconnu** (jamais remplacé par zéro) et on passe au plan B.
- **Cases de tir** : listes natives `Fight.weaponCells` / `me.chipCells` (portée, motif dont le lancer en ligne, ligne de vue) ;
  pas d'appel natif si aucune case de ma zone n'est à portée de Manhattan de la cible. Arme et puce offensive sont créditées sur
  leurs cases atteignables (déplacement puis tir).
- Puce écartée si `me.canUseChip` la refuse alors que ma case est dans sa liste (restriction inconnue) ; jamais tirée d'une case de
  sa zone d'effet si un effet peut toucher le lanceur (`selfHitRadius`, voir « Puces de zone » dans `docs/strategies.md`).
- Une puce offensive au cooldown de base nul (`Chip.cooldown`, `chipUsesOf`) est planifiée tant que `maxUses` et les PT le
  permettent ; sinon 1 fois.

### Score et compromis explicite

| Terme | Définition |
|---|---|
| `U` | dégâts utiles = `min(PV cible, Σ dégâts moyens)` après boucliers relatif et absolu de la cible |
| `D` | danger brut de la case finale (carte de danger) |
| `H` | soin crédité = `min(PV manquants, Σ soin moyen × (1 + sagesse/100))` |
| `C` | crédit d'armure = `min(D, A + D × R/100)` (`A` bouclier absolu, `R` relatif plafonné à 100) |
| `w` | poids du risque (`riskWeight`, commun au plan B) = 0,5 × `(1,5 − fallbackAggression/100)` ; × `RETREAT_RISK_FACTOR` (2) sous le seuil de repli |
| `p` | facteur de passivité (`riskFactor`, `StagnationTracker.ts`), de 1 à 0 (plancher 0) : voir « Passivité » |
| `a` | poids d'approche = 1,25 × `(0,5 + fallbackAggression/100)`, borné à [0,5 ; 1/`NEXT_TURN_WEIGHT`] : `a` × `NEXT_TURN_WEIGHT` ≤ 1 |
| `G` | progrès sans tir = distance gagnée vers la cible (Manhattan, ou trajet futur) ; le journal garde la distance brute |
| `F` | crédit des tours suivants d'un boost (voir « Boosts ») ; 0 sans boost |
| `N` | valeur de la case finale au tour suivant = `a` × `NEXT_TURN_WEIGHT` (0,75) × `min(PV cible − U_max, dégâts moyens possibles au tour suivant depuis cette case)` ; voir « Anticipation » |

`U_max` = plus grand `U` qu'un plan quelconque peut infliger ce tour. À `fallbackAggression` 50 : `w = 0,5` et `a = 1,25`. Le score
échange des dégâts moyens de ce tour et la valeur de la position au suivant contre une menace potentielle au tour ennemi : ni
probabilité de survie ni minimax.

- **Offensif** : `U − R_c + w × H + F + N`. **Sans attaque** : `a × G − R_c + w × H + F + N`.
- **Coût de risque** `R_c = w × p × (D − C)`, plus `LETHAL_PENALTY` (1000) et le dépassement si `D − C ≥ m × (PV + H)` : la survie
  prime sur les dégâts (à ce seuil `N` = 0). `m` = 1, ou `PASSIVE_DANGER_LIFE_FRACTION` (0,75) dès que `p < 1`.
- **`R_c = 0`** si le plan tue le **dernier** ennemi vivant avec une marge `KILL_MARGIN` (1,1 × ses PV) ; alors `N` = 0.
- **Laser d'arme** (`area` = 2, `LaserLine.ts`, `LaserShot.ts`) : la ligne tirée de la case de tir vers la cible (distance de
  Manhattan de `minRange` à `maxRange`, arrêt à un obstacle si l'arme exige la ligne de vue) touche tout ce qu'elle porte, devant ou
  derrière la cible.
- Laser : les touches collatérales s'ajoutent au score (cible, case de tir et arme inchangées) : `+ Σ min(PV, tirs × dégâts nets)`
  sur chaque AUTRE ennemi, `− Σ min(PV, tirs × dégâts nets)` sur chaque allié ou invocation (un allié tué compte pour tous ses PV),
  boucliers et force boostée comptés ; `U` et le test de meurtre ne portent que sur la cible.
- Laser : un **coffre** sur la ligne écarte l'option (le blesser le réveille), sauf `ChestTrap` qui le vise. Visée optimisée par le
  choix de la cible principale seulement ; viser un allié ou une case vide n'est pas envisagé. Un tir à bilan net ≤ 0 ne remplace
  jamais un recul sans dégâts. Les alliés acceptés sont notés dans le plan (`laserAllies`).
- **Recul sans tir** : plan sans dégâts (tir absorbé compris) dont `G` < 0 et la distance de Manhattan augmentent, vers une case
  moins dangereuse que la mienne, sans protection utile (soin crédité > 0 ou crédit de bouclier > 0 sur la case finale). Il est
  classé comme les autres pendant la recherche.
- Recul sans tir, à la fin d'une recherche **complète**, s'il est en tête : il cède au meilleur plan qui **inflige des dégâts**
  (`U` > 0) avec un danger exposé < `PASSIVE_DANGER_LIFE_FRACTION` × (PV + `H`), marge sans objet si ce plan tue le dernier ennemi
  (`KILL_MARGIN`), même si un plan sans dégâts est mieux classé ; ligne `retreat without damage refused` (`PLANNING`).
- Sans un tel plan, il cède au meilleur plan sans attaque qui avance (`G` > 0) ou agit sur place (`G` = 0 avec soin, bouclier utile
  ou boost crédité) sous la même marge, même sans attaque possible ce tour ; ligne `aggressive posture: retreat without damage
  refused` ; ni pas de côté ni autre recul, ni case visitée par une sortie de stagnation. Le refus ne rend jamais un plan nul,
  vide ou létal.
- Filtre du recul inactif : recherche interrompue (candidat borné inchangé), seuil de repli, tour condamné, plusieurs ennemis (`G`
  ne mesure que le premier), plan B. Non concernés : recul après des dégâts, pas en arrière à danger égal ou supérieur (il ne vaut
  que par `N`), sortie de stagnation. Un ennemi plus lent que moi ne l'autorise pas.
- **Tour condamné** (`doomed`) : si le seuil de `LETHAL_PENALTY` est atteint sur la case de moindre danger avec **chaque**
  protection candidate : une cible tuée (dégâts moyens ≥ ses PV) passe avant le score, et `F` = 0 avec ou sans tir. Soin, protection
  et case finale gardent le score ; ligne `doomed turn` (`PLANNING`). Si une protection ramène une case sous le seuil : règle normale.
- Égalités : danger brut inférieur, PT dépensés inférieurs, distance de tir futur inférieure, PM inférieurs.

**Passivité** : `p = 1 − 0,5 × (tours passifs − 2)`, soit 1 jusqu'à 2 tours passifs, 0,5 au 3e, 0 au 4e
(`PASSIVE_TURNS_AT_FULL_RISK`, `PASSIVE_RISK_STEP`, `StagnationTracker.ts` ; tour passif : voir « Observation » dans
`docs/strategies.md`). Dès le 3e tour passif, `m` garde le danger accepté sous 75 % de mes PV ; `w × H` n'est pas réduit. Le plan B
n'applique pas `p`.

**Ennemi blessé** (`woundedRiskFactor`, `TacticalScore.ts`) : si la cible de progression (`enemies[0]`) a moins de
`WOUNDED_ENEMY_LIFE_FRACTION` = 30 % de ses PV max, `p` vaut `WOUNDED_RISK_FACTOR` = 0 (le plus petit des deux facteurs s'applique)
et `m` garde 75 % de mes PV : poursuivre plutôt que tenir une case sans danger. 30 % et 0 non mesurés.

**Posture** (`posture`, `TacticalScore.ts`, seul réglage du plan conjoint hors seuils) : `w` × 0,5, `a` × 1,25, plancher de `p` 0,
recul sans tir en tête cédant à un plan à dégâts puis à une avance, arme visée par le trajet futur = meilleurs dégâts moyens sur un
tour (tirs permis par PT et `maxUses`, 1 PT si hors main). Valeurs heuristiques, non calibrées.

**Anticipation** (un seul ennemi, sinon `N` = 0). `N` (`nextTurn` dans le journal du plan) valorise la **position** finale, jamais
des dégâts non infligés : il ne dépend que de la case finale et de l'arme en main à la fin du plan.

- `U_max` est une constante du tour : renoncer à un tir coûte ses dégâts pleins, et si un plan peut prendre tous les PV de la cible
  ce tour, `N` = 0 partout (classement identique à celui sans `N`).
- Cible supposée **immobile** ; un item est utilisable depuis une case si une case de sa liste native de tir est à au plus mes PM de
  marche (cases libres). Items : armes dont la liste a déjà été obtenue ce tour, puces offensives créditées ce tour de cooldown de
  base 0 ou 1 ; aucun appel natif de plus.
- Dégâts : maximum exact (sac à dos des puces, une arme au plus, 1 PT si elle n'est pas en main à la fin du plan), PT et force du
  début de ce tour moins les boosts qui expirent, sans les boosts du plan (leur gain futur est `F`).
- Après un tir, la case finale maximise `N` − coût de risque parmi les cases atteignables avec les PM restants (sans `N` : la case de
  moindre danger). Allocation `NEXT_TURN_FRACTION` (`OPS_BUDGET.NEXT_TURN`) ; dépassée, `N` = 0 pour **toutes** les cases, ligne
  `PLANNING`. Le plan B n'a pas `N`.
- La distance à une case de tir ne départage que les égalités. **Trajet futur sans tir** : si aucun tir d'arme n'est possible ce
  tour, un BFS (160 cases, 8 pas, 8 lignes de vue, 2 % des opérations) cherche une case de tir de l'arme visée (voir « Posture ») et
  remplace `G` Manhattan par la distance de trajet.

### Seuils du comportement (`TacticalScore.ts`)

Le repli ne lit pas les poids du profil : `vie` = PV / PV max et `d` = distance à l'ennemi vivant le plus proche, pris au début du
tour depuis ma case ; `a` = `fallbackAggression` / 100 ; valeur à `a` = 0,5 entre parenthèses.

| Décision | Seuil |
|---|---|
| Soin (`shouldHeal`) | `vie ≤ 0,40 − 0,15a` (0,325) |
| Soin si menace (`d ≤ 10`) | `vie ≤ 0,50` |
| Bouclier | `d ≤ portée de menace` et `vie ≤ 0,45 − 0,15a` (0,375) |
| Repli (trop près et blessé) | `vie ≤ 0,30 − 0,15a` (0,225) |
| Repli préventif | `d ≤ 1` et `vie ≤ 0,50`, ou `d ≤ 10` et `vie ≤ 0,25` |

- « Trop près » : `d < 2` (`MIN_SAFE_DISTANCE`). Portée de menace : PM de l'ennemi + portée max de son arme.
- Une puce de **soin** n'est candidate que si le profil l'autorise et que le seuil « Soin » ou « Soin si menace » est atteint ; un
  **bouclier**, que si le seuil « Bouclier » l'est.
- Sous le seuil de **repli** (profil autorisant le repli), `w` double : le plan préfère une case sûre et un recul après tir, et le
  recul sans tir est admis. `RETREAT_RISK_FACTOR` est heuristique, non calibré.

## Sortie de stagnation

Fichiers : `StagnationTracker.ts`, `TacticalStagnation.ts`. Évite de rester bloqué derrière un mur (minimum local de Manhattan).

- **Tour sans progrès** : ni dégâts infligés, ni nouveau record de proximité à l'ennemi le plus proche. Rester immobile ou osciller
  compte de la même façon.
- **Déclenchement** : `STAGNATION_TURNS` = 2 tours sans progrès, ennemis **immobiles** sur ces tours, et plan normal **bloqué** (ni
  tir, ni déplacement, ni protection) ou sortie déjà engagée.
- **Destination** : case atteignable dont la distance de **marche** vers une zone de tir est strictement plus courte (BFS inverse,
  613 cases au plus), même si Manhattan augmente, avec un danger ≤ celui de la case actuelle.
- À `p = 0` (`riskFree`), deux niveaux sous 75 % de mes PV : (0) zone de tir (je tire d'abord) ou danger ≤ celui de ma case,
  (1) toute autre case, choisie SEULEMENT si aucune case de niveau 0 n'est plus proche (repli compris).
- Sans case de niveau 0 plus proche (bande exposée plus profonde que mes PM), la marche peut finir exposée sans tir, pour que la
  passivité franchisse la frontière ; le journal l'indique (`exposed: no closer cell`). Sinon maintien, motivé dans le journal.
- **Plafond d'opérations du BFS** : `OPS_BUDGET.STAGNATION_ROUTE` (0,10) par tour bloqué (le premier tour où la sortie agit compte
  1), multiplié par ce nombre, au plus `STAGNATION_ROUTE_MAX` (0,45), jamais au-delà de `searchGlobalCap()`. Coût réel non mesuré.
- **Repli** si le BFS s'arrête sur ce plafond : avancer vers la case atteignable la plus proche de la cible (Manhattan, mêmes règles
  de danger et de cases visitées). Le maintien « safety first » n'est annoncé que si un danger écarte une case plus proche.
- **Fin d'épisode** : dégât, record de proximité, tir réel prévu ou ennemi qui bouge. Les cases visitées pendant l'épisode ne sont
  pas revisitées pour progresser ; une retraite vers un danger strictement inférieur reste permise.
- Elle ne joue jamais avant le livre : elle ne sert qu'au plan conjoint.
- **Limites acceptées** : contre un ennemi qui alterne immobilité et fuite, le premier tir peut être retardé ; le plan B n'a pas la
  mémoire des cases visitées (`tests/stagnation-escape-fight-54940819.test.mjs`).

## Bornes du repli

| Borne | Valeur | Fichier |
|---|---|---|
| `TACTICAL_LIMITS` | 113 cases, 4 ennemis, 4 armes, 8 puces offensives, 3 protections, 30 PT, 100 000 unités de travail | `TacticalTypes.ts` |
| Arrêt de la recherche (relatif) | `OPS_BUDGET.TACTICAL_SEARCH` (0,60) des opérations depuis son entrée | `TacticalTypes.ts` |
| Arrêt de la recherche (global) | `searchGlobalCap()`, partagé avec le plan B ; le livre lit `bookSearchCap()`, plus bas à 1 M (voir « Budgets d'opérations » dans `docs/strategies.md`) | `ExecutionBudget.ts` |
| `RESERVE_LIMITS` | 4 ennemis, 4 armes, 8 puces, BFS de 500 cases, liste native de 613 cases, 8 cases en mode dégradé | `ReservePlan.ts` |

- Au-delà d'une borne (par exemple plus de 113 cases atteignables, soit dès 8 PM en terrain ouvert) : repli explicite sur le plan B.
  Une recherche interrompue garde le meilleur candidat **complet** connu, jamais une moitié de plan.
- Le plafond global ne limite pas l'exécution : un plan retenu s'exécute tant que le garde d'exécution le permet.
- La seconde recherche du boost de PM a son propre `Budget` (mêmes bornes : 0,60 depuis son entrée, `searchGlobalCap()`, 113 cases)
  et n'est lancée que sur un candidat. Coût en ticks de recherche sur les mondes de test : 4 à 5 × la recherche sans boost ;
  opérations réelles non mesurées (la ligne `[Boost] MP:` donne ticks et opérations en combat).

## Plan B (`ReservePlan.ts`)

Heuristique séquentielle, utilisée quand le plan conjoint est indisponible ou interrompu. **Pas un optimum.**

1. Bornes `RESERVE_LIMITS` ; recherche limitée à `OPS_BUDGET.RESERVE_SEARCH` (0,30) des opérations depuis son entrée et à
   `searchGlobalCap()`.
2. Attaque : **coût d'approche minimal** ; à coût égal, maximiser `min(PV cible, dégâts nets × tirs) − w × danger` (dégâts nets des boucliers de la cible : un item
   entièrement absorbé n'est pas un tir candidat). Un seul item offensif choisi (la suite des tirs vient après) ; une puce offensive seulement si elle est utilisable depuis la case actuelle, hors de sa zone d'effet (`selfHitRadius`),
   relancée tant que les PT le permettent si son cooldown de base est nul. Boost décidé ensuite, annoncé dans le plan et lancé avant
   l'attaque (voir « Boosts »).
3. Sans attaque : progression ou couvert si `G − w × danger` bat le score de rester ; danger inconnu → seul un progrès strictement
   positif.
4. Suite des tirs (`ReserveFollowUp.ts`), seulement si l'attaque a été jouée jusqu'au bout, sans refus ni déplacement subi : les PT
   qui restent, moins ceux des supports retenus, vont aux ennemis, tirs concentrés : la cible du coup d'abord, puis l'ennemi qui a le
   moins de vie, avec toutes mes armes et puces offensives (à cible égale, moins de PM puis plus de dégâts nets par PT). Depuis ma case ;
   si rien ne porte d'ici, une case de tir pour la cible du coup et les ennemis les plus proches (6 lectures au plus). Ni laser, ni zone qui me toucherait ; 12 actions au plus.
5. Supports (soin, bouclier) avec les PT restants, aux seuils de « Seuils du comportement ».
6. Repli final vers une case de danger connu strictement inférieur ; sans carte valide, `moveAwayFrom` l'ennemi le plus proche.

- **Après une marche** (`TacticalContext.startThreat` ; aucun code ne l'appelle aujourd'hui) : le plan B
  reçoit la carte de danger du début du tour avec l'état (tour, ennemis et leurs cases) où la marche l'a vue, recalcule MES cases
  atteignables et lit la carte case par case. Conditions : même tour, mêmes ennemis aux mêmes cases, carte complète, chaque case atteignable présente et finie ;
  sinon danger inconnu, jamais fictif.
- Cette carte reste juste après la marche : elle ne dépend pas de ma case (zones ennemies calculées en ignorant mon corps, ligne de
  vue où mon corps ne bloque pas ; test `reserve-after-walk`). Approximations : alliés et invocations non revérifiés depuis le
  calcul de la carte ; mon corps jamais obstacle pour l'ennemi (la carte surestime le danger, jamais l'inverse).
- Après la marche, la case de tir ne change pas (coût 0 en PM) ; seul le repli change. Journal : `danger modeled (all enemies; map
  of the turn start, after the walk)`. Effet en combat non démontré, non calibré.
- Laser d'arme : le tir est écarté si la ligne touche un coffre ou si `dégâts sur la cible + touches collatérales` ≤ 0 ; sinon ses
  dégâts valent ce total pour le classement ; même revérification avant tir que le plan conjoint. Pas d'optimisation de la visée.
- Recherche épuisée (`searchGlobalCap()` atteint, ou `RESERVE_SEARCH` depuis l'entrée) : mode dégradé, seules les
  `RESERVE_LIMITS.lateCells` = 8 premières cases natives sont vérifiées, sans recherche de progression.

## Boosts (`src/Brain/StrengthBoost.ts`)

Une puce est un boost de force (`BUFF_STRENGTH`, ou effet 38), de PT (`BUFF_TP`, 32) ou de PM (`BUFF_MP`, 31) : au plus une par type
et par tour (le plus grand gain), jamais tant que l'effet est actif. Force, PT et agilité sont des **composantes du plan**, PT
d'abord, agilité en dernier.

- **Plan conjoint** : 8 variantes au plus (aucun, PT, force, les deux, chacun avec ou sans agilité ; une seule sans boost prêt). PT
  du plan = PT − coûts + PT gagnés (partie entière du gain moyen) ; dégâts calculés avec la force boostée : le gain de ce tour est
  dans `U`.
- `F` = `FUTURE_TURN_WEIGHT` (0,75) × (durée − 1) tours pleins de l'arme du plan (force : gain % des dégâts de base ; PT : tirs
  entiers en plus), plafonné par 0,75 × les PV restants de la cible : un boost ne bat jamais le coup fatal.
- **Plan avec tir** : pas de boost sous `MIN_LIFE_RATIO_FOR_BOOST` = 50 % de PV. **Plan sans tir** : boost seulement si `F > 0`
  (durée ≥ 2) et si l'ennemi le plus proche est à portée max de mes armes + 2 × mes PM + ses PM.
- Sans tir seulement, `F` de PT = le meilleur de trois scénarios de portée en maximum exact (`planShots`) : arme, puces offensives
  prêtes de cooldown de base 0 ou 1, arme + puces. Crédit optimiste assumé.
- **Plan B** : avec un tir d'arme, gain net du modèle à une arme (`boostNetDamage`, `tpBoostNetDamage`) > 0 et PV ≥ 50 % ; les tirs
  prévus sont réduits d'autant. Sinon, règle « sans tir » avec les PT que ni l'attaque ni les supports n'emploient.
- **Agilité** (`BoostVariant.agility`, `pickAgilityBoost` ; `BUFF_AGILITY` ou effet 41) : variante du plan conjoint, **choisie ou
  refusée par le score**. Possible si aucun effet d'agilité n'est actif, gain ≥ 1, `canUseChip` sur moi (erreur native = non
  utilisable), coût ≤ PT − coûts des autres boosts **sans compter les PT gagnés** (`tpGain` = 0).
- Agilité, gain = `agilityCritGain` = 0,3 × agilité / 1000 de dégâts moyens (plafonné à 100 % de critique) : ce tour `U` × gain (nul
  si le tir tue la cible) + `F` = 0,75 × (durée − 1) tours de tirs entiers de l'arme du plan × gain, dans le même plafond que les
  autres boosts (0 si tour condamné).
- Agilité sans tir : même règle que les autres boosts (`idleBoosts`, ennemi à portée, `F` > 0). Sous 50 % de PV : seule variante de
  boost permise. Tour 1 sans arme équipée et plan sans arme : 1 PT gardé pour `equipOpeningWeapon`. Lancée après PT et force, avant
  protection et tirs ; jamais en plan B.
- **Boost de PM** (`TacticalPlan.mpBoost`, `decideMpBoost`, `decideFleeMpBoost`, `TurnObservation.mpBoostCandidate` ; gain =
  partie entière ≥ 1) : composante du plan, première action exécutée. Rien n'est lancé avant la recherche ; après la recherche sans
  boost, le planificateur demande un candidat à l'observation (lecture seule).
- `unlock` (`decideMpBoost`) si : puce prête et utilisable sur moi ; PV ≥ 50 % ; cases du tour non tronquées, sans case de tir native
  d'une arme ou puce offensive prête payable ; zone à PM + gain non tronquée, ≤ 113 cases, avec une case de tir d'une arme payable
  après le boost (+ 1 PT si non équipée) ; opérations sous `searchGlobalCap()` (`hasSearchRoom`).
- Sinon `flee` (`decideFleeMpBoost`) si le meilleur plan sans boost a un danger ≥ mes PV : mêmes gardes (puce, cartes, 113 cases,
  opérations), sans condition de tir ni de PV.
- Le candidat porte la zone à PM + gain et SA carte de danger (`EnemyMemory.threatMapFor`). **Seconde recherche** complète
  (`evaluate` avec `Frame` : PM + gain, PT − coût, zone et danger boostés ; listes natives réutilisées ; aucun effet de bord sur la
  stagnation ; prochain tour à PM + gain si durée ≥ 2).
- Le plan boosté remplace le plan sans boost seulement s'il le **bat strictement au même score** (danger des cases débloquées et
  fuite compris). Référence : le score du plan sans boost, sinon celui du meilleur plan sans action. Tour condamné : tuer d'abord.
  Plan boosté avec tir refusé sous 50 % de PV ; erreur, limite ou absence de plan de la seconde recherche : plan sans boost gardé.
- Ligne `[Boost] MP:` (`PLANNING`) : scores, dangers, motif, ticks de la seconde recherche (et opérations si `System`). Un plan
  boosté qui reste sur place (boost seul) est possible : il vaut par `N` à PM + gain.

## Limites du repli

- Une seule cible et une seule case de tir par plan, pas de tir-déplacement-tir. Le repli applique `riskWeight`, les seuils de vie
  ci-dessus et `TacticalScore.protections` (bouclier × (1 + ma résistance actuelle), sans durée ni boost de résistance).
- Critiques : seul le gain d'un boost d'agilité est crédité ; l'agilité de base n'entre ni dans le score ni dans `m` (75 % des PV).
- `N` : l'ennemi bouge en réalité (la promesse d'un tir peut ne pas être tenue) ; les items d'une case peuvent demander des cases de
  tir différentes ; un item hors de portée de ma zone ce tour, inabordable, en cooldown ou de cooldown de base > 1 n'est pas compté ;
  `U_max` comprime `N` ; `N` et `F` s'additionnent sans plafond commun.
- `KILL_MARGIN`, `LETHAL_PENALTY`, `RETREAT_RISK_FACTOR`, `FUTURE_TURN_WEIGHT`, `NEXT_TURN_WEIGHT`, posture, passivité et sa marge :
  non calibrés. Tour condamné : estimation, pas une certitude ; hors de ce cas, le boost sans tir reste plafonné à 0,75 × PV de la
  cible (`tests/doomed-turn-fights.test.mjs`).
- Recul sans tir refusé : la case finale est plus exposée (rejeux `tests/doomed-turn-fights.test.mjs`, garde-fous
  `tests/retreat-filter-safety.test.mjs`) ; effet en combat non mesuré ; l'avance sans tir s'expose de même sans infliger de dégâts.
- Boost de PT : le plan suppose les PT gagnés dès le lancer (gain moyen) ; sinon ses derniers tirs sont annulés par leurs contrôles.
- Boost de PM : la fuite se déclenche si le danger du meilleur plan sans boost ≥ mes PV (seuil non calibré) ; PM supposés gagnés dès
  le lancer (sinon arrêt du plan, PT perdus) ; un boost de PM seul, valorisé par `N`, peut être choisi sans tir.
- Une puce planifiée remet la stagnation à zéro même si elle est refusée à l'arrivée (le même plan peut se répéter).
