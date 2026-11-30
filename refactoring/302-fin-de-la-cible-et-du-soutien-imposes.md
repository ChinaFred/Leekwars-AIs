---
id: "302"
titre: "Plus de cible ni de soutien imposés : le livre de chaque allié choisit"
couloir: EQP
priorite: P1
moteur: fable
reflexion: high
taille: M
depend_de: [301]
parallele_avec_precedente: non
autres_couloirs: []
decision_eleveur: oui
etat: en-cours
---
# 302 · Plus de cible ni de soutien imposés : le livre de chaque allié choisit

| | |
|---|---|
| Moteur | **Fable** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (301) | Non : même couloir, une fiche à la fois. |
| Dépend de | 301 |
| Débloque | 305 |
| Couloir | EQP — Équipe, bulbes et déroulé du tour (`src/Team/`, `src/Brain/BookTurn.ts`, `ChestTrap.ts`, `TurnSpeech.ts`) |
| Priorité | P1 — à faire d'abord |
| Taille | M (une journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

La cible désignée et le soutien d'allié sont des filtres durs posés hors du score (`focusInReach`, `BeamEnv.focus`, `allyAidOnly`). Les retirer : la concentration des tirs vient déjà du score (un ennemi entamé est plus près de la mise à mort).

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

Chemins abrégés : `TeamOrders.ts`, `TeamPlans.ts` et `BulbTurn.ts` sont sous `src/Team/` ; `BookTurn.ts` sous `src/Brain/` ; `BookPlanner.ts` et `BookBeam.ts` sous `src/Classes/Plannification/`. Les combats cités sont dans `LWGarden/Data/fights/<id>/`.

Chemin des deux filtres dans le code. `followerPlanning` (`TeamPlans.ts:403-413`) rend `focus` et `allyAid`. `playBookTurn` (`BookTurn.ts:88`) et `playBulbTurn` (`BulbTurn.ts:42`) les passent à `planWithBook`. Le livre en fait `BookOptions.focus` et `BookOptions.allyAid`, puis `BeamEnv.focus` et `BeamEnv.allyAidOnly` (`BookPlanner.ts:315`).

### Constat 1 — confirmé, gravité majeure, effort M

Source : vérification « equipe-protocole », verdict 8 ; constats d'audit : equipe-communication-7.

**Ce qui est établi.** La cible désignée et le soutien d'allié sont deux filtres durs posés hors du score. `focusInReach` (`TeamOrders.ts:140-157`) répond à un seuil : « une case de tir native sur la cible est dans ma zone ce tour ». S'il répond oui, la cible devient `BeamEnv.focus` : seule cible des tirs principaux, du candidat sans tir et du progrès tant qu'elle vit (`BookPlanner.ts:111-114` et `:315`, `BookBeam.ts:468-486`, `:1134`, `:1388`, `:1408`). Sans ordre reçu, la « règle locale » (ennemi le plus proche du chef, `designatedFocus`, `TeamOrders.ts:123-129`) joue le même rôle. `allyAidOnly` (`BookBeam.ts:1338-1339`) ne laisse au livre qu'un seul soutien d'allié. Le chef applique aussi le filtre de cible aux plans qu'il calcule pour un allié (`TeamPlans.ts:231-233`). C'est une règle à seuil posée à côté du score, contraire à la règle d'or.

**Ampleur.** Mesuré dans l'archive : 4 tours de bulbe « in reach: book targets it only » (55084891) et 18 « free targeting » (55084891 et 55084979). Contre un seul poireau ennemi, l'effet se limite à interdire les invocations ennemies comme cible. Poireau suiveur : non mesuré (aucun combat archivé). Reproduit par script : 16,5 à 44 points de dégâts ou de score perdus par tour concerné. Exemple (`refactoring/sondes/equipe-protocole/v2-plan-perime.mjs`, cas 3) : ordre « cible A », A sous bouclier absolu de 30, B à portée ; le suiveur écrit `in reach: book targets it only`, puis `[Book] chosen … dmg 0.0 … s 0.8` : 0 action utile, 10 PT restants ; le livre libre, sur le même état, fait 44 dégâts sur B.

### Constat 2 — confirmé, gravité moyenne, effort L

Source : vérification « heuristiques », verdict 7 ; constats d'audit : equipe-communication-7, livre-preparation-16.

**Ce qui est établi.** Une seconde vérification arrive au même défaut. La cible désignée, dès qu'elle est « touchable ce tour » (`focusInReach`, `TeamOrders.ts:140-157`), devient la seule cible des tirs du livre (`BookPlanner.ts:113` et `:315`, `BookBeam.ts:486` et `:1134`). L'intention d'un plan du chef refusé impose le seul soutien d'allié permis (`allyAidOnly`, `BookBeam.ts:1338-1339`). Un test existant fixe ce second filtre : `tests/team-plans.test.mjs`, lignes 174 à 189 (« inspiration: the intended ally support is the only one the book may choose » : pas de soin quand le chef a prévu un boost). Les tours des alliés se suivent : l'allié suivant lit les PV réels, il n'y a donc pas de double soin à éviter.

**Ampleur.** Mesuré : 0 occurrence effective. 414 des 443 combats archivés sont des 1 contre 1 ; 4 lignes `in reach: book targets it only` (bulbes de 55084891, un seul ennemi : sans effet) ; 0 ligne `[Book] team focus` ; 1 intention de plan. Reproduit par script (non conservé) : cible imposée A à 10 PV, B à 300 PV : deux tirs sur A, 10 dégâts utiles, étape notée 15,0 contre 43,5 pour le livre libre ; cible imposée B alors que A est tuable : 43,5 contre 60,0. Enjeu réel seulement en combat d'équipe contre 2 ennemis ou plus : non mesurable aujourd'hui.

### Constat 3 — nouveau, trouvé pendant la vérification

Source : vérification « accesseurs-ops », constat nouveau 2.

**Ce qui est établi.** `focusInReach` appelle `Fight.weaponCells` (`TeamOrders.ts:145`) et `me.chipCells` (`TeamOrders.ts:148`) : 25 834 opérations natives par appel (coût officiel de `getCellsToUseWeapon` et de `getCellsToUseChip`). Il appelle une fois par arme payable, puis une fois par puce de dégâts prête, jusqu'à la première case atteignable ; cible hors de portée, tous les appels sont faits. Il est appelé à chaque tour d'un suiveur ou d'un bulbe (`TeamOrders.ts:169`, `TeamPlans.ts:411`) et par le chef pour chaque allié planifié (`TeamPlans.ts:233`). Le repli gelé appelle les mêmes fonctions natives (`src/Classes/Plannification/ReservePlan.ts:326`, `src/Classes/Plannification/TacticalPlanner.ts:495` et `:520`) : il n'entre pas dans ce constat.

**Ampleur.** Déduit d'un modèle de coût (sonde `refactoring/sondes/accesseurs-ops/probe_focus.mjs`, état initial réel du combat 55085491, équipement de Kassbi, cible à 17 cases) : `focusInReach` rend faux pour 133 466 opérations, dont 129 170 pour 2 `getCellsToUseWeapon` et 3 `getCellsToUseChip`. Suiveur en approche (cas le plus fréquent de l'appel) : jusqu'à 129 k opérations par tour, soit 4,3 % d'un budget de 3 000 000 et 13 % d'un budget de 1 000 000. Bulbe chétif : 25,8 k par tour où son caillou est prêt. Chef qui planifie un allié : 25,8 k par arme de l'allié. Invisible aujourd'hui : aucun combat à plusieurs poireaux n'est archivé et le tour d'un bulbe n'a pas de ligne `Operations:`.

