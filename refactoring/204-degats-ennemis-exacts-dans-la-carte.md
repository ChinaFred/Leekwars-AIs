---
id: "204"
titre: "Carte de danger : vulnérabilité, poison des armes mixtes, puissance, force négative"
couloir: ENN
priorite: P2
moteur: opus
reflexion: high
taille: M
depend_de: [203]
parallele_avec_precedente: non
etat: a-faire
---
# 204 · Carte de danger : vulnérabilité, poison des armes mixtes, puissance, force négative

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (203) | Non : même couloir. |
| Dépend de | 203 |
| Débloque | 205 |
| Couloir | ENN — Modèle de l'ennemi et carte de danger (`src/Classes/Context/`, `src/Brain/TurnObservation.ts`) |
| Priorité | P2 — après les premières mesures |
| Taille | M (une journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

La carte de danger ignore quatre termes des dégâts ennemis du moteur. Le plus lourd : la vulnérabilité posée par le fusil à pompe adverse (combat 55085491 tour 3 : 386 PV subis pour un danger annoncé de 379,6), qui fait que le danger n'est plus un majorant.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

### Constat 1 — nouveau, trouvé pendant la vérification

Source : vérification « boucliers-degats », constat nouveau 1.

**Ce qui est établi.** Vulnérabilité absolue et relative (fusil à pompe et neutrino adverses) absente du modèle : le danger n'est plus un majorant

**Emplacements.** src/Classes/Context/ShotPlan.ts:10, src/Classes/Context/ShotPlan.ts:392, src/Classes/Context/ThreatMap.ts:611, src/Classes/Plannification/CombatBook.ts:220, src/Classes/Plannification/TacticalScore.ts:21

**Effet.** Faible en volume (1 % des dégâts), mais il casse la propriété sur laquelle repose le test de létalité : un plan jugé non létal avec 17 PV de marge a coûté 386 PV. Côté tirs, le défaut est latent : Kassbi n'a plus de fusil à pompe ni de neutrino.

### Constat 2 — confirmé, gravité mineure, effort S

Source : vérification « boucliers-degats », verdict 4 ; constats d'audit : carte-danger-13.

**Ce qui est établi.** La carte de danger ignore trois termes des dégâts ennemis du moteur : la puissance (× (1 + puissance/100)), le poison des items mixtes dégâts + poison (double_gun), et le plancher à 0 de la force (une force négative est appliquée telle quelle).

**Ampleur.** MESURÉ : 3 combats sur 212 pour le poison d'arme mixte (1,4 %), un effet de puissance en 443 combats, aucune force négative. Dans le cas rare d'un ennemi à forte magie avec double_gun, la carte ne voit qu'un quart de la menace de l'arme.

## Travail demandé

**Pour le constat 1.** Donner au candidat de tir ennemi sa vulnérabilité (valeur absolue par tir, cumulable) et la compter dans `planShots` : n tirs valent n × dégâts + v × coups par tir × n(n − 1)/2, et chaque coup de puce joué après vaut + v × n ; même principe en facteur pour la vulnérabilité relative. Côté tirs, ne plus ramener à 0 un bouclier négatif de la cible. Correction de modèle, conforme à la règle d'or. Effort M (ShotPlan.ts, ThreatMap.ts, deux lignes dans CombatBook.ts et TacticalScore.ts). Test : ennemi au fusil à pompe, 10 PT, force 0 : danger de ma case = 38 + 38 + 25 = 101 (aujourd'hui 76) ; avec une étincelle ensuite : + 50.

**Pour le constat 2.** Trois lignes, toutes des corrections de modèle :
- item mixte : ajouter au candidat poison × tours × (1 + magie/100), comme pour le Venin, en marquant cette part non réduite par mes boucliers ;
- `Math.max(0, force)` dans `meanDamage` ;
- lire `entity.power` (à ajouter à types/leekwars.d.ts) dans le facteur de dégâts.
À faire dans le même changement que la vulnérabilité (voir « nouveaux »), qui est de la même famille et pèse davantage.

## Tests de régression attendus

