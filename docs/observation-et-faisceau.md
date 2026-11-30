# Observation du tour, faisceau et exécution

Ce document décrit ce que fait l'IA principale (`src/Brain/BookTurn.ts`, lancé par `Main/Kassbi_Book.ts`) à chaque tour, dans l'ordre : observer,
construire les plans, choisir, exécuter. Les valeurs chiffrées sont celles du code ; elles sont heuristiques et n'ont
pas toutes été calibrées en combat. Les seuils et la stratégie en vigueur sont dans `docs/strategies.md`.

## 1. Observation du tour

### Ce qui est observé

`observeTurn` (`src/Brain/TurnObservation.ts`) s'exécute au début du tour, avant toute décision. Ordre des étapes :

1. **Ennemis** : un ennemi vu pour la première fois est identifié (nom, niveau, PV max, armes et puces connues). À chaque
   tour, la mémoire (`EnemyMemory`) note les armes et puces qu'il vient de montrer, sa posture (combien de tours il a
   attaqué, avancé, reculé, soigné, protégé), le dernier coup qu'il m'a porté (montant, arme ou puce supposée) et le cumul
   des dégâts qui lui sont attribués sur tout le combat (effet dont il est le lanceur, ou perte de PV quand il est seul ennemi
   vivant ; avec plusieurs ennemis, un coup instantané n'est attribué à personne, mais l'ennemi devient **suspect** s'il a un item
   offensif connu et pouvait m'atteindre : PM du tour qu'il vient de jouer + portée max ≥ distance ; une invocation suspecte redevient une cible).
2. **Coffres** : les coffres vivants sont suivis à part. Ils ne sont jamais comptés comme ennemis.
3. **Cases atteignables** : moi avec mes PM du tour ; un allié ou un ennemi avec ceux de son prochain tour (`nextTurnStats`) : son total
   (`maxMP`, ou `mp` qui le vaut hors de son tour) moins ses boosts de PM auto-lancés à `turns` = 1, qui tombent au début de son tour.
4. **Carte de danger** : pour chaque case que je peux atteindre, une estimation des dégâts que les ennemis pourraient m'y infliger au tour
   suivant, avec les PT, la force et la puissance de leur prochain tour (même règle que les PM). Elle est calculée à partir des cases atteignables des
   ennemis, de leurs armes et puces connues prêtes à son prochain tour (recharge du moteur `currentCooldownOf` ≤ 1, sinon recharge suivie ≤
   1) et de la ligne de vue. Seuls comptent les effets qui m'atteignent (ni au seul lanceur, ni hors de leurs cibles) : dégâts × (1 + force / 100) × (1 + puissance / 100), poison d'une arme ou d'une puce (Venin, double_gun) pour son seul 1er tick, avant mon prochain tour : × (1 + magie / 100) × (1 + puissance / 100), les suivants à part (`later`) ; force et magie négatives comptées 0.
   Une vulnérabilité posée sur moi (bouclier négatif : fusil à pompe, neutrino, shuriken) relève chaque coup qui la suit, cumulée si l'effet est cumulable ; les lancers de l'ennemi sont pris dans leur meilleur ordre. Un item de zone menace aussi une case par sa case visée voisine (Éclair : × 0,8 à 1 case, moteur `1 − 0,2 × distance`). Le danger des coffres y est
   ajouté. Dans le moteur, une entité vivante bloque la vue (sauf l'appelant) : la ligne de vue d'une paire (case de tir, case visée) n'est
   gardée en cache que tant que les entités vivantes autres que l'appelant restent sur leurs cases. Le cache sert ainsi aux cartes d'un
   même tour (carte du tour, zone à PM + gain, zone visée) et il est vidé au tour suivant, au tour d'un bulbe, ou quand une entité est
   déplacée, invoquée ou tuée. La carte qu'un chef calcule pour un allié en fin de tour est vue depuis l'allié : les zones ennemies et la
   ligne de vue ignorent le corps de l'allié (il quittera sa case), pas celui du chef (`Field.lineOfSight` avec l'allié en entité ignorée).
5. **Affichages** de la zone accessible, du danger et de la zone visée : coupés par défaut, car ils coûtent beaucoup
   d'opérations (290 000 à 690 000 pour la zone visée).
6. **Stagnation** : compte les tours consécutifs sans tir ni progrès ; PV, distance au plus proche et nombre d'ennemis sont ceux des cibles (`targetEnemies`), les positions ceux de tous les vivants.
7. **Historique** : ouvre la ligne du tour dans l'historique des actions.

Chaque étape est protégée séparément. Si l'une échoue, l'erreur est journalisée et le tour continue : la collecte de
données ne doit jamais empêcher de jouer. La liste des ennemis vivants n'est demandée au jeu qu'une seule fois par tour.
Les caractéristiques fixes d'une arme ou d'une puce (`features`, coût, portées, type de lancer, zone, ligne de vue, utilisations,
recharge de base), accesseurs natifs facturés à chaque accès, sont lues une fois par item et par combat (`ShotPlan.featuresOf`, `infoOf`).

Si les cases atteignables ou la carte de danger sont tronquées (trop de cases), le livre ne joue pas ce tour-là et le
plan de repli (`planAct`) prend le relais.

### Ce qui est journalisé et comment

Toute sortie passe par une seule fonction, `log(texte, contexte)` (`src/Toolbox/Logger.ts`) :

- Chaque ligne appartient à un **contexte** : `movement`, `strategy`, `combat`, `weapon`, `armor`, `chip`, `planning`,
  `memory`, `reachable`, `threat`, `operations`, `speech`, `error`, `system`, `debug`, `team_message`, plus les trois contextes
  d'affichage (`accessible_zone`, `danger_zone`, `target_zone`).
- Un contexte inactif n'écrit rien. Le texte peut être donné sous forme de fonction : elle n'est exécutée que si le
  contexte est actif, ce qui évite de payer le formatage inutilement.
- La configuration est installée par `new LeekProfile(...)` (`LeekProfile.ts`) : tout est actif sauf les trois contextes d'affichage, activés par `.showAccessibleZone()`, `.showDangerZone()`, `.showTargetZone()` ; `.showTeamMessages(false)` coupe `team_message`.
- La sortie va à `console.log`. Les erreurs (contexte `error`) sortent en rouge et les messages d'équipe (`team_message`) en vert
  foncé (RVB 0, 100, 0) via `Debug.log(texte, couleur)` ; une couleur explicite l'emporte, sans `Color.rgb` la ligne sort sans couleur.
