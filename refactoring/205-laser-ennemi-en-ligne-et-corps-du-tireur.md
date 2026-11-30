---
id: "205"
titre: "Le laser ennemi traverse les entités ; le tireur ne se bloque plus lui-même"
couloir: ENN
priorite: P2
moteur: opus
reflexion: high
taille: M
depend_de: [02, 06]
parallele_avec_precedente: non
autres_couloirs: []
decision_eleveur: non
etat: a-faire
---
# 205 · Le laser ennemi traverse les entités ; le tireur ne se bloque plus lui-même

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (204) | Non : même couloir, une fiche à la fois. |
| Dépend de | 02, 06 |
| Débloque | aucune |
| Couloir | ENN — Modèle de l'ennemi et carte de danger (`src/Classes/Context/`, `src/Brain/TurnObservation.ts`) |
| Priorité | P2 — après les premières mesures |
| Taille | M (une journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

La carte applique au laser ennemi la ligne de vue ordinaire : une case derrière un bulbe est notée 0 alors que le laser la touche (12 tours dans 6 combats). Et la case actuelle du tireur bloque ses propres tirs depuis une autre case.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

Chemins abrégés : `ThreatMap.ts`, `LaserLine.ts`, `LaserShot.ts` et `EnemyMemory.ts` sont sous `src/Classes/Context/`. Notations : S est une case de tir de l'ennemi, X une case où je peux être, E0 la case actuelle de l'ennemi. « Laser » veut dire : arme dont `area` vaut 2 (`AREA_LASER_LINE`, `LaserLine.ts` ligne 16). Données publiques du jeu relues (`weapon/get-all`, `chip/get-all`) : sept armes ont cette zone, toutes à lancer en ligne (`launchType` 1) et à ligne de vue, de portée minimale 1 à 5 ; aucune puce.

### Constat 1 — confirmé, gravité moyenne, effort M

Source : vérification « modele-ennemi », verdict 3 ; constats d'audit : carte-danger-5.

**Ce qui est établi.** La carte traite le laser ennemi comme un tir ordinaire : elle demande la ligne de vue de S vers X (`GeometricShotCells.visible`, `ThreatMap.ts` lignes 177-189), et toute entité vivante entre les deux la bloque. Dans le moteur, le laser touche toutes les cases de sa ligne, de la portée minimale à la portée maximale, et seul un obstacle l'arrête (`AreaLaserLine.getArea`). Le tireur vise le premier corps de la ligne, ou une case vide avant lui (`Map.canUseAttack`, `Map.verifyLoS`) : il peut donc presque toujours tirer. Une case derrière un bulbe, un allié ou un autre ennemi aligné est notée sans danger alors qu'elle est touchée. Seule exception dans le moteur : un corps collé au tireur, plus près que la portée minimale, interdit ce tir.

**Ampleur.**

- Mesuré par le rejeu de l'étude : 30 combats sur 406 ont un ennemi qui porte un laser à dégâts (351 tours de Kassbi). Dans 12 tours (6 combats : 54979777, 54982229, 55031426, 55055301, 55082497, 55084891), au moins une case atteignable est notée 0 au laser alors que la ligne la touche ; 11 fois à cause d'une autre entité que le tireur. La case où Kassbi finit est concernée une fois (54982229 tour 1 : 112,5 au lieu de 0).
- Le défaut va dans le sens dangereux, avec un biais de sélection : le score cherche les cases à danger nul, donc les faux zéros.
- Supposé : plus fréquent depuis que Kassbi invoque un bulbe à chaque combat. Aucun combat archivé ne porte le code actuel.

### Constat 2 — confirmé avec corrections, gravité mineure, effort M

Source : vérification « modele-ennemi », verdict 7 ; constats d'audit : carte-danger-4.

**Ce qui est établi.** `Field.lineOfSight(S, X)`, appelé à mon tour, n'ignore que ma case (`ThreatMap.ts` ligne 182 ; moteur : `FieldClass.lineOfSight`, puis `Map.verifyLoS`). La case actuelle E0 de l'ennemi bloque donc toute paire (S, X) dont le segment passe par elle. Or si l'ennemi tire depuis une case S différente de E0, il a quitté E0. Les cases de tir « derrière lui » sont perdues.

**Ampleur.**

- Mesuré par le rejeu de l'étude : 7 tours sur 4 800 (0,15 %, 7 combats) où au moins une case change, hausse médiane de 7 %. Une seule fois la case où Kassbi finit passe de 0 à 88 (54969558 tour 4), sans coup réel au tour suivant.
- Une première estimation classait ce défaut « gravité moyenne », sans fréquence ; le recomptage le ramène à « mineure ».
- Établi par le rejeu : l'écart n'apparaît que si le recul est la seule case de tir (couloir, arme en ligne à portée minimale de 2 ou plus, peu de PM). Sinon l'ennemi trouve presque toujours une case de côté équivalente.

## Travail demandé

Deux commits, dans cet ordre. Les fiches 201 à 204 sont intégrées avant celle-ci et ont modifié `ThreatMap.ts` et `EnemyMemory.ts` : retrouve chaque endroit par le nom de la fonction, pas par le numéro de ligne. Pour chaque commit : écris d'abord les tests de la section suivante, vois échouer ceux qui doivent échouer, puis fais le changement.

### Commit 1 — `fix(danger): le laser ennemi touche toute sa ligne`

1. Dans `ThreatMap.ts`, pour un item dont `area` vaut 2 (`isLaser`, `LaserLine.ts` ligne 34), remplace la ligne de vue S → X par le test de la ligne du laser. X est touché depuis S si :
   - S et X sont alignés (même x ou même y) ;
   - la distance est dans [`minRange`, `maxRange`] et le motif de lancer permet le tir (tests existants, inchangés) ;
   - aucune case obstacle, ni case hors carte, entre S et X.
   Les entités sur la ligne ne comptent pas. Un obstacle n'arrête la ligne que si `needsLos` est vrai, comme dans `laserLine`.
2. Fais ce changement aux trois endroits qui testent la portée. Si un seul est modifié, la carte et l'oracle des tests d'équivalence divergent :
   - `GeometricShotCells.canHit` (lignes 129-143) ;
   - `GeometricShotCells.hitSignature` (lignes 150-174) ;
   - le chemin rapide de `bestThreat` (lignes 1023-1037). Il range aujourd'hui les items en deux classes : sans ligne de vue (`plain`) et avec (`sight`). Le laser devient une troisième classe, ni l'une ni l'autre, testée paire par paire.
3. Dans ce chemin rapide, un laser réel (lancer en ligne) passe par la boucle `shaped` (lignes 1028-1034). Mais `distanceInfo` (lignes 818-842) range les items de type CIRCLE dans `plainByDistance` et `sightByDistance` : un item de zone 2 ne doit entrer dans aucune des deux tables, quel que soit son type de lancer (les tirages des tests peuvent produire un laser de type CIRCLE).
4. Réutilise `laserLine` (`LaserLine.ts`, lignes 39-55) et un cache de cases. `cellAt` (`ThreatMap.ts`, lignes 869-874) mémorise déjà `Field.cellFromXY` dans la table `cells` de `buildThreatMap`, mais le fournisseur n'y a pas accès aujourd'hui : donne-lui cette table ou la sienne. Lis d'abord la ligne « À VÉRIFIER AVANT D'AGIR » des risques : `laserLine` seule ne suffit pas.
5. Garde la règle majorante : un corps collé au tireur, plus près que la portée minimale, est ignoré. La case reste notée menacée, alors que le moteur interdit ce tir. La carte surestime dans ce cas rare ; elle ne sous-estime jamais.
6. Ne change pas le comportement de `laserLine` : elle sert aussi à mes propres tirs (`LaserShot.ts`), couverts par `tests/laser-line.test.mjs`. Ne touche ni au livre ni au repli gelé : cette fiche ne traite que le laser de l'ennemi dans la carte.
7. Mets à jour le commentaire de `ShotCellsProvider.canHit` (lignes 77-82) et celui de `GeometricShotCells` (lignes 107-122) : pour un laser, la question est « le laser tiré depuis `from` touche-t-il `target` ».
8. Documents, dans le même commit :
   - `docs/strategies.md`, ligne 244 : retire « laser ennemi (carte de danger) » de la liste des cas non traités. Dans la section « Carte de danger », dis la règle du laser et la règle majorante (corps collé au tireur ignoré). Le fichier est à 250 lignes pour un budget de 250 : modifie en place, sans ajouter de ligne ;
   - `docs/observation-et-faisceau.md`, section 1, étape 4 « Carte de danger » : une phrase sur le laser ;
   - `ChangeLog.md` : une ligne (200 caractères au plus).
9. Incrémente `// file version: N` de chaque fichier `.ts` modifié.

### Commit 2 — `fix(danger): la case du tireur ne bloque plus ses tirs d'ailleurs`

1. Dans `ThreatMap.ts`, quand la ligne de vue d'une paire (S, X) est bloquée, que S est différente de E0 (`enemy.reachable.startCell`) et que E0 est dans la boîte englobante de S et X (entre leurs x et entre leurs y, bornes comprises), redemande `Field.lineOfSight(S, X, [enemy.id])`. Avec un tableau, le moteur ignore la case de l'appelant et celle des entités listées (`FieldClass.lineOfSight`). C'est la voie la moins chère : un appel de plus seulement pour les paires bloquées concernées.
2. Range cette seconde réponse dans un cache propre à l'ennemi. Ne la range pas dans le cache partagé (`EnemyMemory.sightCache`, lu par `GeometricShotCells.visible`) : il est indexé par la paire seule (`pairKey`, lignes 101-105), et une réponse « sans le corps de l'ennemi A » fausserait la carte pour l'ennemi B.
3. Ce cache suit la même règle de péremption que le cache partagé : il est vidé dès que la clé `sightKeyOf` change (`EnemyMemory.sightProvider`, lignes 454-460 de `EnemyMemory.ts`).
4. Le fournisseur ne sait pas aujourd'hui quel ennemi tire : `canHit(from, target, item)`, `hitSignature` et `visible(from, target)` ne reçoivent pas l'ennemi. Donne-lui l'identifiant et la case de départ de l'ennemi en cours (`bestThreat` les a dans `prepared.enemy`). Les trois chemins du commit 1 doivent donner la même réponse.
5. Fais ce travail avec celui du laser : il touche le même fournisseur.
6. Tour d'un bulbe (`updateAllyContext` avec `enemies` non nul : l'appelant est le bulbe, `ignoredEntity` est nul) : même traitement que pour ma carte.
7. Carte d'un allié calculée par le chef (`updateAllyContext` avec `enemies === null`, fournisseur à `ignoredEntity` = l'allié) : ne fais pas la seconde demande. Avec la forme tableau, on ne peut pas ignorer l'allié sans ignorer aussi le chef, qui est l'appelant. C'est une limite : écris-la dans `docs/strategies.md` (ligne 244, phrase sur la ligne de vue).
8. Ne compense rien par une marge ou un seuil : c'est une correction du modèle (contrat, section 1).
9. Documents, dans le même commit : `docs/strategies.md` (ligne 244 et section « Carte de danger », en place, sans ajouter de ligne) ; `docs/observation-et-faisceau.md`, section 1, étape 4 ; `ChangeLog.md`. `types/leekwars.d.ts` déclare déjà la forme tableau (ligne 166) : rien à y ajouter.
10. Incrémente `// file version: N` de chaque fichier `.ts` modifié.

