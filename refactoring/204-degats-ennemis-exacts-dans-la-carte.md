---
id: "204"
titre: "Carte de danger : vulnérabilité, poison des armes mixtes, puissance, force négative"
couloir: ENN
priorite: P2
moteur: opus
reflexion: high
taille: M
depend_de: [02, 06]
parallele_avec_precedente: non
autres_couloirs: [FSC, REP]
decision_eleveur: prise
etat: a-faire
---
# 204 · Carte de danger : vulnérabilité, poison des armes mixtes, puissance, force négative

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (203) | Non : même couloir, une fiche à la fois. |
| Dépend de | 02, 06 |
| Débloque | aucune |
| Couloir | ENN — Modèle de l'ennemi et carte de danger (`src/Classes/Context/`, `src/Brain/TurnObservation.ts`) |
| Priorité | P2 — après les premières mesures |
| Taille | M (une journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

La carte de danger ignore quatre termes des dégâts ennemis du moteur. Le plus lourd : la vulnérabilité posée par le fusil à pompe adverse (combat 55085491 tour 3 : 386 PV subis pour un danger annoncé de 379,6), qui fait que le danger n'est plus un majorant.


## Ajout du 30 novembre 2026 : le poison est mal placé dans le temps

L'analyse des 19 combats de J1 ajoute un écart à cette fiche, de la même famille que le poison des armes mixtes.

- **Mesuré** (55102850 contre Mandarinne2, magie 200, Venin, tour 6) : danger maximal 209,1 avec J1, 77,4 avec `7ed890c`. J1
  compte 2 tirs de double_gun (51,6) plus le Venin entier (17,5 × 3 tours × 3 = 157,5) ; `7ed890c` comptait 3 tirs de double_gun
  et oubliait le Venin (recharge). Subi réellement au tour ennemi suivant : 154 (48 directs, 47 du 1er tick de Venin, 59 du poison des
  balles de double_gun).
- **Cause** : `purePoisonOf` (`ShotPlan.ts`) somme le poison sur tous ses tours et vaut 0 pour une arme qui a aussi des dégâts
  directs ; ce total sert à la limite létale du tour et au terme defense.
- **Correction** : un poison, de puce ou d'arme, compte dans la carte pour le seul tick qui tombe avant mon prochain tour ; les ticks
  suivants sont retirés de mes PV simulés aux tours 2 et 3. Monde de test : magie 200, force 20, 12 PT, Venin + double_gun : une case
  à portée vaut 167,1.
- **Risque** : danger plus bas face au Venin (209 devient 167), plus haut face aux armes à poison (77 devient 167).
- **Indicateur** : rapport entre le danger de la case finale et les PV perdus au tour suivant, face aux ennemis à poison
  (aujourd'hui 1,36 ; viser 0,9 à 1,1).

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

Chemins abrégés : `ShotPlan.ts`, `ThreatMap.ts` et `EnemyMemory.ts` sont sous `src/Classes/Context/` ; `CombatBook.ts`, `TacticalScore.ts`, `BookBeam.ts`, `BookSummon.ts` et `BookPlanner.ts` sous `src/Classes/Plannification/` ; `StrengthBoost.ts` sous `src/Brain/`. Les combats cités sont dans `LWGarden/Data/fights/<id>/`. Formule du moteur (`EffectDamage.java`) : `d = (base + jet × écart) × (1 + max(0, force)/100) × zone × critique × (1 + puissance/100)`, puis `d −= d × relatif/100 + absolu`, plancher 0.

### Constat 1 — nouveau, trouvé pendant la vérification

Source : vérification « boucliers-degats », constat nouveau 1.

**Ce qui est établi.**

- Dans le moteur, une vulnérabilité est un bouclier négatif. `EffectAbsoluteVulnerability` pose le bouclier absolu de la cible à −valeur ; `EffectVulnerability` pose son bouclier relatif à −valeur. Chaque coup suivant gagne donc +valeur, ou +valeur %.
- Données officielles (`weapon/get-all`) : fusil à pompe = dégâts 33-43, 5 PT, 2 tirs par tour, vulnérabilité absolue 25 pendant 1 tour, cumulable ; neutrino = dégâts 25-30, 4 PT, 3 tirs par tour, vulnérabilité relative 8 % pendant 2 tours, cumulable.
- Aucun fichier de `src/` ne lit ces deux types d'effet (26 pour la relative, 27 pour l'absolue, `Effect.java`).
- Côté carte de danger : `baseMeanDamage` et `meanDamage` ne comptent que les effets `DAMAGE` (`ShotPlan.ts` ligne 10), `planShots` additionne des dégâts fixes par tir (`ShotPlan.ts` ligne 392), et les candidats ennemis sont bâtis dans `prepareVariant` (`ThreatMap.ts` ligne 611).
- Côté tirs de Kassbi : `itemNet` (`CombatBook.ts` lignes 220-221) et `netDamage` (`TacticalScore.ts` lignes 21-22) ramènent à 0 un bouclier négatif de la cible.

**Emplacements.** `ShotPlan.ts` lignes 10 et 392, `ThreatMap.ts` ligne 611, `CombatBook.ts` lignes 220-221, `TacticalScore.ts` lignes 21-22.

**Effet.** Faible en volume (1 % des dégâts), mais il casse la propriété sur laquelle repose le test de létalité : un plan jugé non létal avec 17 PV de marge a coûté 386 PV. Côté tirs, le défaut est latent : d'après l'étude, Kassbi n'a plus de fusil à pompe ni de neutrino.

**Ampleur.**

- Mesuré, combat 55085491 tour 3 (défaite) : le livre retient un plan à « danger 379,6 » pour 397 PV. L'ennemi tire au fusil à pompe (135), pose la vulnérabilité, tire encore (155), la cumule, puis lance une étincelle à 96, alors que son maximum sans vulnérabilité est 16 × 3,2 × 1,3 = 66,6. Total : 386 PV subis, dont 75 viennent de la vulnérabilité. Il reste 11 PV à Kassbi, qui meurt au tour suivant.
- Mesuré dans l'archive (`refactoring/sondes/boucliers-degats/danger_vs_taken.py`) : vulnérabilité posée sur Kassbi dans 12 combats, 21 coups, 511 PV en plus (1,08 % des dégâts directs). Sur les 16 tours planifiés concernés, les dégâts subis dépassent le danger dans 8 cas (50 %), contre 75 sur 691 (10,9 %) sans vulnérabilité ; le rapport subi / danger vaut 0,99 contre 0,37.
- Mesuré : un ennemi porte un fusil à pompe dans 65 des 249 combats du livre.
- Relancée le 30 novembre 2026, la sonde redonne ces chiffres (16 tours, 8 dépassements, 12 combats, 0,99 et 0,37). Elle compte 211 combats avec un plan du livre ; l'étude en dit 212.

### Constat 2 — confirmé, gravité mineure, effort S

Source : vérification « boucliers-degats », verdict 4 ; constats d'audit : carte-danger-13.

**Ce qui est établi.** La carte de danger ignore trois autres termes des dégâts ennemis du moteur :

- la puissance du tireur : le facteur `(1 + puissance/100)`. `entity.power` existe dans l'API (15 opérations) mais pas dans `types/leekwars.d.ts`. Le moteur applique ce facteur aux dégâts directs et au poison (`EffectDamage.java`, `EffectPoison.java`) ;
- le poison des items mixtes, dégâts plus poison : `purePoisonOf` (`ShotPlan.ts` lignes 201 à 209) rend 0 dès qu'un item a un effet `DAMAGE`, et `prepareVariant` ne compte le poison que pour une puce sans dégâts (`ThreatMap.ts` ligne 646). Données officielles : double_gun = dégâts 18-25 et poison 9-12 sur 2 tours, cumulable, 4 PT, 3 tirs par tour ;
- le plancher à 0 de la force : `meanDamage` (`ShotPlan.ts` lignes 32 à 35) applique une force négative telle quelle.

**Ampleur.**

- Mesuré, poison d'arme mixte : il a touché Kassbi dans 3 des 212 combats du livre (1,4 %), dont deux contre le même ennemi à 200 de magie (55055296 ; 55084855, victoire à 10 PV), où le poison fait environ 75 % de la menace de l'arme. Dans ce cas rare, la carte ne voit qu'un quart de la menace. Un ennemi porte un double_gun dans 18 combats sur 443.
- Mesuré, puissance : un seul effet de puissance (type 52) en 443 combats. La puissance de base n'apparaît pas dans les rapports de combat.
- Mesuré, force négative : aucune dans l'archive ; l'équipe de Kassbi n'a aucune entrave.
- Mesuré : le poison fait 3,8 % des PV perdus par Kassbi sous le livre (1 877 sur 49 346), surtout par le Venin, déjà modélisé.

## Travail demandé

Deux commits, dans cet ordre. La fiche 203 doit être intégrée avant de commencer. Ce sont des corrections de modèle : aucun seuil.

### Commit 1 — `fix(danger): la vulnérabilité posée par l'ennemi entre dans la carte`

1. Écrire d'abord les tests du commit 1 (section suivante). Les voir échouer.
2. Dans `ShotPlan.ts`, donner au candidat de tir (`ShotCandidate`, ligne 308) la vulnérabilité qu'il pose à chaque tir : une valeur absolue, une valeur relative en %, et le nombre de coups par tir (un coup par effet `DAMAGE`). Champs optionnels : un candidat sans vulnérabilité se comporte exactement comme aujourd'hui.
3. Les types d'effet 26 et 27 n'ont pas de nom dans `types/leekwars.d.ts`. Suivre le modèle de `RAW_BUFF_STRENGTH_ID` (`ShotPlan.ts` lignes 38 et 47) : nom optionnel ajouté au fichier de types après vérification dans la source officielle, et identifiant numérique de repli.
4. Ne renseigner ces champs que pour les candidats ennemis de la carte, dans `prepareVariant` (`ThreatMap.ts` lignes 611 à 662). `toCandidate` sert aussi à mes propres tirs (repli gelé, `StrengthBoost.ts`, `BookPlanner.ts`) : leurs résultats ne doivent pas changer.
5. Dans `planShots` (`ShotPlan.ts` lignes 392 à 455), compter la vulnérabilité, pour un candidat qui en pose une de valeur v :
   - n tirs d'arme valent n × dégâts + v × coups par tir × n(n − 1)/2 ;
   - chaque coup d'une puce jouée après ces tirs vaut + v × n ;
   - même principe en facteur pour la vulnérabilité relative : le tir numéro k est multiplié par 1 + (k − 1) × r/100, un coup de puce joué après n tirs par 1 + n × r/100.
6. Garder le maximum exact que promet le commentaire de `planShots` (voir le risque « Maximum exact »).
7. Côté tirs de Kassbi, ne plus ramener à 0 un bouclier négatif de la cible : dans `itemNet` (`CombatBook.ts` lignes 220-221) et dans `netDamage` (`TacticalScore.ts` lignes 21-22), retirer le plancher à 0 des deux lectures du bouclier. Garder le plafond à 100 du bouclier relatif et le plancher à 0 du résultat par coup. Deux lignes par fichier ; pour `CombatBook.ts`, lire d'abord la ligne « À VÉRIFIER AVANT D'AGIR » des risques.
8. Documents, dans le même commit : `docs/strategies.md`, section « Carte de danger », ligne « Dégâts » (lignes 212-213) ; `docs/observation-et-faisceau.md`, section 1, étape 4 « Carte de danger ». `docs/strategies.md` est à 250 lignes pour un budget de 250 : modifier en place, sans ajouter de ligne.
9. Incrémenter `// file version: N` de chaque fichier `.ts` modifié. Ajouter une ligne à `ChangeLog.md` (200 caractères au plus).

### Commit 2 — `fix(danger): poison des armes mixtes, puissance et force négative`

Trois corrections de la même formule.

1. Écrire d'abord les tests du commit 2. Les voir échouer.
2. Item mixte : ajouter au candidat ennemi son poison, poison moyen × tours × (1 + magie/100), comme pour le Venin (`poisonCandidate`, `ShotPlan.ts` lignes 334 à 336). Cela vaut pour l'arme équipée, les autres armes et les puces (`prepareVariant`, lignes 618, 628 et 646).
3. Marquer cette part de poison comme non réduite par les boucliers. Conséquence dans cette fiche : la vulnérabilité du commit 1 ne s'y applique pas.
4. Dans `meanDamage` (`ShotPlan.ts` lignes 32 à 35), borner la force : `Math.max(0, force)`.
5. Puissance : ajouter `power` à `Entity` dans `types/leekwars.d.ts` (champ optionnel, absent des objets factices des tests). Le transmettre de `EnemyMemory.enemyInputs` (lignes 347 à 381) à `ThreatEnemy` (`ThreatMap.ts` lignes 193 à 225), et multiplier les dégâts des candidats ennemis par (1 + puissance/100) dans `prepareVariant`, dégâts directs et poison.
6. Réécrire l'assertion existante « item mixte : dégâts seuls, comme le livre » (voir la section suivante). Ne pas la supprimer.
7. Documents, dans le même commit : `docs/strategies.md`, section « Carte de danger », ligne « Dégâts » (« item mixte dégâts + poison : dégâts seuls » devient faux) ; `docs/observation-et-faisceau.md`, section 1, étape 4. Corriger aussi le commentaire de `EnemyMemory.updateThreatMap` (lignes 304 à 313).
8. Incrémenter `// file version: N` de chaque fichier `.ts` modifié. Ajouter une ligne à `ChangeLog.md`.

## Tests de régression attendus

Les données d'items viennent de l'API officielle (`weapon/get-all`, `chip/get-all`), relues le 30 novembre 2026. Dans `tests/threat-map.test.mjs`, les types d'effet 26 et 27 se donnent par leur numéro.

- **Commit 1, fusil à pompe.** `tests/threat-map.test.mjs` (existe). Ennemi au fusil à pompe (dégâts 33-43, 5 PT, 2 tirs par tour, vulnérabilité absolue 25 cumulable), 10 PT, force 0. Attendu : danger de ma case = 38 + 38 + 25 = 101. Échoue aujourd'hui : 76.
- **Commit 1, puce jouée après.** Même fichier. Même ennemi avec 13 PT et une étincelle (dégâts 8-16, 3 PT) : l'étincelle gagne 2 × 25 = 50. Attendu : 101 + 12 + 50 = 163 (déduit). Échoue aujourd'hui : 88.
- **Commit 1, vulnérabilité relative.** Même fichier. Ennemi au neutrino (dégâts 25-30, 4 PT, 3 tirs par tour, 8 % cumulable), 12 PT, force 0, à portée. Attendu : 27,5 × (1 + 1,08 + 1,16) = 89,1 (déduit). Échoue aujourd'hui : 82,5.
- **Commit 1, maximum exact.** `tests/threat-map-equivalence.test.mjs` (existe). Petits cas tirés au hasard à graine fixe, avec une arme à vulnérabilité et quelques puces : `planShots` rend le même total qu'une énumération exhaustive. Test proposé à la relecture ; il protège le risque « Maximum exact ».
- **Commit 1, côté tirs.** `tests/combat-book.test.mjs` (existe ; il importe déjà `CombatBook` et `TacticalScore`). Lecture du livre avec un bouclier `{ relative: 0, absolute: -25 }` : chaque coup vaut 25 de plus. `netDamage` sur une cible dont `absoluteShield` vaut −25 : de même. Même lecture du livre avec un boost de force actif (`readBoosted`) : même valeur qu'un livre bâti à la force boostée. Échoue aujourd'hui dans les deux premiers cas : le bouclier négatif est ramené à 0 (déduit par lecture du code). Tests non décrits par l'étude ; le contrat (section 5) en demande un par changement.
- **Commit 2, double_gun.** `tests/threat-map.test.mjs`. Ennemi de magie 200, force 0, double_gun (dégâts 18-25, poison 9-12 sur 2 tours, 4 PT, 3 tirs par tour), 12 PT. Attendu : 3 × (21,5 + 10,5 × 2 × 3) = 253,5. Échoue aujourd'hui : 64,5.
- **Commit 2, force négative.** Même fichier. Ennemi de force −50 : même danger qu'à force 0. Échoue aujourd'hui : la moitié.
- **Commit 2, puissance.** Même fichier. Ennemi de puissance 50 : danger × 1,5, dégâts directs et poison. Échoue aujourd'hui : la puissance n'est pas lue. Test non décrit par l'étude ; le contrat en demande un.
- **Test existant à réécrire (commit 2).** `tests/threat-map.test.mjs`, test de la ligne 1038, dernière assertion (lignes 1056 à 1060) : une puce mixte (dégâts 10-20, poison 15-20 sur 3 tours, ennemi de magie 375) est attendue à 15, « item mixte : dégâts seuls, comme le livre ». La valeur devient 15 + 17,5 × 3 × 4,75 = 264,375. Adapter aussi le titre du test.
- **Tests qui doivent rester verts sans y toucher.** `tests/threat-map-equivalence.test.mjs` et `tests/threat-map-bound.test.mjs` (carte sans vulnérabilité : mêmes valeurs) ; `tests/venom-poison.test.mjs` (le livre, pour mes tirs, garde « item mixte : dégâts seuls ») ; `tests/strength-boost.test.mjs` et `tests/strength-boost-turn.test.mjs` (`planShots` pour mes tirs).

## Risques et points d'attention

- **À VÉRIFIER AVANT D'AGIR : « deux lignes dans `CombatBook.ts` » ne suffisent pas.** Relevé à la relecture du code : `CombatBook.resolveBoost` (ligne 366) teste `shield.absolute > 0` pour décider de rebâtir la table, parce qu'avec un bouclier absolu « le net n'est plus proportionnel à la statistique ». C'est tout aussi vrai d'un bouclier absolu négatif : sans changer ce test, un boost de force face à une cible vulnérable lirait la mauvaise table. Vérifier, corriger ce troisième endroit dans le même commit s'il est confirmé, et le couvrir par un test. Les autres lecteurs passent déjà le bouclier brut à `itemNet` (`BookBeam.ts` ligne 1135, `BookSummon.ts` ligne 217).
- **Repli gelé.** `TacticalScore.ts` fait partie du repli gelé (contrat, section 1) : il ne reçoit que des corrections de bug. Les deux lignes de `netDamage` en sont une (dans le moteur une vulnérabilité est un bouclier négatif). S'il faut toucher autre chose dans ce fichier, s'arrêter et le dire.
- **Deux effets dans le commit 1.** La correction « côté tirs » change les dégâts que Kassbi prévoit contre une cible vulnérable, pas la carte. Le dire dans la ligne `Stratégie:`. Effet nul aujourd'hui si aucun allié ne pose de vulnérabilité (défaut latent selon l'étude).
- **Maximum exact.** `planShots` garde un seul état par coût exact en PT. Avec une vulnérabilité, la valeur d'une puce dépend du nombre de tirs déjà faits : deux plans de même coût ne se comparent plus sur leurs seuls dégâts, et le maximum n'est plus exact si l'état ne distingue pas le nombre de tirs. Relevé à la relecture du code ; à traiter sans changer ni le résultat ni le coût pour une arme sans vulnérabilité.
- **Filtre de dominance.** `dominates` (`ThreatMap.ts` lignes 526 à 533, appliqué lignes 639 à 643) écarte une arme en comparant les dégâts de chaque arme seule (`weaponOnlyDamage`, lignes 516 à 519). Une arme à vulnérabilité vaut plus que ses dégâts seuls : elle ne doit pas être écartée par ce filtre. La fiche 206 retire ce filtre plus tard.
- **Lecture des effets.** Relevé dans les données officielles : toutes les vulnérabilités ne se cumulent pas et toutes ne visent pas la cible. Le champ `modifiers` d'un effet le dit (`Effect.java` : 1 = cumulable, 4 = appliqué au lanceur). Le fusil à pompe et le neutrino valent 1. Ne compter qu'une vulnérabilité posée sur la cible, et ne la cumuler que si elle est cumulable.
- **Limite connue.** Le constat ne couvre que les armes. Des puces posent aussi une vulnérabilité (shuriken : 30 % pendant 2 tours, non cumulable) : voir « Hors périmètre ».
- **Fonctions partagées.** `meanDamage` et `toCandidate` servent aussi à mes tirs et au repli gelé. `Math.max(0, force)` est conforme au moteur et sans effet tant que ma force est positive.
- **Le danger monte.** Contre les ennemis au fusil à pompe, au double_gun et aux autres armes mixtes (le lance-flammes en est une : dégâts 35-40 et poison 24-30 sur 2 tours), plus de cases seront jugées létales. Le poison compté en total sur ses tours est une convention déjà prise pour le Venin.
- **Mes boucliers.** La carte reste une valeur brute, sans mes boucliers. Le faisceau retire ensuite mes boucliers du danger total, poison compris (`BookBeam.ts` lignes 615 à 617) : ne pas y toucher ici, c'est le couloir FSC.
- **Sonde.** `refactoring/sondes/boucliers-degats/danger_vs_taken.py` est un point de départ non maintenu : chemin absolu de l'archive à adapter, et le script écrit un fichier `danger_rows.json` à côté de lui. Le lancer depuis une copie hors du dépôt.