- `log` ne lève jamais d'exception : un journal ne doit pas interrompre un tour.
- Seul `Logger.ts` appelle `console.log` ou `Debug.log` ; un test (`logging-policy`) le vérifie.

Lignes écrites pendant l'observation :

| Ligne | Contexte | Sens |
|---|---|---|
| `[EnemyMemory] Identified <nom> (#id) lvl, PV, armes, puces` | memory | première apparition |
| `[EnemyMemory] <nom> observed: ...` | memory | arme ou puce vue pour la première fois |
| `[EnemyMemory] <nom> stance ... (attack, approach / flee, heal, shield)` | memory | comptes par type d'action |
| `[EnemyMemory] <nom> hit N with X (source)` | memory | coup reçu ; la source dit si l'objet est supposé (`inferred`) |
| `[EnemyMemory] <nom> may have hit me (...)` | memory | devenu suspect : perte non attribuée, item offensif à portée |
| `[Reachable] me:N (PM)` | reachable | nombre de cases atteignables |
| `[Threat] N/M cells, danger max, min, safest, ...` | threat | résumé de la carte de danger ; `TRUNCATED` si incomplète |
| `[Observe] ops: memory <a>, reachable <b>, threat <c>` | operations | coût de l'observation (`observeTurn`) : ennemis et coffres, cases atteignables, carte de danger (l'affichage des zones, inactif par défaut, compte dans `threat`) ; une ligne par tour de poireau, aucune au tour d'un bulbe ; 0 hors jeu |

Lignes écrites ensuite, pendant la planification, l'exécution et en fin de tour :

- `=== KASSBI BOOK TURN START ===` et `END` (contexte `system`), puis, au tour 1 seulement, `Version : <commit> — <ligne Version: du commit, sinon le sujet>` juste après le début : la constante `DEPLOYED_VERSION` de `src/DEPLOYED.ts`, que LWGarden réécrit à chaque PUSH (`locale (non déployée)` hors déploiement).
- `[Book] ...` et `[Tactical] ...` (contexte `planning`) : voir les parties 2 et 3.
- `[History] T<tour> TP <utilisés>/<dispo> MP <utilisés>/<dispo> dealt <n> taken <n> passive <n> | <action>:<résultat>:<dégâts>`
  (contexte `combat`) : ce que le tour a réellement fait. Un `-` veut dire dégâts non mesurables, un `?` appel sans retour.
- `Operations: utilisées/max (pourcentage)` (contexte `operations`) : coût du tour.
- `RAM: utilisée/max (pourcentage)` (contexte `operations`, `logTurnRam`) : toute dernière ligne du tour, juste après `Operations:` ;
  valeurs brutes de `System.usedRAM` / `System.maxRAM`, pourcentage à une décimale ; `RAM: 0/0 (0.0%)` si `System` est absent ou incomplet.
- `[Bulb] #<id> ops: entry <E>, end <F>/<max> (<p> %), leader ended at <X>` (contexte `operations`, `logBulbOperations`) : seule ligne
  d'opérations du tour d'un bulbe, écrite dans le `finally` de `playBulbTurn`, même si le tour lève. Le bulbe joue dans le module de son
  invocateur : son compteur part du report hôte du poireau et des bulbes précédents de la manche. `E` : compteur lu à l'entrée (juste
  après la levée de la réserve des plans d'alliés) ; `F` : à la fin ; `p` : `F` sur `max`, une décimale ; `X` : compteur lu à la fin du
  tour du poireau de ce module au même tour de combat (`noteLeekTurnEnd`, juste avant `Operations:`), `?` sinon. Début figé jusqu'à
  `(<p> %)` (lu par `FightSummary`) ; jamais `Operations:` ni `TURN END`, que `FightSummary` attribuerait au tour du poireau.
- `SEARCH CUT [origine] cause=... ops=...` (en rouge) : une recherche a été coupée par un plafond. Une ligne par coupure.
- `[Team] message from #<auteur> type <type>: <paramètres JSON>` (contexte `team_message`, vert foncé) : au tour d'un suiveur ou
  d'un bulbe (`followerPlanning`, `logTeamMessages` de `Team/TeamChannel.ts`), chaque message rendu par `Network.getMessages`, les nôtres
  comme les autres (`?` : type non numérique), une fois par entité et par tour ; sans canal, `[Team] messages: no message channel` ;
  rien si aucun message. Ordre ou plan lu sur le tableau du module (bulbe) : `[Team] message from #<chef> (board): <paramètres JSON>`,
  le contenu que le message aurait porté (`encodeOrders`, `encodePlan`). Contexte coupé : les messages ne sont même pas lus.
- `[Team] profile of #<auteur> announced: attack 1, kill 0.5, …` (contexte `strategy`) : annonce de profil d'un poireau allié
  (`exchangeProfiles`, `Team/TeamProfiles.ts`), écrite quand le profil gardé pour cet auteur est nouveau ou change, pas à chaque tour.

Ces lignes sont ce que lit `python LWGarden/src/FightSummary.py --fight <id> --turns`.

## 2. Construction du faisceau et choix du plan

Le « faisceau » (beam) est une recherche qui garde seulement les 5 meilleures suites d'actions à chaque niveau, au lieu
d'explorer toutes les possibilités. Code : `BookPlanner.ts` (préparation), `BookBeam.ts` (recherche),
`BookObjective.ts` (score), `CombatBook.ts` (table de combos).

### Préparation

- **Avant le livre** : après `PASSIVE_APPROACH_TURNS` = 3 tours passifs (`StagnationTracker.passiveTurns`), `passiveApproach` (`PassiveApproach.ts`) joue une route de marche vers une zone de tir (`stagnationEscape` : danger < `PASSIVE_DANGER_LIFE_FRACTION` x mes PV ; hors zone de tir, une case plus exposée que la mienne seulement faute de case conforme plus proche)
  et saute la recherche du livre ; sans case sûre plus proche, ou déjà en zone de tir, le livre joue.
  Arrivé en zone de tir avec des PT, `planAct` tire : `{ reachable: null, threat: null, startThreat, hitMe }` (cases atteignables et carte du tour périmées par la marche).
  `startThreat` = la carte de danger du DÉBUT du tour et l'état (tour, ennemis et leurs cases) de l'approche (`TacticalPlan.state`) : le plan conjoint la refuse comme avant (aucun `reachable`),
  le plan B (`ReservePlan.ts`) recalcule mes cases atteignables depuis ma nouvelle case et lit la carte case par case (tour, ennemis aux mêmes cases, carte complète, toute case atteignable présente), sinon danger inconnu ;
  journal `[Reserve] start; danger modeled (all enemies; map of the turn start, after the walk)`.
  La carte ne dépend pas de ma case : zones ennemies calculées en ignorant mon corps (`EnemyMemory.enemyInputs`), ligne de vue où l'appelant ne bloque pas.
