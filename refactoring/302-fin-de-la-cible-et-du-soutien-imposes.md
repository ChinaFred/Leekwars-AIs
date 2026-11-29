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
etat: a-faire
---
# 302 · Plus de cible ni de soutien imposés : le livre de chaque allié choisit

| | |
|---|---|
| Moteur | **Fable** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (301) | Non : même couloir que 301. |
| Dépend de | 301 |
| Débloque | 303 |
| Couloir | EQP — Équipe, bulbes et déroulé du tour (`src/Team/`, `src/Brain/BookTurn.ts`, `ChestTrap.ts`, `TurnSpeech.ts`) |
| Priorité | P1 — à faire d'abord |
| Taille | M (une journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

La cible désignée et le soutien d'allié sont des filtres durs posés hors du score (`focusInReach`, `BeamEnv.focus`, `allyAidOnly`). Les retirer : la concentration des tirs vient déjà du score (un ennemi entamé est plus près de la mise à mort).

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

### Constat 1 — confirmé, gravité majeure, effort M

Source : vérification « equipe-protocole », verdict 8 ; constats d'audit : equipe-communication-7.

**Ce qui est établi.** La cible désignée et le soutien d'allié sont des filtres durs hors du score : `focusInReach` (seuil « touchable ce tour », TeamOrders.ts:140-157) puis `BeamEnv.focus` (seule cible des tirs tant qu'elle vit) et `allyAidOnly` (seul soutien permis). Sans ordre reçu, la « règle locale » (ennemi le plus proche du chef) joue le même rôle.

**Ampleur.** En combat réel : 4 tours de bulbe « in reach: book targets it only » et 18 « free targeting » (2 combats, mon comptage) ; en solo contre un seul poireau l'effet se limite à interdire les invocations ennemies comme cible. Effet sur un poireau suiveur : non mesuré (aucun combat). Perte reproduite par script : 16,5 à 44 points de dégâts ou de score par tour concerné.

### Constat 2 — confirmé, gravité moyenne, effort L

Source : vérification « heuristiques », verdict 7 ; constats d'audit : equipe-communication-7, livre-preparation-16.

**Ce qui est établi.** La cible désignée, dès qu'elle est « touchable ce tour » (`focusInReach`, TeamOrders.ts:140-157), devient la seule cible des tirs du livre (BookPlanner.ts:113 et :315, BookBeam.ts:486 et :1134), et l'intention d'un plan refusé impose le seul soutien d'allié permis (`allyAidOnly`, BookBeam.ts:1338-1339). Famille 1 : deux filtres durs.

**Ampleur.** MESURÉ : 0 occurrence effective. 414 des 443 combats archivés sont des 1 contre 1 ; 4 lignes `in reach: book targets it only` (bulbes de 55084891, un seul ennemi : sans effet), 0 ligne `[Book] team focus`, 1 intention de plan. Enjeu réel seulement en combat d'équipe contre 2 ennemis ou plus : non mesurable aujourd'hui.

### Constat 3 — nouveau, trouvé pendant la vérification

Source : vérification « accesseurs-ops », constat nouveau 2.

**Ce qui est établi.** focusInReach appelle Fight.weaponCells et me.chipCells : 25 834 opérations natives par appel, à chaque tour d'un suiveur ou d'un bulbe, sur le chemin principal

**Emplacements.** src/Team/TeamOrders.ts:140, src/Team/TeamOrders.ts:145, src/Team/TeamOrders.ts:148, src/Team/TeamOrders.ts:169, src/Team/TeamPlans.ts:233, src/Team/TeamPlans.ts:411

