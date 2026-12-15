# Observation du tour, faisceau et exécution

Ce document décrit ce que fait l'IA principale (`src/Brain/BookTurn.ts`, lancé par `Main/Kassbi_Book.ts`) à chaque tour, dans l'ordre : observer, construire les plans, choisir, exécuter. Les valeurs chiffrées sont celles du code ; elles sont heuristiques et n'ont
pas toutes été calibrées en combat. Les règles et les seuils en vigueur sont dans `docs/strategies.md` (renvois par le titre de section).

## 1. Observation du tour

### Ce qui est observé

`observeTurn` (`src/Brain/TurnObservation.ts`) s'exécute au début du tour, avant toute décision. Ordre des étapes :

1. **Ennemis** : un ennemi vu pour la première fois est identifié (nom, niveau, PV max, armes et puces connues). À chaque tour, la mémoire (`EnemyMemory.ts` et ses modules, README) note les armes et puces qu'il vient de montrer, sa posture, s'il recule quand je le presse, son dernier coup et le cumul des dégâts attribués. Avec plusieurs ennemis, un coup instantané n'est attribué à personne,
   mais l'ennemi devient **suspect** s'il a un item offensif connu et pouvait m'atteindre (PM du tour joué + portée max ≥ distance ; invocation suspecte : cible), sauf si l'arme tenue d'un autre ennemi à portée explique la perte (157, `explainLoss`). **Perte de la phase adverse** (116) : à ma fin de tour, chaque ennemi annonce mon exposition à sa part de la carte sur ma case finale (`endMyTurn`) ;
   au début du suivant, les PV perdus (sans les ticks de mes poisons d'avant, avant les soins lus : 221) lui sont rendus au prorata des annonces des vivants : sa part et son exposition s'ajoutent (`observeLosses` ; `lossFraction` : rapport en PV). **Soin** (149) : paquet attendu annoncé (`healAnnounce`), puces lancées repérées par leur recharge (`observeHeal`) : `healFraction`.
   **Aides reçues** (153, `AidShare.ts`, mon poireau seul) : sous le bouclier d'un autre lanceur, la phase est une fenêtre de garde, touchée si j'ai perdu des PV (`observeAidPhase`) ; ma fin de tour lit ses boosts (partie 3). Part servie (`aidServed`) : garde et dégâts à la forme de `lossFraction` de la fiche 116 (a priori × part apprise / part a priori), PT à celle de `healFraction`.
2. **Coffres** : les coffres vivants sont suivis à part, jamais comptés comme ennemis ; en chasse aux coffres (`FightMode.ts`) ce sont les cibles. Battle royale : `[Melee] battle royale: <n> of <N> enemies count this turn (…)` (`strategy`), les autres ne sont ni danger, ni cible, ni mémoire ce tour ; tour 1 : `[Melee] … mode: …`.
3. **Cases atteignables** : moi avec mes PM du tour ; un allié ou un ennemi avec ceux de son prochain tour (`nextTurnStats`) : son
   total (`maxMP`, ou `mp` hors de son tour) moins ses boosts de PM auto-lancés à `turns` = 1, qui tombent au début de son tour.
4. **Carte de danger** (`ThreatMap.ts` et ses modules, README) : pour chaque case atteignable, les dégâts que les ennemis pourraient m'y infliger au tour suivant (PT, force et
   puissance de leur prochain tour, leurs cases atteignables, leurs armes et puces connues prêtes : recharge du moteur `currentCooldownOf`
   ≤ 1, sinon recharge suivie ≤ 1 ; ligne de vue ; une puce de PM prête ajoute ses cases à PM + gain, un parcours en largeur de plus) ; le
   danger des coffres s'y ajoute (« Carte de danger »). Un item multiplié par le nombre de cibles lit les entités et coffres à leur case
   (`ThreatMapOptions.others`, lus seulement si un ennemi en porte un) et leur camp (`side`, une fois par entité et par combat, fiche
   213 : alliées du tireur, celles de son camp ; en battle royale, ses seules invocations ; illisible : deux camps). Un laser ennemi touche toute sa ligne : un obstacle l'arrête,
   jamais un corps, sans ligne de vue au jeu ; de portée min 0, aussi sa colonne vers +y (visée sur sa case). La ligne de vue d'une paire
   (case de tir, case visée) est mémorisée tant que les entités vivantes autres que l'appelant (elles bloquent la vue) restent sur leurs
   cases : le cache sert aux cartes d'un même tour, vidé au tour suivant, au tour d'un bulbe, ou quand une entité est déplacée, invoquée ou
   tuée. Une paire bloquée que la case actuelle du tireur peut couper est redemandée sans son corps (`Field.lineOfSight` à tableau d'ids :
   il a quitté sa case), dans un cache propre à cet ennemi, vidé avec l'autre. Une entité non statique qui joue entre moi et le tireur
   (rang `turnOrder` lu une fois par entité, ordre cyclique ; fiche 212) aura bougé : ni ses chemins ni sa vue ne passent par sa case
   (corps parti, `departureOf`). Un corps de mon camp qui joue après lui et qu'un de ses items tue d'abord (lancers payés en PT) ne bouche
   plus ni sa vue ni ses chemins (`bodyOption`). Carte d'un bulbe, à son tour : même règle, depuis lui (seule carte d'allié depuis la fiche 305).
   Collatéral (fiche 215) : la carte rend à la demande (`ThreatMap.collateralAt`, calculé pour la case lue) les PV que les coups ennemis qui me
   visent ôtent à mes entités amies (zone d'une case visée, ligne du laser), hors du danger ; une entité qui joue entre moi et le tireur n'y est pas comptée.
   Saut et attraction prêts (fiche 144, `Movement.ts`, `ThreatPull.ts`) : une option par saut (cases qu'il ouvre hors de sa zone : marcher, sauter sur une case libre, marcher ; PT payés) et par Grappin (il m'amène sur sa ligne, frappe ma case d'arrivée ; ni collatéral ni corps tué d'abord) ; parts marquées ` leap`, ` pull` (`danger by enemy`).
5. **Affichages** de la zone accessible, du danger et de la zone visée : coupés par défaut (la zone visée coûte 290 000 à 690 000 opérations).
6. **Stagnation** : compte les tours consécutifs sans tir ni progrès ; PV, distance au plus proche et nombre d'ennemis sont ceux des cibles (`targetEnemies`), les positions ceux de tous les vivants.
7. **Historique** : ouvre la ligne du tour dans l'historique des actions, qui retient aussi mon premier dégât du combat (`ActionHistory.struck`, fiche 174).

Chaque étape est protégée : une erreur est journalisée, le tour continue. Les ennemis vivants sont lus une fois par tour ; les caractéristiques fixes d'un item (accesseurs natifs), une fois par combat (`ShotPlan.featuresOf`, `infoOf`) ; les coordonnées d'une case (`cell.x`, 5 opérations), une fois par case : par le parcours en largeur (`ReachableCell.x`, `y`), et par la carte pour les cases de tir
des options ennemies (`PreparedEnemy.sx`, `sy`). Coût de la carte (fiche 219, résultat identique) : les cases visées d'une éclaboussure autour d'une case de la carte (sur la carte, non obstacle : `cell.obstacle`, 10 opérations, lu une fois par case) sont lues une fois par carte pour toutes les paires de tous les ennemis (`aimedCells`) ;
le majorant d'éclaboussure d'une paire (chaque item de zone à son meilleur niveau possible) est calculé une fois par option, distance et signature directe (`splashHead`) ; une case visée par un item autre qu'un laser est testée sur place (portée, motif, vue : `canHitAt` déroulé). Plafond de la carte (`OPS_BUDGET.THREAT_MAP`) relu avant chaque case et chaque ennemi d'une case (fiche 203).
Fiche 199 (résultat identique) : le plus grand plan d'une option (`topOf`) est calculé à sa 1re lecture, jamais à la préparation ; un plan d'une paire dont le majorant (PT partagés au mieux par dégâts par PT, `exceeds`) ne bat pas le meilleur déjà trouvé n'est pas calculé. Zone de saut sans vue (`computeLeapCells`) : un départ voisin d'un départ lu ne lit que les anneaux min et max de sa portée.
Zone ou carte tronquées : repli (`planAct`) ce tour-là. Carte élargie du livre (zone à PM + gain, `mpZoneFor` ; de saut, `leapZoneFor` ; d'Inversion, `swapZoneFor`) : cases de la carte du tour reprises ; plus grande, compteur au plafond : coupée à sa 1re case nouvelle, elle serait jetée : pas construite (166, `cutAtFirstNewCell`, `COUPURE [boost PM|saut|inversion]`). Banc v20 : 8 sur 17 évitées.

### Ce qui est journalisé et comment

Toute sortie passe par `log(texte, contexte)` (`src/Toolbox/Logger.ts`) :

- Chaque ligne appartient à un **contexte** : `movement`, `strategy`, `combat`, `weapon`, `armor`, `chip`, `planning`, `memory`, `reachable`, `threat`, `operations`, `speech`, `error`, `system`, `debug`, `team_message`, plus les trois contextes d'affichage
  (`accessible_zone`, `danger_zone`, `target_zone`). Un contexte inactif n'écrit rien ; un texte donné sous forme de fonction n'est exécuté que si le contexte est actif. Tout est actif sauf les trois contextes d'affichage (`new LeekProfile(...)` :
  `.showAccessibleZone()`, `.showDangerZone()`, `.showTargetZone()`) ; `.showTeamMessages(false)` coupe `team_message`.
- La sortie va à `console.log`. Les erreurs sortent en rouge, les messages d'équipe en vert foncé (RVB 0, 100, 0) via
  `Debug.log(texte, couleur)` ; sans `Color.rgb`, sans couleur. `log` ne lève jamais d'exception. Seul `Logger.ts` appelle `console.log` ou `Debug.log` (test `logging-policy`).

Lignes écrites pendant l'observation :

| Ligne | Contexte | Sens |
|---|---|---|
| `[EnemyMemory] Identified <nom> (#id) lvl, PV, armes, puces` | memory | première apparition |
| `[EnemyMemory] <nom> observed: ...` | memory | arme ou puce vue pour la première fois |
| `[EnemyMemory] <nom> stance <posture> over <n> turns (attack, approach / flee, heal, shield), advance <a>, kept <k>/<n> <p>` | memory | comptes par type d'action ; avance nette des 2 derniers tours (`-` : aucun) ; reculs sur mes tours qui l'ont pressé et chance de garder sa distance (fiche 217) |
| `[EnemyMemory] <nom> hit N with X (source)` | memory | coup reçu ; la source dit si l'objet est supposé (`inferred`) |
| `[EnemyMemory] <nom> may have hit me (...)` ; `[EnemyMemory] loss <n> explained by <nom> #<id> (<arme>): no other enemy becomes suspect` | memory | devenu suspect : perte non attribuée, item offensif à portée ; ou perte expliquée par l'arme tenue d'un ennemi à portée (fiche 157), lue avant les mises à jour |
| `[EnemyMemory] losses since my turn: <n> HP (old poison <p>[, healed <h>]); <nom> #<id> announced <x> share <s> fraction <f>, ...` | memory | phase adverse (116) : PV perdus nets, sans mes poisons d'avant ; `healed` (221) : soins lus (bulbes, sur la durée), parts sur max(0, n + h) ; par ennemi annoncé : exposition (× part en équipe, `LossShare.ts`), part, fraction apprise ; rien sans annonce |
| `[Team] aid share #<id>: guard <g> (<touchée>/<fenêtres>), damage <d> (<servis>/<tours>), tp <t> (<dépensés>/<donnés>)` | memory | parts servies des aides reçues par mon poireau (fiche 153) et leurs comptes ; rien avant la première aide observée |
| `[Reachable] me:<n> (<PM> MP), ally#<id>:<n> (...), enemy#<id>:<n> (...)` | reachable | cases atteignables par entité ; `+` après `<n>` : tronquée |
| `[Threat] N/M cells, danger max, min, safest, ...` | threat | résumé de la carte de danger ; `TRUNCATED` si incomplète ; `[Threat] unavailable` sans carte |
| `[Observe] ops: memory <a>, reachable <b>, threat <c>` | operations | coût de l'observation : ennemis et coffres, cases atteignables, carte de danger (l'affichage des zones compte dans `threat`) ; une ligne par tour de poireau, aucune au tour d'un bulbe ; 0 hors jeu |

