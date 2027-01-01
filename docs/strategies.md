# Stratégies de combat de Kassbi

Ce document décrit comment l'IA décide **aujourd'hui**. Le code fait foi : chaque règle cite son fichier ou sa constante entre parenthèses. L'historique des versions est dans [`ChangeLog.md`](../ChangeLog.md). Le repli gelé a son propre document : [`docs/repli-gele.md`](repli-gele.md).

Le déroulé détaillé d'un tour et les lignes du journal sont dans [`docs/observation-et-faisceau.md`](observation-et-faisceau.md).

**Sommaire** — [Vocabulaire](#vocabulaire) · [Chaîne de décision](#chaîne-de-décision) · [Livre](#livre) · [Équipe et bulbes](#équipe-et-bulbes) · [Observation](#observation) · [Carte de danger](#carte-de-danger) · [Budgets d'opérations](#budgets-dopérations) · [Journalisation](#journalisation) · [Limites connues](#limites-connues) · [Repli gelé](#repli-gelé)

## Vocabulaire

- **Livre** : la stratégie principale. C'est une table de combos (suites de tirs et de puces) et une recherche qui choisit le meilleur tour.
- **Tour joué** et **tours simulés** : le livre imagine trois tours d'affilée. Le premier est le tour joué, celui que l'IA exécute vraiment. Les deux suivants sont simulés : ils servent seulement à juger le premier.
- **Étape** : un tour complet imaginé par le livre (déplacement, boosts, tirs, repli, invocation). **Enchaînement** : une suite de une à trois étapes.
- **Faisceau** : la recherche du livre. À chaque tour imaginé, elle ne garde que les meilleurs enchaînements et les prolonge.
- **Danger** d'une case : les dégâts que les ennemis pourraient m'y infliger à leur prochain tour s'ils faisaient tous de leur mieux. La **carte de danger** donne cette valeur pour chaque case que je peux atteindre.
- **Part** d'un ennemi : ce que cet ennemi apporte, à lui seul, au danger d'une case. **Perte attendue** : les PV que je m'attends vraiment à perdre sur une case. Elle vaut le danger multiplié par une fraction apprise en combat, parce que les ennemis font rarement le maximum.
- **Phase adverse** : le moment, entre deux de mes tours, où les ennemis jouent. **Tour mortel** : une étape qui finit sur une case où le danger peut me tuer.
- **Poids** et **profil** : chaque poireau règle neuf poids (attaque, défense, soin…) qui disent ce qui compte pour lui. L'ensemble forme son profil.
- **Bulbe** : une invocation. **Chef** : le poireau de notre équipe qui désigne la cible commune. **Repli gelé** : l'ancienne stratégie, gardée en secours. Elle ne joue que si le livre ne rend aucun plan.

## Chaîne de décision

Le livre de combos est la stratégie principale (`Kassbi_Book.ts`, `BookTurn.ts`). Le repli gelé (`planAct`) ne sert que si le livre ne rend aucun plan ; il ne reçoit que des corrections de bug et des baisses de coût qui ne changent pas son résultat. Un tour se déroule ainsi :

1. **Observer** (`observeTurn`, `src/Brain/TurnObservation.ts`). L'IA met à jour ce qu'elle sait des ennemis, des coffres, des cases atteignables et du danger (voir « Observation »). Une erreur pendant une collecte est écrite au journal (`ERROR`) sans interrompre le tour.
2. **Piège du coffre** (`springChestTrap`). Voir « Coffres ». En Capture du drapeau, le drapeau joue avant même l'observation : voir « Cibles et invocations ennemies ».
3. **Chercher un plan avec le livre** (`planWithBook`, `BookPlanner.ts`). Le livre lit le profil du poireau (`leekProfile`, déclaré dans son fichier de `Main/`). Aucune règle à part ne décide d'approcher ou de reculer : c'est le score du livre qui juge. La seule garde est le coût d'un tour mortel (poids `survival`).
4. **Exécuter le premier tour** du meilleur enchaînement (`executeTacticalPlan`). Un plan vide est exécuté aussi : attendre sur place est un choix du score.
5. **Repli gelé**, seulement si le livre n'a rendu aucun plan (données absentes ou tronquées, budget coupé, erreur, tous les plans au laser écartés). Il joue le plan conjoint si les cartes du tour sont complètes, sinon le plan B (`docs/repli-gele.md`). Si l'API du jeu ne donne pas les fonctions de base, l'IA ne fait rien et l'écrit au journal.
6. **Arme du premier tour** (`equipOpeningWeapon`). Si je n'ai pas d'arme en main et qu'il me reste 1 PT, j'équipe l'arme que le meilleur enchaînement utilise en premier à ses tours simulés. Sans cette information, je choisis l'arme qui fait le plus de dégâts par PT aux distances où le contact est plausible, puis celle de plus longue portée. La ligne `[Weapon]` du journal dit la source du choix.
7. **Paroles**, avec les PT que le plan n'a pas utilisés (`TurnSpeech.ts`) : une salutation une seule fois, puis une phrase par tour du récit du poireau. Le récit est choisi par le nom du poireau (`lifeLinesOf`).

### Exécution du plan

- Le plan est entièrement décidé et écrit au journal avant sa première action. Aucune action n'est décidée en cours de route, et aucun second plan n'est cherché une fois l'exécution commencée.
- Les actions se font dans cet ordre (`TacticalExecution.ts`) : boost de PM, approche, boosts (PT, force, agilité), protections, soutien d'un allié, Inversion, première arme, puces offensives, tirs, suite sur une seconde cible, déplacement final, invocation.
- Avant chaque action, l'IA revérifie mes PV, mes PT, la recharge et la permission du jeu (`canUseWeapon`, `canUseChip`). Une puce refusée est écrite au journal et sautée ; ses PT ne sont pas réemployés.
- Le plan s'arrête si le boost de PM est refusé, si la case de tir est bloquée ou n'est pas atteinte, si les ennemis ont bougé, ou si l'Inversion n'échange pas les places. La mort d'un ennemi en cours de plan n'arrête rien.
- Avant chaque tir de laser, la ligne réelle est relue (`laserRefusal`). Le tir est annulé si la ligne touche un coffre ou un allié que le plan n'avait pas prévu.

## Livre

Le livre joue le tour par une recherche en faisceau sur une table de combos (`CombatBook.ts`, `BookBeam.ts` et ses modules `Beam*.ts`, `BookPlanner.ts`). Il garde 5 enchaînements (`BEAM_WIDTH`) sur 3 tours (`BEAM_DEPTH`). Le tour joué compte pour 1, le deuxième pour 0,6 et le troisième pour 0,4 (`TURN_WEIGHTS`). Seul le tour joué est exécuté ; tout est recalculé au tour suivant.

### Candidats et combos

- **Candidats.** Le livre crée un candidat pour chaque trio (case que je peux atteindre, cible, variante de boost) d'où un tir est possible. Il crée aussi un candidat sans tir par case et par variante.
- **Raffinement.** Les 12 meilleurs groupes d'actions (`REFINE_KEEP`) sont ensuite complétés : une case de repli, un soin ou un bouclier, une invocation.
- **Éclaireur** (`scoutOf`). En plus des 5 étapes gardées, le livre garde une étape sans tir et sans risque de mort : celle qui m'approche le plus. Les tours simulés disent ensuite si approcher sans tirer vaut mieux que tirer tout de suite.
- **Second repli** (`BeamRetreatExit.ts`). La case de repli normale est celle de moindre danger. Le livre regarde aussi, parmi les 4 meilleures cases de repli (`RETREAT_EXITS`), celle qui laisse la meilleure sortie au tour suivant. Si c'est une autre case, elle devient une seconde étape candidate, et le score choisit. Le journal écrit `[Book] retreat exit` quand elle est jouée.
- **Jusqu'à deux armes par tour.** La table compare les puces seules, chaque arme, et chaque paire d'armes tirées de la même case. Changer d'arme coûte 1 PT. À dégâts égaux, le combo qui utilise le moins d'armes gagne. Une arme qui repousse l'ennemi (Lance solaire) est toujours tirée en second. Un plan à deux armes dont l'une est un laser est écarté.
- **Bonus de force d'une arme.** Certaines armes me donnent de la force à chaque tir (épée large : +40 par tir pendant 2 tours). Chaque tir compte le bonus posé par les tirs d'avant.
- **Saut** (`BookLeap.ts`). Quand une puce de saut est prête, chaque variante sans boost de PM existe aussi avec le saut : je marche, je saute sur une case libre, puis je marche encore. Si le saut échoue à l'exécution, le plan s'arrête. Depuis une poche fermée par les obstacles, une case qui a une route vers une zone utile compte un pas de progrès : ressortir vaut mieux que rester.
- **Inversion** (`BookSwap.ts`, tour joué seulement). J'échange ma place avec un ennemi seulement si l'Inversion suivie de mes tirs le tue à coup sûr.
- **Achever puis entamer** (`FollowUp`). Quand un tir tue sa cible à coup sûr sans finir le combat, le livre ajoute un candidat : le combo le moins cher qui achève cette cible, puis un tir sur un autre ennemi avec les PT restants. Les dégâts des deux cibles s'ajoutent. À l'exécution, si la première cible survit, la suite la vise encore. Une suite au laser fait écarter le plan.
- **Laser.** Le livre ne simule pas la ligne d'un laser. Le plan est écarté si la ligne réelle touche un coffre, ou si les alliés touchés coûtent plus que les ennemis ne rapportent. Le plan suivant du faisceau le remplace alors.
- **Fuite sans tir** (`penalizeFleeNoShot`). Au tour joué, une étape qui recule sans tirer et sans rien apporter d'autre (soin, bouclier, aide, invocation) perd des points : autant que les dégâts du meilleur tir possible (`FLEE_NO_SHOT_WEIGHT` = 1,0). La règle ne s'applique que si ce tir vaut au moins la meilleure étape sans tir qui ne recule pas. Ce poids n'est pas calibré.

### Score et poids

Un profil se déclare par `new LeekProfile(poids)`. Chaque fichier de `Main/` déclare le profil du poireau (`leekProfile`) et celui de ses bulbes (`bulbProfile`).

- **Score.** Le score d'une étape est la somme de ses termes, chacun multiplié par son poids (`objectiveOf`, `BookObjective.ts`). Le score d'un enchaînement additionne ses étapes : chaque étape est multipliée par le poids de son tour et par ma chance d'arriver vivant à ce tour.
- **Poids par situation** (`.when(SITUATION.x, { … })`, `SituationProfile.ts`). Un profil peut déclarer d'autres poids pour un type de combat, pour une finale, ou pour un moment du combat : en surnombre, en infériorité, après la mort d'un poireau allié, en retard dans la course aux dégâts, face à un ennemi qui se renforce ou protégé, ou blessé (50 % de PV ou moins). Ils sont relus à chaque tour.
- **Retard.** Notre camp est en retard quand la part de vie qui reste à nos poireaux a 15 points de moins que celle d'en face. Un ennemi est protégé quand il porte 150 de bouclier absolu ou plus : en solo, Kassbi pèse alors le danger « normal » et attend que ce bouclier tombe au lieu de sauter au contact. En tournoi d'IA, seuls les moments valent, pas le type du combat.
- **Ennemi qui se renforce.** Aucun poireau ni bulbe de notre camp n'a perdu de PV depuis 3 tours, et un poireau ennemi porte un bouclier ou a un bulbe vivant : il se prépare au lieu de tirer. En solo, Poireaujectile ne compte alors plus le danger (défense « indifférent ») et va le chercher ; le coût d'un tour mortel reste compté. Le premier PV perdu lui rend ses poids de solo.
- **Survie en équipe.** En combat d'équipe et en guerre, tous nos poireaux ont la survie « téméraire » (0,5). Là et en combat d'éleveur, la carte ne compte que les ennemis qui me visent (`ThreatTargets.ts`, `AIMED_RANK`, règle ci-dessous).
- **Poids propres.** En combat d'éleveur, GrosPoivreau a la survie « prudente » (2) : visé en premier, il attend ses alliés au lieu d'aller seul au contact. Opioleek, fragile (525 PV), a partout la défense « légère » et la survie « téméraire » : plus prudent, il se cachait au lieu de tirer. En équipe, il soigne et protège ses alliés au poids « accessoire » ; ailleurs, ils ne comptent pas pour lui.
- **Niveaux nommés** (`WeightLevels.ts`). Un poids s'écrit par un nom de niveau plutôt que par un nombre, par exemple `survival: SURVIVAL.kamikaze`. HQ propose ces niveaux à l'éleveur.
- **Soin et bouclier.** Aucun seuil de vie ne les déclenche. Le profil les permet (`allowHealing`, `allowShielding`) et le score décide.
- **Profils imposés.** En tournoi d'IA (`ImposedProfile.ts`), le poireau prend un profil de soigneur, de renfort ou de frappeur selon ses caractéristiques et ses puces d'aide. Contre un colosse (`ColossusMode.ts`), le poireau chasseur ignore la défense, accepte de mourir et avance franchement.
- **IA du tournoi.** L'IA du tournoi d'IA (`Tournoi_Book.ts`) déclare le profil du frappeur, du soigneur et du renfort, joué tel quel. En équipe et en guerre, soigner ou protéger un allié y compte : au moins à moitié pour le frappeur, en entier pour le renfort. Une autre IA inscrite garde son profil, ajusté par rôle.
- **Lecture des équipes au tour 1.** Hors équipe et guerre, l'IA du tournoi compte à son premier tour combien de tours chacun des nôtres tiendrait sous le feu de tout le camp d'en face (`Team/TeamReading.ts`, coût estimé à 20 000 opérations). Le plus fragile (au plus 0,9 fois la médiane des autres) se garde : défense et survie « prudent ». Les autres le soignent et le protègent.
- **Essai A/B du tournoi.** Kassbinette joue `Tournoi_Book.ts` (A) et Kassbi `TournoiAdaptatif_Book.ts` (B) : mêmes profils de base par rôle, mais B corrige son profil à chaque tour selon les moments du combat (par exemple, en retard, le frappeur s'acharne et achève ; après la mort d'un allié, le soigneur se dévoue aux survivants).
- **Soigneur imposé.** Un poireau imposé n'est soigneur que si sa sagesse vaut au moins 1,6 fois sa force ou sa magie (`HEALER_WISDOM_RATIO`). À haut niveau, tous les poireaux imposés ont beaucoup de sagesse : un frappeur doit rester un frappeur.
- **Tournoi d'IA en équipe et en guerre.** Les écarts de poids par situation n'y jouent pas. Le frappeur, le renfort et les invocations y jouent quand même les deux règles d'équipe (`playsTeamRules`) : la carte réduite aux ennemis qui les visent et le camp passif. Le soigneur y garde la carte de tous les ennemis : il reste à l'abri et soigne.
- **Qui me vise, case par case.** En équipe et en guerre, un ennemi pèse sur une case de la carte (`aimLimits`) si j'y serais l'une de ses deux cibles les plus proches, ou si j'ai le moins de vie de nos poireaux à sa portée. En battle royale (`meleeAimLimits`), ses cibles sont tous les autres poireaux et la vie ne compte pas. En tournoi d'IA, les alliés d'un autre éleveur restent des obstacles.
- **Chasse au colosse** (`ColossusMode.ts`). Le poireau chasse quand le camp d'en face compte un seul poireau, sans compter invocations, tourelles et coffres. Le chasseur ne soigne et ne booste que nos propres poireaux. Sa carte de danger traite les poireaux des autres éleveurs comme des obstacles en place : elle n'étudie le cas où le colosse tue un corps avant de tirer que pour les nôtres.
- Un poids absent, négatif ou illisible prend sa valeur par défaut. Les valeurs par défaut ci-dessous ne sont pas calibrées.

| Poids | Ce qu'il récompense ou fait payer | Défaut | Bulbe |
|---|---|---|---|
| `attack` | Les dégâts utiles infligés. Les PV que l'ennemi regagnerait par son soin ne comptent pas. Les dégâts qu'un renvoi (Épine, Miroir) me retourne sont retirés. | principal 1 | appoint 0,4 |
| `kill` | Une prime pour chaque ennemi tué. Elle est plus forte pour un poireau dangereux, et elle compte les PV que ce mort n'ôtera plus à mes alliés. | normal 0,5 | faible 0,2 |
| `defense` | Le prix d'un PV que je m'attends à perdre sur ma case finale (la perte attendue). | normal 1 | indifferent 0 |
| `shield` | Le danger que mes boucliers évitent. À 0, ce gain est déjà compté dans `defense`. | inclus 0 | inclus 0 |
| `selfHeal` | Mon propre soin, dans la limite des PV qui me manquent. | accessoire 0,5 | indifferent 0 |
| `allyHeal` | Le soin d'un poireau allié, et les PV que ma protection lui épargne. | accessoire 0,5 | prioritaire 2 |
| `allyBoost` | Le boost d'un poireau allié : les dégâts supplémentaires qu'il devrait en tirer. | accessoire 0,5 | prioritaire 1,5 |
| `progress` | Les pas gagnés vers une zone utile : là d'où je peux tirer, aider un allié ou être soigné. | normal 1,25 | normal 1,25 |
| `survival` | Le coût d'un tour mortel : ma chance d'y mourir multipliée par la valeur de ma vie. | important 1 | important 1 |

Précisions sur les termes :

- **Prime de mise à mort** (`killBaseOf`). Pour un poireau ennemi qui n'est pas le dernier, la base vaut 434 points plus 0,19 fois sa part du danger sur nos cases. Pour une invocation ou pour le dernier ennemi, elle vaut les PV ôtés. S'y ajoutent, pour chaque poireau allié, les PV que le mort ne lui ôtera plus sur 3 tours, au poids `allyHeal`.
- **Coût de mort** (`deathCost`). Ma chance de mourir dépend du rapport x entre le danger de ma case et mes PV : u = (x / 2,82)^1,64, chance u / (1 + u) (`LEEK_DEATH`) ; en équipe u = (x / 5,8)^1,58, et (x / 3,9)^1,58 sans poireau allié à moins de 10 cases (`LEEK_DEATH_ISOLATED`). Ma vie vaut 1 000 points (`LETHAL_PENALTY`) plus l'excès ; à poids 0, rien.
- **Mort sûre** (`sureKill`). Un ennemi est tué à coup sûr quand le plus petit jet de dégâts du combo, sans coup critique et après ses boucliers, atteint ses PV. Un ennemi tué à coup sûr ne compte plus dans le danger de ma case finale, et son corps ne bouche plus ni chemin ni vue.
- **Mort incertaine.** Quand seuls les meilleurs jets tuent, le livre calcule la chance P de tuer (`BeamKill.oddsOf`). Le score de l'étape vaut alors P fois le score du monde où l'ennemi meurt, plus (1 − P) fois le score du monde où il survit.
- **Chance de vie** (`SimEnemy.alive`). Après une mort incertaine, la cible entre dans les tours simulés avec une chance d'être encore en vie. Ce que je gagne ensuite sur elle est multiplié par cette chance. Le danger, lui, reste compté en entier, par prudence.
- **Dégâts sur le dernier ennemi.** Si le dernier ennemi est tué à coup sûr, la défense ne coûte rien à cette étape : le combat est fini.
- **Classement du tour joué** (`betterPlayedStep`). Une étape qui gagne le combat à coup sûr passe avant toutes les autres. Entre deux étapes gagnantes, la plus sûre l'emporte. À score égal, l'étape de moindre danger passe devant, puis celle qui dépense le moins de PT et de PM.

### Profondeur et budget du faisceau

- **Profondeur.** Le premier tour est toujours cherché en entier. Les tours 2 et 3 sont toujours tentés, dans la limite du budget d'opérations. Le livre ne va pas plus loin si le meilleur premier tour gagne le combat, ou si tous les enchaînements gardés ont le même premier tour.
- **Fin du combat** (`BeamEnd.ts`). Un combat s'arrête au tour 64 (`Fight.MAX_TURNS`) ; s'il reste deux camps en vie, c'est un nul. Le livre ne simule donc jamais plus de tours qu'il n'en reste, et mon dernier tour est jugé sur l'issue du combat.
- **Budget** (`BOOK_SEARCH_FRACTION`). La recherche vérifie son budget à chaque unité de travail ; coupée, le journal écrit `operations reserve` et la cause. Au tour joué, les cases d'où le plus d'armes et de puces portent sur une cible sont lues d'abord (`firingFirst`), la case la moins dangereuse en deuxième (`shelterSecond`), et la lecture garde 9 % du maximum (`READ_RESERVE`) pour finir.
- **Garde par niveau** (`runBeam`). Un niveau de profondeur ne s'ouvre que si le budget restant couvre le coût mesuré d'un nœud du niveau précédent. Un niveau interrompu est gardé s'il a pu traiter au moins deux enchaînements ; sinon le niveau précédent décide.
- **Duel** (`BookStandoff.ts`). Il y a duel quand, sur 6 tours (`STANDOFF_WINDOW`), mes PV n'ont pas baissé, que j'ai infligé au moins 15 % des PV max de l'ennemi, et que ses PV ont pourtant baissé de moins que cela (il se soigne).
- **Effet du duel.** En duel, j'accepte plus de danger : la limite mortelle monte de 25 % par tour (`STANDOFF_ACCEPT_STEP`) jusqu'au double (`STANDOFF_ACCEPT_MAX`). Je n'accepte jamais un danger d'au moins deux fois mes PV (`STANDOFF_NEVER_EXPOSED`). Le duel est ignoré quand j'ai moins de 50 % de mes PV.
- **Avance** (`BookLead.ts`). Quand je n'ai pas d'allié vivant et qu'il me reste une plus grande part de ma vie qu'aux ennemis, je peux perdre plus de PV qu'eux avant de mourir. Le prix d'un PV perdu (terme `defense`) est alors multiplié par leur part de vie divisée par la mienne.
- **Avance passive.** Si, en avance, je reste passif, ce prix est divisé par deux au 3e tour sans dégât et tombe à 0 au 4e. À vie à peu près égale (part de vie des ennemis au plus 1,25 fois la mienne, `EVEN_LIFE_BAND`), c'est au 7e et au 8e tour (`EVEN_PASSIVE_TURNS`). Cela me pousse à aller chercher le combat plutôt qu'à attendre le nul. Le coût d'un tour mortel ne change pas.
- **Camp passif.** En équipe, en guerre et en combat d'éleveur, avec un allié vivant, quand mon camp est à égalité de vie ou en tête, ce prix est divisé par deux au 4e tour sans dégât ni soin d'allié et tombe à 0 au 5e (`TEAM_PASSIVE_TURNS`), même si j'approche ou qu'un ennemi meurt. Le suiveur le joue aussi sous l'objectif fixé par le chef.
- **Ennemis inertes** (`EnemyIdle.ts`). Si les ennemis ne font rien, leur danger compte moitié moins au 3e tour sans action de leur part, et plus du tout au 4e.

### Tours simulés

Aux tours 2 et 3, le livre doit deviner ce que font les ennemis. Voici ses hypothèses.

- **Déplacement de l'ennemi** (`moverByAdvance`). L'ennemi avance vers moi du nombre de cases qu'il a gagnées en moyenne sur ses 2 derniers tours (`ADVANCE_WINDOW`). S'il s'éloignait, il reste sur place. Sans tour observé, il avance de tous ses PM.
- **Ennemi qui garde sa distance** (`BeamKeep.ts`). L'IA apprend, pour chaque ennemi, s'il recule quand je m'approche de lui (`EnemyMemory.keepOf`). Au tour simulé 2, le score mélange deux mondes selon cette chance : celui où il reste, et celui où il recule d'autant de cases que j'en ai gagné.
- **Promesse d'ouverture** (`openingShareOf`). Avant mon premier dégât du combat, les dégâts promis au tour simulé 2 ne comptent que pour 0,595 (`OPENING_SHOT_SHARE`, mesuré), parce qu'un premier tir prévu un tour à l'avance est souvent manqué. La règle ne s'applique pas si une puce de saut est prête.
- **Soin de l'ennemi** (`phaseHealOf`). À chaque phase adverse simulée, un ennemi blessé lance ses puces de soin prêtes. Le soin compté est réduit par une fraction apprise en combat (`healFraction`). Mes dégâts retirent d'abord ces PV regagnés, sans crédit ni prime.
- **Vol de vie.** Le vol de vie de l'ennemi (sa sagesse) et le mien (`stealOf`) sont comptés comme des soins, dans la limite des PV manquants.
- **PT et PM d'un tour simulé.** Un tour simulé part de mes PT et PM complets, sans les boosts qui seront tombés.
- **Mon poison.** Le total du poison est crédité au moment du lancer. À chaque tour adverse simulé, un tick tombe ; un ennemi tué par ce tick ne joue pas.
- **Pertes sûres.** Certains PV seront perdus quoi qu'il arrive : les dégâts de mes propres tirs sur moi et le poison déjà posé sur moi. Ils sont retirés de mes PV simulés et de la limite mortelle.
- **Mes entraves** (`BeamShackle.ts`, `BeamBind.ts`). Les PM, PT, force ou magie que mes armes et mes puces retirent à l'ennemi sont retirés à ses tours simulés.
- **Entrave ajoutée au plan** (`BeamBind.ts`). Au tour joué, chaque groupe raffiné essaie d'ajouter à ses tirs chaque puce ou arme d'entrave sans dégât sur la cible, avec les PT laissés ou à la place de tirs. Une arme (Bazooka au plutonium) exige au plus une autre arme et coûte 1 PT de plus hors de la main. Jamais si sa zone touche un ami ou moi, ni si la cible ne menace pas ma case finale.
- **Valeur d'une entrave.** Le score tranche : une entrave vaut le danger qu'elle retire de sa cible sur ma case finale, au poids `defense`. Si elle ne change ni le score ni le danger, elle n'est pas lancée, même avec des PT laissés. Seule, sans tir, elle reste un candidat comme un tir ; une puce qui n'ôte que de la vie max (Altération) n'est lancée que seule.
- **Arme de vulnérabilité sans dégât** (Électriseur mystérieux, J-Laser ; `BeamBind.ts`). Elle rend sa cible plus fragile aux coups suivants. Seule, elle vaut le surplus de mes tirs des tours simulés suivants sur cette cible. Avec une autre arme, elle est aussi essayée en premier, pour augmenter ses tirs du même tour. Le score tranche.
- **Covid** (`BookContagion.ts`). À la fin de son tour, le porteur transmet son poison à toute entité à 2 cases ou moins. Finir à cette distance d'un ennemi porteur ajoute ce poison à mon danger.
- **Réduction d'effets** (`BeamRelease.ts`, puce Libération). Au tour joué, le livre essaie de la lancer avant mes tirs sur un ennemi qui porte un bouclier ou un boost. Ses boucliers et ses boosts sont alors réduits. Le score décide.
- **Réduction d'effets sur moi** (`SupportItem.purges`). Contre un poison posé sur moi, la Libération peut se lancer sur moi : elle retire 40 % de mes poisons. Comme elle réduirait aussi mes boosts, boucliers et soins sur la durée, elle n'est proposée que si je n'en porte pas et n'en lance pas ce tour (l'agilité du Saut mise à part). Le score décide.
- **Entraves de l'ennemi.** Si l'ennemi peut m'entraver depuis ma case finale, mes tours suivants perdent 0,8 fois la valeur de ces entraves (chance mesurée).
- **Mes coups de zone sur mes alliés** (`BookFriendlyFire.ts`). Les PV qu'un de mes coups de zone ôterait à un allié sont une perte sûre : au poids `allyHeal` pour un poireau, à la valeur du bulbe pour un bulbe.
- **Perte attendue** (`expectedLoss`). Elle vaut le danger de la case multiplié par une fraction apprise pour chaque ennemi (`lossFraction`) : les PV qu'il m'a vraiment pris, divisés par le danger qu'il représentait. Au début du combat, la fraction part d'une valeur de départ, 0,503 quand je suis seul, plus basse quand mon camp est nombreux. Pour un coffre, elle vaut 0,5 ; pour un bulbe, 0,051.
- **Perte attendue en équipe** (`LossShare.ts`). Le poireau le plus avancé vers l'ennemi prend plus de coups que les autres : sa fraction est relevée selon son avance sur l'allié le plus proche de l'ennemi.
- **Dégâts nets** (`itemNet`). Pour chaque coup : le jet, multiplié par la force, par le critique espéré et par le nombre de cibles de la zone, puis diminué des boucliers de la cible.
- **Bouclier de la cible.** Aux tours simulés, le bouclier d'un ennemi tombe à la fin de sa durée. Le livre suppose que l'ennemi le relance dès que sa puce est prête.
- **Effets rares** (`RareEffects.ts`). Mon effet « tuer » prend tous les PV de la cible. Une cible invincible ne reçoit aucun dégât. Quand je suis invincible, la phase adverse ne me retire rien.

### Boosts, boucliers, résistance et sagesse

- **Cibles exactes** (`ItemReach.ts`). Un item ne compte, sur une entité, que par ceux de ses effets qui l'atteignent vraiment selon les règles du jeu.
- **Boosts.** Le livre essaie un boost par caractéristique (force, PT, agilité, PM, résistance, sagesse, magie) comme une variante du tour, sans seuil de PV. Il ne relance pas un boost déjà actif sur la même caractéristique. Le boost de PT est lancé en premier, et un boost de PT d'un seul tour (Adrénaline) seulement si le tour dépense plus de PT que je n'en avais sans lui.
- **Boost qui dure au-delà des tours simulés** (hypothèse). Un boost de force, d'agilité ou de PT encore actif après le troisième tour vaut son gain pour chaque tour restant, au poids 0,4.
- **Boost de PM** (`plan.mpBoost`). C'est la première action du plan, avant l'approche. Il n'est proposé que si les cases gagnées et leur danger ont pu être lus à l'observation. Il est lancé si le score est plus haut avec lui.
- **Boost visé** (`BeamAimedBoost.ts` ; Convoitise, Précipitation). Ces puces donnent des PT ou des PM selon le nombre d'entités dans la zone visée. Le livre ne les construit que si le gain multiplié par la durée dépasse le coût.
- **Bouclier.** Un bouclier lancé dure le temps de son effet. Il est retiré de chaque coup reçu, coup par coup, et n'est jamais « consommé ». Une puce qui augmente la vie max ajoute des PV et de la vie max.
- **Soins, vie et boucliers** (`ItemCare.ts`). Les boucliers sont multipliés par (1 + résistance / 100), le soin et la vie max par (1 + sagesse / 100), avec le critique espéré. Un soin sur la durée (vaccin) rend un tick à chacun de mes tours suivants. Un soin n'est proposé que si un poireau de mon équipe est blessé ; la Régénération (une fois par combat) attend qu'il lui manque 40 % de sa vie max.
- **Soutien visé** (`BeamAimedCare.ts` ; Perfusion, Transmutation). Ces puces de zone sont lancées sur une case voisine dont la zone me couvre sans couvrir aucun ennemi vivant. Si aucune case ne convient, la puce n'est pas proposée.
- **Résistance et sagesse.** Ces boosts sont lancés avant les protections. Ils ne sont essayés que si un de mes objets en profite.
- **Effets déjà actifs sur moi.** Mes boucliers, mes vulnérabilités, mes boosts et mes entraves en cours sont lus au début du tour et tombent à la fin de leur durée dans la simulation.

### Invocation

- **Une action du plan.** L'invocation est jugée par le score comme toute autre action (`BookSummon.ts`, `BookSummonValue.ts`). C'est la dernière action du tour, depuis ma case finale. Elle n'est jamais proposée sur un tour qui gagne le combat, et jamais par le repli gelé.
- **Place et case.** Une équipe a au plus 8 invocations vivantes (`Fight.SUMMON_LIMIT`). Le bulbe est posé sur une case où il ne risque pas de mourir tout de suite, la plus proche possible d'un ennemi. Le Maïs, immobile, ne soigne que dans sa zone (3 cases) : il est posé de préférence près de ma case finale, et son soin ne compte que si j'y finis (`plantHeals`).
- **Caractéristiques du bulbe.** Elles sont lues dans le jeu (`Chip.bulbStats`, `Chip.bulbChips`) à mon niveau. Le bulbe chétif a trois puces : caillou (dégâts), bandage (soin) et protéine (+90 de force pendant 2 tours).
- **Valeur d'un bulbe.** Un bulbe qui n'a pas encore joué vaut sa valeur moyenne par tour multipliée par le nombre de tours qu'il devrait vivre, soit environ 3,1 tours sur un horizon de 4 (`SUMMON_HORIZON`, table de survie `BULB_SURVIVAL`). La valeur d'un tour additionne quatre parts, chacune avec mon poids :
  - le **soin** qu'il me donnera (`selfHeal`) : 0,75 fois son bandage, dans la limite de mes PV manquants et de ma perte attendue ;
  - le **caillou** (`attack`) : ses dégâts nets des boucliers de la cible, à partir du tour où il sera à portée (`BulbContact.ts`), réduits par un taux d'usage mesuré selon le type de bulbe ;
  - la **protéine** (`attack`) : les dégâts supplémentaires que sa force me fera infliger pendant les tours qu'elle couvre, réduits par un taux de 0,33 ;
  - le **leurre** (`defense`) : un bulbe détourne en moyenne 5,8 % des dégâts ennemis (`DECOY_SHARE`, hypothèse). Seul mon premier bulbe compte.
- **Bulbe suivant.** Quand j'ai déjà des bulbes en vie, un nouveau bulbe ne vaut que pour ce qu'ils ne couvrent pas déjà : le soin qui manque encore, et mes tours que leur protéine ne booste pas.
- **Plafond.** Le caillou et la protéine ne peuvent pas valoir plus que les PV qui restent aux ennemis.
- **Prochaine invocation** (hypothèse). Invoquer tôt rend la puce de nouveau prête plus tôt. Chaque enchaînement reçoit donc la valeur d'une invocation future, au tour où la puce sera prête, réduite par la chance que le combat dure jusque-là (`FIGHT_ONGOING`).
- **Bulbes déjà sur le terrain** (`bulbsRound`). À chaque tour simulé, mes bulbes jouent un tour simplifié : ils me soignent, me boostent, puis lancent leur caillou sur ma cible.
- **Exécution.** L'invocation est revérifiée (puce, PT, case) avant d'être lancée. Le journal écrit `[Tactical] summon`. Un bulbe n'invoque pas. Le bulbe reçoit un nom de la liste du poireau, ou de la liste de l'équipe en combat d'équipe (`BulbNames.ts`).
- **Plantes** (Maïs, Piment ; `PlantAwakening.ts`). Une plante ne joue pas de tour : elle se réveille quand une entité entre dans sa zone, au milieu du tour de cette entité, et ses opérations s'ajoutent à celles de son invocateur. Elle joue donc un tour simple, sans carte de danger ni livre : soin sur l'allié le plus blessé, dégâts sur l'ennemi le plus faible, la puce la plus chère d'abord.

## Équipe et bulbes

Principe (`src/Team/`) : le chef désigne une cible commune, sans l'imposer. Chaque poireau et chaque bulbe cherche son propre plan à son tour, sur l'état réel du combat. Aucun plan n'est transmis d'un poireau à l'autre.

- **Chef** (`TeamRoles.ts`). Il est élu à chaque tour parmi nos poireaux vivants. C'est le premier à jouer parmi ceux qui ont plus de 7 cœurs (`LEADER_MIN_CORES`). S'il n'y en a pas, c'est Kassbi, sinon le poireau de plus haut niveau. À la mort du chef, un autre lui succède (`[Team] succession`). Un poireau seul est son propre chef.
- **Qui est des nôtres** (`isOurs`). Sont « à nous » mes bulbes, mon invocateur et les poireaux du même éleveur. En battle royale, deux poireaux du même éleveur sont ennemis : ils n'ont ni chef, ni ordre, ni message en commun.
- **Ordres** (`TeamOrders.ts`). À la fin de son tour, le chef désigne la cible et l'envoie aux nôtres. Si notre tourelle est attaquée (`BaseDefense.ts`), la cible est son agresseur. Sinon c'est la cible du plan du chef, sinon l'ennemi le plus proche.
- **Profils annoncés** (`TeamProfiles.ts`). Chaque poireau envoie aux nôtres ses neuf poids et les dégâts qu'il prévoit à chacun de ses tours simulés. Les dégâts prévus servent à mes boosts sur lui : je sais ainsi ce qu'un boost lui rapportera.
- **Suiveur.** L'ordre du chef donne au poireau allié un objectif pour son tour. Cet objectif est pesé par son propre profil ; rien n'est imposé.
- **L'objectif** (`BulbObjectives.ts`). Avec un ordre, le poireau ou le bulbe retient l'action qui vaut le plus à ses poids : soigner, booster, protéger, ou tirer sur la cible désignée. Au tour joué, ce que cette action rapporte compte 1,5 fois (`ORDER.suivi`). Le journal écrit `[Team] objective`.
- **Surnombre** (`TeamStance.ts`). Quand nous sommes nettement plus nombreux (au moins le double, et au moins 2 de plus), le poids `defense` baisse d'un cran : c'est l'assaut.
- **Garde de la base** (`BaseGuard.ts`). Un suiveur qui n'a pas assez d'opérations pour le livre se place sur une case sûre, soigne la base, tire sur place et booste le chef ou un allié.
- **Perte annoncée par le chef** (`LeaderLoss.ts`, hypothèse). L'ordre porte les PV que le chef s'attend à perdre. Un suiveur soigneur en tient compte pour se placer là où il pourra le soigner.

Les bulbes :

- **Tour d'un bulbe** (`BulbTurn.ts`). À chaque tour, le bulbe observe l'état réel, lit l'ordre du chef, puis joue le livre avec les poids des bulbes (`BULB_WEIGHTS`). Il n'est jamais chef.
- **Mort d'un bulbe.** Un tour mortel coûte au bulbe sa valeur multipliée par sa chance d'en mourir (courbe `BULB_DEATH`). Sa valeur est ce qu'il rapporterait encore à son invocateur (`bulbLifeValue`).
- **Écart aux amis.** Un bulbe évite de finir collé à ses amis quand un ennemi a un coup de zone : sa case finale paie les PV que ce coup leur ôterait (`ThreatMap.collateralAt`).
- **Sortie du chef** (`ChiefExit.ts`). Un bulbe évite de boucher la retraite de son invocateur : sa case finale paie la hausse de la perte attendue de l'invocateur au tour suivant. Ce calcul n'est fait que s'il reste 345 000 opérations. Le journal écrit `[Bulb] exit`.
- **Tir bouché** (`BookRoute.ts`). L'invocateur publie la route de son prochain tour. Un bulbe qui finirait sur cette route paie les dégâts que l'invocateur y perdrait. Le journal écrit `[Book] route`.

L'aide aux alliés, dans le livre :

- **Soin ou protection d'un allié.** Chaque case d'où une puce prête atteint l'allié donne un candidat. Le soin d'un poireau blessé vaut les PV rendus, dans la limite de ceux qui lui manquent, au poids `allyHeal`.
- **Protection** (`AllyGuard.ts`). Un bouclier posé sur un poireau allié vaut les PV qu'il devrait lui épargner pendant sa durée, au poids `allyHeal`. Sur un bulbe, il vaut la valeur du bulbe multipliée par le risque évité.
- **Part servie** (`AidShare.ts`). Une protection ou un boost ne sert pas toujours : l'allié n'est pas forcément attaqué, ou ne tire pas. Le crédit est multiplié par la part qui sert vraiment, apprise en combat. Les valeurs de départ sont 0,386 pour une protection, 0,587 pour un boost de dégâts et 0,338 pour un boost de PT.
- **Soin reçu d'un allié** (`BeamAllyHeal.ts`). Quand je suis blessé, finir à portée d'un allié soigneur me rend, dans la simulation, 0,94 fois son soin. Ma marche vise donc ces cases. En équipe et en éleveur, elle vise aussi les cases à 6 cases au plus de l'allié le plus proche de mon niveau ou plus : un pas vers lui vaut moitié moins qu'un pas vers le meilleur tir.
- **Boost d'un allié** (`AllySupport.ts`). Un boost vaut les dégâts en plus que l'allié en tirera pendant les tours couverts, lus dans son annonce ; sans annonce, dès son premier tir estimé, à 0,33 fois le gain par tour. Des PT en plus valent le tour rempli de tous ses items à dégâts, pas son seul meilleur item. Un boost de PM, de résistance ou de sagesse vaut 0.
- **Faits du jeu à connaître.** Un bulbe joue juste après son invocateur. Un message est effacé à la fin du tour de son destinataire. `sendAll` n'envoie pas à l'émetteur. Un ennemi peut écrire dans ma boîte de messages.

## Observation

`observeTurn` (`src/Brain/TurnObservation.ts`) met à jour, dans l'ordre : la mémoire de l'adversaire, les coffres, les cases atteignables, la carte de danger, le suivi des tours passifs et l'historique.

- **Tour passif** (`StagnationTracker.ts`). Un tour est passif si aucune de mes actions n'a fait perdre de PV à sa cible. Un tir raté ou entièrement absorbé donne un tour passif.

### Cibles et invocations ennemies

- **Cibles** (`livingTargets`, `Targets.ts`). La liste est la même pour le livre et pour le repli gelé. Tant qu'un poireau ennemi est en vie, une invocation ennemie qui n'a pas pu me toucher n'est pas une cible. Elle reste un obstacle et une source de danger.
- **Plafond du livre** (`BookTargetCap.ts`). Le livre vise au plus 4 cibles. Au-delà, les invocations les moins dangereuses, puis la tourelle, restent de simples sources de danger. Tuer la tourelle ennemie donne la victoire.
- **Bulbe de soutien** (`BookSupportBulbs.ts`). Une invocation écartée redevient intéressante si elle a posé sur une cible un bouclier ou un boost encore actif. La tuer retire ces effets : le livre le simule. Mes coups sur elle ne rapportent ni dégâts ni prime ; seul compte le retrait de ses effets.
- **Battle royale.** Tous les joueurs vivants sont des ennemis. Le comportement vient des poids que chaque IA déclare pour ce mode, tournoi d'IA compris. Les deux IA du tournoi y jouent survie « vitale », défense « craintive », soin de soi « prioritaire », attaque « secondaire », sans avancer ; en finale (4 poireaux adverses ou moins), elles reprennent l'attaque « principale » et avancent.
- **Capture du drapeau** (`FightMode.isCaptureFlag`). On gagne en posant le drapeau adverse, invincible, dans notre zone ; sinon nul au bout de 64 tours. Un poireau tué revient 2 tours plus tard. Les drapeaux ne sont ni cibles, ni dangers, ni alliés (`isFlag`). Le poireau joue les règles d'équipe et ses poids des situations `equipe` puis `drapeau`.
- **Tirer le drapeau** (`Brain/CaptureFlag.ts`). Avec un Grappin, un Gant ou une Inversion, le poireau lance d'abord ce qui capture, puis ce qui ramène chez nous notre drapeau sorti de notre zone, sinon ce qui rapproche le drapeau adverse. Sans lancer, il marche vers une case d'où tirer si elle est à deux tours au plus (`MAX_STAGING_TURNS`). Journal : `[Flag]`.

### Coffres

- **Ni cible ni ennemi.** Un coffre est suivi à part (`[Chest]` au journal). En **chasse aux coffres** (`FightMode.ts`), c'est l'inverse : les coffres vivants sont les cibles, et tous les joueurs sont des dangers.
- **Danger du coffre** (`ChestDanger.ts`). Tout coffre vivant ajoute un très fort danger aux cases situées à 7 cases ou moins de lui (`CHEST_REACH`) : 1 000 points ou 3 fois mes PV max, le plus grand des deux. Ce danger compte sur ma case finale : je peux tirer de près puis m'éloigner. La portée réelle du coffre n'est pas connue ; cette règle n'est pas calibrée.
- **Marche hors du coffre** (`chestZoneOf`). Mon chemin d'approche ne traverse aucune case de cette zone.
- **Piège du coffre** (`springChestTrap`, `ChestTrap.ts`). Un coffre intact que l'on frappe riposte, le plus souvent sur le joueur le plus proche de lui. Si je peux frapper un coffre intact depuis ma case et qu'un ennemi en est strictement plus proche que moi, je tire une fois, avec le tir le moins cher. Le reste de mes PT et PM va au plan normal. Le journal écrit `[ChestTrap]`.

### Mémoire de l'adversaire

`EnemyMemory.ts` et ses modules gardent, pour chaque ennemi : ses caractéristiques, ses armes et ses puces connues ou vues en action, son arme en main, ses recharges et ses 20 derniers coups.

- **Recharges.** Une recharge est notée quand l'IA voit la puce utilisée, puis elle baisse de 1 par tour. La carte de danger lit en priorité la recharge donnée par le jeu (`currentCooldownOf`). Une puce est tenue pour prête au prochain tour de l'ennemi si sa recharge est de 1 ou moins.
- **Qui m'a frappé.** Le jeu ne dit pas qui a porté un coup instantané. Une perte de PV est attribuée à un item seulement si un seul item connu peut l'expliquer. Sinon elle est notée « ambiguous ».
- **Suspect** (`EnemyMemory.suspect`). Avec plusieurs ennemis, celui qui avait de quoi me frapper et qui était à portée devient suspect, sauf si l'arme d'un autre ennemi explique déjà la perte. Une invocation suspecte devient une cible.
- **Perte de la phase adverse** (`observeLosses`). Les PV perdus pendant la phase adverse sont répartis entre les ennemis selon le danger que chacun représentait sur ma case. C'est ce qui nourrit la fraction de la perte attendue.
- **Avance de l'ennemi.** L'IA note à chaque tour si l'ennemi s'est rapproché ou éloigné. Le livre s'en sert pour le déplacer aux tours simulés. La posture (`defensive`, `aggressive`, `mixed`) n'est écrite que pour le journal.
- **Mémoires entre combats** (`FoeMemory.ts`, `FightRecord.ts`). Les hooks du jeu gardent, par poireau, nos résultats contre chaque adversaire et par genre de combat. Aucune décision ne les lit.

### Cases atteignables

`ReachableCells.ts` parcourt les cases de proche en proche depuis la case de l'entité, dans la limite de ses PM. Les obstacles et les entités bloquent. Pour moi, ce sont mes PM du tour. Pour une autre entité, ce sont ceux de son prochain tour (`nextTurnStats`).

## Carte de danger

`ThreatMap.ts` et ses modules calculent, pour chaque case que je peux atteindre, la somme des meilleurs dégâts que chaque ennemi pourrait m'y infliger à son prochain tour. La valeur est brute : sans coup critique, et sans mes boucliers ni ma résistance, que le livre retire ensuite.

- **Ce que fait l'ennemi dans ce calcul.** Il se déplace de ses PM, puis tire. La valeur d'une case est le maximum sur toutes les cases d'où il peut tirer, en respectant la portée, la forme de tir et la ligne de vue.
- **Armes.** L'arme en main et ses autres armes connues, au prix de 1 PT pour en changer. Une seule arme par plan, et au plus 4 armes étudiées par ennemi (`MAX_THREAT_WEAPONS`).
- **Puces.** Ses puces offensives prêtes à son prochain tour. Le calcul trouve le maximum exact des dégâts arme plus puces dans ses PT (`planShots`).
- **Ennemis comptés selon les cœurs.** La carte compte au plus un ennemi par cœur, au moins un (`ENEMIES_PER_CORE`) : les poireaux avant les invocations, puis les plus proches. À 1 cœur, seul l'ennemi le plus proche compte ; à 6 cœurs, un combat d'éleveur n'est pas touché. Le soigneur du tournoi d'IA garde la carte entière.
- **Boosts adverses.** Les puces de force, de PT ou de PM prêtes, lancées avant de tirer. La carte en combine 3 au plus (`MAX_THREAT_BOOSTS`), et 4 pour un poireau qui a droit à 10 millions d'opérations ou plus (`threatBoostsBound`). Sous ce seuil, une quatrième puce alourdirait trop la carte.
- **Dégâts.** Les dégâts moyens de l'item, multipliés par (1 + force / 100) et par (1 + puissance / 100). Une vulnérabilité posée par un coup augmente les coups suivants.
- **Poison.** Seul le tick qui tombe avant mon prochain tour compte dans la carte. Les ticks suivants sont transmis au livre.
- **Zone d'effet.** Un item de zone menace ma case même sans la viser : il peut viser une case voisine. Les dégâts baissent de 20 % par case d'écart. **Laser.** Il touche toute sa ligne. Un obstacle l'arrête, pas un corps.
- **Saut et attraction.** Un ennemi qui a un saut prêt peut tirer depuis plus de cases. Il peut aussi lancer d'abord un boost de PM (les Bottes), marcher plus loin, puis sauter : la carte compte cette combinaison. Un Grappin peut m'amener à lui. En battle royale à plus de 4 poireaux adverses, la carte ne compte ni saut ni attraction (`crowdedMelee`).
- **Corps qui bougent.** Une entité qui joue avant le tireur aura bougé : elle ne bouche ni son chemin ni sa vue (`departureOf`). Un allié ou un bulbe que l'ennemi peut tuer d'un seul item ne me protège pas non plus (`bodyOption`).
- **Coffres.** Le danger d'un coffre s'ajoute à celui des ennemis (voir « Coffres »).
- **Garde-fous.** Le calcul s'arrête à 16 000 paires de cases (`MAX_THREAT_PAIRS`) ou à sa part du budget. La carte est alors `truncated` ; elle lit quand même les cases où aucun ennemi ne me vise. Le livre joue (`BookCutMap.ts`) : une case non lue prend le danger de la case lue la plus dangereuse autour d'elle, ou la somme des plus fortes parts lues des ennemis qui la visent si elle est moindre.
- **Exactitude.** Les raccourcis du calcul donnent le même résultat qu'un parcours complet. Les seuls écarts voulus sont les plafonds ci-dessus ; ils sont testés par `tests/threat-map-equivalence.test.mjs`.
- **Économies.** La recherche du meilleur tir d'un ennemi s'arrête dès qu'une case de tir atteint son plus grand plan possible. Les cartes d'une autre zone du même tour (boost de PM, saut) reprennent la préparation des ennemis de la carte du tour (`PreparedStore`), zones de saut comprises, au lieu de la refaire.

## Budgets d'opérations

Le jeu limite le nombre d'opérations par tour (`System.maxOperations`). Chaque recherche a droit à une part de ce maximum (`OPS_BUDGET`, `src/Toolbox/Budgets.ts`). Ces parts sont des choix, non calibrés.

| Constante | Valeur | Rôle |
|---|---|---|
| `SEARCH_GLOBAL_FRACTION` (`ExecutionBudget.ts`) / `SEARCH_END_MARGIN` | 0,95 / 130 000 | Plafond de toute recherche : 95 % du maximum, et au moins 130 000 opérations laissées pour finir le tour (0,87 pour un poireau à un cœur, 1 000 000 d'opérations). |
| `BOOK_END_MARGIN` / `BOOK_END_SHARE` | 200 000 / 1/12 | Réserve que le livre laisse pour finir le tour : la plus grande des deux valeurs (200 000 opérations, ou 1/12 du maximum). Le livre d'un poireau à un cœur s'arrête donc à 80 % ; sans ces marges, le plan B et la fin du tour dépassaient le maximum et le jeu arrêtait l'IA pour le tour. |
| `BOOK_SEARCH_FRACTION` (`BookBudget.ts`) | 0,95 | Part du faisceau. |
| `TACTICAL_SEARCH`, `RESERVE_SEARCH`, `NEXT_TURN` | 0,60 ; 0,30 ; 0,05 | Parts des recherches du repli gelé (`docs/repli-gele.md`). |
| `STAGNATION_ROUTE` / `_MAX` | 0,10 / 0,45 | Part de la route de sortie de stagnation du repli gelé. |
| `THREAT_MAP` | 0,60 | Arrêt de la carte de danger. Pour un bulbe, la part est relevée selon les opérations déjà dépensées avant son tour, jusqu'à 0,95. |
| `THREAT_MAP_AI_TOURNAMENT` | 0,30 | Arrêt de la carte de danger en tournoi d'IA, pour laisser au livre la place de rendre un plan. Les cases les plus lointaines sont coupées d'abord. |
| `TARGET_ZONE` | 0,50 | Arrêt de la zone visée (affichage de mise au point seulement). |
| `EXECUTION_TAIL` | 0,01 | Garde d'exécution : une action n'est lancée que s'il reste plus de 1 % du maximum, plus deux fois la plus grosse action observée. |
| `TIME_GUARD` (`ExecutionBudget.ts`) | 30 M | Garde de temps : le jeu coupe une IA qui calcule plus de 5 secondes dans un tour. La recherche s'arrête donc après 30 millions d'opérations, au-dessus du maximum de tout poireau. La première recherche d'un combat n'a droit qu'à la moitié, 15 M (`_COLD_SHARE`). Après une coupure du jeu, la garde descend à 4 M (`_AFTER_CUT`). |

- **Livre affamé** (`Brain/BookStarvation.ts`). Si le livre a été coupé sans rendre de plan, il n'est pas retenté tant que la situation n'offre pas nettement plus de place (`BOOK_RETRY_ROOM` = 1,25). Le plan B joue à sa place. En tournoi d'IA, le livre n'est jamais sauté : il est retenté à chaque tour (`bookSkips`).
- **Temps non payé.** Le jeu neutralise jusqu'à la fin du combat une IA qui cumule 15 secondes de calcul non compté en opérations. Pour cette raison, l'IA ne lit jamais `System.usedRAM`.
- **Où lire les mesures.** Au journal : `Operations:`, `[Book] ops` et `SEARCH CUT`.

### Coûts natifs officiels

Source : `https://leekwars.com/api/function/get-all`, champ `operations`. Ce sont les noms LeekScript ; la correspondance avec les méthodes de l'API TypeScript est supposée.

| Fonction | Opérations | Fonction | Opérations |
|---|---|---|---|
| `lineOfSight` | 31 | `getCellsToUseWeapon`, `getCellsToUseChip` | 25 834 chacune |
| `canUseWeapon`, `canUseChip` | 45 | `useWeapon`, `useChip` | 3 000 |
| `moveToward`, `moveTowardCell` | 500 | `getCellDistance`, `getDistance` | 15 |
| `getCooldown` | 30 | `getCellFromXY` | 5 |
| `sendAll` / `sendTo` | 40 / 15 | `getMessages` | 100, plus 100 par message |

## Journalisation

Seul `Toolbox/Logger.ts` écrit dans le journal, et seul `Toolbox/Marker.ts` marque le terrain. Chaque ligne appartient à un contexte : `PLANNING` (le plan), `THREAT`, `REACHABLE`, `MEMORY`, `CHIP`, `OPERATIONS`, `ERROR` (en rouge). La liste des lignes et leur lecture sont dans `docs/observation-et-faisceau.md`.

- **Contextes actifs.** Tous le sont par défaut, sauf l'affichage des zones (`ACCESSIBLE_ZONE`, `DANGER_ZONE`, `TARGET_ZONE`), qui coûte cher. Pour une mise au point : `new LeekProfile().showDangerZone()`, `showAccessibleZone()` ou `showTargetZone()`.
- **Messages d'équipe** (`TEAM_MESSAGE`). Au tour d'un poireau suiveur, chaque message reçu est écrit : `[Team] message from #<auteur> type <type>: <paramètres>`.
- **Tour d'un bulbe.** Seules les lignes essentielles et les erreurs sont écrites.
- **Quota du jeu.** Un éleveur a droit à 500 000 caractères de journal par combat, partagés entre ses poireaux. L'IA garde de la place pour les lignes essentielles des tours restants (`openJournalTurn`).
- **`SEARCH CUT [<origine>] cause=<…> ops=<n>/<max>`** (en rouge). Une recherche a été coupée ou écartée par un plafond. La ligne dit l'origine (`livre`, `repli`, `carte de danger`, `plan B`…), la cause et qui prend le relais.
- **Fin de tour** : `[History] T<tour> TP <utilisés>/<dispo> MP <utilisés>/<dispo> dealt <n> taken <n> passive <n> | <action>:<retour du jeu>:<dégâts>; …`.

## Limites connues

- **Forme d'un tour.** Le livre tire d'une seule case par tour, sur deux cibles au plus. Il ne sait pas tirer, se déplacer, puis tirer encore.
- **Danger nul ne veut pas dire sans risque.** La carte ignore les items et les PM de l'ennemi que l'IA n'a pas encore vus. De même, un tour « mortel » n'est pas une mort certaine.
- **Chance de tuer.** Elle n'est pas calculée pour le poison ni pour un soin rendu. Aux tours simulés, elle est réduite (`KILL_CERTAINTY` : 0,79 au tour 2, 0,49 au tour 3), parce qu'une mise à mort prévue à l'avance réussit moins souvent.
- **Puces de zone sur moi** (`selfHitRadius`). Une puce de zone qui me toucherait n'est jamais lancée d'une case située dans son rayon autour de la cible.
- **Case visée** (`BookAim.ts`). Quand le tir direct d'une puce ou d'une arme de zone (Lance-grenades) est impossible (cible cachée derrière un obstacle ou juste hors de portée), le livre vise une case voisine dont la zone contient la cible, comme la case libre devant l'obstacle. Les dégâts baissent de 20 % par case d'écart. La zone ne doit contenir ni moi, ni un allié, ni un coffre.
- **Non simulé.** L'effet de recul de la Lance solaire, le Grappin lancé par moi, les arrondis du jeu et le Fusil d'explorateur (jamais tiré). Du côté ennemi : ses effets « tuer », son retrait de vie max et son soin sur critique.
- **Coups critiques.** Le livre compte les critiques en moyenne. La carte de danger et le repli gelé les ignorent.
- **Livre et repli gelé diffèrent sur le soin.** Le livre n'a aucun seuil de vie. Le repli gelé garde ses seuils (`docs/repli-gele.md`).
- **Hypothèses sur l'API du jeu, non vérifiées en combat.** `entity.strength` contient les boosts actifs. `Effect.turns` vaut 1 au dernier tour d'un effet. La recharge d'une puce ennemie est lisible par `currentCooldownOf`. Un laser touche tous les alliés et toutes les invocations de sa ligne.
- **Posture adverse.** Ses seuils ne sont pas calibrés, et elle mesure le déplacement de l'ennemi, pas son intention.
- **Portée des tests.** `types/leekwars.d.ts` est un sous-ensemble local de l'API : les tests valident la logique, pas la force en combat.

## Repli gelé

Le plan conjoint, le recul sans tir, les seuils de vie, la sortie de stagnation, le plan B et les boosts du repli sont décrits dans [`docs/repli-gele.md`](repli-gele.md). Le repli gelé ne reçoit que des corrections de bug et des baisses de coût qui ne changent pas son résultat.