- **Constat 2.** Ennemi magie 200, force 0, double_gun, 12 PT : danger de ma case = 3 × (21,5 + 10,5 × 2 × 3) = 253,5 (aujourd'hui 64,5). Ennemi de force −50 : même danger qu'à force 0.

## Risques et points d'attention

- **Constat 2.** Le danger monte contre les ennemis à double_gun : plus de cases jugées létales contre eux. Le poison compté en total sur 2 tours est une convention déjà prise pour le Venin.

## Fichiers concernés (prévision)

- src/Classes/Context/ShotPlan.ts
- src/Classes/Context/ThreatMap.ts
- src/Classes/Plannification/CombatBook.ts
- types/leekwars.d.ts
- tests/
- docs/strategies.md

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `fix(danger): la vulnérabilité posée par l'ennemi entre dans la carte`
- `fix(danger): poison des armes mixtes, puissance et force négative`

## Hors périmètre

- Rien de particulier.

## Critères de fin

- Touche `CombatBook.ts` : ne pas intégrer pendant une fiche FSC en cours.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Moteur : EffectAbsoluteVulnerability pose la statistique de bouclier absolu à −valeur, EffectVulnerability la statistique de bouclier relatif à −valeur ; EffectDamage fait `d −= d × relatif/100 + absolu`, donc chaque coup suivant gagne +valeur (ou +valeur %).

Données officielles (weapon/get-all) : fusil à pompe = dégâts 33-43 + vulnérabilité absolue 25, 1 tour, cumulable ; neutrino = dégâts 25-30 + vulnérabilité 8 %, 2 tours, cumulable.

Code : aucun fichier de src/ ne lit ces deux types d'effet. `meanDamage` ne compte que DAMAGE, `planShots` additionne des dégâts fixes par tir, et côté tirs `itemNet` et `netDamage` ramènent un bouclier négatif à 0.

Combat 55085491, tour 3 (défaite) : le livre retient un plan à « danger 379,6 » pour 397 PV. L'ennemi tire au fusil à pompe 135, pose la vulnérabilité (action [301, 41, …, 27, 25, 1]), tire 155, la cumule (+25), puis lance une étincelle à 96, alors que son maximum sans vulnérabilité est 16 × 3,2 × 1,3 = 66,6. Total 386 PV subis, au-dessus du danger annoncé ; il reste 11 PV à Kassbi, qui meurt au tour suivant. 75 de ces points viennent de la vulnérabilité.

Archive (212 combats de Kassbi avec le livre, scripts danger_vs_taken.py et comptage direct) : vulnérabilité posée sur Kassbi dans 12 combats, 21 coups, 511 PV en plus (1,08 % des dégâts directs). Sur les 16 tours planifiés concernés, les dégâts subis dépassent le danger dans 8 cas (50 %), contre 75 sur 691 (10,9 %) sans vulnérabilité ; ratio subi / danger 0,99 contre 0,37. Un ennemi porte un fusil à pompe dans 65 des 249 combats du livre.

</details>

<details>
<summary>Constat 2</summary>

Moteur : `(1 + Math.max(0, force)/100) × … × (1 + power/100)` (EffectDamage.java) ; `entity.power` existe dans l'API (objects.js : getPower, 15 opérations).

Code : ShotPlan.ts:10-35 (`meanDamage` : effets DAMAGE seuls, force non bornée), ShotPlan.ts:201-210 (`purePoisonOf` rend 0 pour un item mixte), ThreatMap.ts:611-664, EnemyMemory.ts `enemyInputs` (`strength: enemy.strength ?? 0`).

Données officielles : double_gun = dégâts 18-25 + poison 9-12 sur 2 tours, cumulable.

Recompté dans l'archive :
- puissance : un seul effet de puissance (type 52) dans 443 combats ; la puissance de base n'apparaît pas dans les rapports de combat ;
- double_gun : porté par un ennemi dans 18 combats sur 443 ; son poison a touché Kassbi dans 3 des 212 combats du livre, dont deux contre le même ennemi à 200 de magie (55055296, 55084855, victoire à 10 PV), où le poison fait environ 75 % de la menace de l'arme ;
- force négative : impossible aujourd'hui, mon équipe n'a aucune entrave.

Le poison représente 3,8 % des PV perdus par Kassbi sous le livre (1 877 sur 49 346), dont la plus grande part vient du Venin, déjà modélisé.

</details>
