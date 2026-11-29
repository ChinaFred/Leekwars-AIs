---
id: "205"
titre: "Le laser ennemi traverse les entités ; le tireur ne se bloque plus lui-même"
couloir: ENN
priorite: P2
moteur: opus
reflexion: high
taille: M
depend_de: [204]
parallele_avec_precedente: non
etat: a-faire
---
# 205 · Le laser ennemi traverse les entités ; le tireur ne se bloque plus lui-même

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (204) | Non : même couloir. |
| Dépend de | 204 |
| Débloque | 206 |
| Couloir | ENN — Modèle de l'ennemi et carte de danger (`src/Classes/Context/`, `src/Brain/TurnObservation.ts`) |
| Priorité | P2 — après les premières mesures |
| Taille | M (une journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

La carte applique au laser ennemi la ligne de vue ordinaire : une case derrière un bulbe est notée 0 alors que le laser la touche (12 tours dans 6 combats). Et la case actuelle du tireur bloque ses propres tirs depuis une autre case.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

### Constat 1 — confirmé, gravité moyenne, effort M

Source : vérification « modele-ennemi », verdict 3 ; constats d'audit : carte-danger-5.

**Ce qui est établi.** La carte applique au laser ennemi (arme de zone 2) la ligne de vue ordinaire S vers X, où toute entité vivante entre le tireur et moi bloque. Dans le moteur le laser touche toute la ligne de portée min à portée max, arrêté seulement par un obstacle : une case derrière un bulbe, un allié ou un autre ennemi aligné est notée sans danger alors qu'elle est touchée.

**Ampleur.** MESURÉ par rejeu : 30 combats sur 406 ont un ennemi portant une arme de zone 2 à dégâts (351 tours de Kassbi) ; dans 12 tours (6 combats : 54979777, 54982229, 55031426, 55055301, 55082497, 55084891) au moins une case atteignable est notée 0 au laser alors que la ligne la touche, 11 fois à cause d'une autre entité que le tireur ; la case où Kassbi finit est concernée une fois (54982229 tour 1, 112,5). Sens dangereux, avec un biais de sélection : le score cherche les cases à danger nul, donc les faux zéros. SUPPOSÉ : plus fréquent depuis que Kassbi invoque un bulbe à chaque combat (aucun combat archivé avec le code actuel).

### Constat 2 — confirmé avec corrections, gravité mineure, effort M

Source : vérification « modele-ennemi », verdict 7 ; constats d'audit : carte-danger-4.

**Ce qui est établi.** `Field.lineOfSight(S, X)` appelé à mon tour n'ignore que ma case : la case actuelle E0 de l'ennemi bloque toute paire dont le segment passe par elle, alors que s'il tire depuis S différent de E0 il a quitté E0. Les cases de tir « derrière lui » sont donc perdues.

**Ampleur.** MESURÉ par rejeu : 7 tours sur 4 800 (0,15 %, 7 combats) où au moins une case change, médiane +7 % ; une seule fois la case où Kassbi finit passe de 0 à 88 (54969558 tour 4), sans coup réel au tour suivant. Le constat le classait « moyenne » sans fréquence.

## Travail demandé

**Pour le constat 1.** Pour un item d'`area` 2, remplacer la ligne de vue par la ligne du laser dans le fournisseur : aligné, distance dans [min, max], aucune case obstacle entre S et X (réutiliser `laserLine` de LaserLine.ts et le cache de cases). À faire dans `canHit`, `hitSignature` ET le chemin rapide de bestThreat (troisième classe d'items, ni `plain` ni `sight`), sinon l'oracle des tests d'équivalence et la carte divergent. Garder la règle majorante (corps collé au tireur ignoré), dite dans docs/strategies.md.