- Le livre ne joue que s'il y a au moins un ennemi vivant, que les cases et la carte de danger sont complètes et à
  jour pour ce tour, et qu'il reste assez d'opérations. Sinon il rend la main (`planAct`).
- **Cibles** (`livingTargets`, `Targets.ts`, même règle pour le plan conjoint, le plan B et l'approche passive) : tant qu'un ennemi non invoqué est vivant, une invocation (`instanceof Bulb`) à qui
  aucun dégât sur moi n'a été attribué et qui n'est pas suspecte n'entre pas dans l'état de départ : ni cible, ni ennemi le plus proche pour le progrès, ni
  ennemi à tuer pour gagner, ni dans la stagnation ni dans le compteur de duel. Elle reste un obstacle et son danger reste dans la carte. Ligne `[Book] summons not targeted`.
- **Alliés à soutenir** (équipe) : les poireaux alliés vivants (jamais un bulbe, jamais moi ; `BookOptions.allies`, `BeamEnv.allies`) :
  soignables s'ils sont blessés et que le profil permet le soin, boostables sinon aussi ; au tour 1 seulement.
- **Cible désignée** (équipe, `Team/TeamOrders.ts`) : un poireau suiveur (le chef élu est un autre poireau) lit l'ordre du chef
  (message de ce tour ou du précédent ; sinon règle locale : ennemi le plus proche du chef, à égalité le plus petit `id`). Si une
  case de tir native d'une arme ou d'une puce de dégâts prête sur cette cible est dans sa zone atteignable (`focusInReach`), le
  livre ne vise qu'elle tant qu'elle vit dans l'état simulé (`BookOptions.focus`, `BeamEnv.focus`) ; sinon il choisit librement.
  L'état de départ garde tous les ennemis éligibles : sa mise à mort ne gagne pas tant qu'un autre vit, les autres bougent et se
  soignent aux tours simulés, et leur danger reste (avant : état réduit à elle, la tuer comptait comme une victoire). Morte au tour
  réel ou simulé, le ciblage redevient libre, comme à l'exécution (`[Team] follow leader … free targeting`) : une suite peut alors
  viser un autre ennemi. Lignes `[Team] follow leader #… : focus #… (message | local rule), in reach | out of reach` et
  `[Book] team focus`. Le chef, et Kassbi seul, ne sont pas restreints. Borne `enemies bound` : ennemis visés au tour réel (la cible
  désignée seule).
- L'**objectif** de score est fait des poids du profil (`LeekProfile`, `objectiveOf` ; ceux de Kassbi : `DEFAULT_PLAN_WEIGHTS`).
- L'**état de départ** contient ma case, mes PV, PT, PM, les temps de recharge de mes puces, mes bonus actifs, les ennemis
  (case et PV), l'arme en main et, avec une puce d'invocation, mes bulbes vivants (`summoner`, case, recharges de leurs puces ; ils
  jouent un tour simulé par tour, contrairement au bulbe que le faisceau invoque, valorisé en moyenne).
- **Bulbe** (`BookSummon.ts`, seulement avec une puce d'invocation) : modèle tiré de la puce (`bulbStats` à mon niveau, formule du
  moteur ; `bulbChips` : puces à dégâts dans une table de combos à ses caractéristiques, soins purs et boosts qu'il lance sur un
  poireau allié ; ses boucliers, sur lui seul et à poids nul, sont ignorés), et poids du profil des bulbes (`BookOptions.bulbProfile`,
  sinon le mien). Sans `bulbStats`/`bulbChips` ou sans `summon` : pas d'invocation candidate (`[Book] summon: … not modeled`).
- La **table de combos** est calculée une fois par état de statistiques : pour une distance, une ligne de vue, un
  alignement, un nombre de PT et les puces disponibles, elle donne directement le meilleur enchaînement d'armes et de
  puces et ses dégâts nets des boucliers de la cible. Le faisceau lit cette table au lieu de recalculer les tirs. Une puce de
  zone qui toucherait le lanceur n'y figure pas aux distances où je serais dans sa zone (`selfHitRadius` : Éclair, 1 case).
  Chaque puce de zone a aussi un **item d'éclaboussure** par distance de sa zone (`withSplashItems` : Éclair × 0,8), hors du
  masque par défaut : il n'est ajouté à la lecture d'un couple (case de tir, ennemi) que si le tir direct est refusé parce que
  je serais dans la zone ou que l'ennemi est caché, et qu'une case voisine T convient (`BookAim.ts`, mémoïsé par couple, voir
  `docs/strategies.md`, « Puces de zone »).

### Un niveau de recherche = un tour simulé

Pour chaque tour simulé, à partir de chaque état du faisceau :

1. **Candidats** : pour chaque case atteignable, chaque ennemi et chaque variante de boost (aucun boost, force, PT,
   agilité, PM), on lit le combo dans la table, une fois par classe de case (distance, ligne de vue, alignement) et non
   par case. Sans tir possible, un candidat par case et par variante de boost (contre l'ennemi le plus proche). Cible désignée vivante dans l'état : elle
   seule est cible d'un tir principal, du candidat sans tir et du progrès (les autres ennemis sont sautés avant tout travail compté) ;
   sa suite peut viser les autres, puisqu'elle est alors morte. Au tour 1, chaque candidat
   est construit en étape. Aux tours simulés, les candidats sont notés sans être construits (même calcul ; sans tir, une
   note par case) et seuls sont construits ceux que la sélection ou le raffinement peuvent lire : les 5 meilleurs, le
   meilleur des 5 meilleurs groupes d'actions et celui des 12 groupes raffinés ; le repli part de toutes les cases de
   tir du groupe et relit le danger que la boucle a calculé pour chaque case (résultat identique, `tests/book-beam-equivalence.test.mjs`). Au tour 1, de chaque case d'où une puce prête atteint
   un poireau allié (portée, forme de lancer, ligne de vue), le candidat « soin de cet allié » (puce de soin pur, allié blessé) ou
   « boost de cet allié » (puce de boost de force, PT ou agilité non lancée sur moi par la variante, valeur > 0) est construit aussi
   (combo relu avec les PT restants), dans son propre groupe d'actions. Valeur d'un boost (`AllySupport.ts`), sur `durée` tours de l'allié (l'effet tombe au début du tour du lanceur ; lanceur bulbe : tour t × survie S(t)), 0 si la caractéristique est déjà boostée : tour t = dégâts prévus de son t-ième tour simulé × gain / (100 + force de ce tour), si le livre a rendu son plan
   dans ce module ce tour (`notePlannedDamage`, depuis `TacticalPlan.later.planned` : le chef pour ses bulbes) ; sinon (autre poireau, plan hors livre, au-delà des tours simulés, recherche du chef) contact : tours t ≥ s = max(1, ⌈(distance − portée) / (ses PM + PM ennemi)⌉), × 0,33 × gain d'un tour (meilleur item répété dans ses PT, le plus grand `tp` vu).
   **Achever puis entamer** (`FollowUp`, à tous les tours simulés, notation élaguée comprise) : quand un tir tue sa cible A avec la marge
   de 10 % sans gagner, chaque autre ennemi vivant B que la même case touche donne un candidat de plus : le combo le moins cher qui
   achève A (plus petit nombre de PT de la même ligne de table, recherche dichotomique), puis le meilleur combo sur B avec les PT qui
   restent (table de B, sa classe de case et son éclaboussure ; arme en main : la dernière tirée sur A ; items tirés sur A exclus, même
   si `maxUses` en permettait un 2e lancer : hypothèse prudente). Lectures mémoïsées par (lecture de A, classe de case de B) ; aucune
   lecture sans ennemi achevable. Le candidat ordinaire (tout sur A) reste en concurrence ; pas de suite avec un soutien d'allié.
2. **Évaluation** d'un candidat (`stepOf`) :
   - dégâts utiles = dégâts du combo, avec critiques espérés, plafonnés par les PV de la cible ; avec une suite, dégâts sur A + dégâts
     sur B, chacun plafonné par ses PV (`TurnOutcome.killed` : la part des cibles tuées, seule base de la prime de mise à mort) ; tour
     gagné (`wins`) si la cible (et B) meurt avec la marge et qu'aucun autre ennemi ne reste hors des invocations des morts (tuées avec leur invocateur, `BeamEnv.summoners` ; invocateur inconnu : elle reste) ; pas de suite sur une invocation de A ;
   - danger de la case finale = carte de danger (somme des ennemis vivants au tour réel, coffres compris) moins la part de chaque
     ennemi mort de l'état simulé (`ThreatMap.breakdownAt`, `BeamEnv.partAt`) ; si le tir tue sa cible sans gagner (avec la même marge
     de 10 % que la victoire), sa part et celle de ses invocations (mortes au tour simulé suivant) sont retirées aussi, comme pour la
     cible de la suite : un mort ne frappe plus. C'est le danger affiché (`TurnStep.danger`, plan, messages d'équipe) ; soin, bouclier et
     invocation ajoutés relisent celui d'avant la mise à mort (leur combo, relu à PT réduits, peut ne plus tuer) ;
   - danger exposé = ce danger, moins les boucliers lancés ce tour et ceux encore actifs (`SimState.shields`, durée et consommation simulées) ; 0 si le tir tue le dernier ennemi
     (avec 10 % de marge) ;
   - le candidat est **létal** si le danger exposé atteint mes PV (soin compris) ; il reçoit alors une pénalité de
     `survie × (1000 + excès)` et, au classement des étapes comme des enchaînements, passe après tout candidat qui ne l'est pas :
     un tour 1 mortel n'est choisi que si tous le sont. Un tour gagné n'est jamais létal (rien d'exposé).
3. **Score d'un tour** (poids de Kassbi) :
   `1 × dégâts + 0,5 × soin (le mien et celui d'un allié) − 0,5 × danger exposé + 0,5 × dégâts des cibles tuées`, et `+ 1,25 × progrès vers
   l'ennemi` seulement si le tour n'inflige aucun dégât ; dégâts et prime sans les PV regagnés par le soin simulé qu'ils retirent (`TurnOutcome.regained`, `killed`). La pénalité létale s'ajoute dans tous les profils.
4. **Raffinement** : les candidats sont regroupés par ensemble d'actions (même cible, même combo, même boost). On garde
   les 12 meilleurs groupes, classés sur leur potentiel (danger final supposé nul). Pour chacun on cherche :
   - la **meilleure case de recul** : la case de moindre danger atteignable avec les PM qui restent après le tir (sans la part de la
     cible si le groupe la tue sans gagner, ni celle de la cible de la suite tuée avec la marge ; le nom du groupe contient les deux
     couples (cible, combo), ses membres ont donc les mêmes morts) ;
   - le meilleur **soin ou bouclier** à ajouter, si le profil l'autorise (les PT manquants sont pris à la suite d'abord, B relu avec les
     PT qui restent après A ; si le combo qui achève A n'est plus payable, A seul est relu, sans suite ; même règle pour l'invocation) ;
   - la meilleure **invocation** (`bestSummon`), dernière action depuis la case finale : puce prête, PT (le combo est relu avec les
     PT restants, soin/bouclier et soutien d'allié compris), place dans la limite d'équipe du moteur (8 invocations vivantes), case
     valide (portée, motif, libre, ligne de vue), jamais sur un tour qui gagne. Le bulbe n'est PAS joué : la case est la première, dans
     l'ordre non mortelle pour lui (danger sans les morts de mon tour < ses PV), puis la plus proche d'un ennemi vivant, puis l'ordre
     (mémoïsée par état, case finale et ennemis vivants), et sa valeur est la MOYENNE `N_eff × V̄` (`BookSummonValue.ts`, `summonValue`),
     ajoutée au score de l'étape : mêmes entrées, même valeur à toute profondeur. `N_eff = Σ S(k−1)`, k = 1 à `SUMMON_HORIZON` (4) :
     3,1 tours de bulbe (survie `BULB_SURVIVAL` : 1 ; 0,88 ; 0,63…). `V̄ = max(((cycle − 1) × (soin + caillou) + protéine) / cycle,
     soin + caillou)`, en points avec MES poids : soin = `selfHeal` × 0,48 × min(bandage, manquants / N_eff + dégâts encaissés par tour)
     (jamais au-delà de mes PV manquants), caillou = `attack` × 0,13 × dégâts d'un lancer, protéine = `attack` × 0,33 × tours couverts (2)
     × mes dégâts par tour à PT pleins (`allyTurnDamage`) × gain / (100 + ma force), 0 si déjà boostée ; un bulbe déjà vivant : le caillou seul. Leurs
     dégâts sur l'horizon, en PV, au plus la somme des PV ennemis après mon tir (`lives` de `summonOf`), sinon réduits d'un même facteur.
5. **Sélection** : on garde les 5 meilleurs candidats de clés distinctes, en prenant d'abord le meilleur de chaque
   groupe d'actions. Cela évite qu'un plan qui investit (un boost par exemple) soit éliminé avant d'avoir payé.
   Au **tour joué** seulement (`betterPlayedStep`, niveau 1 complet ou coupé par le budget), deux rangs passent avant le score : étape
   non mortelle d'abord, puis étape qui **gagne le combat** (`outcome.won`, `wins` ci-dessus, marge de 10 %). Le combat
   s'arrête dès qu'une seule équipe vit : rien de ce qu'une autre étape promet (soin, invocation, progrès, tours simulés) ne vaut après.
   Une mise à mort sans la marge n'est pas promue, et les tours simulés gardent l'ordre du score (`betterStep`).
   Entre deux étapes gagnantes (`betterWin`) : d'abord celle dont le **jet minimal** tue (`TurnStep.certain` : par lancer, chaque feature à
   sa valeur minimale `BookItem.lows` × (1 + force / 100), sans critique, boucliers de la cible retirés à chaque coup (négatifs : vulnérabilité, le coup gagne), arrondi ; poison pur : 0 ;
   avec une suite, chaque cible), puis le moindre danger de la case finale, la plus grande marge moyenne (dégâts moyens × critiques / PV), le
   moins de PM, puis le score. Ni le score d'abord (un soin n'y vaut plus rien), ni le moins de PT (ils ne servent plus).