Lignes écrites ensuite, pendant la planification, l'exécution et en fin de tour :

- `=== KASSBI BOOK TURN START ===` et `END` (contexte `system`), puis, au tour 1, `Version : <numéro> (<commit>) — <ligne Version:, sinon sujet>` : `DEPLOYED_VERSION` de `src/DEPLOYED.ts`, réécrite par `npm run deploy` (`locale (non déployée)` hors déploiement). Numéro `46`, ou `46.1` pour un build (profils, répliques : `TUNING_FILES`) ; avant le 3/12/2026 : `<commit> — …`.
- Puis, au tour 1, `Profil <IA> : attack offensif, kill normal, …` (`system`, `ProfileText.ts`) : nom de l'IA (`aiName`, `.ts` retiré), chaque poids par son niveau nommé (`WeightLevels.ts`), sinon son nombre, puis `orderFactor` et `leaderGuardFactor` hors de leur défaut. Tournoi d'IA : avant elle, `[Profile] imposed leek: role <rôle> (…)` (`ImposedProfile.ts`), et la ligne donne les poids du rôle.
- `[Book] ...` et `[Tactical] ...` (contexte `planning`) : voir les parties 2 et 3. Colosse (`ColossusMode.ts`) : avant la ligne `Profil`, `[Colossus] hunters' mode: defense a -> b, survival …, progress …` (essentielle) ; `Profil` donne alors les poids du chasseur. Situation (`SituationProfile.ts`) : `[Profile] situation <nom>: <poids> a -> b` (essentielle), rien sans écart déclaré.
- `[History] T<tour> TP <utilisés>/<dispo> MP <utilisés>/<dispo> dealt <n> taken <n> passive <n> | <action>:<résultat>:<dégâts>` (contexte `combat`) : ce que le tour a réellement fait. Un `-` veut dire dégâts non mesurables, un `?` appel sans retour.
- `Operations: utilisées/max (pourcentage)` (contexte `operations`) : coût du tour, toute dernière ligne du tour du poireau. Plus de ligne `RAM:`
  (fiche 313) : lire `System.usedRAM` fait parcourir au moteur le tas du contexte (~2 ms par Mo, 1 opération), calcul non payé qui use le budget de 15 s.
- `[Bulb] #<id> ops: entry <E>, end <F>/<max> (<p> %), leader ended at <X>` (contexte `operations`, `logBulbOperations`) : seule ligne
  d'opérations du tour d'un bulbe, écrite dans le `finally` de `playBulbTurn`, même si le tour lève. Le bulbe joue dans le module de son
  invocateur : son compteur part du report hôte du poireau et des bulbes précédents de la manche. `E` : compteur à l'entrée (avant son
  observation et son livre, fiche 304 : il cherche à chaque tour) ; `F` : à la fin ; `p` : `F` sur `max`, une décimale ; `X` : compteur lu à la fin du
  tour du poireau de ce module au même tour de combat (`noteLeekTurnEnd`, juste avant `Operations:`), `?` sinon. Début figé jusqu'à
  `(<p> %)` (lu par le résumé des combats) ; jamais `Operations:` ni `TURN END`, que le résumé attribuerait au tour du poireau.
- `SEARCH CUT [origine] cause=... ops=...` (en rouge) : une recherche a été coupée par un plafond. Une ligne par coupure (origines et causes : `docs/strategies.md`, « Journalisation »). `[livre] cause=read reserve cases=<lues>/<zone>` : lecture des candidats du tour joué arrêtée pour garder le raffinement (`BookBudget.READ_RESERVE`), sans coupure du livre.
- Garde de temps (fiche 147, contexte `operations`, `essential` au tour d'un poireau, rien au tour d'un bulbe) : `[Guard] search at <n> ops, guard ceiling <c>` au début du faisceau, `[Guard] level <k> at <n> ops` après chaque niveau (`cut at` s'il est coupé) ; un tour coupé par le moteur n'écrit pas `[Book] ops`, la dernière de ces lignes situe la coupure.
  `[Guard] context reloaded at turn <t>: …; guard <g>, then <r> until the end of the fight` : première exécution d'un module rechargé après le tour 1 (tour ou tour de bulbe coupé, module reconstruit) ; elle a la part du code froid de la garde de repli `r` (`TIME_GUARD_AFTER_CUT`, 4 M), que gardent ensuite tous les tours du poireau et de ses bulbes.
  Coupures (toute cause) : ligne rouge en clair `COUPURE [origine] : <raison> — N opérations utilisées sur M permises[, limitées à G par la garde de temps] ; <détail>` avant la ligne technique `SEARCH CUT` (`logSearchCut`) ; tour coupé par le jeu (module rechargé) : `COUPURE [jeu] : …` en rouge au tour suivant.
- `[Team] message from #<auteur> type <type>: <paramètres JSON>` (contexte `team_message`, vert foncé) : au tour d'un poireau suiveur
  (`logTeamMessages` de `Team/TeamChannel.ts`, appelé par `BookTurn.ts`), chaque message rendu par `Network.getMessages`, les nôtres
  comme les autres (`?` : type non numérique), une fois par entité et par tour ; sans canal, `[Team] messages: no message channel` ; rien
  si aucun message ; contexte coupé : rien n'est lu. Un bulbe ne lit pas ses messages (304). Second compte reconnu (`hearSpeakers`) : `[Team] ally #<id> speaks our messages` ; garde (`BaseGuard.ts`) : `[Team] guard: base #<id> (…): <actions>` ; posture (`TeamStance.ts`) : `[Team] stance assault (leader #<id>): defense <a> -> <b>` ; base : `orders: focus #<id> (base defense)`.
- **Tour d'un bulbe : journal réduit** (fiche 309, `setBulbTurnLogging` de `Logger.ts`, ouvert par `playBulbTurn`, fermé à sa fin et au tour du poireau) : seules sortent `[Team] bulb #…`, `[Team] objective #…`, `[Book] chosen`, `[Book] later aids`, `[Bulb] exit`, `[Bulb] … ops` (`essential`) et le contexte `error` (`SEARCH CUT`, rapports d'erreur) ; `isLogEnabled` est faux ailleurs.
  Objectif (fiches 308, 312 ; au tour d'un bulbe et d'un poireau suiveur, contexte `strategy`) : `[Team] objective #<moi>: <heal|boost>:<puce> #<allié> | attack #<cible> value <v>` (`v` : points de mon score ; bulbe : `<cible>` peut différer de la désignée, 324, tir lu sur sa zone du tour, 327), `none (no order)` (pas d'ordre du chef) ou `none (no value)` (rien ne vaut).
  Sortie du chef (fiche 317, `planning`, après l'exécution, si la case finale jouée la ferme) : `[Bulb] exit: final cell <c> closes the best exit of chief #<id>: <libre> loss <a> -> <sortie> loss <b> (+<b − a> HP); zone <n> cells, <r> final cells read, <o> ops` (`<o>` : ouverture et lectures). Faute d'opérations : `COUPURE [sortie du chef]`.
  Route du chef (fiche 328, quand ma case de départ ou ma case finale y est) : `[Bulb] exit: chief #<id> turn-2 route <cases> dmg <d>, <k> cells taken: start <c> on it (-<perte>)|off, final <c> on it (-<perte>)|off; <o> ops` (`<k>` : cases finales des bulbes joués avant dans la manche, `takeRouteCell` ; `<o>` : lecture des pertes).
- **Budget du journal sur le combat** (fiche 313, `openJournalTurn` de `Logger.ts`, ouvert au début du tour du poireau) : le moteur garde
  500 000 caractères par éleveur et par combat (`FarmerLog.MAX_LENGTH`, 20 + longueur par ligne), puis plus rien ; l'API n'en donne pas la
  taille, le module compte ce qu'il écrit. Part du module : 500 000 / poireaux de mon éleveur (250 000 en combat d'éleveur), bulbes compris.
  Une ligne ordinaire ne sort que si elle laisse la réserve : manches restantes (`Fight.MAX_TURNS`, 64) × la plus grosse manche de lignes
  essentielles vue ; `isLogEnabled` répond faux quand plus rien ne tient. Toujours écrites : erreurs et lignes `essential` (`[Book] chosen`, `[Guard] …`,
  `[Book] later aids`, `[Team] bulb #…`, `[Team] objective #…`, `[Bulb] exit`, `[Bulb] … ops`, `[History]`, `=== KASSBI BOOK TURN END ===`, `Operations:`, `[Book] fight end` hors tour d'un bulbe, 159). Marques de zone (coupées par défaut) non comptées. J6 : seul, 353 000 au plus en 64 tours (rien n'est retiré) ; d'éleveur, quota atteint au tour 43.
- `[Team] profile of #<auteur> announced: attack 1, kill 0.5, …` (contexte `strategy`) : annonce de profil d'un poireau allié (`exchangeProfiles`, `Team/TeamProfiles.ts`), écrite quand le profil gardé pour cet auteur est nouveau ou change.
- Hooks (`Hook/hooks.ts`) : lignes `[Hook] module loaded`, `before start`… ; coupure au chargement (55826700) : erreurs 101 puis 113 avant le tour 1, 0 opération. Mémoires : tour 1 `[Foes] +nom T` ou `nom T seen k (v.d.n | …)`, `[Results] genre profil clé : v.d.n` ; fin de combat `[Bilan] résultat | genre | tour | vie | profil clé (v.d.n) | vs nom T v.d.n`.

Ces lignes sont ce que lit `npm run fights:summary -- --fight <id> --turns` (`scripts/fights/summary.mjs`).

## 2. Construction du faisceau et choix du plan

Le « faisceau » (beam) est une recherche qui garde seulement les 5 meilleures suites d'actions à chaque niveau, au lieu
d'explorer toutes les possibilités. Code : `BookPlanner.ts` (préparation ; options dans `BookOptions.ts`, invocation dans `BookSummonEnv.ts` ; entités, boucliers, journal
et plan dans `BookEntities.ts`, `BookShieldReading.ts`, `BookJournal.ts`, `BookToPlan.ts`), `BookBeam.ts` (recherche, ses étapes dans `Beam*.ts` ; environnement dans `BeamEnv.ts`, candidats d'un tour dans `BeamExpand.ts` et `BeamExpandReads.ts`), `BookObjective.ts` (score), `CombatBook.ts` (table de combos ; items dans `BookItem.ts`, dégâts d'un lancer dans `BookDamage.ts`).

