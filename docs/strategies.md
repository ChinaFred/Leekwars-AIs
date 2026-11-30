# Stratégies de combat de Kassbi

Stratégie **en vigueur**, sans historique : l'historique est dans [`ChangeLog.md`](../ChangeLog.md) et `git log`. Le code fait foi ; chaque constante est suivie de son fichier. Une règle par ligne : un changement de seuil, de condition ou d'ordre de planification
modifie la ligne de sa section et ajoute un test de régression. Le repli gelé est décrit à part : [`docs/repli-gele.md`](repli-gele.md).

**Sommaire** — [Chaîne de décision](#chaîne-de-décision) · [Livre](#livre) · [Équipe et bulbes](#équipe-et-bulbes) · [Observation](#observation) · [Carte de danger](#carte-de-danger) · [Budgets d'opérations](#budgets-dopérations) · [Journalisation](#journalisation) · [Limites connues](#limites-connues) · [Repli gelé](#repli-gelé)

## Chaîne de décision

**Stratégie principale : le livre de combos** (`Kassbi_Book.ts`, `BookTurn.ts`). Le **repli gelé** (`planAct` : `TacticalPlanner.ts`, `ReservePlan.ts`) ne sert que sans plan du livre et ne reçoit que des corrections de bug et des baisses de coût à résultat identique ; mais `PassiveApproach.ts` et `stagnationEscape` (`TacticalStagnation.ts`, gelé) jouent avant lui dès 3 tours passifs. Un tour :

1. **Paroles** : en fin de tour, avec les PT que le plan n'a pas utilisés : salutation une fois (`greetOnce`, 1 PT, reportée sans PT), puis récit du poireau (`tellLeekLife`, récit choisi par le NOM du poireau : `lifeLinesOf`, Poireautecteur a le sien, Kassbi et tout autre nom `SPEECH_LEEK_LIFE`) ; 2 `say` au plus par tour (`TurnSpeech.ts`).
2. **Observer** (`observeTurn`, `src/Brain/TurnObservation.ts`) : voir « Observation ». Chaque collecte est protégée : une erreur est journalisée (`ERROR`) sans interrompre le tour. Puis le coffre (`springChestTrap`, `ChestTrap.ts`) : le piège seul, voir « Coffres ».
3. **Approche passive** (`PassiveApproach.ts`, avant le livre) : à `PASSIVE_APPROACH_TURNS` = 3 tours passifs (approche exclue), la route de marche de la sortie de stagnation est jouée SANS recherche du livre (économie d'ops non mesurée), même contre un ennemi qui bouge.
   - Garde-fou : danger < `PASSIVE_DANGER_LIFE_FRACTION` (0,75) × mes PV, jamais une case létale ; hors zone de tir, une case plus exposée que la mienne seulement faute de case conforme plus proche. Sinon, déjà en zone de tir ou données absentes : le livre joue.
   - Arrivé en zone de tir avec des PT : `planAct` tire (plan B avec la carte de danger du début du tour). Un dégât remet la passivité à 0. 3 tours : non calibré.
4. **Livre** (`planWithBook`, `BookPlanner.ts`) avec `leekProfile` (déclaré dans `Main/`, voir « Score et poids »), l'objectif `objectiveOf(poids)` (`BookObjective.ts`) et le compteur de duel `StandoffTracker`. Le tour 1 du meilleur enchaînement est exécuté par `executeTacticalPlan`, même vide (attendre sur place est un verdict du score).
5. **Repli gelé** : sans plan du livre (données absentes ou périmées, budget coupé, erreur, tous les plans laser écartés), `planAct` (`src/Brain/PlanActScenario.ts`) avec le même `leekProfile` : plan conjoint si les cartes du tour sont complètes, sinon plan B. Sans `Field.cellFromXY`, `Fight.weaponCells` ou `me.canUseChip` : aucune action, absence journalisée (`PLANNING`).
6. **Arme du tour 1** (`equipOpeningWeapon`) : sans arme équipée et avec 1 PT restant, équiper l'arme que le meilleur enchaînement du livre utilise en premier aux tours simulés suivants (`TacticalPlan.later`, lu sans relancer la recherche).
   - Sans cette arme (pas de plan du livre, tours non simulés, aucune arme dans ces tours) : dégâts moyens par PT × part des distances de tir plausibles du prochain contact où l'arme tire (`contactWindow` : distance à l'ennemi le plus proche, PM des deux camps, portée max ; mon déplacement du tour 1 est déjà fait, PM d'avant boost ; aucune constante), puis portée la plus longue.
   - Une arme de portée 1 ne gagne que si le contact au corps à corps est plausible. Ligne `[Weapon]` avec la source. Puis mémorisation des PV de fin de tour.

### Exécution du plan
- Un plan est entièrement décidé et affiché (`PLANNING`) **avant** sa première action, tous les boosts compris (force, PT, agilité, PM) et l'invocation : aucune action n'est lancée ni décidée hors du plan, et aucun second plan n'est cherché une fois l'exécution commencée.
- Ordre (`TacticalExecution.ts`) : boost de PM → approche → boosts (PT, force, agilité) → protections → soutien d'allié → 1re arme → puces offensives → tirs → suite (achever puis entamer) → déplacement final → invocation. Avant chaque tir d'un laser, la ligne réelle est relue (`laserRefusal`) : un coffre, ou un allié absent de `laserAllies`, annule le tir.
- Chaque action revérifie PV, PT, cooldown, `canUseWeapon` / `canUseChip` ; retour natif > 0 = action faite. Une puce refusée à l'arrivée est journalisée (`chip unavailable` ou `chip refused`) et sautée : le reste du plan continue, ses PT ne sont pas replanifiés.
- Arrêtent le plan : l'échec du boost de PM (refus natif ou PM non gagnés), une case de tir bloquée ou non atteinte, des ennemis qui ne sont plus aux cases prévues. Un ennemi mort pendant mes actions (PV 0) ne périme ni le plan ni le recul final.

## Livre

`Brain/BookTurn.ts` joue le tour par faisceau sur une table de combos (`CombatBook.ts`, `BookBeam.ts`, `BookPlanner.ts`) : `BEAM_WIDTH` = 5 enchaînements, `BEAM_DEPTH` = 3 tours, poids des tours `TURN_WEIGHTS` = 1 / 0,6 / 0,4 (`BookBeam.ts`). Seul le tour 1 du meilleur enchaînement est exécuté ; tout est recalculé au tour suivant.

### Candidats et combos
- Un candidat par (case atteignable, cible, variante de boost) dont la table donne un tir, et un sans tir par (case, variante) contre l'ennemi le plus proche ; table lue une fois par classe de case (distance, ligne de vue, forme). Détail : `docs/observation-et-faisceau.md`.
- Les `REFINE_KEEP` = 12 meilleurs groupes d'actions, classés sur leur potentiel (danger final nul), reçoivent une case finale de repli, un soin ou bouclier et une invocation.
- **Jusqu'à deux armes différentes par tour** : à chaque lecture `ANY`, la table compare puces seules, chaque arme seule et chaque paire d'armes utilisables de la même case (au moins un tir de chacune, `maxUses` par arme, puces en plus). Pas de combo à 3 armes.
- Deux armes : chaque arme autre que celle en main coûte 1 PT de changement, l'arme en main joue en premier ; à total égal, le combo à moins d'armes gagne. `TacticalPlan.weaponSegments` (suite ordonnée [(arme, tirs)], `weaponSegmentsOf`) ; `weapon` = 1re arme, `weaponShots` = total.
- Exécution à deux armes : équiper la 1re arme, puces, tirs du segment, équiper la suivante (1 PT), tirs ; un tir refusé ou impossible arrête les segments suivants. Un plan à deux armes contenant un laser est écarté comme tout plan laser refusé (la ligne n'est revérifiée que pour une arme).
- **Achever puis entamer** (`FollowUp`, `expandTurn`, tous niveaux) : un tir qui tue sa cible A avec la marge `KILL_MARGIN` (1,1) sans gagner ajoute, pour chaque autre ennemi vivant B touché de la même case, le candidat « combo le moins cher qui achève A, puis B avec les PT restants ». Le tir ordinaire reste candidat : le score tranche.
- Suite : table et classe de case de B, éclaboussure comprise ; arme en main = la dernière tirée sur A ; items tirés sur A interdits à B (hypothèse prudente : un 2e lancer permis par `maxUses` est perdu) ; pas de suite avec un soutien d'allié.
- Suite : dégâts = A + B, chacun plafonné par ses PV ; prime `kill` sur les seules cibles tuées (`TurnOutcome.killed`) ; victoire si A et B étaient les derniers ; part de B retirée du danger s'il meurt avec la marge ; soin, bouclier ou invocation réduisent la suite d'abord, puis relisent A seul si son combo n'est plus payable.
- Exécution de la suite (`TacticalPlan.followUp`) : actions sur A, puis la suite, puis déplacement final et invocation ; A mort : la suite vise B ; A vivant : elle vise A, item par item si le contrôle natif l'accepte, sinon l'item est sauté (`[Tactical] follow-up: …`). Suite au laser : plan écarté (`[Book] follow-up with a laser: fallback`).
- **Laser d'arme** : le faisceau ne simule pas la ligne. Le plan est écarté si la ligne touche un coffre ou si les alliés touchés coûtent plus que les ennemis ne rapportent : le plan SUIVANT du faisceau le remplace (`planAct` seulement si tous sont écartés) ; sinon il note `laserAllies` (visée non optimisée, tours simulés non vérifiés).
- **Fuite sans tir** (`penalizeFleeNoShot`) : au tour 1, une étape à 0 dégât, en recul, qui ne lance ni soin, bouclier, soutien d'allié ni invocation (un reste de bouclier n'exempte pas) perd `FLEE_NO_SHOT_WEIGHT` = 1,0 × les dégâts du meilleur tir non létal (rien si tout tir est létal). Non calibré. **Case visée** des puces de zone (`BookAim.ts`) : voir « Limites connues », « Puces de zone ».

### Score et poids
`new LeekProfile(poids, agressivité du repli = 50)` configure une IA. Déclarations dans `Main/` : `Kassbi_Book.ts`, `Kassbi_Subordinate.ts` et `Poireautecteur_Book.ts` déclarent chacun deux profils, `leekProfile` (le poireau) et `bulbProfile` (ses bulbes, `BULB_WEIGHTS`). Le premier profil construit installe la journalisation.
- Chaque terme du `TurnOutcome` reçoit son poids (`objectiveOf`, `BookObjective.ts`) ; un poids absent, négatif ou non fini prend sa valeur par défaut (`DEFAULT_PLAN_WEIGHTS`, ceux de Kassbi). Le livre ne lit pas `fallbackAggression`.
- Soin et bouclier ne sont pas filtrés par des seuils de vie : permis si le profil l'autorise (`allowHealing`, `allowShielding`, vrais ; mon soin seulement s'il manque des PV), le score tranche. Score d'une étape = Σ poids × terme ; score d'un enchaînement = Σ `TURN_WEIGHTS[t]` × score de l'étape du tour t. Poids non calibrés :

| Poids | Terme du tour | Kassbi | Poireautecteur | Bulbe |
|---|---|---|---|---|
| `attack` | dégâts utiles | 1 | 1 | 0,4 |
| `kill` | prime de mise à mort : part des dégâts du tour sur les cibles qu'il tue (`TurnOutcome.killed`) | 0,5 | 0,5 | 0,2 |
| `defense` | danger exposé de la case finale (retranché), sans la part d'un ennemi mort ; 0 si le tour tue le dernier ennemi | 0,5 | 0,5 | 0 |
| `shield` | danger évité par mes boucliers | 0 | 0 | 0 |
| `selfHeal` | mon soin | 0,5 | 2 | 0 |
| `allyHeal` | soin d'un poireau allié | 0,5 | 2 | 2 |
| `allyBoost` | boost d'un poireau allié : son gain de dégâts estimé (force, PT, agilité) sur les tours couverts (`AllySupport.ts`) | 0,5 | 0,5 | 1,5 |
| `progress` | progrès vers l'ennemi, sans dégâts seulement (`PROGRESS_WEIGHT`) | 1,25 | 1,25 | 1,25 |
| `survival` | × pénalité d'un tour mortel (`LETHAL_PENALTY` + excès du danger sur mes PV) | 1 | 1 | 0 |

- Part d'un ennemi mort (`defense`) : `ThreatMap.breakdownAt`, `BeamEnv.partAt` ; cible (ou cible de la suite) tuée ce tour avec la marge `KILL_MARGIN`, ou morte à un tour simulé précédent : elle ne frappe plus, ni sur ma case, ni sur celle de repli, ni sur mes PV simulés.
- Rangs du tour joué avant le score (`betterPlayedStep`, `selectNodes`) : non mortel, puis gagnant (`won` : dernier ennemi tué avec `KILL_MARGIN`) ; entre gagnants, `betterWin` : jet minimal qui tue, moindre danger, marge moyenne, moins de PM. Tour 1 mortel : si tous le sont, `survival` départage (0 : dégâts ; 1 : moins exposé). Létal : exposé ≥ PV + soin ; duel : « Profondeur et budget ».

### Profondeur et budget du faisceau
- Niveau 1 toujours complet ; niveaux 2 et 3 **toujours tentés** (`worthDeepening`, seul `deepen: false` l'interdit), bornés par le seul budget (règle des 30 % retirée). Pas de niveau de plus si le meilleur tour 1 gagne (`skipped level 2: turn 1 wins the fight`) ou si tous les nœuds ont le même tour 1, un seul nœud compris (`unanimous turn 1`) : il ne changerait pas le tour joué.
- Budget du faisceau depuis sa création : `BOOK_SEARCH_FRACTION` (`BOOK_DUEL_SEARCH_FRACTION` en duel ; `BookBudget.ts`), toujours borné par `bookSearchCap()`. Valeurs : « Budgets d'opérations ». La coupure journalise `operations reserve (book fraction)` ou `(global cap)`. Politique de budget non mesurée en combat.
- Garde par parent (`runBeam`) : un niveau suivant s'ouvre si le reste couvre le coût mesuré d'un nœud du niveau précédent × `NODE_COST_MARGIN` = 1,0, puis développe ses parents dans l'ordre tant que le reste couvre le plus cher déjà développé. Arrêté ou coupé en cours, il est gardé sur ses parents complets s'il en a au moins 2 ; sinon le niveau précédent reste.
- **Duel** (`BookStandoff.ts`) : sur `STANDOFF_WINDOW` = 6 débuts de tour, mes PV n'ont pas baissé, j'ai infligé au moins `STANDOFF_MIN_NET_FRACTION` = 15 % des PV max adverses, et leurs PV ont pourtant baissé de moins de 15 %.
- En duel : limite létale × (1 + `STANDOFF_ACCEPT_STEP` 0,25 par tour au-delà de la fenêtre), au plus `STANDOFF_ACCEPT_MAX` = 2,0 ; un danger ≥ `STANDOFF_NEVER_EXPOSED` = 2 × mes PV n'est jamais accepté ; poids du danger réduit de `PASSIVE_RISK_STEP` (0,5) par tour de duel. Duel ignoré sous `MIN_LIFE_RATIO_FOR_BOOST` = 50 % de PV.

### Tours simulés
- Aux tours simulés 2 et 3, l'ennemi avance vers moi de ses PM, sauf : posture `defensive` ET fuite à son DERNIER tour observé (`EnemyStanceReport.retreating`, `retreatFromMe` : il recule) ; ou pas rapproché à son dernier tour observé (`approaching` faux, `stayStill` : il reste en place ; sans observation : il avance).
- Sans tir promis, le meilleur enchaînement peut rester sur place : il est exécuté, et l'approche passive avance après 3 tours passifs (un bulbe, qui n'en a pas, reste immobile). Hypothèse non vérifiée : un ennemi qui alterne fuite et immobilité est simulé immobile après un tour immobile ; armure adverse non simulée.
- **Soin simulé** : à chaque phase adverse simulée (y compris celle qui suit le tour réel), un ennemi vivant regagne `EnemyMemory.expectedHeal` = Σ de ses puces de soin connues de soin moyen × (1 + sagesse de base / 100) / max(1, cooldown), plafonné à ses PV manquants ; ni critique, ni boost de sagesse, ni PT, ni bulbes.
- Une mise à mort au tour réel reste une mise à mort ; aux tours simulés, victoire et prime lisent les PV soignés. Ligne `[Book] enemy heal per simulated turn`. Risque : un soin surestimé rend tout tir « inutile » et Kassbi attend ; limite létale inchangée.
- PT et PM de départ d'un tour simulé (`catalogFor`, `base`) : le total du tour (`maxTP`, `maxMP`, boosts actifs retranchés), pas ce qu'il reste au plan ; le tour joué garde le reste. Livre dimensionné sur ce total.
- Dégâts pris au tour simulé suivant : `DAMAGE_TAKEN_FRACTION` = 0,5 × danger exposé de la case finale (boucliers déduits, morts retirés). Heuristique. Mes dégâts tiennent compte des critiques espérés : `criticalFactorOf(agilité)` = 1 + 0,3 × min(1, agilité / 1000) (`CRITICAL_FACTOR` = 1,3, `CombatBook.ts`), pour mes tirs et ceux d'un bulbe simulé.

### Boosts, boucliers, résistance et sagesse
- Boosts de force, PT, agilité et PM : variantes du faisceau (`boostVariants`), au plus un par statistique et par tour, jamais sur un effet de la même statistique actif, aucun sous `MIN_LIFE_RATIO_FOR_BOOST` = 50 % de PV (`bestReadyBoost`, `BookBeam.ts`). Le boost de PT est lancé avant les autres.
- **Boost de force sans tir** (cible lointaine) : crédit `IDLE_BOOST_SHOT_WEIGHT` = 0,75 × (durée − tour du premier tir) × gain de dégâts du boost, seulement si aucun tour suivant n'est simulé. Durées lues dans les combats : protéine 2 tours, motivation 3 (le tour du lancer compte pour 1).
- **Boost de PM** : `plan.mpBoost`, première action exécutée, avant l'approche. PM + gain dès le lancer, puis `Buff` `mp` (leather_boots : 2 tours) : zone atteignable et cases de tir des tours simulés à PM + PM actifs. Aucun crédit forfaitaire : il n'est lancé que si le score de l'enchaînement est plus haut.
- Boost de PM, tour 1 : zone et carte de danger à PM + gain demandées une fois à l'observation (`mpZoneFor`, seulement si la puce est prête) ; tronquées, danger inconnu ou opérations au-delà de `searchGlobalCap()` : pas de boost de PM.
- **Bouclier** (`stepOf`, `nextState`, `BookCatalog.ts`) : durée `shieldTurnsOf`, tour du lancer compris (Shield : 3 tours). `SimState.shields` porte aux tours simulés les restes non consommés, boucliers déjà actifs (`me.effects`) compris.
- Bouclier : chaque phase adverse consomme d'abord le relatif, puis l'absolu, du plus ancien au plus récent ; un bouclier expiré ou vide disparaît ; tour gagné : rien consommé. Le crédit `exposed` d'un tour compte ces restes.
- Le bouclier absolu lancé vaut valeur × (1 + résistance / 100), le soin valeur × (1 + sagesse / 100) ; résistance et sagesse = base + boosts actifs + boost lancé CE tour.
- **Solidification** (effet 42, résistance) et **Connaissance** (effet 44, sagesse), `bestSupportBoost` : variantes lancées avant les protections, jamais sans une puce de bouclier absolu (resp. de soin, PV manquants) prête et payable avec les PT restants, jamais deux effets du même type ; sans seuil de PV ; le score tranche.
- Hypothèses non vérifiées en combat : `me.resistance` / `me.wisdom` incluent les boosts actifs ; la valeur d'un effet de bouclier actif est le reste ; un bouclier relancé ne s'empile pas (le cooldown l'interdit).

### Invocation
- Action du plan du livre, jugée par le score du faisceau (`BookSummon.ts`, `BookSummonValue.ts`, `BookBeam.ts` `bestSummon`), jamais hors plan ni au repli (plan conjoint, plan B, approche passive).
- Candidat de chaque groupe raffiné, à chaque tour simulé : dernière action depuis la case finale (combo relu à PT réduits, soin, bouclier et soutien d'allié compris), puce prête, PT, place d'équipe, case valide comme le moteur (portée, motif, libre, ligne de vue), jamais sur un tour qui gagne.
- Place d'équipe : `Fight.SUMMON_LIMIT` = 8 invocations vivantes par équipe (constante officielle ; repli `SUMMON_LIMIT_FALLBACK` = 8 si absente ou invalide, `BulbSummoning.ts`) ; refus -5. Risque : jusqu'à 8 bulbes, donc 8 plans d'allié en fin de tour du chef et autant d'envois `sendAll`.
- Bulbe : `Chip.bulbStats` à mon niveau (moteur `BulbTemplate.createInvocation` : min + ⌊(max − min) × min(300, niveau) / 300⌋ ; niveau 49, chétif : 90 PV, force, agilité, sagesse et science 16, 4 PT, 3 PM) et `Chip.bulbChips` (caillou 20,98 par tour, bandage 29,58, protéine +90 de force sur 2 tours ; casque sur lui seul, à poids nul : jamais lancé).
- **Valeur moyenne, bulbe invoqué jamais joué** : `N_eff × V̄`, en points avec MES poids, même valeur à toute profondeur (le poids du tour `TURN_WEIGHTS` s'applique ensuite comme à toute étape). Poids lus par évaluations unitaires de l'objectif (`valueWeights`).
- `N_eff = Σ_{k=1..R} S(k−1)` : S = survie après k tours de bulbe (`BULB_SURVIVAL` = 1 ; 0,88 ; 0,63 ×4 ; 0,54), R = `SUMMON_HORIZON` = 4 (choix, non mesuré) : N_eff ≈ 3,1. `V̄ = max(((c − 1) × (soin + caillou) + protéine) / c, soin + caillou)`, c = max(durée, recharge) de la protéine (3 ; R si recharge < 0 ou inconnue). Coefficients `BULB_BEHAVIOR` (soin 0,48, protéine 0,33, caillou 0,13) :
  - soin = `selfHeal` × 0,48 × min(bandage 29,6 ; manquants / N_eff + dégâts encaissés par tour), jamais au-delà de mes PV manquants (manquants après MON soin du tour ; dégâts = `DAMAGE_TAKEN_FRACTION` × danger exposé de ma case finale ; intact et sans exposition : 0) ; caillou = `attack` × 0,13 × 20,98 ;
  - protéine = `attack` × 0,33 × 2 tours couverts × D̂ × 90 / (100 + ma force), D̂ = mes dégâts par tour à PT pleins (`allyTurnDamage` : meilleur item répété, ni portée ni boucliers) ; 0 si ma force est déjà boostée (effet actif ou lancé ce tour). Plafond : dégâts du caillou et de la protéine sur l'horizon, en PV, au plus les PV ennemis restants après mon tour (même facteur ; 0 PV : soin seul).
- Rendements décroissants : avec un bulbe déjà vivant (terrain ou invoqué dans l'enchaînement, `SimBulb.id` -1), seul le caillou compte (le soin est plafonné par mes PV manquants, la protéine ne s'empile pas). Un boost d'un bulbe sur moi couvre 2 de mes tours (il tombe au début du tour du bulbe T + 2), pas durée − 1 : valeur moyenne, bonus de `bulbsRound`, `allyBoostGain`.
- Case d'invocation : non mortelle pour le bulbe (danger de ma carte sans les morts de mon tour < ses PV), puis la plus proche d'un ennemi vivant, puis l'ordre (mémoïsée par état, case finale et ennemis vivants).
- **Bulbes déjà sur le terrain** : à chaque tour simulé, tour léger (`bulbsRound`, `playSimBulb`, poids du profil des bulbes, `BookOptions.bulbProfile`) : cible = ma cible si elle vit, sinon l'ennemi le plus proche de ma case finale ; cases : la sienne, en avançant vers chaque cible, vers moi.
- Tour léger : soins (moi si blessé, autres poireaux au tour 1) et boosts (valeur `AllySupport.ts`, nulle si déjà boosté) puis caillou, case non mortelle d'abord. Leur soin est plafonné par mes PV après mon propre soin, leur protéine empêche la mienne, leurs dégâts changent les PV ennemis.
- Exécution : `me.summon(chip, cell, () => playBulbTurn(profil des bulbes))` en dernier (l'IA du bulbe est une fonction du code de l'invocateur), revérifiée (puce, PT, case relue, `canUseChipOnCell`), ligne `[Tactical] summon … -> <code>`. Un allié qui exécute le plan du chef n'invoque pas ; son propre livre si.
- Constantes mesurées sur peu de bulbes (17 bulbes chétifs, 7 combats, posés par l'ancienne règle d'invocation) : hypothèses à recalibrer, groupées dans `BookSummonValue.ts` ; bulbe chétif seulement. Coût réel en ops non mesuré. Déduit du monde `combat-book-beam` : invoquer ne passe devant un tir que s'il fait moins de 4 dégâts en bonne santé, 15 blessé de 100 PV.
- Non comptés : le leurre (bulbe pris pour cible), l'invocation critique (× 1,2), le risque de tir ennemi sur les bulbes (`EnemyMemory` ne note pas ses tirs sur un bulbe). Écarts au vrai livre : bulbe du terrain immortel, son soin hors de la limite létale de mon tour, valeur au-delà de l'horizon non comptée.

## Équipe et bulbes

**Équipe, chef et bulbes** (`src/Team/`) : le chef désigne la cible et calcule les plans de ses bulbes ; chaque poireau cherche son propre plan, sur l'état réel de son tour.
- **Chef** (`TeamRoles.ts`) : élu à chaque tour sur l'état visible, sans message, parmi les poireaux vivants de notre éleveur (ni invocation, `Entity.summoned` ou `instanceof Bulb`, ni poireau d'un autre éleveur) : le poireau nommé `LEADER_NAME` = `Kassbi` s'il est là, sinon le plus petit `id` ; mort, il est remplacé au tour suivant (`[Team] succession`). Seul des nôtres : son propre chef.
- **À nous** (`isOurs`) : même poireau propriétaire que moi (moi, mes bulbes, mon invocateur), sinon même `farmerID` lu des deux côtés ; un bulbe suit son invocateur. `farmerID` absent ou null (combat anonyme, autre éleveur) : pas à nous. Réserve, plans, ordres et profils ne concernent que les nôtres. Non vérifié en combat : lecture de `farmerID`.
- **Ordres** (`TeamOrders.ts`) : en fin de tour, le chef désigne la cible de l'équipe : celle de son plan si elle vit, sinon règle locale (ennemi le plus proche du chef, à égalité le plus petit `id`, sans les invocations tant qu'un poireau ennemi vit).
- Il l'écrit sur le tableau de son module (lu par ses bulbes) et, s'il a un autre allié vivant de notre éleveur, l'envoie par `Network.sendAll` (`TeamChannel.ts`, `Message.Type.CUSTOM` = 13). Sans `Network`, `Message` ou `CUSTOM` : règle locale.
- **Plans du chef** (`TeamPlans.ts`) : en fin de tour, son tour clos (PV, `[History]`, paroles), le chef CALCULE un plan pour chaque bulbe de notre éleveur et l'ENVOIE (tableau du module, et `sendAll`) ; il ne joue jamais à la place d'un autre. Aucun plan pour un poireau allié : un ennemi joue entre deux poireaux, le plan serait lu sur un état qui a changé.
- Plafond des plans d'alliés : `TEAM_PLANS` (carte de danger de l'allié et son livre), jamais réduit par la réserve ; le premier allié du tour n'est jamais refusé pour son coût, un allié de plus seulement si le coût mesuré du plan précédent de CE tour y tient.
- **Réserve de la recherche du chef** (`AllyPlanReserve.ts`) : un chef qui a un bulbe vivant de notre éleveur arrête toute sa recherche (carte de danger, livre, plan B, plan conjoint, boost de PM, route de stagnation) à `searchGlobalCap()` = `SEARCH_GLOBAL` moins la réserve (livre : `bookSearchCap()` moins la réserve), levée quand les plans d'alliés commencent.
- Réserve = coût mesuré de la fin de tour au dernier tour où des plans ont été calculés (exécution de mon plan + plus gros plan d'allié) ; amorce `ALLY_PLANS_RESERVE_PRIMER` sans mesure (tour 1) ; au plus `ALLY_PLANS_RESERVE_MAX_SHARE` × `SEARCH_GLOBAL`. Valeurs : « Budgets d'opérations ».
- Réserve nulle hors chef, pour un bulbe, sans bulbe vivant de notre éleveur (un poireau allié ou un bulbe étranger n'arme rien : plafond à `SEARCH_GLOBAL`) et sans `System`. Un bulbe invoqué pendant le tour n'existe pas encore quand elle est posée : son plan reste opportuniste. Lignes `[Team] ops reserve for ally plans` (début du tour) et `[Team] ally plans cost`.
- Plan d'un bulbe : PT et PM = `allyTp` / `allyMp` (`AllySupport.ts` : `maxTP` / `maxMP`, à défaut le plus grand `tp` vu et le `mp` actuel) ; profil des bulbes ; cible désignée.
- Livre vu depuis l'allié : sa zone et sa carte de danger d'après les ennemis observés par le chef (zones ennemies et ligne de vue ignorent son corps, pas celui du chef), rangées dans l'entrée de l'allié de la mémoire du chef (`updateAllyContext`, jamais à la place des siennes).
- **Profils annoncés** (`TeamProfiles.ts`) : à chaque tour, chaque poireau (chef ou suiveur, pas un bulbe ; s'il a un autre poireau vivant de notre éleveur et un canal) lit les annonces reçues, garde la dernière de chaque auteur dans son module (un nouveau chef les connaît déjà) et envoie ses 9 poids.
- Annonce : `sendAll`, étiquette `kassbi-profile-1`, ordre de `DEFAULT_PLAN_WEIGHTS`, décodage strict. Les profils annoncés ne servent plus à aucun plan (le chef ne planifie plus pour un poireau) : l'échange reste en place et journalisé (`[Team] profile of #… announced`).
- **Exécution par le bulbe** : il exécute le plan reçu s'il vaut encore (même tour, même case, ennemis aux cases prévues, cible vivante, PT et PM suffisants, puces prêtes ; reliés par `id` et coordonnées) ; sinon son livre reprend la même cible (si touchable) ; le soutien d'allié prévu n'est pas imposé (le score choisit, PV réels). Sans plan reçu : ordre de cible.
- **Suiveur** (poireau allié) : aucun plan du chef lu, son livre cherche à chaque tour. Ordre du tour courant ou précédent, sinon règle locale. Cible désignée touchable ce tour (case de tir native d'une arme ou d'une puce de dégâts prête dans sa zone) : le livre ne vise qu'elle TANT QU'ELLE VIT dans l'état simulé (tirs principaux, candidat sans tir, progrès : `BeamEnv.focus`).
- Cible désignée morte au tour réel ou simulé : ciblage libre, suite « achever puis entamer » comprise. Tous les ennemis éligibles restent dans l'état (victoire, danger, déplacement et soin simulés, `TacticalPlan.state`). Cible non touchable : choix libre ; plan B inchangé.
- **Bulbe** (`BulbTurn.ts`, jamais chef) : plan du chef, sinon son intention, sinon l'ordre de cible (lu sur le tableau de son invocateur), puis le livre avec `BULB_WEIGHTS`, dont un plan vide est exécuté (immobile) ; plan B sans faisceau. Il ne publie pas d'ordre et n'invoque pas.
- Observation du bulbe (`observeForBulb`), seulement s'il cherche lui-même (plan du chef absent ou périmé ; un plan exécuté tel quel ne lit ni zone ni carte) : zone et carte de danger dans son entrée de la mémoire de l'invocateur, carte plafonnée selon son compteur d'entrée (`bulbThreatMapFraction`) ; ni attribution des dégâts, ni stagnation, ni historique, ni duel.
- **Soin d'un allié** : un poireau (chef compris) soigne un poireau allié par son livre, sans seuil. Au tour 1, chaque case candidate d'où une puce de soin pur prête atteint un poireau allié blessé (portée, forme de lancer, ligne de vue ; jamais un bulbe) donne aussi le candidat « soin de cet allié », combo relu avec les PT restants.
- Soin d'allié crédité = min(PV manquants de l'allié, soin moyen × (1 + sagesse / 100)), poids `allyHeal` (`TurnOutcome.allyHeal`), sans effet sur mes PV simulés ; lancé depuis la case de tir après les protections. Tours simulés et plan B : aucun soin d'allié.
- **Boost d'un allié** (`AllySupport.ts`) : même mécanique au tour 1, puce de boost de force, PT ou agilité non lancée sur moi par la variante ; 0 si déjà boostée chez lui. Durée tours couverts, lanceur bulbe : tour t × S(t). Tour t = dégâts prévus de son t-ième tour simulé × gain / (100 + sa force), si son plan du livre de ce tour est connu (le chef, lu par ses bulbes) : rien sans tir prévu.
- Sans dégâts prévus (autre poireau, plan hors livre, recherche du chef, au-delà des tours simulés) : contact, 1er tir au tour s = max(1, ⌈(distance − portée) / (PM + PM ennemi)⌉), tours t ≥ s × 0,33 × gain d'un tour (meilleur item répété dans ses PT). PM, résistance, sagesse : 0. Non vérifié en combat : `bulbStats`, `bulbChips`, `summoner` lus par l'IA ; place d'un bulbe mort (doc : « living »).
- Faits du moteur (relus dans le moteur officiel : `StartOrder`, `NetworkClass`, `FightConstants`) : ordre de jeu par équipes alternées, un bulbe joue juste après son invocateur ; un message est effacé à la fin du tour de son destinataire ; `sendAll` exclut l'émetteur.

## Observation

`observeTurn` (`src/Brain/TurnObservation.ts`) : mémoire de l'adversaire, coffres, cases atteignables, carte de danger, stagnation, historique. Seules les **cartes** du tour sont transmises à `planAct`. Détail des étapes et du journal : `docs/observation-et-faisceau.md`.
- **Tour passif** (`StagnationTracker.ts`) : aucune de mes actions n'a fait perdre de PV à sa cible, mesurés autour de l'appel natif, quel que soit le soin adverse ; tir raté ou absorbé (0 PV), dégât d'allié ou de poison : tour passif. Un tour qui bat la plus petite distance à l'ennemi depuis la dernière mort d'un ennemi gèle le compteur.

### Cibles et invocations ennemies
- `Targets.ts` : `isSummon` = `instanceof Bulb` ; `livingTargets`, une seule règle pour le livre, le plan conjoint, le plan B et l'approche passive (`hitMe` passé par le contexte du tour).
- Tant qu'un ennemi non invoqué est vivant, une invocation qui n'a pas pu me toucher de tout le combat (`EnemyMemory.mayHaveHitMe` : ni dégât attribué, ni suspicion) n'est pas une cible : ni dégâts, ni prime de mise à mort, ni progrès vers elle. Tuer le dernier poireau compte comme victoire.
- Dégât attribué à une invocation (`EnemyProfile.damageToMe`) : effet sur moi dont elle est le lanceur, ou perte de PV quand elle était le seul ennemi vivant.
- Elle reste un obstacle (`Cell.entity`) et compte dans la carte de danger, les positions du plan et `ThreatMap.enemyCount`. Passivité (distance, PV, nombre d'ennemis) et duel (PV) ne comptent que les cibles. Ligne `[Book] summons not targeted` (`PLANNING`) ; plan B : `targets <cibles>/<vivants>`.
- Risques : bulbe qui soigne son invocateur ignoré ; bulbe qui bloque une ligne de tir non modélisé ; un bulbe armé à portée quand le poireau me frappe devient suspect, donc cible (suspicion prudente, faux suspects possibles).

### Coffres
- Une entité `Chest` (`Targets.ts`) n'est ni ciblée ni comptée comme ennemi (danger, mémoire, plans) ; elle est suivie à part (`[Chest]`, contexte `MEMORY`). Le coffre n'entre ni dans `enemyCount` ni dans `breakdown`.
- **Danger du coffre** (`ChestDanger.ts`, ajouté par `EnemyMemory.updateThreatMap`) : tout coffre vivant, intact ou blessé, ajoute `max(CHEST_FLAT_DANGER = 1000, 3 × mes PV max)` aux cases à distance de Manhattan ≤ `CHEST_REACH` = 7. Il compte sur la case FINALE (tirer à portée puis s'éloigner reste permis). Portée exacte inconnue (7 à 10) : heuristique non calibrée.
- **Piège du coffre** (`springChestTrap`, `src/Brain/ChestTrap.ts`, entre l'observation et le plan) : si je peux frapper un coffre **intact** (PV = PV max) depuis ma case (arme équipée, puce à dégâts, ou autre arme au prix de 1 PT) et qu'un ennemi vivant en est **strictement** plus proche que moi, je tire une fois, avec le tir le moins cher en PT.
- Piège : un tir par tour tant que le coffre redevient intact (il se soigne à son tour). Mesuré sur les 3 combats archivés où le piège a tiré (55008923, 55041768, 55054704 ; 4 tours où le coffre a été blessé) : le coffre se soigne à chaque fois et frappe l'ennemi dans 3 cas sur 4.
- Piège : les PT et PM restants vont au plan normal, qui lit le danger du coffre sur la case finale (aucune fuite avant le plan : le score choisit la case). Ligne `[ChestTrap]` (`PLANNING`). Distance en vol d'oiseau, sans trajet ni PM adverses : heuristique non calibrée.

### Mémoire de l'adversaire
Fichiers : `EnemyMemory.ts`, `EnemyProfile.ts`, `EnemyBehavior.ts`. Mise à jour au début de chaque tour.
- **Par ennemi** : caractéristiques, armes et puces connues ou observées, arme équipée, PT et PM maximaux vus, cooldowns suivis, journal des coups (`MAX_HIT_LOG` = 20).
- **Cooldowns** : posés à l'usage détecté (effets lancés), −1 par tour ; cooldown infini = `INFINITE_COOLDOWN` (66). Sert à attribuer les coups (`isChipReady` : 0) ; la carte de danger lit `currentCooldownOf` (30 opérations), repli sur ce suivi : prête à son prochain tour si ≤ 1 (le moteur retire toute recharge ≤ 1 au début du tour du lanceur).
- **Attribution des coups** : la perte de PV non expliquée par un effet est attribuée à un item seulement si un seul candidat est compatible (plage de dégâts avec force, critique `CRITICAL_FACTOR` = 1,3) ; sinon « ambiguous ». Une inférence ne pose ni item observé ni cooldown. Aucune API ne nomme l'auteur d'un coup instantané (`Effect.caster` : effets sur la durée).
- **Suspect** (`EnemyMemory.suspect`, ligne `[EnemyMemory] … may have hit me`) : avec plusieurs ennemis vivants, perte de PV non expliquée par les effets de dégâts ou poison sur moi, item offensif connu (dégâts ou poison) et distance (cases de fin de mon tour) ≤ PM + portée max, sans ligne de vue.
- **Historique des tours adverses** (`EnemyProfile.turnLog`, `MAX_TURN_LOG` = 8) : fin de mon tour = case et PV de chaque ennemi (`endMyTurn`) ; début du suivant = fuite (distance à MA case de fin de tour ≥ +1) ou approche (≤ −1), frappe, soin (PV regagnés ou item de soin), armure (item de bouclier).
- **Posture** (`EnemyMemory.stanceOf`, `assessStance`, ligne `[EnemyMemory] … stance`) : sur `STANCE_WINDOW` = 5 tours, défensifs (fuite + soin + armure) contre agressifs (frappe + approche), un point par type et par tour ; `defensive` / `aggressive` si écart / total ≥ `STANCE_MARGIN` = 0,34, sinon `mixed`.
- Posture `unknown` sous `MIN_TURNS_FOR_STANCE` = 2 tours ou sans point (un ennemi immobile 5 tours de suite redevient `unknown`). `approaching` : rapproché à son dernier tour observé (vrai sans observation) ; `retreating` : fui à ce tour (faux sans observation). Le livre ne lit que ces deux drapeaux et `defensive`.

### Cases atteignables
`ReachableCells.ts` : parcours en largeur en 4-connexité depuis la case de l'entité, borné par ses PM ; obstacles et autres entités bloquent. Plafond `MAX_REACHABLE_CELLS` = 500 (au-delà, `truncated`). Mes PM sont ceux du tour ; ceux d'un autre poireau sont le maximum observé. C'est une photographie du début de mon tour.

## Carte de danger

`ThreatMap.ts`, `ShotPlan.ts`, `LaunchPattern.ts`. Pour chaque case que je peux atteindre : somme, sur les ennemis, de leurs meilleurs dégâts potentiels au prochain tour, plus le danger forfaitaire d'un coffre (`ChestDanger.ts`, option `extraDanger`). Valeur brute : sans critique, ni mes boucliers, ni ma résistance.
- **Armes** : l'arme équipée et les autres armes connues, au prix de `WEAPON_SWAP_TP` = 1 PT de changement ; une arme par plan, `MAX_THREAT_WEAPONS` = 4 au plus par ennemi. **Boosts adverses** : jusqu'à `MAX_THREAT_BOOSTS` = 3 puces de force ou de PT, prêtes à son prochain tour, lancées avant de tirer.
- **Dégâts** : moyenne des effets `DAMAGE` × (1 + force/100) ; tirs = `floor(PT / coût)` plafonné par `maxUses`. Item mixte dégâts + poison : dégâts seuls ; arme de poison pur non comptée.
- **Poison pur** (puce sans feature `DAMAGE`, ex. Venin ; `purePoisonOf`, `poisonCandidate`) : moyenne `POISON` × tours × (1 + magie de l'ennemi/100), comme le livre (`CombatBook.ts`), sans réduction des boucliers, non plafonnée par le tour. Non mesuré en combat.
- **Puces** : offensives, prêtes à son prochain tour (recharge ≤ 1, voir Cooldowns) ; cooldown de base nul : autant de fois que PT et `maxUses` le permettent, sinon une fois. Maximum exact des dégâts arme + puces dans les PT (`planShots`) ; le plan « puces seules » concourt toujours.
- **Portée** : l'ennemi se déplace (PM maximaux vus) puis tire ; distance, motif de lancer, puis ligne de vue si l'item l'exige. La valeur d'une case est le maximum sur ses cases de tir.
- **Ligne de vue** mémorisée par paire (case de tir, case visée) tant que les entités vivantes autres que l'entité vue restent sur leurs cases (`EnemyMemory.sightProvider`) : cache vidé à chaque autre tour, tour d'un bulbe, carte d'un allié, entité déplacée, invoquée ou tuée.
- Entité vue : l'appelant `Fight.me`, ou l'allié dans la carte qu'un chef calcule pour lui (`Field.lineOfSight` à entité ignorée).
- **Zone d'effet** (`splashSignature`, `areaOffsets` / `areaFactor`, moteur `MaskAreaCell`, `Attack.getPowerForCell`) : un item de zone qui ne touche pas ma case X en direct la menace depuis S s'il peut être lancé sur une case T dont la zone contient X (T non obstacle, portée et motif depuis S, ligne de vue S → T), aux dégâts × (1 − 0,2 × d(T, X)).
- Zone d'effet : cases T examinées seulement si le majorant de la paire bat le meilleur plan et le tir direct.
- Élagage exact (même gagnant qu'un parcours exhaustif, premier maximum dans l'ordre des cases de tir) : table par distance des items qui touchent sans ligne de vue (la ligne de vue n'est demandée que si un item `needsLos` touche), arrêt dès que le majorant restant n'atteint plus le meilleur plan.
- **Garde-fous** : `MAX_THREAT_PAIRS` = 16 000 paires (case de tir, ma case), réellement examinées, et arrêt à `OPS_BUDGET.THREAT_MAP` ; au-delà, `truncated` : les cases non évaluées sont absentes, jamais présentées comme sûres.
- Les tests vérifient les écarts **documentés** de la carte, jamais exacte à 100 % : au plus `MAX_THREAT_WEAPONS` armes, sélection bornée des boosts, élagage des configurations dominées (`tests/threat-map-equivalence.test.mjs`).

## Budgets d'opérations

Parts de `System.maxOperations` (`OPS_BUDGET`, `src/Toolbox/Budgets.ts`, sauf mention). Politiques, non calibrées.

| Constante | Valeur | Rôle |
|---|---|---|
| `SEARCH_GLOBAL` (`SEARCH_GLOBAL_FRACTION`, `ExecutionBudget.ts`) | 0,95 | plafond absolu de toute recherche ; les recherches lisent `searchGlobalCap()` = 0,95 moins la réserve du chef |
| `BOOK_END_MARGIN` (opérations) | 100 000 | livre seul (`bookSearchCap()`) : base min(0,95, 1 − 100 000 / max) dès 1 M (0,90 à 1 M ; 0,95 à 2 et 3 M), moins la réserve ; pire tour mesuré 61 958 de dépassement et fin de tour |
| `BOOK_SEARCH_FRACTION` / `BOOK_DUEL_SEARCH_FRACTION` (`BookBudget.ts`) | 0,95 / 0,95 | faisceau, depuis sa création |
| `THREAT_MAP` | 0,60 | arrêt de la carte de danger ; carte d'un bulbe : 0,60 + (entrée / max) × (1 − 0,60 / 0,95), au plus 0,95 (`bulbThreatMapFraction` : 0,82 à une entrée de 60 %), son compteur gardant le report hôte du chef |
| `TARGET_ZONE` | 0,50 | arrêt de la zone visée (journal seulement) |
| `TEAM_PLANS` | 0,95 | plans du chef pour ses alliés, en fin de tour |
| `ALLY_PLANS_RESERVE_PRIMER` / `ALLY_PLANS_RESERVE_MAX_SHARE` | 0,20 / 0,5 × `SEARCH_GLOBAL` | réserve du chef : amorce, plafond |
| `EXECUTION_TAIL` | 0,01 | garde d'exécution : continuer si `max − ops > 1 % × max + 2 × plus gros segment observé` |
| `TACTICAL_SEARCH`, `RESERVE_SEARCH`, `NEXT_TURN`, `STAGNATION_ROUTE` / `_MAX` | 0,60 ; 0,30 ; 0,05 ; 0,10 / 0,45 | repli gelé, depuis l'entrée de chaque recherche (`docs/repli-gele.md`) |

- Le plafond global ne limite pas l'exécution : un plan retenu s'exécute tant que le garde d'exécution le permet. Une primitive native peut franchir un plafond entre deux contrôles. Mesure en combat : lignes `Operations:` et `RAM:` de fin de tour, `[Book] ops`, `SEARCH CUT` (voir « Journalisation »).

### Coûts natifs officiels
Source : `https://leekwars.com/api/function/get-all`, champ `operations` (relu le 30 novembre 2026). Noms LeekScript ; la correspondance avec les méthodes de l'API TypeScript est supposée, non mesurée.

| Fonction | Opérations | Fonction | Opérations |
|---|---|---|---|
| `lineOfSight` | 31 | `getCellsToUseWeapon`, `getCellsToUseChip` (et `…OnCell`) | 25 834 chacune |
| `canUseWeapon`, `canUseChip` | 45 | `useWeapon`, `useChip` | 3 000 |
| `moveToward`, `moveTowardCell` | 500 | `getCooldown` (recharge d'une autre entité) | 30 |
| `getCellDistance`, `getDistance` | 15 | `getCellFromXY` | 5 |
| `sendAll` / `sendTo` | 40 / 15 | `getMessages`, `getPath`, `getPathLength` | variable (`getMessages` : 100 + 100 par message, moteur) |

## Journalisation

`Toolbox/Logger.ts` est le seul fichier qui écrit dans le log de combat (`log(texte, contexte)`), `Toolbox/Marker.ts` le seul qui marque le terrain ou met en pause. Un texte paresseux (`() => string`) n'est évalué que si son contexte est actif.
- Tous les contextes sont actifs par défaut (`LogConfig`), sauf `ACCESSIBLE_ZONE`, `DANGER_ZONE` et `TARGET_ZONE`, coupés par `LeekProfile` (zones affichées avec une pause ; la zone visée coûte 290 k à 690 k ops par tour) ; les réactiver pour une mise au point : `new LeekProfile().showDangerZone()` (ou `showAccessibleZone`, `showTargetZone`).
- `TARGET_ZONE` (zone visée : toutes les cases qu'un ennemi peut toucher, atteignables ou non) est le seul qui calcule (`buildTargetZone`, avant le plan) : au plus `MAX_TARGET_ZONE_PAIRS` = 16 000 paires et arrêt à `TARGET_ZONE_OPERATIONS_FRACTION` ; au-delà `TRUNCATED` (cases proches de moi gardées). Coût pris sur le budget du plan.
- Zone visée : dégâts du tir direct de la carte de danger (sans éclaboussure), recherche bornée (case de tir la plus proche, puis alignées, diagonales, autres à portée utile ; à dégâts égaux la case de tir peut différer) ; le log donne cases évaluées/candidates, paires, lignes de vue et opérations.
- `TEAM_MESSAGE` (actif, coupé par `showTeamMessages(false)`, couleur `TEAM_MESSAGE_COLOR_RGB`) : au tour d'un suiveur ou d'un bulbe, une fois par entité et par tour, `[Team] message from #<auteur> type <type>: <paramètres JSON>` par message reçu (`[Team] messages: no message channel` sans canal), et `[Team] message from #<chef> (board): …` pour le tableau.
- Contextes utiles à l'analyse : `PLANNING` (plan avant exécution, replis `[Tactical]`, `[Reserve]`), `THREAT`, `REACHABLE`, `MEMORY`, `CHIP` (`[Boost]`), `OPERATIONS` (lignes `Operations:` puis `RAM:` de fin de tour), `ERROR` (en rouge).
- **`SEARCH CUT [<origine>] cause=<…> ops=<n>/<max> …`** (`logSearchCut`, rouge) : recherche coupée ou écartée par un plafond, au point où il est décidé, une fois par coupure. Bornes de volume : `cause=<quoi> bound (<valeur> > <borne>)` puis `repli=<qui reprend>`.
- Origine `livre` : `BookBeam.ts` (`work limit`, `operations reserve (global cap|book fraction)`, `remaining ops < node cost`, `beam nodes bound` : garde par parent, niveau arrêté sans coupure) ; `BookPlanner.ts` (`enemies bound` : ennemis visés au tour réel, la cible désignée seule ; `truncated data`).
- Origines `tactique`, `boost PM` (seconde recherche ; `cells bound` de la zone boostée) et `tour suivant` : `search bound`, `operations reserve (global cap|search fraction)` (`TacticalTypes.ts`) ; `cells`, `PT`, `enemies`, `weapons`, `attack chips`, `protections`, `native cells` `bound`, `truncated data (zone atteignable|carte de danger|données de la carte de danger)`.
- Autres origines : `carte de danger` et `zone visée` (`pairs cap`, `operations ceiling`, `threat weapons bound`, `threat boosts bound`) ; `stagnation` (`walking route allowance`, `walking route cells bound` à 613 cases, `native cells bound`) ; `plan B` (`search margin reached`, `operations reserve (global cap)`, `hard operations reserve`, `candidate bound`, `native cells bound`).
- Non couvert par `SEARCH CUT` : portée infinie de `buildTargetZone` (`TRUNCATED` seul), coupure de la zone atteignable à `MAX_REACHABLE_CELLS` = 500 cases (vue par `truncated data`), bornes BFS du plan B (500 cases), largeur et profondeur du faisceau (`BEAM_WIDTH`, `BEAM_DEPTH`, `REFINE_KEEP` : tri, pas des plafonds).
- Fin de tour (`StagnationTracker.ts`, `COMBAT`, 8 tours gardés, tout plan) : `[History] T<tour> TP <utilisés>/<dispo> MP <utilisés>/<dispo> dealt <n> taken <n> passive <n> | <action>:<retour natif>:<dégâts>; …` (`move`, `equip` ; `?` sans retour, `-` non mesurable).

## Limites connues

- Une seule case de tir par plan ; deux cibles au plus au livre (achever puis entamer), jamais trois ; pas de tir-déplacement-tir. Puce au cooldown de base inconnu : 1 usage. Danger modélisé nul ≠ absence de menace (items ou PM adverses jamais observés) ; danger létal ≠ mort certaine.
- **Puces de zone** (`selfHitRadius`, `ShotPlan.ts`, une seule règle pour le livre et le repli) : jamais lancée d'une case à distance de Manhattan ≤ rayon de la cible (cercle 1 à 3 : 1 à 3 ; majorant pour plus, X, carré), sauf si aucun effet n'a le bit `TARGET_CASTER` = 4 dans `targets` (filtre du moteur `Attack.filterTarget`). Livre : `BookItem.selfRadius`.
- **Case visée** (livre seulement, `BookAim.ts`, `withSplashItems`) : si le tir direct est refusé parce que je serais dans la zone ou que la cible est cachée (à portée, dans le motif, ligne de vue bouchée), la puce peut viser une case T voisine de la cible (E dans la zone de T, au plus près), dégâts × (1 − 0,2 × d(T, E)).
- Case visée : T non obstacle, dans la portée et le motif, moi hors de sa zone, ni coffre ni allié dans sa zone, ligne de vue sur T. Une T alignée derrière la cible est refusée (la cible bloque la vue, moteur `Map.verifyLoS`). Non couvert : cible hors motif ou à portée + 1. Exécution : `useChipOnCell` après `canUseChipOnCell`.
- Non simulés : zones d'effet de mes items (hors garde ci-dessus ; l'éclaboussure ennemie est dans la carte de danger), laser d'arme excepté ; poison des items mixtes (dégâts seuls) et poison déjà posé ; vol de vie ; arrondis du moteur ; combos de buffs. Critiques : espérés au livre (`criticalFactorOf`) ; ignorés par la carte de danger et par le repli (hors gain d'un boost d'agilité).
- Livre et repli gelé diffèrent sur le soin et le bouclier : le livre n'a aucun seuil de vie (score seul) ; le repli gelé filtre par les seuils de `TacticalScore.ts` (`docs/repli-gele.md`). Le livre refuse tout boost de force, PT, agilité et PM sous `MIN_LIFE_RATIO_FOR_BOOST` = 50 % de PV ; le repli y permet l'agilité et la fuite par boost de PM.
- Hypothèses d'API non vérifiées en combat : masque `launchType` (`LaunchPattern.ts`) ; `entity.strength` inclut les buffs actifs ; `Effect.turns` = 1 au dernier tour d'un effet ; `currentCooldownOf` lisible pour une puce ennemie (moteur relu, non vu en combat) ; détection `instanceof Chest` ; `area` et `targets` lus par l'API TypeScript (illisibles : lanceur supposé touché).
- Ligne de vue (moteur `FieldClass.lineOfSight` → `Map.verifyLoS`) : une entité bloque, hors départ, arrivée et case de l'appelant ; entité ignorée par id (`ignoredEntities`) pour la carte d'un allié.
- Laser : `Weapon.area` = 2 (`AREA_LASER_LINE`, constante officielle) ; `Cell.entity` et `Cell.obstacle` vrais pour `Field.cellFromXY` ; ligne arrêtée par un obstacle seulement si `needsLos`, sans atténuation, alliés et invocations tous touchés (non vérifié en combat). Laser de puce, laser ennemi (carte de danger) et alliés visés volontairement non traités.
- Confirmé par les sources officielles (types et constantes) : `Effect.SUMMON` = 14, `RAW_BUFF_STRENGTH` 38, `RAW_BUFF_TP` 32, `RAW_BUFF_MP` 31, `RAW_BUFF_AGILITY` 41, `RAW_BUFF_RESISTANCE` 42, `RAW_BUFF_WISDOM` 44, `SUMMON_LIMIT` 8, `MESSAGE_CUSTOM` 13, `AREA_LASER_LINE` 2, `EFFECT_TARGET_CASTER` 4, `CRITICAL_FACTOR` 1,3, `Debug.log(valeur, couleur)`.
- Posture adverse : seuils non calibrés ; soin net (masqué si mes dégâts l'effacent), armure vue seulement si l'effet est lisible ; la fuite mesure son déplacement, pas son intention (kiting → `mixed`). `types/leekwars.d.ts` est un sous-ensemble local de l'API : les tests valident la logique, pas la force en combat.

## Repli gelé

Plan conjoint (score, recul sans tir, tour condamné, passivité, anticipation), seuils de vie du comportement, sortie de stagnation, bornes, plan B et boosts du repli : [`docs/repli-gele.md`](repli-gele.md). Il ne reçoit que des corrections de bug et des baisses de coût à résultat identique.