### Passage au tour simulé suivant

Pour chaque candidat gardé, on calcule l'état suivant (PT et PM du tour = `maxTP` / `maxMP` moins les boosts actifs, plus ceux encore actifs ou lancés ; jamais le reste du plan : un PT déjà dépensé ne compte pas ; sans `maxTP`, `tp`, et le livre est dimensionné de même) : ma case finale, mes PV (− 50 % du danger exposé et du poison qui tombe à ce tour, `nextPoison`, + soin), les
temps de recharge (puces de la suite comprises), les bonus restants, les PV de la cible (et de la cible de la suite), l'arme en main
(la dernière tirée, suite comprise), et la nouvelle case des ennemis. Mes bulbes DÉJÀ SUR LE TERRAIN jouent avant les ennemis,
juste après moi (le dernier invoqué d'abord, comme le moteur), un tour léger de leur livre avec LEURS poids (`playSimBulb`) : cible
désignée (ma cible si elle vit, sinon l'ennemi le plus proche de ma case finale) si une puce à dégâts prête l'atteint, sinon chaque
ennemi ; cases candidates : la sienne, en avançant vers chaque cible ou vers moi ; sur chacune, soins (moi si blessé ; autres poireaux
au tour 1) et boosts lançables d'ici, puis le meilleur combo de dégâts avec les PT restants ; case non mortelle pour lui (danger de ma
carte, sans les ennemis morts après mon tour, < ses PV) d'abord, puis score, PT, PM. Leurs dégâts retirent des PV aux ennemis, leur soin m'en rend, leur boost sur moi devient
un bonus de mes tours suivants pendant toute la durée de l'effet (protéine : 2 tours, il tombe au début du tour du bulbe T + 2 ; avant : durée − 1) ; la valeur de leur tour pour moi (`bulbValue`) s'ajoute au score du tour, au même
poids. Un bulbe simulé ne meurt pas. Le bulbe invoqué dans l'enchaînement entre tel quel dans l'état suivant (`id` -1) : sa valeur
est déjà dans le score de l'étape, il n'est jamais joué. Par hypothèse, un ennemi
**avance vers moi de tous ses PM** (il recule s'il est classé `defensive` ET a fui à son dernier tour observé, `EnemyStanceReport.retreating` : un soigneur immobile n'est pas imaginé en fuite ; sinon il reste en place s'il ne s'est pas rapproché à ce tour, `approaching`) et ne se protège pas ; vivant, il regagne à chaque phase adverse son soin attendu
(`EnemyMemory.expectedHeal` : puces de soin connues, sagesse de base, cadence du cooldown ; mémorisé par ennemi tant que ses puces connues ne changent pas), plafonné à ses PV manquants,
gardés à part (`SimEnemy.regained`) : mes dégâts et ceux de mes bulbes les retirent d'abord, sans crédit ni prime. Hypothèse non vérifiée en combat. Le danger d'une case hors de la carte réelle est celui de la case connue la plus
proche, et la part de chaque ennemi aussi (`nearestKnownOf`, entrée mémoïsée par case) ; un ennemi mort (0 PV) n'y compte plus. La case d'un ennemi après son tour est mémoïsée par (sa case, ses PM, son id, ma case finale).

Le score d'une suite est la somme des scores de ses tours, pondérés **1, 0,6 et 0,4** : le tour réel compte plus que
les tours imaginés.

### Profondeur et budget

- Le niveau 1 est toujours complet. Les niveaux 2 et 3 sont toujours tentés ; seul le budget les borne (garde par parent,
  ci-dessous). La règle des 30 % (pas de niveau 3 au-delà de 30 % des opérations consommées, sauf boost en jeu) est retirée.
  Un niveau dont tous les nœuds à développer ont le même tour 1 (un seul nœud compris) n'est pas ouvert (`skipped level N: unanimous
  turn 1`) : seul le tour 1 est joué, et tout nœud du niveau descend de ce faisceau. Plan et score journalisé viennent alors du niveau précédent.
- Exception : si le meilleur nœud du niveau 1 a un tour 1 gagnant, la recherche s'arrête là (`skipped level 2: turn 1 wins the fight`,
  profondeur 1). Son nœud n'a plus d'ennemi vivant, il n'accumule plus rien, et le rang de victoire le garde premier : les niveaux
  suivants ne changeraient pas le plan. Les autres nœuds gardent leur note du niveau 1 ; ils ne servent que si le contrôle du laser écarte le plan.
- Le faisceau dispose de `BOOK_SEARCH_FRACTION` (`BOOK_DUEL_SEARCH_FRACTION` en duel ; `BookBudget.ts`) des opérations du tour ;
  le livre ne dépasse pas `bookSearchCap()` (`ExecutionBudget.ts`) : `OPS_BUDGET.SEARCH_GLOBAL`, ou 1 − 100 000 / maximum s'il est
  plus petit (dès 1 M : 0,90 à 1 M, `BOOK_END_MARGIN`), moins la réserve du chef. Les autres recherches lisent `searchGlobalCap()`.
- Garde par parent (`runBeam`) : un niveau n'est ouvert que si le reste couvre le coût mesuré d'un nœud du niveau précédent
  (× `NODE_COST_MARGIN`, 1,0 ; avant 0,55, qui fixait d'avance le nombre de nœuds). Ses parents sont développés dans l'ordre
  du faisceau ; avant chacun, le niveau s'arrête si le reste ne couvre plus le plus cher déjà développé (ligne `SEARCH CUT …
  beam nodes bound (<nœuds du faisceau> > <parents développés>)`, sans coupure). Un niveau arrêté ainsi, ou coupé par le budget
  en cours, est gardé sur ses parents COMPLETS (tous leurs enfants) s'il en a au moins 2 ; avec un seul, le niveau précédent reste.
  Chaque coupure écrit une ligne `SEARCH CUT`. Un tour 1 coupé garde ses étapes déjà construites, sans jouer le tour de mes bulbes
  (aucun budget de plus après la coupure).

### Choix du meilleur plan

- Les nœuds sont classés (`selectNodes`, `BookBeam.ts`) : tour 1 non mortel d'abord, puis tour 1 gagnant (`outcome.won`), puis le
  score total, puis le danger du tour 1. Ni les PT ni les PM n'y entrent. Deux tours 1 gagnants : `betterWin`, comme au tri des étapes.
- Seul le **premier tour** de cette suite est exécuté. Au tour suivant, tout est recalculé avec l'état réel.
- Le premier tour est transformé en plan (`toPlan`) : cible (plan sans tir : la cible désignée, sinon l'ennemi le plus proche ; `state` :
  tous les ennemis de l'état, contrôlés par l'exécution), case de tir, armes et nombre de tirs (jusqu'à deux armes, `weaponSegments`), puces, protections,
  boosts, case finale, PM avant et après le tir, et la case visée de chaque lancer d'un item d'éclaboussure (`chipAims`, null : sur la cible) ;
  avec une suite, `followUp` (cible B, puces et leurs cases visées, segments d'arme, dégâts prévus) ; `tpUsed` et `usefulDamage` totalisent les deux.
- Contrôle du laser : le faisceau ne simule pas la ligne du laser. Le plan est écarté si la ligne touche un coffre ou
  si les alliés touchés coûtent plus que l'ennemi ne rapporte (dégâts de la cible du laser seulement). Un plan à deux armes dont l'une
  est un laser est écarté, comme une suite qui tire au laser (`[Book] follow-up with a laser: fallback`).
- Un tour 1 qui ne fait rien (ni tir, boost, soutien, soutien d'allié, invocation ni déplacement) est le verdict du score : il est rendu et
  exécuté comme un autre (cible : celle d'un plan sans tir). Le repli `planAct` ne joue que sans faisceau ou si tous ses plans sont écartés.

Lignes de journal (contexte `planning`) :

- `[Book] profile ..., depth N, ... cut / skipped` : profondeur atteinte et raison d'un arrêt.
- `[Book] enemy heal per simulated turn: <nom> #id <soin>` : ennemis de l'état dont le soin attendu est simulé (absente sans soigneur).
- `[Book] team focus <nom> #id: other enemies not targeted while it lives` : cible désignée, seule visée tant qu'elle vit dans l'état.
- `[Book] no beam: <cause>` : `planBeam` rend null (le repli joue). Causes : aucun ennemi visé, zone ou carte absente ou périmée (case, PM, tour, entité), cases de la carte ≠ zone,
  plus de place pour exécuter, danger d'une case inconnu, non fini ou négatif. Bornes et données tronquées : ligne rouge `SEARCH CUT`.
- `[Book] ops: prepare ..., beam ..., levels 1:1n/96000 (cand 41000, retreat 30000, support 9000, rest 16000, LoS 120) 2:5n/437000! (...)` : opérations de la préparation et de la recherche, puis par niveau tenté `niveau:parents développés n/opérations`. `Nn` compte les parents
  dont le développement a commencé (celui qu'une coupure interrompt compris) ; moins que le faisceau sans `!` : niveau arrêté par la garde par parent.
  `!` : niveau coupé par le budget, opérations jusqu'à la coupure ; il est gardé sur ses parents complets (N − 1) s'ils sont au moins 2
  (la profondeur de `[Book] profile` le dit), sinon jeté. Sert à relire le coût d'un nœud par niveau.
  Entre parenthèses (`BeamMeter`), les opérations des sous-phases du niveau : boucle des candidats (`cand`), regroupement et repli (`retreat`, avec la construction des candidats retenus aux tours simulés),
  soin et bouclier (`support`), puis `rest` (`BeamLevel.rest`), le reste du niveau par différence : mise en place de chaque nœud dans `expandTurn` (variantes de boost, zone, masques, faits)
  et passage au niveau suivant dans `runBeam` (pénalité de fuite, `selectTop`, `nextState` et tours simulés des bulbes) ; les séparer coûterait une lecture du compteur par nœud.
  Niveau coupé : `rest` porte aussi le raffinement inachevé du nœud coupé. `selectNodes`, en fin de niveau, vient après la mesure : il n'est compté dans aucun niveau.
  Enfin les appels réels à `Field.lineOfSight` (`LoS`, hors cache). Valeurs d'exemple.
- `[Book] beam <score>: [PV avant>après combo dmg heal danger s score]` : les 5 suites gardées. Un score très négatif
  (autour de −1000) signale que le plan est létal. ` won` après le score d'une étape (`s 19.5 won]`) : elle gagne le combat.
- `[Book] unchosen with more damage: ...` : le meilleur plan non retenu qui infligeait plus, et pourquoi : létal (limite, repli), ou totaux d'enchaînement, base du choix (`chain total <écarté> < <choisi>`) ; `not kept in the beam (step score ...)` : il n'ouvre aucun nœud du faisceau.
- `[Book] chosen: ...` : le plan retenu (même marqueur ` won`). Dans ces lignes, `flash*` : puce de zone lancée sur une case voisine de la cible ;
  `flame+spark>#2 puis magnum>#3` : plan avec suite (combo qui achève #2, puis combo sur #3 ; `dmg` est leur somme) ;
  `summon:<puce>@<case> bulb <total> (<N_eff> x <V̄>: heal <soin>, boost <protéine>, pebble <caillou>)` : invocation de l'étape et sa
  valeur moyenne (`BookSummonValue.ts`) : points avec mes poids, V̄ par tour de bulbe, soin / protéine / caillou (plafonnés) avant cycle.
- `[Book] summon: <puce>: best candidate [...], in beam N/M; my bulbs N, team slots N` (puce d'invocation équipée) : meilleure
  invocation candidate du tour 1 et nombre d'enchaînements du faisceau qui l'ouvrent, ou pourquoi elle n'était pas candidate
  (`cooldown N`, `tp N < cost N`, `team summons at the limit (8)`, `not modeled`). La ligne `[Book] ops` ajoute alors `summon <ops>` :
  la case d'invocation et sa valeur moyenne (avant, le tour du bulbe sur chaque case : 50 à 87 % des opérations d'un niveau puce prête).

## 3. Exécution du plan

`executeTacticalPlan` (`TacticalExecution.ts`) joue le plan retenu. Avant la première action, il journalise le plan
complet (`[Tactical] plan {...}`) : PT et PM disponibles et prévus, armes, puces, dégâts utiles et danger estimés.

Ordre des actions :

1. boost de PM, s'il y en a un (échec : tout le plan s'arrête, car les cases prévues ne sont plus atteignables) ;
2. déplacement vers la case de tir ;
3. boosts (leurs PT, force ou agilité servent aux actions suivantes) ;
4. protections (soin, bouclier), puis soin ou boost d'un poireau allié si le livre l'a retenu (`plan.allySupports`, journal `ally support`) ;
5. changement d'arme, au prix de 1 PT (la 1re arme ; la 2e, s'il y en a une, entre les tirs de la 1re et les siens, voir 7) ;
6. puces offensives (sur la cible, ou sur la case visée `chipAims` : zone revérifiée, cible dedans, moi dehors, ni coffre ni allié,
   puis `canUseChipOnCell` et `useChipOnCell` ; la phase `offensive chip` journalise la case `cell`) ;
7. tirs d'arme, segment par segment (jusqu'à deux armes différentes : tirs, changement d'arme à 1 PT, tirs) ;
   puis la **suite** (`plan.followUp`) : sa 1re arme (si le contrôle natif `canUseWeapon(cible, arme)` l'accepte), ses puces, ses
   segments. Cible tuée : la suite vise le 2e ennemi (cases visées comprises) ; cible survivante (jet plus faible que prévu) : la suite
   la vise, item par item, si `canUseChip` / `canUseWeapon` l'accepte, sinon l'item est sauté (journal `follow-up weapon skipped`,
   `chip unavailable`) ; la cible est relue avant chaque item (tuée pendant la suite : les items suivants visent le 2e ennemi). Ligne `[Tactical] follow-up: #A dead, actions on #B` ou `#A alive (N PV), actions on #A when native checks
   accept, else skipped` ; le plan journalisé avant l'exécution porte `followUp` et l'étape `follow-up` ;
8. déplacement final vers la case de moindre danger ;
9. invocation (`plan.summon`), en dernier : le bulbe joue après tout mon tour quel que soit le moment de l'invocation (moteur
   `Order.addSummon`), et ne bouche ainsi ni ma ligne de vue ni mon chemin. Revérifiée (fonction `summon`, puce prête, PT, case relue
   libre, `canUseChipOnCell` depuis ma case), refus journalisé `execution: summon refused: …` ; sinon `me.summon(chip, cell,
   () => playBulbTurn(profil des bulbes))` (IA du bulbe passée par `BookTurn.ts`) et `[Tactical] summon: <puce> on (x,y) -> <code> <nom>`.

Garde-fous :

- Avant chaque action le jeu est interrogé (puce prête, PT suffisants, cible à portée, ligne de vue). Un refus annule
  cette action, journalise `execution: ...`, et le reste du plan continue, sauf si le boost de PM ou le déplacement vers la case de tir échoue : le plan s'arrête alors.
- Aucun second plan n'est cherché après une dépense de PT : un échec ne déclenche jamais de nouvelle séquence.
- Si les ennemis ne sont plus où le plan les attendait, le plan est abandonné ou le déplacement final annulé ; un ennemi mort pendant mes
  actions (PV 0) n'est pas compté comme ayant bougé.
- L'exécution s'arrête quand il reste moins de 1 % des opérations (avant 3 %) plus deux fois le plus gros segment déjà observé ;
  la recherche (livre, plan conjoint, plan B, carte de danger, boost de PM, route de stagnation) s'arrête à 95 % du total (avant 80 %),
  le livre à 90 % pour un maximum de 1 M (marge de 100 000 opérations, `bookSearchCap()`), moins la réserve des plans d'alliés du chef
  (`searchGlobalCap()`, voir plus bas) quand il a un bulbe allié vivant.
- Chaque action est journalisée avant son exécution (`[Tactical] phase before action {...}`).

Début du tour du chef (`BookTurn.ts`, avant l'observation) : le chef est élu d'abord (règle déterministe, sans message, parmi les poireaux
de notre éleveur, `isOurs` de `Team/TeamRoles.ts` : même poireau propriétaire, sinon même `farmerID` lu ; seul des nôtres, je suis mon chef), puis la réserve
de sa recherche pour les plans d'alliés est posée (`armAllyPlansReserve`, `Team/AllyPlanReserve.ts` ; ligne `[Team] ops reserve for ally plans:
<n> ops (<p> % of <max>, <primer | measured at the last turn with ally plans | measured <n> ops, capped at half of the global cap>), leader search
cap <c> %`, contexte `strategy`) : 0 hors chef, pour un bulbe, sans bulbe vivant de notre éleveur (un poireau allié ne reçoit pas de plan, le bulbe
d'un autre éleveur non plus : ils n'arment rien), sans `System` ; sinon la mesure du dernier tour où des plans ont été calculés, ou l'amorce 0,20, au plus la moitié de 95 %. Le plafond
effectif de toute recherche du chef est alors 95 % moins cette réserve.

Profils d'équipe, en début de tour après l'observation et l'élection du chef (`exchangeProfiles`, `Team/TeamProfiles.ts`, chef comme suiveur, jamais un bulbe) : s'il
reste un autre poireau vivant de notre éleveur et que le canal existe, le poireau lit les messages reçus (une lecture `Network.getMessages` de plus,
indépendante du contexte `team_message`), garde dans son module la dernière annonce de chaque auteur (les siennes ignorées ;
étiquette `kassbi-profile-1` puis les 9 poids dans l'ordre de `DEFAULT_PLAN_WEIGHTS`, sinon ignorée ; un `LeekProfile` construit
une fois par annonce nouvelle, sans réinstaller la journalisation), puis envoie ses propres poids (`sendAll`, 40 opérations). Le jeu
efface un message à la fin du tour de son destinataire : le profil reste gardé d'un tour à l'autre. Il ne sert plus à aucun plan (le chef
ne planifie plus pour un poireau allié) ; l'échange reste en place et journalisé.

Poireau suiveur (le chef élu est un autre poireau, `followerPlanning` sans lecture de plan) : journal des messages reçus, puis ordre de
cible (`followerFocus`). Il ne lit aucun plan du chef : approche passive puis livre à chaque tour, sur l'état réel de son tour.

Après le plan : choix de l'arme d'ouverture si besoin (`equipOpeningWeapon`) ; aucune invocation hors plan (ni avec les PT restants,
ni au repli `planAct`) ; puis mon tour est clos : enregistrement des PV de fin de tour pour attribuer les dégâts subis au tour suivant,
fermeture de la ligne `[History]`, paroles du poireau (salutation, récit). La clôture passe AVANT les ordres et les plans d'alliés : si la
limite d'opérations du moteur tombe pendant un plan d'allié (ils vont jusqu'à 95 %), elle est déjà faite.
Ensuite, ordre de l'équipe si je suis le chef (`issueOrders`, `publishOrders` : cible de mon plan si elle vit, sinon
règle locale ; tableau du module lu par mes bulbes ; s'il reste un autre allié vivant de notre éleveur, message `Network.sendAll` si le canal existe et
ligne `[Team] orders`), puis un plan calculé pour chaque bulbe allié de notre éleveur et envoyé, sans jamais jouer à sa place ; aucun pour un poireau allié
(`planForAllies`, `Team/TeamPlans.ts`, ligne `[Team] plan sent to #… (bulb) … , bulb weights attack 1, …` : profil des bulbes ;
zone et carte de l'allié rangées dans son entrée de ma mémoire ;
plafond `TEAM_PLANS` 95 % sans la réserve, qui est levée à l'entrée de `planForAllies` (et par le tour d'un bulbe, qui partage le module du chef),
PT/PM de l'allié `maxTP`/`maxMP` ; premier allié du tour jamais refusé pour son coût, les suivants selon le coût du plan précédent du tour ;
ligne `[Team] ally plans cost: <c1> + <c2> ops after <e> ops of leader execution, reserve for the next turns <e + max(c)> ops` (mesure qui
fixe la réserve du tour suivant : exécution de mon plan et clôture du tour depuis la fin de la recherche + plus gros plan) ; sans plan :
`[Team] plan for #… : none` ou `skipped`, le bulbe cherche lui-même), puis les lignes `Operations` et `RAM`.