## Tests de régression attendus

- **Commit 1, case derrière un corps.** `tests/threat-map-sight.test.mjs` (existe ; sa ligne de vue est celle du moteur, où une entité bloque). Laser ennemi en (3,5), sans PM, mon bulbe en (7,5), moi en (10,5). Prends le laser du jeu : coût 6, portée 2 à 9, `launchType` 1, `area` 2, `needsLos`, dégâts 43 à 59, 2 usages ; donne 12 PT à l'ennemi. Attendu : danger de ma case = 2 tirs × 51 = 102. Échoue aujourd'hui : 0 (établi par la sonde de l'étude, script non conservé). Ne mets pas ce test dans `tests/threat-map.test.mjs` : sa ligne de vue factice ignore les entités (lignes 38-48), le défaut n'y apparaît pas.
- **Commit 1, obstacle.** Même fichier, même scène, avec un obstacle en (8,5). La grille de ce fichier n'a pas d'obstacle : mets `obstacle` à vrai sur la case. Attendu : 0. Passe aujourd'hui et doit continuer de passer.
- **Commit 1, accord des trois chemins.** `tests/threat-map-equivalence.test.mjs` (existe). Ajoute une arme de zone 2 au tirage, sans changer la suite de tirages de `randomScenario` (ligne 248), dont dépendent les autres tests du fichier : tire-la avec un générateur à part, comme le test à zones (lignes 338-375, dont la liste `areas` de la ligne 344 ne contient pas 2). Couvre le fournisseur générique (`canHit`, comme le test de la ligne 281), le chemin rapide (fournisseur par défaut) et `hitSignature` (la zone visée du test de la ligne 377 passe par lui). Attendu : carte égale à l'oracle `naiveBest` sur toutes les graines. Ce test prouve l'accord des chemins, pas la règle ; la règle est prouvée par le test de la scène.
- **Commit 2, couloir.** `tests/threat-map-sight.test.mjs` (existe ; `makeWorld(21, 1)` fait un couloir d'une case de large, comme à la ligne 129). Ennemi en (5,0) avec 2 PM, moi en (7,0), arme à ligne de vue de portée 3 à 8, réglée pour deux tirs (par exemple coût 5 et 10 PT). Attendu : danger de ma case = 2 tirs. Échoue aujourd'hui : 0, car la case (5,0) que l'ennemi quitte bloque la vue depuis (4,0) et (3,0) (établi par la sonde de l'étude, script non conservé ; relu sur le code).
- **Commit 2, cache propre à l'ennemi (ajout de la relecture, pour le critère de fin sur le cache).** Même fichier. Deux ennemis A et B qui peuvent tirer depuis une même case S ; le corps de A est sur le segment entre S et ma case. Attendu : depuis S, la paire reste bloquée pour B (le corps de A le gêne toujours), même après que la carte a calculé la part de A avec la seconde demande. La paire est bloquée pour B aujourd'hui aussi : ce test garde contre une réponse « sans le corps de A » rangée dans le cache partagé.

## Risques et points d'attention

- **À VÉRIFIER AVANT D'AGIR : `laserLine` ne lit pas les cases sous la portée minimale.** Sa boucle part de `minRange` (`LaserLine.ts`, ligne 49), comme `AreaLaserLine.getArea` du moteur. Or le moteur exige aussi la ligne de vue vers la case visée (`Map.canUseAttack`) : un obstacle entre le tireur et sa portée minimale interdit le tir. « X est dans `laserLine(S, X, …)` » ne suffit donc pas : lis aussi les cases de S + 1 à la portée minimale et refuse le tir si l'une est un obstacle. Les corps sur ces cases restent ignorés (règle majorante). L'étude ne dit pas si son rejeu traitait ce cas.
- **Constat 1, coût.** Au plus `maxRange` lectures de case par paire alignée avec un laser (déduit, faible). Non mesuré en opérations du jeu.
- **Constat 1, divergence.** Les trois chemins de test de portée divergent si un seul est modifié. Le test d'équivalence à zones doit recevoir un item de zone 2.
- **Constat 2, cache.** Un cache de plus, avec une clé par ennemi, pour un gain rare. Une réponse de ligne de vue périmée a déjà coûté cher : combat 55084891 tour 16, un Flash de 129 sur une case notée à danger 0 (`EnemyMemory.ts`, commentaire de `sightProvider`).
- **Constat 2, coût.** Un appel de 31 opérations (coût officiel de `lineOfSight`) par paire bloquée concernée.
- **Constat 2, forme tableau.** Le code n'a jamais appelé `Field.lineOfSight` avec un tableau (seule la forme « id seul » sert, `ThreatMap.ts` ligne 182), et `types/leekwars.d.ts` la note « non vérifié en combat ». L'aide de test `tests/helpers/engine-sight.mjs` la reproduit d'après le moteur. Déduit de `FieldClass.lineOfSight` : si le jeu ne reconnaissait pas le tableau, il n'ignorerait que l'appelant, comme aujourd'hui ; la carte ne serait pas plus fausse.
- **Documents.** `docs/strategies.md` est à 250 lignes pour un budget de 250 (`scripts/check-doc-budget.mjs`) : condense, n'ajoute pas de ligne.
- **Sondes.** Le rejeu de l'étude est `refactoring/sondes/modele-ennemi/scripts/replay.mjs` (mesure du laser : variante « V5 »). C'est un point de départ non maintenu : chemins absolus à adapter, et il lit une copie modifiée de `dist/` et des fichiers de données qui ne sont pas conservés. La sonde `probe_sight.mjs`, citée dans les preuves, n'est pas conservée.

## Fichiers concernés (prévision)

- `src/Classes/Context/ThreatMap.ts` (`ShotCellsProvider`, `GeometricShotCells`, `distanceInfo`, `bestThreat`)
- `src/Classes/Context/EnemyMemory.ts` (commit 2 : cache propre à l'ennemi, vidé avec `sightProvider` ; ajout de la relecture)
- `src/Classes/Context/LaserLine.ts` (seulement si une aide y est ajoutée ; `laserLine` garde son comportement)
- `src/Classes/Context/ShotPlan.ts` (cité par l'étude ; aucun changement nécessaire relevé à la relecture)
- `tests/threat-map-sight.test.mjs` (scènes des deux commits)
- `tests/threat-map-equivalence.test.mjs` (arme de zone 2 au tirage)
- `docs/strategies.md`
- `docs/observation-et-faisceau.md` (ajout de la relecture : la section 1 décrit la ligne de vue de la carte)
- `ChangeLog.md`

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `fix(danger): le laser ennemi touche toute sa ligne`
- `fix(danger): la case du tireur ne bloque plus ses tirs d'ailleurs`
- Relevé à la relecture : le second sujet fait 85 caractères, et le hook `commit-msg` en accepte 72 au plus (`scripts/check-commit-message.mjs`). Le raccourcir en gardant le sens, par exemple `fix(danger): la case que le tireur quitte ne bloque plus son tir` (64 caractères).

## Hors périmètre

- Rien de particulier.

## Critères de fin

- Les trois chemins de test de portée (`canHit`, `hitSignature`, chemin rapide de `bestThreat`) restent d'accord : l'oracle des tests d'équivalence le vérifie.
- Cache de ligne de vue : clé propre à l'ennemi ; une erreur de cache périmé a déjà coûté un combat (55084891).
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.
- Relevé à la relecture : aucun fichier source d'un autre couloir n'est touché (tout est sous `src/Classes/Context/`).

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Moteur : area/AreaLaserLine.java : boucle de minRange à maxRange, `break` seulement sur case hors carte ou non praticable, aucune lecture des entités. maps/Map.java canUseAttack (l.1369-1374) : il suffit d'une case visée valide ; verifyLoS (l.865-915) rend vrai quand la première entité rencontrée est la case d'arrivée : le tireur peut toujours viser le premier corps de la ligne (ou une case vide avant lui), sauf corps collé sous la portée min. Code : GeometricShotCells.canHit et le chemin rapide de bestThreat (ThreatMap.ts:1023-1037) passent l'item laser (launchType 1, needsLos) par `visible(from, target)` ; `areaOffsets(2)` est vide. Sonde carte-danger/probe_sight.mjs (script non conservé) (B) relancée : carte 0 derrière mon bulbe, 102 attendus. Rejeu (`refactoring/sondes/modele-ennemi/scripts/replay.mjs`) : carte « laser seul » avec les entités contre la même sans entités.

</details>

<details>
<summary>Constat 2</summary>

Moteur : Map.verifyLoS(start, end, attack) (l.850-862) n'ignore que la case de départ du tir ; FieldClass.lineOfSight sans troisième argument n'ignore que la case de l'appelant ; avec un tableau d'ids, l'appelant et les entités listées. Code : ThreatMap.ts:182. Sonde probe_sight.mjs (script non conservé) (A) et (A') relancée : carte 0, tir réel possible après un pas de recul. Rejeu avec une carte par ennemi dont la ligne de vue ignore aussi son corps : l'écart n'apparaît que si le recul est la SEULE case de tir (couloir, arme en ligne à portée min >= 2, peu de PM), car le maximum sur les cases de tir trouve presque toujours une case de côté équivalente.

</details>