## Travail demandé

Préalable : la fiche 301 est intégrée. Un poireau suiveur ne lit plus de plan du chef ; seuls les bulbes en reçoivent encore. Si ce n'est pas le cas, arrête-toi et dis-le.

Voie retenue : retirer les deux filtres là où ils sont posés, chez les appelants. Les options `focus` et `allyAid` du livre ne sont plus alimentées ; leur code reste en place, mort, jusqu'à la fiche 305. Le retour arrière reste ainsi un interrupteur de quelques lignes tant que le combat d'éleveur n'a pas validé le changement.

Pour chaque commit : écris le test, vois-le échouer, corrige, incrémente `// file version: N` dans chaque `.ts` modifié, mets les documents à jour dans le même commit, ajoute une ligne à `ChangeLog.md`. `docs/strategies.md` est à 250 lignes pour un budget de 250 : modifie les phrases en place.

### Commit 1 — `fix(equipe): le soutien d'allié n'est plus imposé au livre`

Étape sûre, à livrer tout de suite.

1. Écris le test du commit 1 (section suivante) et vois-le échouer.
2. Dans `followerPlanning` (`TeamPlans.ts:403-413`), ne rends plus `allyAid`. Dans `playBookTurn` (`BookTurn.ts:88`) et `playBulbTurn` (`BulbTurn.ts:42`), ne passe plus `allyAid` à `planWithBook`.
3. Ne mets rien à la place : le livre choisit son soutien d'allié par le score, sur les PV réels.
4. Ne touche pas à `BookOptions.allyAid` ni à `BeamEnv.allyAidOnly`, et ne modifie pas le test des lignes 174 à 189 de `tests/team-plans.test.mjs` : il teste l'option elle-même, qui disparaît avec la fiche 305.
5. Adapte la ligne de journal de `followLeaderPlan` (`TeamPlans.ts:393-394`, « own plan inspired by it (target #…, ally heal #…) ») : le soutien annoncé n'est plus suivi.
6. Documents : `docs/strategies.md`, paragraphe « Équipe, chef et bulbes » (ligne 32, la phrase « sinon il s'en inspire… ») ; `docs/observation-et-faisceau.md`, paragraphe « Plan du chef reçu » (ligne 323).

### Commit 2 — `fix(equipe): la cible n'est plus imposée au livre d'un allié`

Ce commit vient après un combat d'éleveur de référence (Kassbi + Poireautecteur, version d'avant ce commit ; fiche 01). Tu ne lances aucun combat. Si ce combat n'existe pas dans `LWGarden/Data/fights/`, arrête-toi après le commit 1 et dis-le.

1. Écris les tests A, B et C et vois-les échouer.
2. Dans `followerPlanning` (`TeamPlans.ts:403-413`), ne rends plus `focus` : retire l'appel à `followerFocus` (ligne 409) et le calcul `focusInReach` sur l'intention d'un plan (lignes 410 et 411).
3. Dans `planForAllies` (`TeamPlans.ts:231-233`), ne passe plus `focus` au livre de l'allié.
4. Dans `playBookTurn` (`BookTurn.ts:88`) et `playBulbTurn` (`BulbTurn.ts:42`), ne passe plus `focus` à `planWithBook`. Adapte la ligne `[Team] bulb #…` (`BulbTurn.ts:35-36`), qui affiche la cible.
5. Vérifie qu'il ne reste aucun appelant de `focusInReach`, `followerFocus`, `receiveOrders` et `designatedFocus`. Le coût du constat 3 disparaît alors de lui-même. N'optimise pas `focusInReach`.
6. Ne supprime dans cette fiche ni `TeamOrders.ts`, ni `BookOptions.focus`, ni `BeamEnv.focus`, ni `tests/book-focus.test.mjs` (5 tests de l'option elle-même) : c'est la fiche 305. Le chef publie encore son ordre (`publishOrders`, `BookTurn.ts:107-112`) ; plus personne ne le lit. Laisse-le : il coûte 40 opérations par tour et part avec la fiche 305.
7. Mets à jour les commentaires devenus faux : en-tête de `playBookTurn` (`BookTurn.ts:42-47`), en-tête de `BulbTurn.ts` (lignes 16 à 25), en-tête de `src/Main/Kassbi_Subordinate.ts` (lignes 9 à 14), en-tête de `TeamOrders.ts` (lignes 9 à 19 : dire que l'ordre n'est plus lu).
8. Documents : `docs/strategies.md`, ligne 32 ; `docs/observation-et-faisceau.md`, entrée « Cible désignée » (lignes 105 à 114), paragraphes « Plan du chef reçu » (ligne 323) et « Tour d'un bulbe » (ligne 328) ; `README.md` de la racine du dépôt, ligne 30 (« vise la cible désignée par le chef »).
9. Dans ta réponse, donne à l'éleveur ce qu'il doit comparer entre le combat de référence et un combat joué après : dégâts par cible et par tour pour chaque poireau, nombre de tours à 0 dégât utile, et si les tirs des deux poireaux se dispersent sur plusieurs ennemis.

## Tests de régression attendus

- **Commit 1** — `tests/team-plans.test.mjs` (existe ; aides `teamWorld`, `playAs`, `playBulb`). Un bulbe avec une puce de soin prête ; le chef, poireau allié, est blessé ; le bulbe reçoit un plan du chef qui ne se lie pas (par exemple un ennemi listé à une autre case : « enemies moved ») et dont le soutien prévu est un boost. Attendu : le livre du bulbe peut soigner le chef, et le fait quand le soin est le mieux noté. Échoue aujourd'hui : seul le boost prévu est permis (lecture du code ; le test de la ligne 188 fixe ce refus au niveau du livre).
- **Commit 2, test A** — `tests/team-orders.test.mjs` (existe ; aides `addEnemy`, `withChannel`, `leaderAlly`). Suiveur (`subordinate.turn`) avec un ordre du chef sur A ; A à 10 PV, B à 300 PV, les deux à portée. Attendu : le plan ne met jamais deux tirs sur A ; dégâts utiles du tour supérieurs à 10. Échoue aujourd'hui : deux tirs sur A, 10 dégâts utiles (script non conservé : étape notée 15,0 contre 43,5 pour le livre libre).
- **Commit 2, test B** — même fichier. Monde de `refactoring/sondes/equipe-protocole/v2-plan-perime.mjs`, cas 3 : ordre de cible sur A, A sous un bouclier absolu supérieur aux dégâts d'un tir, B à portée. Attendu : le suiveur inflige des dégâts à B (44 dans la sonde). Échoue aujourd'hui : 0 dégât, 10 PT restants.
- **Commit 2, test C** — même fichier. Compte les appels à `Fight.weaponCells` et à `me.chipCells` pendant un tour de suiveur, puis pendant le même tour joué sans chef (livre libre). Attendu : le même nombre d'appels dans les deux cas. Échoue aujourd'hui : `focusInReach` en ajoute au moins un. Compare les deux tours plutôt que d'attendre zéro : le repli gelé et le boost de force appellent aussi ces fonctions.
- **Tests existants dont l'attendu change au commit 2.** Réécris-les en gardant leur intention et nomme-les dans ta réponse. `tests/team-orders.test.mjs` : « follower: the book targets only the enemy designated by the leader when it can hit it » (ligne 98) ; « follower: stale orders… the local rule designates the enemy nearest to the leader » (ligne 113) ; « bulb: attacks the target published by its summoner on the board… » (ligne 123) ; la fin de « channel: through Network only… the follower acts on it » (ligne 70). `tests/team-plans.test.mjs` : « bulb: a plan made stale by an enemy move inspires its own plan (same target) » (ligne 148, si la ligne de journal change). `tests/team-messages.test.mjs` : ligne 36 (l'assertion `reads >= 3` : il ne reste que deux lectures, profils et journal) ; ligne 70 (le bulbe ne lit plus l'ordre sur le tableau).
- **Tests à ne pas toucher.** `tests/book-focus.test.mjs` (5 tests) et `tests/team-plans.test.mjs`, lignes 174 à 189 : ils testent les options du livre, mortes mais présentes jusqu'à la fiche 305. Ils doivent rester verts.

## Risques et points d'attention

- **Concentration des tirs.** Elle peut baisser à deux poireaux. Ce n'est pas mesurable sans combat d'équipe : d'où le combat de référence avant le commit 2, et la comparaison après.
- **Commit 2 en attente.** S'il attend le combat de référence, la fiche reste ouverte après le commit 1. Dis-le dans ta réponse : la fiche 303 peut commencer sans lui (elle range seulement l'ordre des appels dans `playBulbTurn`).
- **Journal.** Les lignes `[Team] follow leader …` et `[Book] team focus` disparaissent des combats. Aucun outil du dépôt ne les lit (recherche faite dans `LWGarden/src/`).
- **Fichiers du livre.** Avec le retrait par les appelants, `BookPlanner.ts` et `BookBeam.ts` ne sont pas modifiés ici. La fiche 305 retire le code des options. Voir « Critères de fin ».
- **Documents.** La ligne 32 de `docs/strategies.md` est une seule ligne très longue, modifiée par plusieurs fiches : conflit probable au rebase. Règle du contrat : garder les deux apports.
- **Sondes.** Les scripts de `refactoring/sondes/` sont des points de départ non maintenus (chemins absolus à adapter, `dist/` compilé). `equipe-protocole/v2-plan-perime.mjs` rejoue le cas 3. `accesseurs-ops/probe_focus.mjs` attend une copie instrumentée de `dist/` (`inst/dist`, à produire avec `instrument.mjs` du même dossier). Les sondes de l'audit (`probe4`, `probe7b`) ne sont pas conservées.

## Fichiers concernés (prévision)

- `src/Team/TeamPlans.ts` (commits 1 et 2 : `followerPlanning`, `planForAllies`, ligne de journal de `followLeaderPlan`)
- `src/Brain/BookTurn.ts` (commits 1 et 2 : options passées à `planWithBook`, commentaire d'en-tête)
- `src/Team/BulbTurn.ts` (commits 1 et 2 : options passées à `planWithBook`, ligne `[Team] bulb`, commentaire)
- `src/Team/TeamOrders.ts` (commit 2 : commentaire d'en-tête seulement)
- `src/Main/Kassbi_Subordinate.ts` (commit 2 : commentaire)
- `tests/team-plans.test.mjs` (commits 1 et 2)
- `tests/team-orders.test.mjs` (commit 2)
- `tests/team-messages.test.mjs` (commit 2)
- `docs/strategies.md`, `docs/observation-et-faisceau.md`, `README.md` de la racine du dépôt (ligne 30), `ChangeLog.md`
- Non modifiés ici : `src/Classes/Plannification/BookPlanner.ts`, `src/Classes/Plannification/BookBeam.ts`, `tests/book-focus.test.mjs` (fiche 305).

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `fix(equipe): le soutien d'allié n'est plus imposé au livre` (étape sûre, tout de suite)
- `fix(equipe): la cible n'est plus imposée au livre d'un allié` (après un combat d'éleveur de référence)

## Hors périmètre

- Une « prime de concentration » pesée : poids arbitraire de plus, écarté.
- Le terme de remplacement proposé par l'étude : aux tours simulés, retirer à un ennemi les dégâts que les alliés qui jouent avant son prochain tour peuvent encore lui infliger (ordre par `turnOrder`, estimation `allyTurnDamage` de `src/Classes/Plannification/AllySupport.ts`, intégrée au calcul de la mise à mort ; hypothèse de modèle à documenter : « les alliés frappent cette cible »). Il est conforme à la règle d'or, mais il ne se fait que si la comparaison des combats d'éleveur montre des tirs dispersés. C'est alors un travail à part, à proposer à l'éleveur.
- Optimiser `focusInReach` (test géométrique et `Field.lineOfSight` à la place des appels natifs) : la fonction n'a plus d'appelant après le commit 2.
- Supprimer le code des options `focus` et `allyAid` dans `BookPlanner.ts` et `BookBeam.ts`, `TeamOrders.ts` et `tests/book-focus.test.mjs` : fiche 305, après validation en combat.

## Critères de fin

- Les deux vérifications s'accordent sur le retrait des deux filtres ; elles diffèrent sur ce qui les remplace. Livrer d'abord le retrait de `allyAidOnly`. Pour `focus` : retirer, puis comparer un combat d'éleveur avant et après ; n'ajouter le terme de remplacement (dégâts que les alliés infligeront à la cible avant son prochain tour) que si les tirs se dispersent.
- Le constat sur `focusInReach` (25 834 opérations natives par appel) disparaît avec le filtre : le vérifier, ne pas l'optimiser à part.
- Touche `BookPlanner.ts` et `BookBeam.ts` : ne pas intégrer pendant une fiche FSC en cours.
- Note de relecture sur la ligne précédente : avec le retrait par les appelants décrit dans « Travail demandé », aucun fichier du couloir FSC n'est modifié. La contrainte ne vaut que si tu dois quand même toucher `BookPlanner.ts` ou `BookBeam.ts` ; dis-le alors dans ta réponse.
- Le commit 2 n'est fait que si le combat d'éleveur de référence existe ; sinon la fiche s'arrête après le commit 1 et le dit.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.

## À trancher par l'éleveur

Jouer le combat d'éleveur de référence avant le commit 2, puis dire après coup si les tirs des deux poireaux se dispersent : c'est ce qui déclencherait le terme de remplacement.

Sans réponse, l'agent applique la lecture écrite dans « Travail demandé », le dit dans sa réponse, et ne fait rien d'irréversible sur ce point.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`). Scripts conservés : `v2-plan-perime.mjs` (« v2 ») sous `refactoring/sondes/equipe-protocole/`, `probe_focus.mjs` sous `refactoring/sondes/accesseurs-ops/`. Les sondes `probe4` et `probe7b` ne sont pas conservées. Le test cité aux lignes 172-186 de `tests/team-plans.test.mjs` est aux lignes 174 à 189.

<details>
<summary>Constat 1</summary>

Lecture : BookPlanner.ts:111-114 et 315, BookBeam.ts:468-486, 1134, 1338 ; commit b0d7f62 (« tirs principaux, candidat sans tir et progrès ne visent que la cible désignée »). Test existant tests/team-plans.test.mjs:172-186 : un boost prévu par le chef interdit de soigner un allié blessé. Sondes relancées : probe4 (43,5 retenu contre 60,0), probe7b (15,0 contre 43,5). Ma reproduction (v2, cas 3) : ordre « cible A », A sous bouclier absolu 30, B à portée : `in reach: book targets it only`, `[Book] chosen … dmg 0.0 … s 0.8`, 0 action utile, 10 PT restants ; livre libre sur le même état : 44 dégâts sur B. C'est exactement une règle à seuil posée à côté du score, contraire à la règle d'or (mémoire du dépôt, note feedback_optimisation_pas_heuristique).

</details>

<details>
<summary>Constat 2</summary>

Code relu aux emplacements cités. Sondes de l'auditeur relancées telles quelles : cible imposée A à 10 PV, B à 300 PV : deux tirs sur A, 10 dégâts utiles, étape notée 15,0, contre 43,5 pour le livre libre ; cible imposée B alors que A est tuable : 43,5 contre 60,0. Le test tests/team-plans.test.mjs:172-186 fixe bien « pas de soin quand le chef a prévu un boost ».

</details>

<details>
<summary>Constat 3</summary>

Coût officiel (api/function/get-all) : getCellsToUseWeapon 25 834, getCellsToUseChip 25 834 ; le commentaire de PolyglotAPIBridge.java dit que le pont facture exactement ce coût déclaré à chaque appel. Lu : focusInReach appelle une fois par arme payable puis une fois par puce de dégâts prête, jusqu'à la première case atteignable ; cible hors de portée, tous les appels sont faits. Sonde probe_focus.mjs (état initial réel du combat 55085491, équipement de Kassbi, cible à 17 cases) : focusInReach = false, 133 466 opérations modélisées dont 129 170 pour 2 getCellsToUseWeapon et 3 getCellsToUseChip. Les mêmes fonctions natives sont appelées par le repli gelé (ReservePlan.ts:326, TacticalPlanner.ts:495 et 520), qui n'entre pas dans ce constat.

</details>