**Pour le constat 2.** Celle de l'auditeur, la moins chère : quand la paire est bloquée ET que E0 est dans la boîte englobante de (S, X), redemander `Field.lineOfSight(S, X, [enemy.id])` et ranger la réponse dans un cache propre à l'ennemi (le cache partagé est indexé par paire seule). À grouper avec le travail sur le laser, qui touche le même fournisseur. Carte d'un allié calculée par le chef : impossible d'ignorer l'allié sans ignorer le chef avec la forme tableau, limite à documenter.

## Tests de régression attendus

- **Constat 1.** tests/threat-map.test.mjs : laser ennemi en (3,5), mon bulbe en (7,5), moi en (10,5) : danger de ma case = 2 tirs x dégâts moyens (aujourd'hui 0) ; même scène avec un obstacle en (8,5) : 0. Ajouter une arme de zone 2 au tirage de tests/threat-map-equivalence.test.mjs.
- **Constat 2.** Couloir d'une case : ennemi en (5,0), moi en (7,0), arme de portée 3 à 8, 2 PM : danger de ma case = 2 tirs (aujourd'hui 0).

## Risques et points d'attention

- **Constat 1.** Coût : au plus maxRange lectures de case par paire alignée avec un laser (déduit, faible). Risque de divergence entre les trois chemins de test de portée si un seul est modifié ; le test d'équivalence à zones doit recevoir un item de zone 2.
- **Constat 2.** Complexité du cache (clé par ennemi) pour un gain rare ; une erreur de cache périmé a déjà coûté un combat (55084891). Surcoût : un appel de 31 ops par paire bloquée concernée.

## Fichiers concernés (prévision)

- src/Classes/Context/ThreatMap.ts
- src/Classes/Context/ShotPlan.ts
- src/Classes/Context/LaserLine.ts
- tests/threat-map-equivalence.test.mjs
- docs/strategies.md

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `fix(danger): le laser ennemi touche toute sa ligne`
- `fix(danger): la case actuelle du tireur ne bloque plus ses tirs depuis une autre case`

## Hors périmètre

- Rien de particulier.

## Critères de fin

- Les trois chemins de test de portée (`canHit`, `hitSignature`, chemin rapide de `bestThreat`) restent d'accord : l'oracle des tests d'équivalence le vérifie.
- Cache de ligne de vue : clé propre à l'ennemi ; une erreur de cache périmé a déjà coûté un combat (55084891).
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Moteur : area/AreaLaserLine.java : boucle de minRange à maxRange, `break` seulement sur case hors carte ou non praticable, aucune lecture des entités. maps/Map.java canUseAttack (l.1369-1374) : il suffit d'une case visée valide ; verifyLoS (l.865-915) rend vrai quand la première entité rencontrée est la case d'arrivée : le tireur peut toujours viser le premier corps de la ligne (ou une case vide avant lui), sauf corps collé sous la portée min. Code : GeometricShotCells.canHit et le chemin rapide de bestThreat (ThreatMap.ts:1023-1037) passent l'item laser (launchType 1, needsLos) par `visible(from, target)` ; `areaOffsets(2)` est vide. Sonde carte-danger/probe_sight.mjs (B) relancée : carte 0 derrière mon bulbe, 102 attendus. Rejeu : carte « laser seul » avec les entités contre la même sans entités.

</details>

<details>
<summary>Constat 2</summary>

Moteur : Map.verifyLoS(start, end, attack) (l.850-862) n'ignore que la case de départ du tir ; FieldClass.lineOfSight sans troisième argument n'ignore que la case de l'appelant ; avec un tableau d'ids, l'appelant et les entités listées. Code : ThreatMap.ts:182. Sonde probe_sight.mjs (A) et (A') relancée : carte 0, tir réel possible après un pas de recul. Rejeu avec une carte par ennemi dont la ligne de vue ignore aussi son corps : l'écart n'apparaît que si le recul est la SEULE case de tir (couloir, arme en ligne à portée min >= 2, peu de PM), car le maximum sur les cases de tir trouve presque toujours une case de côté équivalente.

</details>