### Préparation

- **Avant le livre** : rien, tours passifs compris (approche passive retirée, fiche 307) ; le compteur de passivité ne sert qu'au repli gelé. Le livre ne joue que s'il y a un ennemi vivant, que les cases et la carte de danger sont complètes et à jour, et qu'il reste assez
  d'opérations ; sinon il rend la main (`planAct`).
- **Cibles** (`livingTargets`, `Targets.ts`, même règle pour le livre, le plan conjoint et le plan B) : une invocation ennemie à qui aucun dégât sur moi n'a été attribué et qui n'est pas suspecte n'est pas une cible tant qu'un ennemi non invoqué vit (« Cibles et invocations ennemies »), sauf au livre un **bulbe de soutien** (160,
  `BookSupportBulbs.ts`) : d'invocateur poireau cible, il a lancé sur une cible un bouclier ou un boost de force, magie, PT ou PM encore actif. Sa mort simulée ôte ses effets à leurs porteurs : boucliers lus et relances (`shieldAt`, `goneOf`, dès la suite du tour qui le tue), boosts en entraves (`deathMarksOf`, voie 152 à 100 %), soin (142). Mes coups : PV retirés sans crédit (`blowOf`).
  **Plafond du livre** (fiche 157, `BookTargetCap.ts`) : au-delà de `TACTICAL_LIMITS.enemies` = 4 cibles, le livre garde les poireaux et leurs invocations les plus dangereuses sur ma case (part de `breakdownAt`) ; les autres invocations d'un poireau cible restent sources de danger et obstacles, jamais visées (elles meurent avec lui : la victoire de l'état reste juste).
  Ligne `[Book] targets beyond 4: kept …; danger sources only: …` ; bulbe de soutien toujours écartable, tourelle (322) ensuite, sauf plus proche que le 4e poireau (sa mort gagne). Plus de 4 non écartables (poireaux ; équipe à 6, guerre, battle royale) : les 4 premières au rang (cible de l'ordre, distance, danger) ; les autres comptées par `BeamEnv.outside` : tuer les gardées ne gagne pas.
- **Amis sous mes coups de zone** (fiche 128, `BeamEnv.friends`) : si un item de zone du livre peut toucher mon camp, les alliés vivants (poireaux et
  bulbes, jamais moi) à leur case et boucliers du tour réel, et le prix d'un de leurs PV (bulbe : sa vie, lecture de sa mort, fiche 172 ; un bulbe et un invocateur lus une fois, 315). `[Book] friends in my zone shots: #<id> <prix>/HP`.
- **Alliés à soutenir** (équipe) : les poireaux alliés vivants (jamais un bulbe, jamais moi ; `BookOptions.allies`, `BeamEnv.allies`), empoisonnés : Antidote crédité du poison à venir (`PoisonOn.ts`, valeur × tours ; notre tourelle : poids `allyHeal` ≥ 1, `careFloor`, part ajoutée en `allyGuard`),
  soignables s'ils sont blessés, boostables sinon aussi ; à tout tour du faisceau (318). Protections (146) : eux et les bulbes de mon camp (`aidTargets`), PV, boucliers et survie d'un bulbe lus (`guardFactsOf`) si une de mes puces les protège. Soigneurs (fiche 136, `BeamEnv.allyHealers`) : puce de soin pur prête un jour et payable, zone de l'observation ; aucun pour un bulbe.
- **Cible désignée** (équipe, `Team/TeamOrders.ts`) : elle ne restreint plus le livre d'aucun allié (fiche 302). Un suiveur recopie l'ordre
  du chef sur son tableau ; ses bulbes et lui n'en tirent que l'objectif du tour (fiches 308, 312, `BookOptions.order`) ; l'état du livre d'un bulbe prend la cible d'un ordre de tir, même invocation que la règle des cibles écarte (fiche 324), et tout ennemi que l'ordre compte (fiche 325). Le livre n'a plus
  d'option de cible imposée (`BookOptions.focus`) ni de soutien imposé (`allyAid`), ni les lignes `[Team] follow leader` et `[Book] team focus`.
- L'**objectif** de score est fait des poids du profil (`LeekProfile`, `objectiveOf` ; Kassbi : `DEFAULT_PLAN_WEIGHTS`). L'**état de départ**
  contient ma case, mes PV, PT, PM, recharges, bonus et entraves actifs (fiche 143), les ennemis (case, PV, poison posé ; boucliers lus une fois, `shieldReadingOf`, fiche 118 : valeurs, effets de bouclier et de vulnérabilité et leurs tours, puces de bouclier qui les protègent, de lui ou de son camp, et leur recharge), poison (196) et soin sur la durée (201) sur moi, l'arme en main
  et mes bulbes vivants (ils jouent un tour simulé par tour). **Bulbe** (`BookSummon.ts`, avec une puce d'invocation) : modèle tiré de la puce (`bulbStats`, `bulbChips`) et
  poids du profil des bulbes (« Invocation ») ; sans eux, pas d'invocation candidate (`[Book] summon: … not modeled`). **Effets rares** (145, `RareEffects.ts`) : fin d’invincibilité des ennemis et de moi (`ADD_STATE` 3, `states`) ; invincible au tour k, l’ennemi ne reçoit que ma mise à mort, moi rien de la phase qui suit (`entryAt`).
- La **table de combos** est calculée une fois par état de statistiques : pour une distance, une ligne de vue, un alignement, un nombre
  de PT et les puces disponibles, elle donne le meilleur enchaînement d'armes et de puces et ses dégâts nets des boucliers de la cible, moins le soin qu'ils lui rendent (b_laser : par sagesse, fiche 142 ; `blowOf` le plafonne à ses PV manquants après le coup, rien s'il la tue)
  (critique espéré avant le bouclier, plancher à 0 pris sur le jet : une table par chance de critique ; par sorte de cible si les cibles d'un item distinguent invocation et poireau, `reachesTarget` ; par mes PV avec un item à dégâts selon mes PV ; par nombre de cibles de la zone d'un item multiplié, `countsOf`). Le
  faisceau la lit au lieu de recalculer les tirs. Plafond de PT : PT du tour + meilleur boost de PT, arrondi à 5 ; un boost visé prêt (200) le relève à son plus grand gain sur les ennemis du tour, au plus juste (borne de coût), puis le livre est gardé. Une puce de zone qui toucherait le lanceur n'y figure pas aux distances où je serais dans
  sa zone (`selfHitRadius`) ; Inversion (`BookItem.swap`) hors des masques (`maskOf`) : seul l'échange du tour 1 la lit ; son **item d'éclaboussure** (`withSplashItems`, cible jusqu'à portée + rayon) n'est lu que si le tir direct est
  impossible, ou en combo de rechange (fiche 145, `BookAim.ts` : coordonnées, cases et « zone libre » lues une fois par faisceau, fiche 147 ; « Limites connues », « Puces de zone »). Une arme qui pose un **bonus de force sur son lanceur** (`BookItem.self`, lu dans ses effets :
  épée large +40 par tir, cumulable) : son n-ième tir lit la force de ses tirs d'avant, la 2e arme et la suite celle de tous ; les puces,
  lancées avant les tirs, aucune (ordre joué). Un boost de force lit alors la table de l'état boosté, pas un facteur. Un item qui pose une **vulnérabilité** sur la cible (`BookItem.poses`, fiche 125 : shotgun, shuriken) relève les coups qui le suivent : puces qui en posent jouées d'abord, nombres de lancers et ordre exacts (`posingOption`), puis les autres puces et les armes tir par tir.

### Un niveau de recherche = un tour simulé

Pour chaque tour simulé, à partir de chaque état du faisceau :

1. **Candidats** : par case atteignable, ennemi et variante de boost (aucun, force, PT (Affranchissement : entraves rendues), agilité, PM, magie, résistance, sagesse si un objet les lit ; sans seuil de PV ; avec un saut prêt, chaque variante sans PM avec lui aussi, aux cases qu'il atteint : `ZoneCell.leap`, fiche 144), combo lu dans la table, une fois par classe de case (distance, ligne de vue,
   alignement ; coordonnées des ennemis et de la case lues une fois, fiche 161). Boost visé de PT (200, 202) : une variante par gain construit > coût, lue aux seules cases d'où il est le meilleur lancer (`aimedLists`) ; gain ≤ coût : option du raffinement (4). Sans tir possible, un candidat par case et par variante (contre l'ennemi le plus proche). Tour 1 : une variante « réduction d'effets sur
   E » (fiche 152, `BeamRelease.ts`) par ennemi à portée qui porte un bouclier ou un boost réductible, sans boost : sa puce, lançable de la case, part avant les tirs ; table de E relue sur ses boucliers réduits ; noté par son étape (poison retiré payé, boosts réduits en entraves) ; jamais sans tir. **Entrave ou vie max ôtée seule** (143, `BeamBind.ts` : Tranquillisant, Gant de boxe, Altération…,
   `CombatBook.bindLeek`, inerte pour la table) : par case, cible et variante, un combo à 0 dégât par item lançable de la classe (tous ses lancers s'il se cumule, sinon un), après les variantes, même sans tir, écarté si sa zone touche un ami ; noté par son étape ; sans éclaboussure ni case de tir pour la marche. Les candidats sont notés sans être construits (même calcul que `stepOf`) ; seuls sont
   construits ceux que la sélection ou le raffinement peuvent lire (les 5 meilleurs, le meilleur de chaque groupe retenu) et, au tour 1, ceux que lisent la pénalité de fuite et l'éclaireur (sans dégâts), le rang de victoire (gagnants) et `unchosen` (le plus riche en dégâts) ; plancher de la pénalité relevé sur tous (fiche 139 : le niveau 1 coûtait jusqu'à 1,4 M, chaque tir qui achève une
   invocation presque morte et chaque suite construits ; `everyCandidate` : tout construire, tests) ; l'étape sans tir d'une case, construite une fois, est reprise par ses autres variantes (`idleStepFrom` : boosts, PT, groupe, clé). Le repli relit le danger calculé par la boucle (résultat identique, `tests/book-beam-equivalence.test.mjs`). À tout tour aussi (fiche 318, `BeamAllyAids.ts` : allié
   relu après mes aides des tours d'avant, soin, boucliers, vie max et boosts, `SimState.aidTargets` ; recharges simulées), le candidat « soin » ou « boost » d'un poireau allié, ou « protection » d'un allié, poireau ou bulbe (bouclier, vie max ; 146 : `allyAidsOf` ; 320, `BeamGuard.ts` : chaque phase au danger de la case de l'allié à son tour, ennemis avancés vers ma case finale, lu une fois par
   (état, tour, case), valeur une fois par leurs cases (164) ; essayée où elle vaut > 0 aux statistiques du tour réel, relue à celles du tour par `stepOf`), dans son propre groupe d'actions (valeur : `AllySupport.ts`, `AllyGuard.ts` ; 321 : chaque phase ou tour couvert d'un boost ou d'une protection au poids de son tour relatif au lancer). **Achever puis entamer** (`FollowUp`, à tous les tours
   simulés) : un tir qui tue A à coup sûr sans gagner donne, pour chaque autre ennemi B touché de la même case, un candidat de plus (combo le moins cher qui l'achève à coup sûr, lu de 1 PT à ses PT, aucun s'il tire une arme qui repousse, puis le meilleur sur B avec les PT restants ; un item tiré sur A y reste permis dans son `uses`, A compris ; « Candidats et combos »), lectures mémoïsées par
   (lecture de A, classe de case de B). Le candidat ordinaire reste en concurrence. Un tir qui me blesse (`BookItem.onMe`, fiche 125) ou dont la zone touche un ami (fiche 128) ajoute ses combos de rechange (`alternativesOf` : ceux qui blessent à moins de PT ; le meilleur sans ces items, à défaut sans tir), notés par leur étape. Somme de zone (145, `BookZoneSum.ts`) : un combo dont une zone
   touche un autre ennemi est noté par son étape (ses PV ôtés comptent en dégâts, ôtés à l'état suivant) ; une puce dont une case visée touche la cible et un autre ennemi (`BeamEnv.spread`) ajoute le combo qui la vise, sans son tir direct. Zones des tours simulés (fiche 328, `BookRoute.movableBulbsOf`, sauts compris) : mes bulbes vivants qui peuvent bouger (PM > 0, une voisine libre) n'y sont
   pas des murs, ils jouent juste après moi ; ennemis, autres alliés, bulbes à 0 PM ou entourés le restent. Tour réel inchangé. Tour 1 : **Inversion** (`BookSwap.ts`) : par ennemi échangeable et variante simple, la case C la moins chère dont le combo (Inversion + tirs à case seule, `swapMaskOf`) le tue au jet minimal ; noté de sa case X (`Plan.swap`, zone `swapZoneFor`), fin sur X ou la plus sûre.
2. **Évaluation** d'un candidat (`stepOf`) :
   - dégâts utiles = dégâts du combo (critiques compris), plafonnés par les PV de la cible ; avec une suite, A + B, chacun plafonné
     (`TurnOutcome.killed` : base de la prime de mise à mort, `killBaseOf`, 193) ; tour gagné (`wins`) si la cible (et B) meurt à coup sûr (fiche 119, `BeamKill.sureKill` : jet minimal du combo ≥ PV ; à défaut, poison ou soin rendu, moyenne ≥ 1,1 × PV) et qu'aucun autre ennemi ne reste hors des invocations des morts (`BeamEnv.summoners` ; invocateur inconnu : elle reste) ;
     sinon, si son jet maximal la tue : chance P (`killOdds`, `TurnStep.win`, 185 : tout ennemi), score P × tué + (1 − P) × raté, issue du raté ; au tour simulé k (188, `stepOddsOf`), P × c_k et une mort sûre c_k (`KILL_CERTAINTY` : 0,79, 0,49) × chance de vie (190), sauf à mon dernier tour et pour la cible achevée d'une suite ; le tué reprend du raté ce que la mort ne change pas (`KilledTwin`) ;
     mort lue sur ce qu'elle perd avant de jouer (`blowOf` : un poison, pur ou d'item mixte, ne compte que son 1er tick, les suivants dans `SimEnemy.poisoned`) ; jet minimal et P lus une fois par (état, variante, cible, combo) (186, `killMemoOf`) ; P = 0 sans calcul si le jet maximal du combo sur la cible de sa table ne tue pas (187, `Combo.peak`, `peakOf`) ;
   - danger de la case finale = carte de danger moins la part de chaque ennemi mort de l'état simulé (`ThreatMap.breakdownAt`,
     `BeamEnv.partAt`), la cible tuée sans gagner et ses invocations comprises : un mort ne frappe plus ; son corps ne bouche plus les
     chemins ni la vue des survivants, dont la part est relue sans lui (`ThreatMap.withoutBodies`, `BeamEnv.freedAt`, mémoïsé par case
     connue et morts ; repli, notation élaguée et poison à venir compris ; case d'invocation et bulbes non). C'est le danger affiché
     (`TurnStep.danger`, plan, messages d'équipe) ; soin, bouclier et invocation ajoutés relisent celui d'avant la mise à mort ;
   - danger exposé = ce danger sous les boucliers lancés ce tour et ceux encore actifs (`SimState.shields`, vulnérabilités en négatif ; rien
     n'est consommé, seule la durée les fait tomber), retirés de chaque coup des plans retenus par la carte (`EnemyThreat.hits`,
     `shieldedExposure`) ; reste du danger : une déduction ; 0 si le tir tue le dernier ennemi ;
   - le candidat est **létal** si le danger exposé, boucliers retirés une fois du total (borne sûre : sous bouclier l'ennemi peut changer de plan), atteint mes PV (soin compris) ; au tour simulé d'un poireau, ceux d'un des deux mondes de la phase adverse d'avant (181, `SimState.worlds`) : touché à p = perte attendue / (0,713 × exposé), − 0,713 × exposé ; sinon intact ; P et coût pesés par p.
     Son score perd `deathCost` = survie × P × ma vie, sans rang (129) ; P, chance mesurée d'y mourir (150, `chanceOf`, `TurnStep.death`) ; poireau, P × (1000 + excès) ; bulbe (132, `BeamEnv.death`), P × sa valeur ; à chaque tour mortel (`deathOf`, 178 : avant, le bulbe au 1er seulement). Un tour gagné n'est létal que si mes tirs me tuent ;
   - pertes sûres, ôtées en entier de la limite létale (P sur le reste ; 1 : elles me tuent) et de mes PV simulés : mes tirs sur moi (`TurnOutcome.self`, `selfHurtOf`, coup par coup sous mes boucliers) ; poison posé sur moi (196, `myPoisonOf`), hors lanceur tué, net du soin posé avant lui (201, `cover`), au score aussi (204, `poisonLoss` ≤ mes PV, par monde) ; antidote (201) ou victoire : rien.
3. **Score d'un tour** (poids de Kassbi) :
   `1 × dégâts + 0,5 × soin (le mien, vol de vie et soin de mes tirs sur moi compris, `ownHealOf`, et celui d'un allié) + protection d'un allié (allyGuard, en points, 146 ; sans les ennemis tués, 185) − 1 × perte attendue − 1 × dégâts sur moi et poison posé qui tombe (204) − prix des PV de mes amis touchés par ma zone (allyLoss)
   + 0,5 × base des cibles tuées (193 : poireau non dernier, 434 + 0,19 × sa part du danger de ma case et de celles de mes alliés au tour réel ; invocation, dernier : ses PV ôtés) + PV qu'elles n'ôteront plus à mes poireaux alliés (`spared`, 185, `BeamTeam.ts`)`, et `+ 1,25 × progrès`
   (tir : depuis sa case de tir, fiche 138). **Perte attendue** : une seule fonction (`BookObjective.expectedLoss`), fraction × danger exposé, au plus mes PV à la fin de mon tour (`TurnOutcome.lossCap`, fiche 131) ; fraction de la case (`TurnOutcome.rate`, `BeamEnv.lossRateAt`) : moyenne des fractions apprises des ennemis vivants qui la menacent, pondérée par leur part (`BookOptions.lossRateOf`,
   `EnemyMemory.lossFraction`) ; coffre ou sans fraction apprise : celle de l'objectif, 0,5 (`DAMAGE_TAKEN_FRACTION`), d'un bulbe 0,051 (179). Ses lecteurs : ce terme et la valeur du bulbe invoqué. Mes PV du tour simulé suivant la perdent aussi (fiche 176 ; moyenne des deux mondes, 181) ; la garde létale lit l'exposition entière. En duel : × le facteur du duel si l'étape inflige (`duelRiskOf`).
   Dégâts et prime sans les PV regagnés par le soin simulé qu'ils retirent (`TurnOutcome.regained`, `killed`). La pénalité létale s'ajoute dans tous les profils. Poids de chaque profil : « Score et poids ». Bulbe
   (fiche 308), au tour joué : le crédit de l'action de son objectif (`TurnOutcome.ordered`) compte `orderFactor` fois son poids ; sa case finale
   paie la perte attendue des PV que les coups de zone ennemis qui le visent ôteraient à ses amis (`BeamEnv.collateral`, `collateralAt`, prix 128),
   plus, au tour réel, la hausse de la perte attendue de son chef s'il lui ferme sa meilleure sortie (fiche 317, `ChiefExit.ts`, poids `allyHeal`) et les dégâts de son tour 2 qu'elle bouche sur sa route publiée (fiche 328, poids `allyBoost`).
   **Progrès** (fiche 137, `walkOf`, `progressOf`, `BookWalk.ts`) : pas de MARCHE gagnés vers chaque zone, moyenne pesée par sa valeur (une
   seule zone : ses pas). Une zone de tir par ennemi visé vivant (fiche 140) : cases d'où un item du livre (recharges et PT ignorés) le touche, comme
   la lecture de la table (distance, vue, forme, éclaboussure) ; valeur : meilleur tir du tour réel sur lui (items prêts, boucliers), plafonné à ses PV, prime de mise à mort comprise. Aucune zone joignable (poireau enfermé par les miens, colosse 55865992) : marche de repli, poireaux alliés traversés, pas les bulbes (`looseMemos`).
   Une zone de soutien par allié (`BeamEnv.needy`, `aidTargets` : poireau, ou mon bulbe pour un boost réservé aux invocations, fiche 141) : cases d'où une aide notée au tour 1 (soin pur s'il est blessé ou si, chef, il annonce une perte : PV manquants prévus, `BookOptions.expectedLossOf`, `needyAids` ; boost de gain positif)
   se lance sur lui (`castsAt`), l'allié à sa case réelle ; valeur : sa meilleure aide. Blessé au tour réel, une zone « soin reçu » par allié soigneur (fiche 314, `healedZone`) : cases où l'un de ses soins prêts après ce tour simulé m'atteint (`AllyHealer.reach`, règle et mémoire de `allyHealAfter`) ; valeur : 0,94 × min(manquants au tour réel, son plus fort soin) × `selfHeal`.
   Un tir ne comptant que les pas d'après sa case de tir, elle ne départage pas deux cases de tir. Objectif de soin ou de boost (fiches 308, 312) : au tour joué, la seule zone d'où sa puce atteint l'allié. Un parcours en largeur par zone, paresseux, sur le terrain du tour réel (obstacles, entités à
   leur case réelle, zone d'un coffre vivant fermée : `chestZoneOf`, fiche 127 ; route coupée : 0) ; aux tours simulés, l'ennemi est à sa case
   simulée (la réelle reste bloquée). Grille et parcours mémoïsés, comptés dans les opérations du faisceau, pas dans ses unités. Fuite : à vol d'oiseau.
4. **Raffinement** : les candidats sont regroupés par ensemble d'actions (même cible, même combo, même boost ; combo nommé par ses lancers
   par item, `signatureOf`, exact pour tout livre) ; un groupe sans candidat noté (lecture de rechange de la somme de zone qui ne lance pas l'éclaboussure, coupure entre une lecture et son candidat ; fiche 154) est ignoré ; on garde les 12 meilleurs
   groupes, classés sur leur potentiel (danger final supposé nul ; pertes sûres retirées, poison posé compris, 204). Pour chacun on cherche la **meilleure case de recul** (moindre danger atteignable avec les PM
   restants, sans la part des cibles tuées ; le score la compare à la case de tir : danger évité, pas perdus). Au tour joué (fiche 158, `BeamRetreatExit.ts`),
   parmi les `RETREAT_EXITS` = 4 premières cases de cet ordre, celle de moindre perte de la case + 0,6 × perte de sa meilleure sortie au tour suivant (`bestExitOf` :
   ennemis avancés vers elle, PM du tour suivant, mémoïsée ; fiche 163 : la perte d'une case au tour suivant est lue une fois par contexte, boucliers et cases des ennemis, pour toutes les sorties de la recherche) devient, si c'en est une autre, une **2e étape de repli** du groupe, notée par le score seul ; garde : le
   groupe est sauté si le reste ne couvre pas la plus chère des lectures faites (`COUPURE [repli]`, une fois). Coût (163, banc, v9 seul) : `retreat` du niveau 1 médiane 239 680 → 180 530 ; zones du tour suivant ~30 %, cases ~60 % (case connue proche par anneaux). On cherche aussi le meilleur **soin ou bouclier** si le profil l'autorise (les PT manquants sont pris à la suite d'abord ; combo de
   A non payable : A seul, sans suite) et la meilleure **invocation** (`bestSummon`), dernière action depuis la case finale, jamais sur un tour qui gagne ; ce qu'une étape lit sans ses soins et boucliers (`stepReaderOf` : coups, zone, progrès, perte) est lu une fois par combo relu, l'effet d'un soin une fois par état (165 : soutien du niveau 2 -19 %, banc GrosPoivreau).
   Renvoi (Épine, 20) : soutien posé en bouclier (`ShieldBuff.returned`), crédité à l'attaque (`returnedDamage`, ` return <n>`). Tour joué, sans dégâts : bouclier lancé lu à part (`castShield`, crédit moins celui des seuls actifs ; 175). Le bulbe n'est PAS joué : sa valeur est la MOYENNE `N_eff × V̄` (`BookSummonValue.ts`), ajoutée au score de l'étape (« Invocation »). Sa protéine y est
   provisoire (modèle de contact) : à chacun de mes tours suivants simulés, l'étape relue avec et sans son gain de force donne le gain, net des PV regagnés
   comme le tir, et la valeur relue remplace l'ancienne dans le score du nœud (`BeamNode.summoned`, fiche 124) ; son caillou, net des boucliers de sa cible à chacun de ses tours (fiche 133), retire d'abord ses PV regagnés et ne compte que dès son contact (fiche 183, `BulbContact.ts` : tir possible à ses PM
   depuis la case d'invocation, parcours mémoïsé avec elle, une unité de travail par case). Avec d'autres bulbes vivants, son soin et sa protéine valent ce qu'ils laissent. **Boost visé de PT** de gain ≤ coût (`aimedSteps`) : sur l'étape retenue, son soin ou bouclier et son invocation, une étape de plus (groupe `:B<rang>`), mêmes actions à coût − gain PT de moins (combo relu s'il ne tient plus).
5. **Sélection** : on garde les 5 meilleurs candidats de clés distinctes, en prenant d'abord le meilleur de chaque groupe d'actions,
   pour qu'un plan qui investit (un boost) ne soit pas éliminé avant d'avoir payé ; les réductions d'effets (152, `releaseGroupOf`) n'en forment qu'un et le tour joué qui en lit garde 6 étapes (`expandTurn` le dit à `runBeam`) ; à tout niveau, les étapes sur un bulbe de soutien aussi (160, `supportGroupOf`). Au tour joué, un de plus : l'**éclaireur d'approche**
   (`scoutOf`), l'étape sans tir, non mortelle, sans boost, soin, bouclier, invocation ni soutien d'allié, de plus grand progrès en marche
   (à progrès égal, moindre danger), si ce progrès est positif et si elle n'est pas déjà gardée. Sans tir, les étapes sans tir d'une variante
   forment un seul groupe : une approche qui paie le danger au tour 1 n'était jamais développée. Ses tours 2 et 3 la jugent ; sans niveau 2
   gardé, elle quitte le faisceau rendu (au plus 5 plans). Puis chaque 2e repli (158) hors des étapes gardées dont le groupe a un nœud gardé :
   nœud en plus, développé après l'éclaireur (`carryExits`), même groupe de diversité, retiré sans niveau 2. Au **tour joué** seulement (`betterPlayedStep`), un
   rang passe avant le score : l'étape qui **gagne le combat** (`winsFight` : `outcome.won`, mort sûre, sans mourir de mes tirs ; le combat
   s'arrête dès qu'une seule équipe vit). Les tours simulés gardent l'ordre du score (`betterStep` : score, moindre danger, moins de PT, de PM). Entre deux étapes gagnantes
   (`betterWin`) : le **jet minimal** qui tue (`TurnStep.certain`, `BookItem.lows`), puis le moindre danger de la case finale, la plus grande marge moyenne, le moins de PM, puis le score (« Score et poids »).

### Passage au tour simulé suivant

Pour chaque candidat gardé, on calcule l'état suivant (mise à mort au jet incertain, fiche 119 : celui du monde raté ; 185, 186, 188 : à P = 1 ou mort sûre d'un tour simulé, la cible y perd ses PV, dernier compris, `missedLoss`) : PT et PM du tour (`maxTP` / `maxMP` moins les boosts actifs, plus ceux encore actifs ou lancés ; jamais le reste du plan), ma case finale, mes PV (− dégâts sur moi,
− poison déjà posé qui tombe, en entier, 196 ; − perte attendue du danger exposé et du poison des plans qui tombe, fiche 176 ; + mon soin, `TurnStep.restored`, puis un tick de soin sur la durée, `SimState.healing`, 142, posé au tour réel compris, 201), ma vie max (`SimState.maxLife`), les PV manquants du tour réel pas encore rendus
(`SimState.unhealed`, moins mon soin crédité et celui de mes bulbes, fiche 130), les recharges (une puce une fois par combat lancée ne revient pas : recharge infinie, `cooldownAfterCast`), les bonus restants (dont le bonus de force que mes tirs d'arme du tour ont posé, `firedBuffs`, tant qu'il dure : épée
large, le tour suivant ; il n'empêche pas la protéine), les PV des cibles (dégâts directs, puis un tick de mon poison au début de leur tour), la vulnérabilité que j'ai posée et qui couvre mon tour suivant (`SimEnemy.exposed`), mes entraves qui couvrent la phase suivante (`SimEnemy.shackled`, fiche 143), ma réduction d'effets (`SimEnemy.released`, 152 : boucliers lus et poison réduits),
les entraves des plans ennemis sur ma case finale (× 0,8, `enemyShacklesOn`), le poison d'un Covid porté à ≤ 2 de ma case finale (`BookContagion.ts`), la chance qu'un ennemi à antidote prêt retire mon poison (`SimEnemy.cleanse`), la part de mes boucliers sous sa libération prête (`SimState.debuff`), l'arme en main et la nouvelle case des ennemis (mémoïsée par
sa case, ses PM, son id et ma case finale). Ses boucliers au tour suivant viennent de `BookEnemyModel.shieldAt`, sans appel au jeu (effets lus tombés à leur durée, puces relancées dès que prêtes : hypothèse, « Tours simulés » de la stratégie) ; mes bulbes du terrain lisent les mêmes. Un ennemi avance vers moi de son avance nette observée (fiches 214 et 217) et regagne son soin attendu
(fiche 149, `EnemyMemory.healOf`, `phaseHealOf` : paquet des puces prêtes à la phase, `SimEnemy.ready`, plafonné à ses PV manquants ; vitalité en PV et vie max ; sous ses PT du prochain tour, fiche 211 ; encore blessé, soin de ses bulbes, qui ne se soignent pas : `phaseGains`, 142) et son vol de vie (fiche 218, `EnemyMemory.stealOf`, `phaseSteals` : sa perte attendue sur moi,
parts et plafond de mon exposition, × sagesse / 1000, plus ses coups directs × critique × soin du passif `CRITICAL_TO_HEAL` de ses armes connues, plafonné avec son soin ; rien sur mes alliés ; soin, vitalité et vol de vie réduits par mon entrave de sagesse de la phase, `wisdomKeepOf`) ; sa part du danger, son poison à venir et ses coups sous
mes boucliers (`shieldedExposure`) restent ceux de la carte (fiche 149 : sa fraction de perte apprise les réduit, une fois ; plus de plan à PT réduits par son soin) ; blessé se lit après mes coups directs et le 1er tick de mon poison (`blowOf`) ; hypothèse non vérifiée en combat (« Tours simulés »). Mes bulbes DÉJÀ SUR LE TERRAIN jouent avant les
ennemis, juste après moi, un tour léger de leur livre avec LEURS poids et le même coût de mort (`playSimBulb`, `deathCost`, `SimBulb.death` lu une fois par recherche, coordonnées une fois par tour de bulbe, fiche 161 ; case mortelle si le danger sous leurs boucliers, lus et posés par ma protection, atteint leurs PV : `SimBulb.shields`, 146) : leurs dégâts retirent des PV aux ennemis, leur
soin m'en rend, leur boost sur moi devient un bonus de mes tours suivants, la valeur de leur tour (`bulbValue`) s'ajoute au score (« Invocation »). Le bulbe invoqué dans l'enchaînement entre tel quel dans l'état suivant (`id` -1) : jamais joué. Puis chaque poireau allié
soigneur (fiche 136, `allyHealAfter`) : ma case finale à sa portée (sa zone du tour réel, puce prête à ce tour, portée, motif, vue), il me rend `ALLY_HEAL_CHANCE` (0,94) × min(manquants après mes bulbes, son soin, `ItemCare.healAt` : sagesse, critique, fiche 142), comme leur soin : PV, `unhealed`, poids `selfHeal`.
**Chance de vie** (fiche 190, `SimEnemy.alive`, `alivesAfter`) : après une mise à mort au jet incertain de chance q (sa chance de vie a comprise, `stepOddsOf`), sa cible et ses invocations vivent à a − q dans l'état suivant (dernier ennemi : (a − q) / (1 − q), l'état étant pesé par 1 − q).
Ses gains ensuite (dégâts, prime, crédit d'équipe, zone, `bulbValue`, `beyondDamage`) valent × a, au monde raté × (a − q) / (1 − q) (`missedWeight`), lus si un ennemi de l'état en a une (`StateFacts.living`) ; son danger et la létalité restent entiers (lecture prudente). Non pesés : zones de progrès, invocation, fin du combat (`endScore`), vol de vie.

**Danger des tours simulés** (fiche 114, hypothèse) : un ennemi vivant que l'état a déplacé (case simulée ≠ case réelle) menace ma case par sa **capacité** à la distance d de sa case simulée (`ThreatMap.reachOf` : son meilleur plan si tous ses items à portée touchaient, tir de max(1, d − PM) à d + PM, options de PM comprises, item multiplié à 1 cible ; majorant : ni obstacle, ni chemin, ni vue) ;
un ennemi resté sur sa case garde sa part de la carte, lue sur la case connue la plus proche hors de la carte réelle (`nearestKnownOf`). **Entravé** (fiche 143, `SimEnemy.shackled`) : sa part est relue à PM réduits (`withFewerMp` : cases de tir à max(0, PM − n) ; déplacé : `reachOf` à PM − n), à PT réduits (`withFewerTp`), force et magie réduites (coups × (1 + (stat − n)/100) / (1 + stat/100)).
Une entrée par (ennemis, case) (`followedDangerOf`, `weakenedDangerOf`) : danger, part des morts, coups sous mes boucliers, poison à venir, relecture sans les corps (`followedFreedOf`) la lisent toutes. L'étape qui entrave lit leurs porteurs (`phaseEnemiesOf`), notée par son étape. Amputé (Sabre luisant) : son plan relu sans ses armes (`unarmedHitOf`). Tour 1, ou carte faite à la main : la carte.
**Carte coupée** (fiche 159, `BookCutMap.ts`) : chaque case non lue de ma zone entre dans les cases connues avec le danger, les parts et la carte de la case lue la plus dangereuse de l'anneau (lues voisines d'une non lue), ou de sa case lue la plus proche si elle l'est plus ; une case au-delà lit la non lue la plus proche. Relectures sans les corps et collatéral : rien sur une case non lue.

Le score d'une suite est la somme des scores de ses tours, pondérés **1, 0,6 et 0,4** (`TURN_WEIGHTS`), chacun (coût de mort et protéine relue compris) × ma chance d'y arriver vivant, produit des 1 − P des tours mortels d'avant, poireau comme bulbe (`SimState.alive`, fiches 132, 178), et des 1 − P des mises à mort incertaines (119) : le tour réel compte plus que
les tours imaginés ; avant mon premier dégât, le tour simulé 2 sans saut prêt compte mes dégâts et ma mise à mort × 0,595 (`openingShareOf`, fiche 174). S'y ajoute le crédit de mes bonus de force, d'agilité et de PT encore actifs après son dernier tour (`BeamNode.beyond`,
fiche 123, hypothèse de modèle) : à chacun de leurs tours restants, le gain lu sur ce dernier tour (l'étape relue à sa case et sur sa cible, avec et sans le bonus : `stepReader` ; cible de la suite s'il y en a une), plafonné tour par tour aux PV qu'elle garde, au poids que ce tour aurait (0,4 au-delà du 3e), noté par mon objectif. Un enfant le remplace par son tour simulé et son propre crédit.
Ni PM, ni résistance, ni sagesse, ni recharge ; aucun crédit sur un tour 1 coupé (pas d'état suivant). Avec une puce d'invocation et une place d'équipe, s'y ajoute la prochaine invocation (`BeamNode.nextSummon`, fiche 124, hypothèse de modèle) : la valeur moyenne d'un bulbe sur l'état du tour réel, la même pour tout enchaînement,
au tour r où la puce est prête (tours simulés + recharge restante ; jamais une fois par combat lancée), au poids de ce tour × la probabilité mesurée que le combat dure encore r tours (`FIGHT_ONGOING`) × ma chance d'être en vie après le dernier tour, comme le crédit des bonus (178) ; remplacée par chaque enfant comme lui.

### Profondeur et budget

- Le niveau 1 est toujours complet. Les niveaux 2 et 3 sont toujours tentés ; seul le budget les borne (garde par parent, ci-dessous).
  Un niveau dont tous les nœuds à développer ont le même tour 1 (un seul nœud compris) n'est pas ouvert (`skipped level N: unanimous
  turn 1`) : plan et score journalisé viennent du niveau précédent. Si le meilleur nœud du niveau 1 a un tour 1 gagnant, la recherche
  s'arrête là (`skipped level 2: turn 1 wins the fight`, profondeur 1) ; les autres nœuds gardent leur note du niveau 1 et ne servent que si le contrôle du laser écarte le plan.
- **Fin du combat** (fiche 156, `BeamEnd.ts`) : moteur leek-wars-generator, chaque entité joue la manche `Fight.MAX_TURNS` (64, repli `MAX_TURNS_FALLBACK`), puis le combat s'arrête, nul si deux camps vivent (PV ignorés). Si l'horizon l'atteint (`fightEndOf`), profondeur = min(`BEAM_DEPTH`, tours restants) ; la phase adverse qui suit mon dernier tour ne lit que les ennemis de rang
  `turnOrder` plus grand que le mien (`endedEnv` : danger, parts, poison, fraction, corps ; rang illisible : après moi). L'étape de ce tour vaut l'issue (`endScore`) : victoire × chance de tuer ses cibles (`killChance`, mesurée : x = dégâts / PV, 0 sous 1, ½ à 1,04) × poids `kill`, moins ma mort (`chanceOf`, sans duel) ; le reste : 0, sans crédit après (`beyond`, `next summon`, fuite, attente).
- Le faisceau dispose de `BOOK_SEARCH_FRACTION` (`BOOK_DUEL_SEARCH_FRACTION` en duel ; `BookBudget.ts`) des opérations du tour, sans
  dépasser `bookSearchCap()` (`ExecutionBudget.ts` : 1 − max(`BOOK_END_MARGIN`, max × `BOOK_END_SHARE`) / max dès 1 M, soit 0,90 à 1 M et 0,9167 dès 1,2 M) ni la garde de temps (`timeGuardBookCap()`, fiche 147 : début de l'exécution + 20 M (temporaire, 5 décembre ; 4 M après une coupure du jeu), 50 % à la première d'un contexte, moins la même marge) ;
  limite lue à la création, comparée à chaque unité de travail (une par bulbe simulé) et à chaque case lue ou parcourue par la marche (`WalkGrid`), sans tri du puits (`selectTop` en un passage ; fiche 135). Valeurs : « Budgets d'opérations ».
- Garde par parent (`runBeam`) : un niveau n'est ouvert que si le reste couvre le coût mesuré d'un nœud du niveau précédent
  (× `NODE_COST_MARGIN`, 1,0 ; au niveau 1, sans les lectures de sortie des cases de repli, fiche 158 : un nœud du niveau 2 ne les paie pas). Ses parents sont développés dans l'ordre du faisceau (au niveau 2, l'éclaireur en dernier : 6 parents,
  `2:6n`, puis 5 nœuds gardés) ; avant chacun, le niveau s'arrête si le reste ne couvre ni le plus cher déjà développé ni le coût estimé du suivant (fiche 189,
  `covers`, lu seulement dans ce cas : la moyenne géométrique (fiche 194 ; avant, le plus grand) des coûts que chaque parent développé lui prédit, × (cases/cases)^0,445 × (variantes/variantes)^0,532 × (ennemis vivants/ennemis vivants)^1,065, ÷ e^0,345 depuis le 1er développé ; moindres carrés, banc v33 à v39) (ligne `SEARCH CUT … beam nodes bound (<nœuds du faisceau> > <parents développés>)`, sans
  coupure). Un niveau arrêté ainsi, ou coupé par le budget en cours, est gardé sur ses parents COMPLETS (tous leurs enfants) s'il en a
  au moins 2 ; avec un seul, le niveau précédent reste. Chaque coupure écrit une ligne `SEARCH CUT`. Un tour 1 coupé (lecture ou regroupement des
  candidats, fiche 158) construit les retenus de ce qu'il a lu (fiche 139), sans jouer le tour de mes bulbes ; coupé pendant leur état suivant, sans refaire pénalité ni sélection (fiche 135).

### Choix du meilleur plan

- Les nœuds sont classés (`selectNodes`, `BeamRank.ts`) : tour 1 gagnant (`betterWin` entre deux), puis le score total (coût de mort compris),
  puis le danger du tour 1, puis ses PT (à score égal, rien plutôt qu'un lancer sans valeur, fiche 129). Les PM n'y entrent pas. Un enchaînement fini (`finished` : aucun ennemi vivant, score final) ne garde qu'une copie par tour 1, la mieux classée (180) : une autre ne changerait pas le plan et prendrait la place d'un autre tour 1 (avant : des copies gagnantes remplissaient le faisceau).
- Seul le **premier tour** de cette suite est exécuté. Au tour suivant, tout est recalculé avec l'état réel. Le premier tour est transformé en plan (`toPlan`) : cible (plan sans tir : l'ennemi le plus proche ; `state` :
  tous les ennemis de l'état, contrôlés par l'exécution), case de tir, armes et nombre de tirs (jusqu'à deux armes, `weaponSegments`),
  puces, protections (case visée d'un soutien visé : `protectionCells` ; moi dans sa zone, ni ennemi ni coffre, sinon `… zone of (x,y); <puce> cancelled`), boosts (case visée d'un boost visé : `boost.cells`, `mpBoost.cell` ; introuvable : pas lancé), case finale, PM avant et après le tir, et la case visée de chaque lancer d'un item d'éclaboussure
  (`chipAims`, null : sur la cible) ; avec une suite, `followUp` (cible B, puces et leurs cases visées, segments d'arme, dégâts prévus) ;
  `tpUsed` et `usefulDamage` totalisent les deux.
- Contrôle du laser : le faisceau ne simule pas la ligne du laser. Le plan est écarté si la ligne touche un coffre ou si les alliés
  touchés coûtent plus que l'ennemi ne rapporte (dégâts de la cible du laser seulement). Un plan à deux armes dont l'une est un laser
  est écarté, comme une suite qui tire au laser (`[Book] follow-up with a laser: fallback`).
- Un tour 1 qui ne fait rien (ni tir, boost, soutien, invocation ni déplacement) est le verdict du score : il est exécuté comme un autre.
  Le repli `planAct` ne joue que sans faisceau ou si tous ses plans sont écartés.

Lignes de journal (contexte `planning`, sauf mention) :

- `[Book] profile <poids>: depth N, <n> plans, <n> work units, <n> tables[, cut: <cause>][, skipped <niveau>: <raison>][, duel +…]` : profondeur atteinte et raison d'un arrêt. `, lead x0.54` : avance (`BookLead.ts`) × ennemis inertes (`EnemyIdle.ts`, ligne `[Book] idle enemies: N turns, expected loss x…`), prix de ma perte attendue, sans allié vivant ; `x0` au 4e tour sans dégât.
- `[Book] fight end: turn <t>/<max>, <n> simulated turn(s), played before me: <nom> #id, …|none; last turn win chance <p>` (156) : seulement si l'horizon atteint le dernier tour, essentielle hors tour d'un bulbe (159) ; p : chance de victoire de l'étape du dernier tour de l'enchaînement retenu (`not reached` : coupé avant).
- `[Book] enemy shields by turn: <nom> #id <absolu>/<relatif> > …` (fiche 118) : bouclier de chaque ennemi protégé (ou muni d'une puce de bouclier) à chaque tour de la recherche (`shieldAt`), à comparer aux tours suivants du journal ; absente sinon. `[Book] enemy bulbs: support <nom> #id (death: <porteur> #id shield <a>/<r> <boost>, heal <h>), …; not targeted <nom> #id, …` (160).
- `[Book] enemy heal per simulated turn: <nom> #id <soin> > <soin> > <soin>[+v<vitalité>] x<part> (<n> phases)` (149) : paquet de chaque phase s'il y est blessé, × part apprise sur n phases, avant plafond ; absente sans soigneur. `[Book] enemy bulbs heal their summoner: <nom> #id > #<invocateur> <soin>` (fiche 142) : soin par tour d'un bulbe ennemi sur son poireau.
- `[Book] enemy life steal: <nom> #id wisdom <s> rate <f>[ crit <soin> x <chance>]: <PV> > <PV>` (218) : PV que chaque ennemi qui vole regagne par ses coups à chaque phase simulée de l'enchaînement retenu, avant plafond (sagesse, fraction de perte, soin et chance d'un critique) ; `none` : aucun ennemi de l'état ne vole ; absente sans vol lu.
- `[Book] support walk: <nom> #id missing N, …` (126, 130) : alliés à soigner (N : manquants prévus, perte annoncée comprise) ; `[Book] walk zones: fire>#1 112.9 at 5, heal:bandage>#0 102.0 at 13, healed:bandage<#1 24.0 at 6` (137, 140, 314) : zones de la marche du tour joué (`fire>#id` : tir ; `healed` : soin reçu), valeur et pas de ma case (`no route`) ; une seule zone : aucune ligne.
- `[Book] ally healers (chance 0.94): <nom> #id <puce> <soin>[ from turn <k>] from <n> cells` (fiche 136) : poireaux alliés soigneurs lus ; absente sinon.
- `[Book] no beam: <cause>` : `planBeam` rend null (le repli joue). Causes : aucun ennemi visé, zone ou carte absente ou périmée (case, PM, tour, entité), cases de la carte ≠ zone, plus de place pour exécuter, danger d'une case inconnu, non fini ou négatif. Bornes et données coupées (zone, données de la carte, carte sans case lue) : lignes rouges `COUPURE` (en clair) puis `SEARCH CUT`.
- `[Book] cut threat map: <lues>/<zone> cells read; <n> unread read at the ring max <d> (<k> ring cells)[, <m> of them at their nearest read cell (up to <d>)]` (159) : carte coupée, le livre joue ; dangers sans coffre.
- `[Book] ops: prepare ..., beam ... (units are not ops), levels 1:1n/96000 (cand 41000, retreat 30000, support 9000, rest 16000, LoS 120) 2:5n/437000! (...), tables 3` :
  opérations de la préparation et de la recherche, puis par niveau tenté `niveau:parents développés n/opérations`. `Nn` compte les parents dont le développement a commencé (celui qu'une coupure interrompt compris) ; moins que le faisceau sans `!` : niveau arrêté par
  la garde par parent. `!` : niveau coupé par le budget, opérations jusqu'à la coupure ; gardé sur ses parents complets (N − 1) s'ils sont au moins 2 (la profondeur de `[Book] profile` le dit), sinon jeté. Entre parenthèses (`BeamMeter`), les opérations des sous-phases du
  niveau : boucle des candidats (`cand`), regroupement et repli (`retreat`, avec la construction des candidats retenus aux tours simulés et la lecture des sorties, 158),
  soin et bouclier (`support`), `summon` (avec une puce d'invocation équipée : case d'invocation et valeur moyenne), puis `rest` (`BeamLevel.rest`), le reste du niveau par différence (mise en place de chaque nœud dans `expandTurn`, passage au niveau suivant dans
  `runBeam` ; sur un niveau coupé, le raffinement inachevé aussi). `selectNodes`, en fin de niveau, n'est compté dans aucun niveau. Enfin
  les appels réels à `Field.lineOfSight` (`LoS`, hors cache), et `tables` : tables de mon livre construites pendant cette recherche (celui de `[Book] profile` est cumulé sur le combat ; fiche 118 : une par valeur de bouclier de la cible et par état de statistiques). Valeurs d'exemple.
- `[Book] planning ops: <n>, plan <found|none>` (contexte `operations`, `BookTurn.ts`) : opérations de toute la planification du tour et son issue (`leader plan` : versions d'avant la fiche 305, jamais écrit depuis la fiche 301). `[Book] skipped: …; plan B` : livre sauté faute d'opérations (`BookStarvation.ts`).
- `[Book] beam <score>: [PV avant>après combo dmg heal[ allies <PV> (-<prix>)][ team <v>][ return <n>] danger s score[ won][ win|kill <p>][ lethal <p>][ poison <n>][ keep #<id> <p>:<b>]][ bulb now <v> (boost <b>)][ beyond <b>][ next summon <n>][ ally heal <PV>]` : les 5
  suites gardées. ` lethal <p>` : étape mortelle, chance mesurée d'y mourir (150 ; tour simulé d'un poireau : moyenne des deux mondes, 181), coût déjà dans s. ` win <p>` : elle tue le dernier ennemi à la chance p (119), ` kill <p>` un autre (185), dmg du monde raté, s des deux ; tour simulé k : p = c_k × a × P, mort sûre comprise (188, 190). ` team` : crédit d'équipe des cibles tuées (185).
  ` won` après le score d'une étape (`s 19.5 won]`) : elle gagne le combat (tour joué ou mon dernier tour). ` allies` : PV que mes coups de zone retirent à mes entités amies et leur prix retranché (fiche 128). ` bulb now` : valeur du bulbe invoqué relue avec les gains de sa protéine sur les tours simulés, comptée à la place de celle de
  l'étape (fiche 124). ` poison <n>` (196) : poison déjà posé sur moi qui tombe avant mon prochain tour, ôté de la limite et, ticks bruts ≤ mes PV, de s (204). ` beyond` : crédit des bonus encore actifs après le dernier tour (fiche 123) ; ` next summon` : crédit de la
  prochaine invocation au-delà du dernier tour (fiche 124) ; tous deux compris dans le total. ` keep` (tour 2, fiche 217) : chance p qu'il garde sa distance, score b de l'étape dans ce monde (attendre s'il vaut plus) ; elle compte s + p × (b − s). ` ally heal` : PV que mes alliés soigneurs me rendent en espérance (`SimState.aided`, fiche 136), compris dans le total.
- `[Book] unchosen with more damage: ...` : le meilleur plan non retenu qui infligeait plus, et pourquoi : d'abord `collateral <c> > death cost <d>` (323)
  si le collatéral (308 : bulbes seuls, donc rejeu sans journal réduit) retiré à son score passe son coût de mort (portés par l'étape, `TurnStep`), puis toujours le comparatif qui a décidé, les totaux d'enchaînement (`chain total <écarté> < <choisi>`) ; `not kept in the beam (step score ...)` : il n'ouvre aucun
  nœud du faisceau ; mortel, il garde sa létalité en complément (`; lethal, death chance`, repli : 329) ; `none` sinon. `[Book] scout: [<étape>] progress <p> exposed <e>; chain total <t> (chosen <c>)` ou `dropped at level <n>`; `turn-2 shot [<étape>] healed <regagné> exposed <e>` ou `none` (149) : l'éclaireur, son sort, son meilleur tir du tour 2 ; rien n'en dépend.
- `[Book] retreat exit: chosen <case> danger <d> exit loss <e>; retreat <case> danger <d> exit loss <e|not read>; <g> groups, <n> exits read, <ops> ops` (158, `PLANNING`) : le tour joué est un 2e repli ; sa lecture, celle de la case de repli du groupe et le coût des lectures de la recherche. Aucune ligne sinon.
- `[Book] chosen: ...` : le plan retenu (mêmes marqueurs ` won`, ` win`). Dans ces lignes, `flash*` : puce de zone lancée sur une case dont la zone contient la
  cible (pas sur elle) ; `flame+spark>#2 puis magnum>#3` : plan avec suite (combo qui achève #2, puis combo sur #3 ; `dmg` est leur somme) ; `summon:<puce>@<case> bulb <total> (<N_eff> x <V̄>: heal <soin>, boost <protéine>, pebble <caillou>, decoy <leurre>)` : invocation de
  l'étape et sa valeur moyenne : points avec mes poids, V̄ par tour de bulbe, soin / protéine / caillou (plafonnés) avant cycle, leurre (dégâts que le bulbe prend à ma place, fiche 124) hors cycle. `boost:covetousness(+2)` : boost visé et son gain.
  `ally <heal|boost|protect>:<puce>>#<allié> <valeur>[ x<part>][ phases <d1>><d2>]` : aide d'allié et son crédit ; ` x` (153) : part servie appliquée (boost : PT et dégâts, ` x<PT>/<dégâts>` s'il porte les deux ; bouclier sur un poireau ; rien pour un soin, la vie max seule ni sur un bulbe) ; ` phases` (320) : danger de la case de l'allié à chaque phase que couvre la protection, s'ils diffèrent.
  `[Book] later aids: T+<k> <aide>` (318) : ses aides aux tours simulés, valeur de l'étape (même forme). ` release:<puce>>#<id> a/r>a'/r'` (152) : réduction d'effets avant les tirs, boucliers de E avant > après ; ` poison -p` : mon poison qu'elle retire.
  `[Book] release kept|rejected: [<étape>] gain <g> (best step without it s <s>)` : sa meilleure étape, son score moins le meilleur sans elle (replis compris).
- `[Book] danger by enemy at <case>: <nom> #<id> <leek|summon> <part>, ...; danger <d>, exposed <e>, loss <l>` (juste après `[Book] chosen`) : part de chaque ennemi dans le danger de la case finale retenue (`ThreatMap.breakdownAt`), poireau ou invocation (`Entity.summoned`), danger retenu (morts retirés, coffres compris), exposition et perte attendue
  (`expectedLoss` à la fraction de la case, fiche 116 ; au plus mes PV, fiche 131). Le subi par ennemi se lit dans `fight.json` (le jeu ne nomme pas l'auteur d'un coup instantané). Environ 570 opérations par tour (modélisé, médiane de 522 tours de J2).
- `[Book] route: turn 2 via <cases> dmg <d>; closing cells <id> -<perte>, …|no cell closes it; <o> ops` (fiche 328, `BookRoute.nextTurnRoute`, après `[Book] chosen`, avec un de mes bulbes mobile ou une invocation au tour 1) : route du tour 2 retenu (marche, atterrissage du saut, case de tir), publiée pour mes bulbes, et ses cases
  qui en ôtent seules des dégâts (meilleur tour 2 du faisceau au même tour 1 qui l'évite). `[Book] allies block: <n> of <m> cells (#ids); <o> ops` (début du tour) : cases de ma zone réelle que mes alliés à ≤ PM + 1 de moi me retirent.
- `[Book] turn-2 forecast of turn <T> at cell <case>: predicted <p>, actual <a>, error <a − p> (chests in both; enemies the chain kills by
  then: <#id…|none>)` (fiche 114, début de la planification du tour T + 1) : le danger que le faisceau donnait à la case finale du tour 2 simulé de l'enchaînement retenu au tour T (`TurnStep.danger`), relu sur la carte de ce tour (`ThreatMap.dangerAt`, même case). Les deux
  comptent les coffres ; la prévision n'a pas la part des ennemis que l'enchaînement tue d'ici la fin de ce tour 2 (liste) : seule une
  ligne à `none` compare des grandeurs de même nature. `actual unknown (cell not on this turn's map | no threat map of this turn)` : pas de
  valeur réelle. Mémoire par entité (poireau, bulbe), gardée seulement pour l'entité qui joue (`Fight.me`) ; aucune ligne au premier tour, après un enchaînement d'un seul tour ou une prévision plus ancienne. Aucune décision ne la lit.
- `[Book] summon: <puce>: best candidate [...], in beam N/M; my bulbs N, team slots N` (puce d'invocation équipée) : meilleure
  invocation candidate du tour 1 et nombre d'enchaînements du faisceau qui l'ouvrent, ou pourquoi elle n'était pas candidate
  (`cooldown N`, `used (once per fight)`, `tp N < cost N`, `team summons at the limit (8)`, `not modeled`).

## 3. Exécution du plan

`executeTacticalPlan` (`TacticalExecution.ts`) joue le plan retenu. Avant la première action, il journalise le plan
complet (`[Tactical] plan before execution {...}`) : PT et PM disponibles et prévus, armes, puces, dégâts utiles et danger estimés.

Ordre des actions :

1. boost de PM, s'il y en a un (visé : sur sa case, `useChipOnCell` ; échec : tout le plan s'arrête, car les cases prévues ne sont plus atteignables) ;
2. déplacement vers la case de tir ; avec un saut (fiche 144, `plan.leap`, faisceau ` leap:<puce>@<départ>><arrivée>`) : marche jusqu'à son départ, phase `leap` (`useChipOnCell`, échec : plan arrêté), puis l'approche ; avec Inversion (`plan.swap`, ` swap:<puce>@<C>><X>`), marche jusqu'à C ;
3. boosts (leurs PT, force ou agilité servent aux actions suivantes ; boost visé de PT d'abord, sur sa case visée : `canUseChipOnCell`, phase `boost` avec `cell`) ;
4. protections (soin, bouclier ; soutien visé : sur sa case, revérifiée), puis soin ou boost d'un allié retenu (`plan.allySupports`, `ally support` ; soin de zone revérifié) ; puis l'**échange** : moi sur C, cible sur X, puce prête, `canUseChip` ; vérifié après (moi sur X, cible sur C), sinon `swap unavailable` ou `swap failed`, plan arrêté ; la suite part de X ;
5. changement d'arme, au prix de 1 PT (la 1re arme ; la 2e, s'il y en a une, entre les tirs de la 1re et les siens, voir 7) ;
6. puces offensives (la réduction d'effets d'abord, fiche 152 ; sur la cible, ou sur la case visée `chipAims` : zone revérifiée, cible dedans, moi dehors, ni coffre ni allié,
   puis `canUseChipOnCell` et `useChipOnCell` ; la phase `offensive chip` journalise la case `cell`) ;
7. tirs d'arme, segment par segment (jusqu'à deux armes différentes : tirs, changement d'arme à 1 PT, tirs ; une arme qui repousse en dernier, sans suite) ; puis la **suite**
   (`plan.followUp`) : sa 1re arme (si `canUseWeapon(cible, arme)` l'accepte), ses puces, ses segments. Cible tuée : la suite vise le
   2e ennemi ; cible survivante : la suite la vise, item par item, si `canUseChip` / `canUseWeapon` l'accepte, sinon l'item est sauté
   (journal `follow-up weapon skipped`, `chip unavailable`) ; la cible est relue avant chaque item. Ligne `[Tactical] follow-up: #A dead,
   actions on #B` ou `#A alive (N PV), actions on #A when native checks accept, else skipped` ;
8. déplacement final vers la case de moindre danger ;
9. invocation (`plan.summon`), en dernier : le bulbe joue après tout mon tour quel que soit le moment de l'invocation (moteur
   `Order.addSummon`), et ne bouche ainsi ni ma ligne de vue ni mon chemin. Revérifiée (puce prête, PT, case relue libre,
   `canUseChipOnCell` depuis ma case), refus journalisé `execution: summon refused: …` ; sinon `me.summon(chip, cell,
   () => playBulbTurn(profil des bulbes), nom)` (`Team/BulbNames.ts`) et `[Tactical] summon: <puce> on (x,y) -> <code> <nom>, …, name "<nom du bulbe>"`.

Garde-fous :

- Avant chaque action le jeu est interrogé (puce prête, PT suffisants, cible à portée, ligne de vue). Un refus annule
  cette action, journalise `execution: ...`, et le reste du plan continue, sauf si le boost de PM ou le déplacement vers la case de tir
  échoue : le plan s'arrête alors. Aucun second plan n'est cherché après une dépense de PT.
- Si les ennemis ne sont plus où le plan les attendait, le plan est abandonné ou le déplacement final annulé (un ennemi mort pendant mes actions n'est pas compté comme ayant bougé).
- L'exécution s'arrête quand il reste moins de 1 % des opérations plus deux fois le plus gros segment déjà observé ; la recherche (livre,
  plan conjoint, plan B, carte de danger, boost de PM, route de stagnation) s'arrête à 95 % du total (`searchGlobalCap()`), le livre à
  90 % à 1 M et 91,67 % dès 1,2 M (`bookSearchCap()`), pour toute entité (la réserve des plans d'alliés est supprimée, fiche 305).
- Chaque action est journalisée avant son exécution (`[Tactical] phase before action {...}`).

Début du tour du chef (`BookTurn.ts`, avant l'observation) : le chef est élu d'abord (règle déterministe, sans message, parmi les poireaux
de notre éleveur, `isOurs` de `Team/TeamRoles.ts`).

Profils d'équipe (`Team/TeamProfiles.ts`, chef comme suiveur, jamais un bulbe ; s'il reste un autre poireau vivant de notre éleveur et que
le canal existe) : après l'observation et l'élection, lecture des messages reçus (`receiveProfiles`, une lecture `Network.getMessages` de
plus, indépendante du contexte `team_message`), dernière annonce de chaque auteur gardée, ses dégâts prévus notés pour ce tour ; après la
recherche, avant l'exécution, envoi des 9 poids et des dégâts prévus de ma chaîne retenue (`announceProfile`, `kassbi-profile-1`, `sendAll`,
40 opérations ; fiche 130). Les poids ne servent à aucun plan ; les dégâts prévus valent un boost lancé sur leur auteur (`AllySupport.ts`).

Poireau suiveur (le chef élu est un autre poireau) : journal des messages reçus (`logTeamMessages`), puis ordre du chef recopié sur son tableau (`receiveOrders`, une lecture `Network.getMessages`) et PV qu'il s'attend encore à perdre (`LeaderLoss.leaderLossLeft` : perte annoncée − PV perdus depuis ; ligne `[Team] leader loss: expected <reste> (announced <perte> at <PV> HP, now <PV>)`),
comptés par la zone de soin de ma marche (`BookOptions.expectedLossOf`) ; juste avant le livre, objectif du tour tiré du tableau, comme un bulbe
(`designatedOf`, `followerOrder`, fiche 312 ; environ 17 000 opérations modélisées, médiane) ; livre à chaque tour, l'objectif combiné.

Après le plan : choix de l'arme d'ouverture si besoin (`equipOpeningWeapon`) ; aucune invocation hors plan ; puis mon tour est clos : PV de
fin de tour enregistrés pour attribuer les dégâts subis au tour suivant, ligne `[History]` fermée, aides reçues observées (`observeAidTurn`, 153 : PT d'un boost d'un autre dépensés, dégâts infligés sous un boost de force ou d'agilité d'un autre), paroles. Ensuite, si je suis le chef :
ordre de l'équipe (`issueOrders`, `publishOrders` : cible de mon plan si elle vit, sinon règle locale ; avec la perte attendue de mon plan joué et mes PV si j'ai fini sur sa case finale, `LeaderLoss.plannedLoss`, `TacticalPlan.expectedLoss` ; tableau du module et, s'il reste un
autre allié vivant de notre éleveur, `Network.sendAll` ; ligne `[Team] orders`). Chef ou suiveur, route de mon prochain tour pour mes bulbes (fiche 328, `publishRoute`, aucune si je n'ai pas fini sur la case finale du plan). Il ne calcule de plan pour aucun allié (plans d'alliés,
message `kassbi-plan-1` et lignes `[Team] plan …` supprimés, fiche 305). Puis les lignes `Operations` et `RAM`.

**Tour d'un bulbe** (`Team/BulbTurn.ts`, fonction passée à `me.summon`, exécutée dans le module de l'invocateur), à chaque tour, sur l'état
réel : observation légère (`observeForBulb` : zone et carte de danger dans son entrée de la mémoire de l'invocateur, `updateAllyContext` ;
carte plafonnée par `bulbThreatMapFraction` selon le compteur d'entrée ; ni attribution des dégâts, ni stagnation, ni historique, ni duel),
ordre du chef frais sur le tableau de l'invocateur (`designatedOf`, sinon aucun) et sa cible désignée (`designatedFocus`), objectif du tour
(fiche 308, `followerOrder` ; fiche 324 : tir sur la désignée ou un autre ennemi que son score compte, `orderTargets` ; 326 : dont l'invocation qui soutient un ennemi compté), sortie et route de son chef (fiches 317 et 328, `openChiefExit`, `routeFor`, avant le livre), livre avec le profil des bulbes, sans filtre de cible
(fiche 302 ; y entrent la cible d'un ordre de tir, 324, et ceux que l'ordre compte, 325), exécution (plan vide : immobile) ; plan B ; `[Bulb] exit` si sa case finale ferme la sortie. Lignes `[Team] bulb #<id>: leader #<chef>, focus #<cible désignée|none>`, `[Team] objective` ; journal réduit à elles, `[Book] chosen`, `[Book] later aids`, `[Bulb] exit`, `[Bulb] … ops` et aux erreurs (partie 1).

## 4. Lire un tour dans un journal

Exemple : combat 55029810, tour 2 (lignes abrégées).

```
[Threat] 47/47 cells, danger max 249.3 min 0.0 ...      carte de danger
[Book] profile weights attack 1, ...: depth 1, 5 plans    faisceau, une seule profondeur
[Book] beam 79.5: [340>340 flame+flash+spark dmg 204.1 heal 0.0 danger 249.3 s 79.5]
[Book] chosen: [340>340 flame+flash+spark ...]           plan retenu
[Book] danger by enemy at 340: ... #1 leek 249.3; ...    part de chaque ennemi sur la case finale
[Tactical] phase before action {"phase":"approach",...}  déplacement
[Tactical] phase before action {"phase":"offensive chip","chip":"flame",...}
[History] T2 TP 10/10 MP 4/5 dealt 186 taken 0 ...       ce qui s'est vraiment passé
```

Ce tour a joué en profondeur 1 : le tour suivant n'a pas été simulé.