**Plan du chef reçu** (bulbe seulement, `followLeaderPlan`, `Team/TeamPlans.ts` ; un poireau suiveur n'en lit aucun) : la suite voyage en champ final optionnel du
message `kassbi-plan-1` (un message sans elle reste valide ; sa cible doit être vivante). Exécuté tel quel, suite comprise, s'il vaut encore (ligne
`[Team] leader plan for #… : executed as is`) ; sinon (`… : <raison>, own plan inspired by it (target #…)`) le livre de l'allié garde la
même cible si elle est touchable, son soutien d'allié n'est pas imposé (le score choisit) ; sans plan reçu : ordre de cible.

**Tour d'un bulbe** (`Team/BulbTurn.ts`, fonction passée à `me.summon`, exécutée dans le module de l'invocateur) : plan du chef lu
d'abord (tableau de l'invocateur ou message, `receiveLeaderPlan`) ; s'il se lie, exécuté sans observation. Sinon seulement, observation
légère (`observeForBulb` : zone et carte de danger dans son entrée de la mémoire de l'invocateur, `updateAllyContext` ; carte plafonnée
par `bulbThreatMapFraction` selon le compteur d'entrée, qui garde le report hôte du chef ; ni attribution des dégâts, ni stagnation, ni
historique, ni duel), cible (`followerTarget`), livre avec le profil des bulbes, exécution comme ci-dessus (plan vide : immobile) ; plan B.

## 4. Lire un tour dans un journal

Exemple : combat 55029810, tour 2 (lignes abrégées).

```
[Threat] 47/47 cells, danger max 249.3 min 0.0 ...      carte de danger
[Book] profile weights attack 1, ...: depth 1, 5 plans    faisceau, une seule profondeur
[Book] beam 79.5: [340>340 flame+flash+spark dmg 204.1 heal 0.0 danger 249.3 s 79.5]
[Book] chosen: [340>340 flame+flash+spark ...]           plan retenu
[Tactical] phase before action {"phase":"approach",...}  déplacement
[Tactical] phase before action {"phase":"offensive chip","chip":"flame",...}
[History] T2 TP 10/10 MP 4/5 dealt 186 taken 0 ...       ce qui s'est vraiment passé
```

Ce tour a joué en profondeur 1 : le tour suivant n'a pas été simulé, ce qui a conduit à la modification « niveau 2
toujours ouvert » (voir `docs/strategies.md`).