**Effet.** Suiveur en approche (cas le plus fréquent de l'appel) : jusqu'à 129 k ops par tour, soit 4,3 % d'un budget de 3 000 000 et 13 % d'un budget de 1 000 000. Bulbe chétif : 25,8 k par tour où son caillou est prêt. Chef qui planifie un poireau allié : 25,8 k par arme de l'allié. Invisible aujourd'hui : aucun combat à plusieurs poireaux n'est archivé et le tour d'un bulbe n'a pas de ligne Operations.

## Travail demandé

**Pour le constat 1.** Supprimer le filtre : `followerPlanning` ne rend plus ni `focus` ni `allyAid`, la règle locale disparaît, le livre choisit librement sur l'état réel. La concentration des tirs vient déjà du score (un ennemi entamé par le chef est plus près de la mise à mort, prime `kill`, faisceau sur 2 à 3 tours). Ne pas ajouter de « prime de concentration » pesée : c'est un poids arbitraire de plus. Si un combat d'équipe réel montre des tirs dispersés, l'entrée conforme à la règle d'or est le dégât que les alliés qui jouent avant le prochain tour de l'ennemi peuvent encore lui infliger (ordre par `turnOrder`, estimation `allyTurnDamage` déjà dans AllySupport.ts), intégré au calcul de la mise à mort.

**Pour le constat 2.** Retirer `focus` et `allyAidOnly` du faisceau. L'ordre du chef devient une donnée du modèle : aux tours simulés, la cible désignée perd les dégâts annoncés par le plan du chef et des alliés (même mécanique que `bulbsRound`), ce qui avance sa mise à mort simulée ; le score concentre alors de lui-même. Hypothèse de modèle à documenter : « les alliés frappent la cible désignée ». Étape S possible tout de suite : supprimer `allyAidOnly` (les tours sont séquentiels, l'allié suivant lit les PV réels : pas de double soin).

**Pour le constat 3.** Remplacer les deux appels natifs par le test géométrique que la fonction contient déjà pour les entités sans chipCells (portée et forme de lancer sur les cases de la zone atteignable), complété par Field.lineOfSight (31 ops) sur les seules cases à portée : quelques milliers d'opérations au lieu de 25 834 par item. Le livre reste juge du tir. Test : même réponse que la version native sur mondes aléatoires avec obstacles, et aucun appel à weaponCells ni chipCells pendant un tour de suiveur.

## Tests de régression attendus

- **Constat 1.** v2 cas 3 converti : ordre de cible sur un ennemi protégé, second ennemi à portée : le suiveur doit frapper le second (aujourd'hui 0 dégât).
- **Constat 2.** Suiveur, cible désignée A à 10 PV, B à 300 PV : le plan ne met jamais deux tirs sur A (dégâts utiles > 10). Chef ayant prévu un boost, allié blessé : le soin reste candidat.

## Risques et points d'attention

- **Constat 1.** Perte possible de concentration des tirs à deux poireaux : non mesurable sans combat d'équipe. Le test book-focus (5 cas) et la partie « inspiration » de team-plans deviennent sans objet.
- **Constat 2.** Perte de la concentration de tir si le terme de remplacement manque ou est mal réglé ; aucune archive pour le valider : à traiter quand des combats d'équipe existent.

## Fichiers concernés (prévision)

- src/Team/TeamOrders.ts
- src/Team/BulbTurn.ts
- src/Brain/BookTurn.ts
- src/Classes/Plannification/BookPlanner.ts et BookBeam.ts (options `focus`, `allyAidOnly`)
- tests/book-focus*.test.mjs
- docs/strategies.md

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `fix(equipe): le soutien d'allié n'est plus imposé au livre` (étape sûre, tout de suite)
- `fix(equipe): la cible n'est plus imposée au livre d'un allié` (après un combat d'éleveur de référence)

## Hors périmètre

- Une « prime de concentration » pesée : poids arbitraire de plus, écarté.

## Critères de fin

- Les deux vérifications s'accordent sur le retrait des deux filtres ; elles diffèrent sur ce qui les remplace. Livrer d'abord le retrait de `allyAidOnly`. Pour `focus` : retirer, puis comparer un combat d'éleveur avant et après ; n'ajouter le terme de remplacement (dégâts que les alliés infligeront à la cible avant son prochain tour) que si les tirs se dispersent.
- Le constat sur `focusInReach` (25 834 opérations natives par appel) disparaît avec le filtre : le vérifier, ne pas l'optimiser à part.
- Touche `BookPlanner.ts` et `BookBeam.ts` : ne pas intégrer pendant une fiche FSC en cours.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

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
