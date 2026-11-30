---
id: "305"
titre: "Supprimer le code d'équipe que plus rien n'appelle"
couloir: EQP
priorite: P2
moteur: opus
reflexion: high
taille: M
depend_de: [304, 302]
parallele_avec_precedente: non
autres_couloirs: [ENN, FSC]
decision_eleveur: oui
etat: a-faire
---
# 305 · Supprimer le code d'équipe que plus rien n'appelle

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (304) | Non : même couloir, une fiche à la fois. |
| Dépend de | 304, 302 |
| Débloque | aucune |
| Couloir | EQP — Équipe, bulbes et déroulé du tour (`src/Team/`, `src/Brain/BookTurn.ts`, `ChestTrap.ts`, `TurnSpeech.ts`) |
| Priorité | P2 — après les premières mesures |
| Taille | M (une journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Après les fiches 301, 302 et 304 validées en combat, supprimer le code mort (plans d'alliés, réserve, options `focus` et `allyAid` du livre, `Probe_Team.ts`), ses tests, et mettre à jour les deux documents.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

Chemins abrégés : les fichiers `Team*.ts`, `AllyPlanReserve.ts`, `BulbTurn.ts` et `BulbSummoning.ts` sont sous `src/Team/` ; `BookTurn.ts` et `TurnObservation.ts` sous `src/Brain/` ; `BookPlanner.ts`, `BookBeam.ts`, `BookBudget.ts`, `BookSummon.ts` et `ExecutionBudget.ts` sous `src/Classes/Plannification/` ; `Budgets.ts` et `Logger.ts` sous `src/Toolbox/`.

### Constat 1 — confirmé avec corrections, gravité majeure, effort L

Source : vérification « equipe-protocole », verdict 9 ; constats d'audit : equipe-communication-8.

**Ce qui est établi.** Le plan complet que le chef calcule pour un allié ne lui apporte aucune information : mêmes données visibles, même livre, mêmes valeurs. Il ne coordonne rien et coûte au chef 0,25 à 0,45 M d'opérations par allié et par tour, plus la réserve. L'étude retient donc : aucun plan transmis, chaque entité cherche sur l'état réel. Les fiches 301 (poireaux), 302 (cible et soutien imposés) et 304 (bulbes, selon sa décision) cessent d'appeler ce code sans le supprimer, pour que le retour arrière reste simple. Cette fiche le supprime. Inventaire des appelants, relevé à la relecture sur le commit `791ed05` et à refaire sur le code d'arrivée :

- Plans d'alliés : `TeamPlans.ts` (413 lignes) n'est appelé que par `BookTurn.ts` (`followerPlanning`, `planForAllies`) et `BulbTurn.ts` (`followerPlanning`). `AllyPlanReserve.ts` (69 lignes) n'est appelé que par `BookTurn.ts`, `BulbTurn.ts` et `TeamPlans.ts`. `contextForAlly` (`TurnObservation.ts:367-376`) et l'option `cutLabel` de `planWithBook` ne servent qu'à `TeamPlans.ts`. `allyMp` (`src/Classes/Plannification/AllySupport.ts:31`) aussi.
- Réserve : `setSearchReserve` et la variable `searchReserve` (`ExecutionBudget.ts:18-32`) ne sont écrites que par `AllyPlanReserve.ts`. `searchGlobalCap()` est lu par six fichiers, dont le repli gelé : `BookBudget.ts`, `TacticalStagnation.ts`, `ReservePlan.ts`, `TacticalTypes.ts` (sous `src/Classes/Plannification/`), `src/Classes/Context/ThreatMap.ts` et `src/Brain/StrengthBoost.ts`. Constantes : `TEAM_PLANS`, `ALLY_PLANS_RESERVE_PRIMER`, `ALLY_PLANS_RESERVE_MAX_SHARE` (`Budgets.ts:42-56`).
- Profils annoncés : `TeamProfiles.ts` (72 lignes), appelé par `BookTurn.ts:80` (`exchangeProfiles`) et par `TeamPlans.ts`.
- Ordres et cible : `TeamOrders.ts` (173 lignes), appelé par `BookTurn.ts:107-112` (`issueOrders`, `publishOrders`) et par `TeamPlans.ts`. Options du livre : `BookOptions.focus` et `allyAid` (`BookPlanner.ts:51-65`, `:109-114`, `:145-150`, `:315`, `:471-475`), `BeamEnv.focus` et `allyAidOnly`, `StateFacts.focus`, `nearestTarget` (`BookBeam.ts:182-189`, `:352-357`, `:468-490`, `:1134`, `:1338-1339`, `:1388`, `:1408`).
- Canal : `TeamChannel.ts` (91 lignes) n'est appelé que par `TeamPlans.ts`, `TeamOrders.ts` et `TeamProfiles.ts`. Le contexte de journal `TEAM_MESSAGE` (`Logger.ts:60` et `:183-188`, `showTeamMessages` dans `src/Classes/LeekProfile.ts:62-63`) ne sert qu'à lui.
- Ce qui reste appelé : `isAllySummon` (`TeamRoles.ts:30`, lu par `BookTurn.ts`, `BulbTurn.ts` et `BookPlanner.ts`), `BulbTurn.ts`, `BulbSummoning.ts`. `electLeader` et `teamMembers` sont appelés par `BookTurn.ts` et `BulbTurn.ts` ; `logRole` par `src/Main/Kassbi_Subordinate.ts` et `src/Main/Poireautecteur_Book.ts`.

**Ampleur.** Mesuré (compte de lignes au commit `791ed05`) : 818 lignes de source pour les cinq fichiers `TeamPlans.ts`, `AllyPlanReserve.ts`, `TeamProfiles.ts`, `TeamOrders.ts` et `TeamChannel.ts` ; 1 008 lignes de tests dans `tests/team-plans.test.mjs` (488), `tests/team-orders.test.mjs` (158), `tests/team-messages.test.mjs` (126), `tests/book-focus.test.mjs` (176) et `tests/search-reserve.test.mjs` (60). Ce qui est réellement mort dépend de la décision de la fiche 304.

### Constat 2 — audit, gravité mineure (prouve-par-lecture)

Source : constat d'audit equipe-communication-12, non repris par un vérificateur : relire le code avant d'agir.

**Ce qui est établi.** Des commentaires et des documents sont en retard sur les sources officielles, et `Probe_Team.ts` n'a plus d'objet. Les sept emplacements ont été relus contre le code à la relecture : ils sont exacts.

1. `TeamChannel.ts:9-16` : le commentaire ne dit pas le coût de `getMessages` (100 opérations, plus 100 par message), et décrit `sendTo` comme un envoi « vers un seul allié ». Le moteur ne contrôle pas l'équipe : un ennemi peut aussi écrire dans la boîte par `sendTo`, donc l'auteur d'un message n'est pas forcément un allié.
2. `TeamRoles.ts:9` : « `Registers` (non confirmé en TypeScript, `Main/Probe_Team.ts`) », alors que le fichier de types officiel documente `Registers` (stockage par entité, gardé d'un combat à l'autre).
3. `TeamPlans.ts:34` et la fin de la ligne 32 de `docs/strategies.md` rangent parmi les hypothèses non vérifiées l'ordre de jeu, la réception des messages et la valeur de `Message.Type.CUSTOM`. Le moteur les donne (contrat, section 8 : ordre de jeu, `CUSTOM` = 13).
4. `docs/strategies.md:32` se contredit : « PT/PM d'un allié = `maxTP`/`maxMP` », puis « PT = plus grand `tp` vu, la doc TypeScript n'a pas de PT totaux ».
5. `bindPlan` rend le motif « chip not ready » pour une case de tir ou une case finale inconnue (`TeamPlans.ts:353-354`).
6. `src/Main/Probe_Team.ts` (fonction `turn`, lignes 51 à 69) ne joue aucune action et écrit `Registers.set` à chaque tour. `README.md:30` le liste parmi les points d'entrée déployés. Aucune IA active n'utilise `Registers`.

**Effet.** Des hypothèses du protocole restent écrites comme ouvertes alors qu'elles sont tranchées. Un fichier de sonde reste déployé sur le site : un poireau qui l'équiperait ne jouerait aucune action (supposé : jamais observé).

## Travail demandé

Préalables, à vérifier avant de commencer :

- Les fiches 301, 302 (ses deux commits) et 304 (sa passe de code) sont intégrées.
- L'éleveur a dit que les combats les valident. Si la demande ne le dit pas, arrête-toi et pose la question : cette fiche retire le retour arrière.
- Tu connais la décision de la fiche 304 : voie A (le bulbe cherche seul) ou voie B (plans gardés pour les bulbes).

Deux commits, dans cet ordre.

### Commit 1 — `refactor(equipe): retire le code des plans d'alliés devenu mort`

1. Refais l'inventaire du constat 1 sur le code d'arrivée. Pour chaque nom exporté de `src/Team/*.ts`, chaque option du livre et chaque constante citée, cherche les appelants dans `src/` (hors `src/_oldLeekScript/`). Un code est mort s'il n'a aucun appelant sur un chemin qui part d'un point d'entrée `src/Main/*.ts`. Un test n'est pas un appelant.
2. Supprime ce qui est mort, et seulement cela. Liste dans ta réponse ce que tu gardes, et pourquoi.
   - Dans tous les cas (après 301 et 302) : `TeamProfiles.ts` et l'appel à `exchangeProfiles` ; `TeamOrders.ts` et l'appel à `issueOrders` et `publishOrders` ; la lecture d'un plan par un poireau ; les options `focus` et `allyAid` du livre.
   - Voie A de la fiche 304 seulement : `TeamPlans.ts`, `AllyPlanReserve.ts`, `contextForAlly`, l'option `cutLabel`, `allyMp`, `setSearchReserve` et sa variable, les constantes `TEAM_PLANS` et `ALLY_PLANS_RESERVE_*`, puis `TeamChannel.ts` et le contexte `TEAM_MESSAGE` s'il ne reste ni envoi ni lecture de message.
   - Voie B : les plans de bulbe, la réserve et le canal restent. Ne retire que ce qui ne sert plus qu'aux poireaux.
3. Garde la fonction `searchGlobalCap()`. Dans la voie A elle rend simplement `SEARCH_GLOBAL_FRACTION`. Ne modifie aucun fichier du repli gelé (`ReservePlan.ts`, `TacticalStagnation.ts`, `TacticalPlanner.ts`, `TacticalScore.ts`, `TacticalNextTurn.ts`) pour ce nettoyage.
4. Options du livre : retire `BookOptions.focus` et `allyAid`, `BeamEnv.focus` et `allyAidOnly`, `StateFacts.focus`, l'indice `focusIdx`, la ligne `[Book] team focus`, le paramètre `focused` de `toPlan` ; `nearestTarget` redevient `nearestAlive`. C'est un changement exact : `tests/book-beam-equivalence.test.mjs` doit passer sans régénérer ses valeurs figées. Si une valeur change, le retrait n'est pas exact : arrête-toi et dis-le.
5. Ne confonds pas avec `scene.focus` de `BookSummon.ts` (lignes 171 et 255 à 257) : c'est la cible d'un bulbe simulé, pas l'option d'équipe. N'y touche pas.
6. Tests : retire seulement les tests du code supprimé (`tests/book-focus.test.mjs` ; dans `tests/team-plans.test.mjs`, le test des lignes 174 à 189 et ceux des fonctions retirées ; `tests/team-orders.test.mjs` ; `tests/team-messages.test.mjs` et `tests/search-reserve.test.mjs` selon la voie). Les tests de comportement écrits par les fiches 301, 302 et 304 restent, sans modification.
7. Points d'entrée : mets à jour les commentaires d'en-tête de `src/Main/Kassbi_Book.ts`, `Kassbi_Subordinate.ts` et `Poireautecteur_Book.ts`. Garde `logRole` si l'élection sert encore au journal ; sinon retire-le avec elle et dis-le.
8. Commentaires qui citent la réserve ou les plans d'alliés, à remettre d'aplomb : `Budgets.ts` (lignes 27 à 56), `BookBudget.ts` (lignes 15 à 22 et 39 à 42), `BookBeam.ts` (ligne 44), `src/Classes/Context/ThreatMap.ts` (lignes 34 à 42), `src/Classes/Context/EnemyMemory.ts` (lignes 104 et 384 à 391), `BulbTurn.ts` (lignes 16 à 25), `BulbSummoning.ts` (lignes 3 à 13), `BookTurn.ts` (lignes 36 à 48).
9. Documents : `docs/strategies.md` (paragraphe « Équipe, chef et bulbes », ligne 32 ; ligne 113 du tableau) ; `docs/observation-et-faisceau.md` (journal des messages, lignes 79 à 85 ; « Cible désignée », lignes 105 à 114 ; réserve, ligne 292 ; « Début du tour du chef » à « Tour d'un bulbe », lignes 295 à 332) ; `README.md` de la racine du dépôt, lignes 30 et 31. Une ligne dans `ChangeLog.md`. `// file version: N` incrémenté dans chaque `.ts` modifié.
10. Message de commit : `Stratégie:` dit « aucun changement de décision », et dit aussi ce qui change quand même : les messages qui ne partent plus (profil, ordre) et les opérations gagnées par tour (contrat, section 4 ; ordre de grandeur de l'étude : environ 2 500 opérations par tour pour le canal).

### Commit 2 — `chore(equipe): retire Probe_Team et corrige les commentaires d'équipe`

1. La fiche 06 porte le même constat (son constat 6). Regarde d'abord dans le dépôt ce qu'elle a déjà fait, et ne refais pas son travail.
2. Supprime `src/Main/Probe_Team.ts`. Retire sa mention de `README.md:30` et de `TeamRoles.ts:9`. Ne réécris pas la ligne d'historique de `ChangeLog.md` qui le cite.
3. Dans les fichiers d'équipe qui restent après le commit 1, mets les commentaires à jour avec les faits du moteur (contrat, section 8) : coût de `getMessages` à la charge du lecteur, boîte ouverte aux ennemis par `sendTo`, ordre de jeu, `Message.Type.CUSTOM` = 13, `Registers` documenté par le fichier de types officiel.
4. Si `TeamPlans.ts` reste (voie B) : `bindPlan` rend un motif juste pour une case de tir ou une case finale inconnue (`TeamPlans.ts:353-354`), au lieu de « chip not ready ». Écris le test d'abord.
5. `docs/strategies.md`, ligne 32 : retire des « non vérifié en combat » ce que le moteur donne, et corrige les deux phrases contradictoires sur les PT et PM d'un allié.
6. Dis dans ta réponse que l'IA `Probe_Team` reste sur le site Leek Wars tant qu'un déploiement avec suppression des IA distantes n'a pas eu lieu : c'est un geste de l'éleveur.

## Tests de régression attendus

- **Commit 1, preuve d'équivalence.** Pas de nouveau test de comportement : le code retiré n'est plus appelé. La preuve tient en trois points. `npm run typecheck` passe (aucun import orphelin). `npm test` passe sans modifier les tests de comportement des fiches 301, 302 et 304. `tests/book-beam-equivalence.test.mjs` et `tests/threat-map-equivalence.test.mjs` (existent) passent sans régénérer leurs valeurs figées.
- **Commit 1, tests retirés.** Nomme dans ta réponse chaque fichier ou test retiré, avec le code supprimé qu'il testait.
- **Commit 2, motif de `bindPlan`** (voie B seulement) — `tests/team-plans.test.mjs` (existe). Plan reçu dont la case de tir n'existe pas sur la carte. Attendu : la ligne `[Team] leader plan for #…` donne un motif qui parle de la case, pas « chip not ready ». Échoue aujourd'hui (lecture du code, `TeamPlans.ts:353-354` ; script de l'audit non conservé).
- **Hors de cette fiche.** Les tests de comportement cités par l'étude pour cette architecture (second bulbe qui soigne dans le monde de 55084891 manche 10, suiveur qui frappe l'ennemi non protégé, plafond de recherche à 0,95 avec un allié étranger) appartiennent aux fiches 301, 302 et 304. Ils existent déjà à ton arrivée et doivent rester verts.

## Risques et points d'attention

- **Fin du retour arrière.** Après cette fiche, revenir aux plans du chef demande de restaurer le code depuis l'historique Git. D'où le préalable : validation en combat dite par l'éleveur.
- **Décision de la fiche 304.** La liste du code mort en dépend. Si elle a gardé les plans de bulbe, la moitié des suppressions n'a pas lieu : c'est normal, dis-le.
- **Fichiers d'autres couloirs.** `BookPlanner.ts`, `BookBeam.ts` et `BookBudget.ts` sont du couloir FSC ; `TurnObservation.ts`, `ThreatMap.ts` et `EnemyMemory.ts` du couloir ENN. Dans `EnemyMemory.updateAllyContext` (ligne 392), la branche `enemies === null` ne sert qu'à `contextForAlly` : ne la retire que si `contextForAlly` part, et prouve que la carte d'un bulbe est inchangée.
- **Contexte `TEAM_MESSAGE`.** Le retirer touche `Logger.ts`, `src/Classes/LeekProfile.ts`, `src/Main/Kassbi_Book.ts` et les tests du journal. En cas de doute, garde-le et dis-le : un contexte de journal inutilisé ne coûte rien en combat.
- **Budget des documents.** `docs/strategies.md` est à 250 lignes pour un budget de 250, avec une ligne 32 très longue : le nettoyage doit la raccourcir, pas ajouter de ligne.
- **Doublon.** Le constat 2 figure aussi dans la fiche 06. Le premier arrivé fait le travail ; l'autre vérifie.
- **Constat 2 non contre-vérifié par l'étude.** Il vient de l'audit seul. La relecture a confirmé ses emplacements dans le code ; les faits du moteur qu'il cite sont ceux de la section 8 du contrat.

## Fichiers concernés (prévision)

- `src/Team/TeamProfiles.ts`, `src/Team/TeamOrders.ts` (supprimés) ; `src/Team/TeamPlans.ts`, `src/Team/AllyPlanReserve.ts`, `src/Team/TeamChannel.ts` (supprimés dans la voie A, réduits dans la voie B)
- `src/Team/TeamRoles.ts`, `src/Team/BulbTurn.ts`, `src/Team/BulbSummoning.ts` (gardés ; appels et commentaires)
- `src/Brain/BookTurn.ts` (appels retirés, commentaire d'en-tête)
- `src/Brain/TurnObservation.ts` (`contextForAlly`, voie A ; couloir ENN)
- `src/Classes/Plannification/BookPlanner.ts` et `BookBeam.ts` (options mortes ; couloir FSC)
- `src/Classes/Plannification/BookBudget.ts` (commentaires ; couloir FSC), `src/Classes/Plannification/ExecutionBudget.ts` (`setSearchReserve`, voie A), `src/Classes/Plannification/AllySupport.ts` (`allyMp`, voie A ; couloir FSC)
- `src/Toolbox/Budgets.ts` (constantes et commentaires, voie A)
- `src/Classes/Context/ThreatMap.ts`, `src/Classes/Context/EnemyMemory.ts` (commentaires ; couloir ENN)
- `src/Toolbox/Logger.ts`, `src/Classes/LeekProfile.ts` (seulement si le contexte `TEAM_MESSAGE` part)
- `src/Main/Probe_Team.ts` (supprimé) ; `src/Main/Kassbi_Book.ts`, `src/Main/Kassbi_Subordinate.ts`, `src/Main/Poireautecteur_Book.ts` (commentaires, `logRole`)
- `tests/book-focus.test.mjs`, `tests/team-orders.test.mjs` (supprimés) ; `tests/team-plans.test.mjs`, `tests/team-messages.test.mjs`, `tests/search-reserve.test.mjs`, `tests/team-bulbs.test.mjs` (selon la voie)
- `docs/strategies.md`
- `docs/observation-et-faisceau.md`
- `README.md` de la racine du dépôt (lignes 30 et 31)
- `ChangeLog.md`

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `refactor(equipe): retire le code des plans d'alliés devenu mort` (aucun changement de comportement)
- `chore(equipe): retire Probe_Team et corrige les commentaires d'équipe` (ajout de la relecture : le constat 2 n'entre pas dans le commit de nettoyage)

## Hors périmètre

- Supprimer avant la validation en combat des fiches 301, 302 et 304.
- Modifier un fichier du repli gelé pour remplacer `searchGlobalCap()` par une constante : la fonction reste.
- Changer une décision : cette fiche ne retire que du code sans appelant. Un test de comportement qui change est le signe d'une erreur.

## Critères de fin

- Ne supprimer que ce que la décision de la fiche 304 rend réellement mort : lister les fichiers gardés et pourquoi.
- Touche `BookPlanner.ts` et `BookBeam.ts` : ne pas intégrer pendant une fiche FSC en cours.
- Touche aussi `BookBudget.ts` et `AllySupport.ts` (couloir FSC), et `src/Brain/TurnObservation.ts`, `src/Classes/Context/ThreatMap.ts` et `EnemyMemory.ts` (couloir ENN) : ne pas intégrer pendant une fiche FSC ou ENN en cours.
- Aucun fichier du repli gelé n'est modifié.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.

## À trancher par l'éleveur

Les combats valident-ils les fiches 301, 302 et 304 ? C'est la condition de départ, car cette fiche retire le retour arrière. L'IA Probe_Team restera sur le site tant qu'un déploiement avec suppression des IA distantes n'a pas eu lieu : geste de l'éleveur.

Sans réponse, l'agent applique la lecture écrite dans « Travail demandé », le dit dans sa réponse, et ne fait rien d'irréversible sur ce point.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`). La sonde `probe6` citée au constat 2 n'est pas conservée.

<details>
<summary>Constat 1</summary>

Confirmé. (1) Mêmes valeurs des deux côtés : combat 55084891, le chef note pour un bulbe « ally boost:protein>#0 81.2 … s 82.5 » (action 191) et un bulbe sans plan trouve seul « ally boost:protein>#0 81.2 … s 82.5 » (action 195). (2) Coût recalculé sur les lignes `[Book] ops` des plans d'alliés : 55084979, 13 plans de 321 267 à 447 609 ops, 27,6 % des opérations du chef ; 55084891, 20 plans de 249 577 à 361 889, 11,6 %. (3) Double paiement non relevé par l'auditeur : le bulbe paie toujours son observation avant de lire le plan (BulbTurn.ts:32 puis 33) et le chef paie la même carte pour lui (TeamPlans.ts:230). (4) Les défauts de ce lot (recharges, ligne de vue, collisions, état périmé, ordre de jeu, réserve) viennent tous du fait de planifier pour une autre entité depuis un autre tour. Deux corrections. (a) « Le bulbe a son propre compteur d'opérations » est inexact : voir le constat nouveau (cumul hôte de la manche conservé). (b) La proposition « intentions diffusées en fin de tour : case finale, dégâts par ennemi » ne porte aucune information non plus : en fin de tour ces valeurs sont déjà réalisées et visibles par quiconque joue après.

</details>

<details>
<summary>Constat 2</summary>

1) TeamChannel : le coût de getMessages (100 + 100 par message) n'est pas dit ; « author : l'entité alliée » est faux côté moteur (un ennemi peut envoyer par sendTo). 2) TeamRoles : « Registers (non confirmé en TypeScript) » alors que leekwars.d.ts officiel documente Registers (l.1132-1161 : stockage par entité, conservé d'un combat à l'autre). 3) TeamPlans et strategies.md listent comme non vérifiés l'ordre de jeu, la réception et la valeur de CUSTOM : le moteur les donne (StartOrder, NetworkClass, FightConstants MESSAGE_CUSTOM = 13). 4) strategies.md, même paragraphe : « PT/PM d'un allié = maxTP/maxMP » puis « PT = plus grand tp vu, la doc TypeScript n'a pas de PT totaux ». 5) bindPlan rend « chip not ready » pour une case de tir ou finale inconnue (probe6, cas 5). 6) Probe_Team.ts (point d'entrée déployé) ne joue aucune action et écrit `Registers.set` à chaque tour (stockage persistant entre combats) ; ses trois questions ont une réponse officielle (Network documenté, Registers par entité, ordre de jeu par StartOrder et `turnOrder`). Aucune IA active n'utilise Registers (grep).

</details>