## Fichiers concernés (prévision)

- `src/Classes/Context/ShotPlan.ts` (`ShotCandidate`, `planShots`, `meanDamage`, poison des items mixtes)
- `src/Classes/Context/ThreatMap.ts` (`ThreatEnemy`, `prepareVariant`, filtre de dominance)
- `src/Classes/Context/EnemyMemory.ts` (`enemyInputs` : puissance ; commentaire de `updateThreatMap`)
- `src/Classes/Plannification/CombatBook.ts` (couloir FSC : `itemNet`, deux lignes ; `resolveBoost` si la vérification le confirme)
- `src/Classes/Plannification/TacticalScore.ts` (repli gelé : `netDamage`, deux lignes)
- `types/leekwars.d.ts` (`power`, noms optionnels des deux types d'effet)
- `tests/threat-map.test.mjs`, `tests/threat-map-equivalence.test.mjs`, `tests/combat-book.test.mjs`
- `docs/strategies.md`
- `docs/observation-et-faisceau.md`
- `ChangeLog.md`

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `fix(danger): la vulnérabilité posée par l'ennemi entre dans la carte`
- `fix(danger): poison des armes mixtes, puissance et force négative`

## Hors périmètre

- Rien de particulier.

Précisions ajoutées à la relecture :

- Une puce ennemie qui pose une vulnérabilité (shuriken, par exemple) : le constat ne couvre que les armes. À signaler dans la réponse finale, sans l'ajouter.
- Une arme ennemie de poison pur, non comptée aujourd'hui (`docs/strategies.md`, « arme de poison pur non comptée ») : hors du constat.
- Le poison des items mixtes dans mes propres tirs (`CombatBook.bookItemOf`, figé par `tests/venom-poison.test.mjs`) : le constat ne porte que sur la carte de danger.
- La façon dont le faisceau applique mes boucliers au danger (`BookBeam.ts`) : couloir FSC.

## Critères de fin

- Touche `CombatBook.ts` : ne pas intégrer pendant une fiche FSC en cours.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.
- Touche `TacticalScore.ts`, fichier du repli gelé : deux lignes de correction de bug, rien d'autre ; ne pas intégrer pendant que la fiche 401 (couloir REP) est en cours d'intégration.
- L'assertion « item mixte : dégâts seuls » de `tests/threat-map.test.mjs` est réécrite, pas supprimée.

## À trancher par l'éleveur

La correction « côté tirs » retire deux planchers dans TacticalScore.ts, fichier du repli gelé, pour un défaut aujourd'hui sans effet. L'éleveur la tient-il pour une correction de bug permise par le gel, ou préfère-t-il la sortir de cette fiche ?

**Recommandation de l'étude.** La sortir de la fiche : défaut sans effet aujourd'hui, et le fichier est gelé.

**Décision de l'éleveur (30 novembre 2026).** Recommandation acceptée.

L'agent applique cette décision. Si elle contredit une étape de « Travail demandé », la décision l'emporte et il le dit dans sa réponse.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Moteur : EffectAbsoluteVulnerability pose la statistique de bouclier absolu à −valeur, EffectVulnerability la statistique de bouclier relatif à −valeur ; EffectDamage fait `d −= d × relatif/100 + absolu`, donc chaque coup suivant gagne +valeur (ou +valeur %).

Données officielles (weapon/get-all) : fusil à pompe = dégâts 33-43 + vulnérabilité absolue 25, 1 tour, cumulable ; neutrino = dégâts 25-30 + vulnérabilité 8 %, 2 tours, cumulable.

Code : aucun fichier de src/ ne lit ces deux types d'effet. `meanDamage` ne compte que DAMAGE, `planShots` additionne des dégâts fixes par tir, et côté tirs `itemNet` et `netDamage` ramènent un bouclier négatif à 0.

Combat 55085491, tour 3 (défaite) : le livre retient un plan à « danger 379,6 » pour 397 PV. L'ennemi tire au fusil à pompe 135, pose la vulnérabilité (action [301, 41, …, 27, 25, 1]), tire 155, la cumule (+25), puis lance une étincelle à 96, alors que son maximum sans vulnérabilité est 16 × 3,2 × 1,3 = 66,6. Total 386 PV subis, au-dessus du danger annoncé ; il reste 11 PV à Kassbi, qui meurt au tour suivant. 75 de ces points viennent de la vulnérabilité.

Archive (212 combats de Kassbi avec le livre, scripts refactoring/sondes/boucliers-degats/danger_vs_taken.py et comptage direct) : vulnérabilité posée sur Kassbi dans 12 combats, 21 coups, 511 PV en plus (1,08 % des dégâts directs). Sur les 16 tours planifiés concernés, les dégâts subis dépassent le danger dans 8 cas (50 %), contre 75 sur 691 (10,9 %) sans vulnérabilité ; ratio subi / danger 0,99 contre 0,37. Un ennemi porte un fusil à pompe dans 65 des 249 combats du livre.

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
