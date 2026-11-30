---
id: "401"
titre: "Repli gelé : ne plus tirer des salves absorbées, et arrêter plus tôt le parcours de progression"
couloir: REP
priorite: P1
moteur: sonnet
reflexion: high
taille: S
depend_de: [06]
parallele_avec_precedente: oui
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 401 · Repli gelé : ne plus tirer des salves absorbées, et arrêter plus tôt le parcours de progression

| | |
|---|---|
| Moteur | **Sonnet** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (307) | Oui : couloir REP, indépendant de tous les autres. Attend 06. |
| Dépend de | 06 |
| Débloque | 307 |
| Couloir | REP — Repli gelé (`ReservePlan.ts`, `TacticalPlanner.ts`) : corrections de bug seulement |
| Priorité | P1 — à faire d'abord |
| Taille | S (moins d'une demi-journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Deux corrections permises par le gel du repli (bug et coût, aucune évolution) : le plan B dimensionne ses tirs sur les dégâts bruts et tire des salves entièrement absorbées par le bouclier de la cible (87 PT sans effet sur 11 tours) ; son parcours de progression explore jusqu'à 500 cases alors que seules ma case et ma zone sont lues.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

Chemins abrégés : `ReservePlan.ts`, `TacticalScore.ts`, `TacticalStagnation.ts`, `TacticalTypes.ts` et `PassiveApproach.ts` sont sous `src/Classes/Plannification/`. « Plan B » : `executeReservePlan` (`ReservePlan.ts`, ligne 135), appelé par `planAct` (`src/Brain/PlanActScenario.ts`) quand le plan conjoint ne rend rien. Les combats cités sont dans `LWGarden/Data/fights/<id>/` (`fight.json`, `logs.json`).

### Constat 1 — confirmé avec corrections, gravité mineure, effort S

Source : vérification « boucliers-degats », verdict 5 ; constats d'audit : execution-repli-budget-11.

**Ce qui est établi.** Le plan B choisit ses tirs et compte ses lancers sur les dégâts moyens bruts de l'item (`candidate.damage`, rendu par `toCandidate`) : lignes 304-305 pour une arme, lignes 365-368 pour une puce. Le bouclier de la cible n'y entre pas. `netDamage` (`TacticalScore.ts:20` : dégâts d'un tir nets des boucliers de la cible, coup par coup) est déjà importé (ligne 15), mais ne sert qu'au bilan du laser (ligne 313). `consider` (lignes 285-295) retient d'abord le tir au moindre coût de marche : un tir à 0 dégât peut donc gagner. Le plan B reste dans la chaîne du tour : `src/Brain/BookTurn.ts:100` l'appelle après une marche d'approche passive, et la ligne 103 quand le livre ne rend pas de plan.

**Ampleur.** MESURÉ dans les journaux (`refactoring/sondes/boucliers-degats/reserve_zero.py`) : le plan B tire dans 53 tours de 34 combats (une première estimation donnait 44 + 23). Sur les 28 tours qui ont une ligne d'historique : 84 tirs, dont 29 à 0 dégât (35 %), soit 87 PT sans effet ; 11 tours avec au moins un tir à 0, dont 8 entièrement à 0, dans 4 combats sur 443 (54981768, 55055291, 55055295, 55084891). Les 29 tirs à 0 visaient tous une cible sous bouclier. Exemples : 55055291 tours 6 à 8, « spark:1:0 » neuf fois, 27 PT, bouclier adverse 70 / 40 / 70 absolu plus 8 à 10 % relatif ; 55084891 tours 11 à 13, même scène contre 99 / 99 / 57. DÉDUIT : le gain en dégâts de la correction est faible, car dans ces tours les autres items étaient presque tous absorbés aussi (55055291 tour 6 : flash net environ 10, magnum environ 8). Le bénéfice attendu est de ne plus nourrir la boucle « marche passive, salve à 0, tour encore passif » (55055291 tours 6 à 9, 55084891 tours 11 à 13).

### Constat 2 — confirmé avec corrections, gravité mineure, effort S

Source : vérification « accesseurs-ops », verdict 7 ; constats d'audit : execution-repli-budget-9.

**Ce qui est établi.** Sans tir, le plan B cherche une case de progression. `progressDistances` (lignes 106-128) fait un parcours en largeur inverse depuis les cases de tir (ou depuis la case de la cible) et ne s'arrête qu'à 500 cases (`RESERVE_LIMITS.cells`, ligne 32) ou au budget. Or l'appelant (lignes 380-396) ne lit que deux choses : la distance de ma case (`distances.get(key(origin))`) et celle de chaque case de ma zone atteignable (`reachable.entries()`). Le parcours continue donc après avoir servi.

**Ampleur.** MESURÉ dans les journaux : 33 plans B des combats récents, coût relatif avant exécution médian 167 439 opérations, en deux groupes (150 à 172 k, et 33 à 50 k) ; le groupe haut est celui des plans B qui marchent sans tirer. DÉDUIT du décompte du parcours : environ 200 à 230 opérations natives et 110 de JavaScript par case développée, soit environ 160 k pour 500 cases ; le groupe haut est bien un parcours complet. MESURÉ par sonde (script non conservé) : 1 360 appels à `Field.cellFromXY`, 340 cases développées sur 341. DÉDUIT : la sortie anticipée reprend 15 % du parcours quand l'ennemi est à 10 cases, 55 % à 6 cases, presque tout quand la cible touche ma zone ; « jusqu'à 150 000 opérations » est le cas extrême.

### Constat 3 — audit, gravité mineure (prouve-par-lecture)

Source : constat d'audit coherence-docs-code-12, non repris par un vérificateur : relire le code avant d'agir.

**Ce qui est établi.** `docs/strategies.md` (ligne 13) dit que le plan conjoint et le plan B sont le « repli gelé », qui « ne reçoit plus d'évolution et ne sert que si le livre ne rend pas de plan ». Deux faits ne collent pas avec cette phrase :

- `passiveApproach` (`PassiveApproach.ts`, appel ligne 47) lance `stagnationEscape` (`TacticalStagnation.ts:68`) avant le livre (`src/Brain/BookTurn.ts:84`). Ce code dit « gelé » décide donc des tours sur le chemin principal ;
- depuis la déclaration du gel (présente dès la fusion `2b0258b` du 28 novembre 2026), cinq commits ont touché le comportement du repli : `a627a9e` (plafonds du plan B 3 → 30 % et de la route 4 → 10 %), `1290bf4` (puce de zone, dans `TacticalPlanner.ts` et `ReservePlan.ts`), `b4a0c6f` (règle des cibles, dans `TacticalPlanner.ts`, `ReservePlan.ts` lignes 171-174 et `TacticalTypes.ts`), `cb144b8` (deux niveaux de destination, +49 / −27 lignes dans `TacticalStagnation.ts`, lignes 59-64), `0555ff1` (le plan B lit la carte du début de tour, `startThreat` : `ReservePlan.ts` lignes 206-215, `TacticalTypes.ts` lignes 29-37). Tous sont étiquetés `fix` ou `perf` et motivés par un combat ; les deux derniers ajoutent pourtant une logique nouvelle.

**Ampleur.** MESURÉ (`git log`) : cinq commits, environ 100 lignes en 24 heures. MESURÉ dans les journaux : `stagnationEscape` décide 3,8 % des tours récents par l'approche passive (la fiche 307 compte 43 tours dans 11 combats, soit 3,4 %, sur son propre décompte). Aucun effet direct en combat : c'est le document qui est faux.

## Travail demandé

Trois commits, dans cet ordre. Tout le code modifié est dans `executeReservePlan` et `progressDistances` (`ReservePlan.ts`). Le repli est gelé (contrat, section 1) : n'ajoute aucune règle, aucun nouveau choix d'item, aucune nouvelle phase.

### Commit 1 — `fix(repli): le plan B tire sur les dégâts nets du bouclier de la cible`

1. Écris d'abord les deux tests du commit 1 (section suivante) dans `tests/reserve-plan.test.mjs`. Vois-les échouer.
2. Boucle des armes (lignes 298-355). Juste après `toCandidate` et le `continue` de la ligne 301, calcule une fois `const impact = netDamage(candidate, target)` : c'est le dégât d'un tir sur cette cible, boucliers retirés. Dans le calcul de `damage` (lignes 304-305), remplace `candidate.damage` par `impact`.
3. Dans `considerWeapon` (lignes 308-317) : pour une arme qui n'est pas un laser, n'appelle pas `consider` quand `impact <= 0`. Pour un laser, ne change rien d'autre : la ligne 313 ajoute déjà les touches sur les autres ennemis et la ligne 314 écarte un total nul ou négatif ; `damage` y est maintenant net.
4. Boucle des puces (lignes 356-369). Après la ligne 359 (`attackMayBeReachable`) et avant le calcul de `casts`, calcule `const impact = netDamage(candidate, target)` ; si `impact <= 0`, passe à la puce suivante. Ce test doit précéder le calcul de `casts` : il évite la division par zéro de `target.life / impact`. Remplace ensuite `candidate.damage` par `impact` dans `casts` (ligne 366) et dans `damage` (ligne 368).
5. Ne touche pas au reste : `consider` (coût de marche d'abord), `attackMayBeReachable`, `goals` (lignes 345-348), la phase de progression, les boosts, le soutien et le repli final gardent leur code. Un item absorbé cesse seulement d'être un tir candidat.
6. `docs/strategies.md`, section « Plan B (`ReservePlan.ts`) », point 2 (ligne 129 : « maximiser `min(PV cible, dégâts × tirs) − w × danger` ») : dis que les dégâts sont nets des boucliers de la cible et qu'un item entièrement absorbé n'est pas un tir candidat. Le document est à 250 lignes pour un budget de 250 : modifie la phrase en place, n'ajoute pas de ligne. La fiche 06 a pu réorganiser ce document : retrouve la phrase par son contenu.
7. Incrémente `// file version: N` de `ReservePlan.ts`, ajoute une ligne à `ChangeLog.md`. Ligne `Stratégie:` du commit : le plan B ne tire plus sur une cible dont le bouclier absorbe tout, et choisit entre deux items sur leurs dégâts nets ; aucun changement contre une cible sans bouclier.

### Commit 2 — `perf(repli): sortie anticipée du parcours de progression`

1. Écris d'abord le test du commit 2 (section suivante).
2. Donne à `progressDistances` (lignes 106-128) la liste des cases dont l'appelant lira la distance : ma case (`origin`) et les cases de `reachable.entries()`. Compte celles qui n'ont pas encore de distance.
3. Chaque fois qu'une de ces cases reçoit sa distance (graine comprise, lignes 109-115 ; voisine, ligne 124), décrémente le compteur. Quand il atteint zéro, rends `distances` tout de suite.
4. Garde les deux arrêts qui existent : 500 cases (`RESERVE_LIMITS.cells`) et budget (`head % 64`, ligne 117). Garde l'ordre du parcours.
5. Dans l'appelant (ligne 380), passe ces cases. Ne change rien d'autre aux lignes 380-396.
6. Si tu exportes `progressDistances` pour le test, garde l'ancien comportement quand la liste est absente (parcours complet) : le test compare les deux.
7. Incrémente `// file version: N`, ajoute une ligne à `ChangeLog.md`. Ligne `Stratégie:` du commit : mêmes distances lues, donc même case choisie ; moins d'opérations, ce qui laisse plus de budget à la suite du plan B quand il était coupé (contrat, section 4 : une baisse d'opérations n'est pas « sans changement de comportement »).

### Commit 3 — `docs(strategie): ce que « repli gelé » couvre vraiment`

1. `docs/strategies.md`, phrase sur le repli gelé en tête de « Chaîne de décision » (ligne 13) : dis que `PassiveApproach.ts` et la sortie de stagnation qu'il appelle (`stagnationEscape`, `TacticalStagnation.ts`) sont sur le chemin principal, avant le livre, à partir de 3 tours passifs. La fiche 307 attend cette note et la retirera quand l'approche passive sera jugée par le score.
2. Dans la même phrase, dis la règle du gel avec les mots du contrat : le repli ne reçoit que des corrections de bug et des baisses de coût à résultat identique.
3. N'écris pas que `TacticalStagnation.ts` peut évoluer. Le constat propose de réserver le mot « gelé » à `TacticalPlanner.ts`, `TacticalScore.ts`, `TacticalNextTurn.ts` et `ReservePlan.ts` ; le contrat (section 1) garde `TacticalStagnation.ts` dans la liste gelée. Écris le fait (ce fichier sert aussi le chemin principal), pas un changement de règle : voir la première ligne des « Risques ».
4. Modifie en place : aucune ligne ajoutée (budget de 250 lignes). Aucun fichier `.ts` ne change dans ce commit.

## Tests de régression attendus

- **Commit 1, test A — `tests/reserve-plan.test.mjs` (existe).** Reprends le montage du test « plan B casts an offensive chip without base cooldown as often as TP allow… » (ligne 349) : aide `world` avec une Étincelle (3 PT, sans recharge), ennemi à 7 cases, arme hors de portée sans approche. Pose `w.enemies[0].absoluteShield = 90`. Attendu : aucun lancer d'Étincelle, aucun tir, aucun PT dépensé en attaque. Échoue aujourd'hui : 3 étincelles. Note dans ta réponse ce que le plan B fait à la place (marche de progression, soutien, ou rien).
- **Commit 1, test B — même fichier.** Cible à bouclier absolu 70, Étincelle et Flash utilisables de ma case, avec des dégâts tels que l'Étincelle soit entièrement absorbée et le Flash non (cas d'origine, combat 55055291 tour 6, force 160 : étincelle nette 0, flash net environ 10). Attendu : le plan B lance le Flash, pas l'Étincelle. Échoue aujourd'hui (déduit par lecture de `consider`, non rejoué) : à coût de marche égal, l'Étincelle gagne sur ses dégâts bruts, lancers multipliés.
- **Commit 1, garde-fou.** Les tests existants du fichier passent sans retouche : leurs cibles n'ont pas de bouclier, `netDamage` y rend les dégâts bruts.
- **Commit 2 — `tests/reserve-progression-budget.test.mjs` (existe ; son aide `combat` compte les appels à `Field.cellFromXY` dans `stats.fieldCalls`).** Sur des mondes aléatoires (aide `tests/helpers/random-world.mjs`, sans modifier `spec`, ou mondes tirés dans le test) : les distances de ma case et de chaque case de ma zone sont les mêmes avec et sans sortie anticipée ; quand la cible est proche de ma zone, le nombre de cases développées (ou d'appels à `Field.cellFromXY`) est strictement plus petit. La seconde assertion échoue aujourd'hui : le parcours est complet dans les deux cas.
- **Commit 3.** Aucun test : document seul.

## Risques et points d'attention

- **À VÉRIFIER AVANT D'AGIR : la liste des fichiers gelés.** Le constat 3 demande de réserver « gelé » à quatre fichiers. Vu à la relecture : le contrat (section 1) en liste cinq, dont `TacticalStagnation.ts`, et la règle du contrat est « corrections de bug et baisses de coût à résultat identique », pas « bugs et plafonds ». Le commit 3 écrit donc seulement le fait observé. Sortir `TacticalStagnation.ts` du gel est une décision de l'éleveur, pas de cette fiche.
- **Commit 1, où écarter un item absorbé.** Le constat dit « ignorer le candidat si `impact <= 0` » sans dire où. Vu à la relecture : si le test est mis dans le `continue` de la ligne 301 (armes) ou de la ligne 358 (puces), l'item cesse aussi de poser `attackMayBeReachable` et de fournir `goals`, et la phase de progression prend alors une autre branche (« cached progress », ligne 377). Les étapes 3 et 4 n'écartent que le tir : la progression joue comme aujourd'hui quand aucun tir n'est possible. Si tu fais autrement, dis-le et dis pourquoi.
- **Commit 1, portée.** Le comportement du plan B ne change que contre une cible sous bouclier. Quand tout est absorbé, il ne tire plus et passe à sa phase de progrès ou de soutien : le test A le montre. Il marchera donc plus souvent sans tirer, ce qui est le cas coûteux du constat 2.
- **Commit 2, « résultat identique ».** Une distance de parcours en largeur est définitive dès qu'elle est posée : les distances lues ne changent pas. Si une case de ma zone est injoignable depuis les graines, le compteur n'atteint jamais zéro et le parcours reste complet, comme aujourd'hui. Seule différence possible (déduit par lecture) : le parcours plus court consomme moins du budget de recherche du plan B, donc la boucle des lignes 384-396, coupée par `searchBudget()`, peut aller plus loin qu'avant.
- **Sondes.** `refactoring/sondes/boucliers-degats/reserve_zero.py` est un point de départ non maintenu : chemins absolus à adapter. La sonde du constat 2 n'est pas conservée.
- **Combat de test non archivé.** Les preuves citent un combat de test noté dans la mémoire du dépôt (trois tirs de pistolet à 0 PV contre un Casque de 21, « Rex perd 0 PV »). Il n'est pas archivé et n'a pas été revérifié : ne t'appuie pas dessus.

## Fichiers concernés (prévision)

- `src/Classes/Plannification/ReservePlan.ts` (commits 1 et 2 : `executeReservePlan`, `progressDistances`)
- `tests/reserve-plan.test.mjs` (commit 1)
- `tests/reserve-progression-budget.test.mjs` (commit 2)
- `docs/strategies.md` (commit 1 : section « Plan B » ; commit 3 : phrase sur le repli gelé)
- `ChangeLog.md` (commits 1 et 2)

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `fix(repli): le plan B tire sur les dégâts nets du bouclier de la cible`
- `perf(repli): sortie anticipée du parcours de progression`
- `docs(strategie): ce que « repli gelé » couvre vraiment` (ajout de la relecture : le travail du constat 3 n'avait pas de commit)

## Hors périmètre

- Toute évolution du repli gelé : il ne reçoit que des corrections de bug.
- Changer la liste des fichiers gelés (en sortir `TacticalStagnation.ts`) : le contrat la fixe, la décision revient à l'éleveur (ajout de la relecture).

## Critères de fin

- Le second commit rend un résultat identique (une distance de parcours en largeur est définitive dès qu'elle est posée).
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.
- Aucun fichier d'un autre couloir n'est touché. `docs/strategies.md` et `ChangeLog.md` sont partagés avec toutes les fiches : la fiche 06 réorganise `docs/strategies.md`, voir le contrat, section 3, pour les conflits.
- La note de `docs/strategies.md` sur l'approche passive et la sortie de stagnation est en place : la fiche 307 l'attend.

## À trancher par l'éleveur

`TacticalStagnation.ts` reste-t-il gelé, comme le dit le contrat, ou sort-il du gel comme le propose le constat 3 (il est appelé par l'approche passive avant le livre) ?

**Recommandation de l'étude.** Il reste gelé ; la fiche 307 retire son appel du chemin principal.

**Décision de l'éleveur (30 novembre 2026).** Recommandation acceptée.

L'agent applique cette décision. Si elle contredit une étape de « Travail demandé », la décision l'emporte et il le dit dans sa réponse.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Code relu : ReservePlan.ts:304-305 (arme) et 365-368 (puce) lisent `candidate.damage` ; `netDamage` n'y sert qu'au bilan du laser (ligne 313). `consider` (lignes 285-295) départage d'abord par coût de déplacement, donc un tir à 0 dégât peut gagner.

Le plan B reste dans la chaîne principale : BookTurn.ts:98-100 l'appelle après la marche passive, et BookTurn.ts:103 quand le livre n'a pas de plan.

Journaux recomptés (refactoring/sondes/boucliers-degats/reserve_zero.py) : 53 tours où le plan B tire, dans 34 combats (l'auditeur écrit 44 + 23). Sur les 28 tours qui ont une ligne d'historique : 84 tirs, dont 29 à 0 dégât (35 %) ; 11 tours avec au moins un tir à 0, dont 8 entièrement à 0, dans 4 combats (54981768, 55055291, 55055295, 55084891).

Cas cité revérifié : 55055291 tours 6, 7, 8 : « spark:1:0 » neuf fois, 27 PT, bouclier adverse 70 / 40 / 70 absolu plus 8 à 10 % relatif. 55084891 tours 11 à 13 : même scène contre 99 / 99 / 57 (l'autre auditeur écrit 90 à 142, qui sont les valeurs des tours 15 à 17). Les 29 tirs à 0 visaient tous une cible sous bouclier.

Le combat de test « Rex perd 0 PV » de la mémoire du dépôt n'est pas archivé : non revérifié.

</details>

<details>
<summary>Constat 2</summary>

Lu : ReservePlan.ts:106-128 (arrêt à 500 cases ou au budget) et :380-396 (seuls distances.get(origin) et les cases de reachable sont lus). Recompté dans les journaux : 33 plans B des combats récents, coût relatif avant exécution médian 167 439, groupe à 150-172 k et groupe à 33-50 k. Décompte du parcours : environ 200 à 230 ops natives et 110 de JS par case développée, soit 160 k pour 500 cases : le groupe haut est bien un parcours complet. Sonde de l'auditeur relancée : 1 360 appels à cellFromXY, 340 cases sur 341 ; son second cas (bulbe sans item à portée) ne lance aucun parcours.

</details>

<details>
<summary>Constat 3</summary>

git log, en lecture, depuis la déclaration « repli gelé » (présente dès la fusion 2b0258b du 28-11) :
- a627a9e : plafonds du plan B 3 → 30 % et de la route 4 → 10 % ;
- 1290bf4 : puce de zone, dans TacticalPlanner et ReservePlan ;
- b4a0c6f : règle des cibles, dans TacticalPlanner, ReservePlan et TacticalTypes ;
- cb144b8 : deux niveaux de destination, +49 / −27 lignes dans TacticalStagnation ;
- 0555ff1 : le plan B lit la carte du début de tour (`startThreat`), +26 lignes.

Tous sont étiquetés fix ou perf et motivés par un combat. Les deux derniers ajoutent pourtant une logique nouvelle.

Par ailleurs `stagnationEscape` (TacticalStagnation.ts) est appelé par `passiveApproach` avant le livre : ce fichier « gelé » décide 3,8 % des tours récents.

</details>
