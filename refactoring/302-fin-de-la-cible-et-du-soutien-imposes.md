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

### Constat 2 — nouveau, trouvé pendant la vérification

Source : vérification « accesseurs-ops », constat nouveau 2.

**Ce qui est établi.** focusInReach appelle Fight.weaponCells et me.chipCells : 25 834 opérations natives par appel, à chaque tour d'un suiveur ou d'un bulbe, sur le chemin principal

**Emplacements.** src/Team/TeamOrders.ts:140, src/Team/TeamOrders.ts:145, src/Team/TeamOrders.ts:148, src/Team/TeamOrders.ts:169, src/Team/TeamPlans.ts:233, src/Team/TeamPlans.ts:411

**Effet.** Suiveur en approche (cas le plus fréquent de l'appel) : jusqu'à 129 k ops par tour, soit 4,3 % d'un budget de 3 000 000 et 13 % d'un budget de 1 000 000. Bulbe chétif : 25,8 k par tour où son caillou est prêt. Chef qui planifie un poireau allié : 25,8 k par arme de l'allié. Invisible aujourd'hui : aucun combat à plusieurs poireaux n'est archivé et le tour d'un bulbe n'a pas de ligne Operations.

## Travail demandé

**Pour le constat 1.** Supprimer le filtre : `followerPlanning` ne rend plus ni `focus` ni `allyAid`, la règle locale disparaît, le livre choisit librement sur l'état réel. La concentration des tirs vient déjà du score (un ennemi entamé par le chef est plus près de la mise à mort, prime `kill`, faisceau sur 2 à 3 tours). Ne pas ajouter de « prime de concentration » pesée : c'est un poids arbitraire de plus. Si un combat d'équipe réel montre des tirs dispersés, l'entrée conforme à la règle d'or est le dégât que les alliés qui jouent avant le prochain tour de l'ennemi peuvent encore lui infliger (ordre par `turnOrder`, estimation `allyTurnDamage` déjà dans AllySupport.ts), intégré au calcul de la mise à mort.

**Pour le constat 2.** Remplacer les deux appels natifs par le test géométrique que la fonction contient déjà pour les entités sans chipCells (portée et forme de lancer sur les cases de la zone atteignable), complété par Field.lineOfSight (31 ops) sur les seules cases à portée : quelques milliers d'opérations au lieu de 25 834 par item. Le livre reste juge du tir. Test : même réponse que la version native sur mondes aléatoires avec obstacles, et aucun appel à weaponCells ni chipCells pendant un tour de suiveur.

## Tests de régression attendus

- **Constat 1.** v2 cas 3 converti : ordre de cible sur un ennemi protégé, second ennemi à portée : le suiveur doit frapper le second (aujourd'hui 0 dégât).

## Risques et points d'attention

- **Constat 1.** Perte possible de concentration des tirs à deux poireaux : non mesurable sans combat d'équipe. Le test book-focus (5 cas) et la partie « inspiration » de team-plans deviennent sans objet.

## Fichiers concernés (prévision)

- src/Team/TeamOrders.ts
- src/Team/BulbTurn.ts
- src/Brain/BookTurn.ts
- src/Classes/Plannification/BookPlanner.ts et BookBeam.ts (options `focus`, `allyAidOnly`)
- tests/book-focus*.test.mjs
- docs/strategies.md

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `fix(equipe): la cible et le soutien ne sont plus imposés au livre d'un allié`

## Hors périmètre

- Une « prime de concentration » pesée : poids arbitraire de plus, écarté.

## Critères de fin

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

Coût officiel (api/function/get-all) : getCellsToUseWeapon 25 834, getCellsToUseChip 25 834 ; le commentaire de PolyglotAPIBridge.java dit que le pont facture exactement ce coût déclaré à chaque appel. Lu : focusInReach appelle une fois par arme payable puis une fois par puce de dégâts prête, jusqu'à la première case atteignable ; cible hors de portée, tous les appels sont faits. Sonde probe_focus.mjs (état initial réel du combat 55085491, équipement de Kassbi, cible à 17 cases) : focusInReach = false, 133 466 opérations modélisées dont 129 170 pour 2 getCellsToUseWeapon et 3 getCellsToUseChip. Les mêmes fonctions natives sont appelées par le repli gelé (ReservePlan.ts:326, TacticalPlanner.ts:495 et 520), qui n'entre pas dans ce constat.

</details>
