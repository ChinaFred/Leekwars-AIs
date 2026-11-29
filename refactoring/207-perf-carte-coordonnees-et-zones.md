---
id: "207"
titre: "Économies d'opérations de la carte : coordonnées en champs, zones à la demande"
couloir: ENN
priorite: P3
moteur: opus
reflexion: high
taille: M
depend_de: [206, 05]
parallele_avec_precedente: non
etat: a-faire
---
# 207 · Économies d'opérations de la carte : coordonnées en champs, zones à la demande

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (206) | Non : même couloir. |
| Dépend de | 206, 05 |
| Débloque | aucune |
| Couloir | ENN — Modèle de l'ennemi et carte de danger (`src/Classes/Context/`, `src/Brain/TurnObservation.ts`) |
| Priorité | P3 — à décider sur mesures |
| Taille | M (une journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Les coordonnées de case sont relues par des accesseurs natifs à chaque accès et les zones atteignables des autres entités sont calculées à chaque tour sans lecteur. Poser les coordonnées en champs sur nos propres entrées, indexer par `cell.id`, et calculer les zones à la demande.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

### Constat 1 — confirmé avec corrections, gravité moyenne, effort L

Source : vérification « accesseurs-ops », verdict 1 ; constats d'audit : observation-1.

**Ce qui est établi.** Coordonnées de case, obstacles et caractéristiques d'armes et de puces sont relus par des accesseurs natifs facturés à chaque accès (cell.x et cell.y 5 ops, portées et type de lancer 15, features 125) : vrai. Mais ce natif ne fait que 25 à 31 % des opérations d'un tour (39 % de l'observation) ; le reste est le JavaScript, facturé 0,6 par noeud d'expression. La part « données fixes » vaut 20 à 25 % du tour, pas environ 30 %, et elle est surtout dans le faisceau (expectedHealOf, nearestKnownOf, bestRetreat, summonCells), pas dans la carte de danger (3 à 5 % du tour, plus de 5 % seulement au-delà d'environ 300 paires).

**Ampleur.** MODÉLISÉ (monde instrumenté validé à 1-3 % sur trois phases journalisées d'un tour réel) : accesseurs de données fixes = 20 à 25 % des opérations d'un tour en médiane. Gain atteignable : items lus une fois par combat 7,8 à 9,9 % du tour ; coordonnées 9 à 12 % si elles deviennent des champs simples de nos propres entrées, environ 3 % seulement derrière des fonctions cx(cell) et cy(cell) (un appel coûte 8 noeuds, soit 4,8 ops, contre 6,2 pour l'accesseur). Trois retouches prototypées + instantané des items : 17,5 % du tour (p10 12, p90 22), profondeur 3 atteinte dans 203 états au lieu de 160. Carte de danger seule : 3 à 5 %. SUPPOSÉ par l'auditeur : 30 %.

### Constat 2 — confirmé, gravité mineure, effort S

Source : vérification « accesseurs-ops », verdict 11 ; constats d'audit : observation-12.

**Ce qui est établi.** Les zones atteignables des alliés et des ennemis sont calculées et stockées à chaque tour par updateReachable, alors que la planification ne lit que la mienne ; la carte de danger et les plans d'alliés refont leurs propres parcours.

**Ampleur.** MODÉLISÉ : 100 à 180 ops par case parcourue ; en duel un parcours ennemi inutile, 0,5 à 1 % du tour ; en équipe ou contre un boss, 90 à 135 k ops par tour. DÉDUIT pour le combat de boss, d'une ancienne version.

### Constat 3 — confirmé, gravité mineure, effort S

Source : vérification « accesseurs-ops », verdict 4 ; constats d'audit : carte-danger-11.

**Ce qui est établi.** Trois économies exactes de second rang : chaque ennemi armé est parcouru deux fois par tour (zone stockée puis zone « en ignorant mon corps ») ; à dégâts égaux le parcours continue pour garder une case de tir que personne ne lit ; le bulbe calcule sa carte avant de savoir s'il exécute le plan du chef.

**Ampleur.** MODÉLISÉ : un parcours ennemi de 25 à 60 cases coûte 4 à 10 k ops, soit 0,5 à 1 % du tour. DÉDUIT par l'auditeur pour (b) : 1,3 % du tour. Chacune reste sous le seuil de 5 %.

## Travail demandé

**Pour le constat 1.** Pas de module global à accesseurs fonctionnels. (1) Items : dans ShotPlan.ts, `featuresOf(item)` et `infoOf(item)` (coût, portées, type de lancer, zone, needsLos, maxUses, cooldown de base) mémorisés par instance dans une WeakMap, comme baseDamageCache ; les objets de l'API restent passés tels quels (actions natives, identité, currentCooldown qui est un état). (2) Coordonnées : champs x et y posés sur nos entrées là où le parcours les connaît déjà (ReachableCell, ZoneCell, KnownDanger) et clés par cell.id (ReachableCells.byKey, ThreatMap.byKey, known, cache de ligne de vue) ; les objets Cell sont gelés, rien ne peut y être rangé. Fixe sur un combat : id vers (x, y), obstacles, caractéristiques d'un item. Non fixe : entité sur une case, position, PV, PT et PM, effets, recharge courante, arme en main, listes d'armes et de puces (setLoadout existe). Ordre : nearestKnownOf ; featuresOf (couvre expectedHeal) ; bestRetreat ; infos d'items dans summonCells et ThreatMap, tableaux sx/sy des cases de tir ; géométrie du faisceau ; parcours en largeur.

**Pour le constat 2.** Dans updateReachable, garder mon parcours et le relevé des PM des autres ; calculer les autres zones à la demande quand l'affichage est actif. La ligne `[Reachable]` perd alors les tailles des autres entités ou les prend dans les entrées de la carte : à dire dans docs/observation-et-faisceau.md.

**Pour le constat 3.** (a) Reprendre la zone stockée quand la distance ennemi-moi dépasse ses PM. (b) Ne relâcher l'égalité que si l'on accepte de retirer le test tests/threat-map-bound.test.mjs:166 ; sinon laisser. (c) relève du lot des bulbes. À faire en passant, pas en priorité.

## Tests de régression attendus

- **Constat 1.** Monde de test à accesseurs comptés (getters qui incrémentent un compteur) : un tour complet lit `features` au plus une fois par item et `cell.x` au plus un nombre borné de fois ; échoue aujourd'hui. tests/threat-map-equivalence.test.mjs et tests/book-beam-equivalence.test.mjs doivent passer inchangés.
- **Constat 2.** Compteur de parcours par tour : un pour moi, un par ennemi armé, zéro pour les alliés hors affichage ; carte de danger identique.
- **Constat 3.** (a) carte identique avec et sans reprise, ennemi à plus et à moins de ses PM de moi. (b) danger et parts identiques sur les mondes aléatoires de tests/threat-map-equivalence.test.mjs.

## Risques et points d'attention

- **Constat 1.** À travail égal, aucune décision ne change (prototypes : mêmes cartes, mêmes plans à profondeur égale). Mais moins d'opérations ouvre plus souvent le niveau 3 (seuil de 30 %) : 2 à 7 états sur 287 choisissent un autre plan, plus profond ; la ligne Stratégie du commit ne peut donc pas dire « aucun changement de comportement ». Clés par id : des cases factices de test sans id unique se confondraient ; un test (« enemy hypotheses are replaceable functions ») est à adapter. WeakMap par instance : exact car les items sont des singletons du pool.
- **Constat 2.** La ligne `[Reachable]` change de contenu ; observeMp doit rester appelé pour chaque ennemi (maxMpSeen sert à la carte).
- **Constat 3.** (b) change la case de tir rapportée dans le détail par ennemi : sans effet sur le danger, mais un futur lecteur de shotCell aurait une autre valeur.

## Fichiers concernés (prévision)

- src/Classes/Context/ThreatMap.ts
- src/Classes/Context/ReachableCells.ts (ou équivalent)
- src/Brain/TurnObservation.ts
- tests/
- docs/observation-et-faisceau.md

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- un commit `perf(...)` par économie, chacun avec sa preuve d'équivalence et son gain chiffré

## Hors périmètre

- La seconde carte du boost de PM : seulement si une puce de PM revient dans l'équipement.

## Critères de fin

- Seule la partie (2) « coordonnées » du constat sur les accesseurs est demandée ici.
- Ne pas optimiser une phase sous 5 % du tour (skill `profil-ops`) : chiffrer d'abord avec l'outil de la fiche 05.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Moteur relu par GET. src/main/resources/polyglot/objects.js : `get x() { return F.getCellX(this.id); }`, `get features() { return feats(F.getWeaponEffects(this.id)); }` ; cases, entités et items sont mis en pool puis gelés (Object.freeze), seul `id` est un champ, aucun cache de x/y ; `me.id` est lui-même un accesseur getEntity (5 ops). polyglot/PolyglotAPIBridge.java, makeProxy : `ai.ops(COSTS[name])` à chaque appel. PolyglotEntityAI.java : opérations = hôte + compteur x 0,6 pour JS ; sort, fill, slice, concat, join, JSON.stringify facturés 1 op par élément. StatementCounter.java : instructions + expressions, prélude exclu. leekscript SystemClass.debug : 1 op par caractère en plus des 100. Coûts relus dans FightFunctions.java et api/function/get-all (5, 5, 15, 125, 31).
Le dépôt public est bien ce qui tourne : j'ai instrumenté une copie de dist pour compter les noeuds d'expression (949 tests sur 956 passent comme sur dist, les 5 échecs lisent src/) et rejoué le tour 1 du combat 55085491 sur sa carte réelle (fight.json) : prepare 44 389 modélisé contre 44 843 au journal (-1 %), cand du niveau 1 50 804 contre 52 552 (-3 %), support 634 contre 640, zones 36 et 17 cases identiques. Sans coût natif, prepare vaudrait 22 500. Tours 2 à 4 (état approché) : hors-planification modélisé 1,01 à 1,23 fois le mesuré.
Parts sur 287 états réels distincts (45 combats, code et équipement actuels) : natif 24,9 % (tout prêt) à 31,1 % (boosts en recharge, total médian 844 k contre 808 k mesurés), coordonnées 11,3 à 14,6 %, items 8,5 à 10,3 %, grille 0,7 %. Observation : 9,4 à 12,1 % du tour ; par paire 581 ops dont 271 natives. Sondes de l'auditeur relancées : mêmes chiffres natifs (109 845, 290 960).
Sites par pile d'appel (96 états) : expectedHealOf 4,2 % du tour, nearestKnownOf 3,8 %, bestRetreat 2,3 %, bestThreat 1,3 + 0,5 %, summonCells 1,1 %.
Impact cité périmé : les 4 tours « carte à 60 % » (55041971, 55041992, 55054681, 55055180) sont des versions antérieures à 681ca8d ; les 33 coupures du combat 55084891 sont des cartes de bulbe (compteur partagé, autre lot).

</details>

<details>
<summary>Constat 2</summary>

Recherche refaite : getReachable n'est appelé que pour me.id (BookTurn.ts:74, TurnObservation.ts:286, EnemyMemory.ts:321) et par displayAccessibleZones (affichage coupé par défaut) ; enemyInputs (EnemyMemory.ts:377) et updateAllyContext (:398) recalculent. getAllyThreatMap, hasHitMe, getProfile, maxKnownWeaponRange n'ont aucun appelant dans src/. Journal du combat de boss 54979777 relu : 11 à 14 alliés de 8 à 150 cases et un ennemi à 347 cases parcourus à chaque tour, dans des tours à 81-86 % des opérations.

</details>

<details>
<summary>Constat 3</summary>

(a) Lu : EnemyMemory.ts:273-277 (refreshReachable par ennemi) puis :377 (computeReachableCells avec ignoreEntityId) ; les deux parcours sont identiques quand ma case est plus loin que ses PM. (b) Lu : les parts de la carte ne sont lues que par BookPlanner.ts:204 et BookEnemyModel.partOf, qui ne lisent que enemyId et damage ; shotCell, weapon, chips ne sont lus que par les tests. Banc bench.mjs relancé : paires 103 396 vers 91 176, lignes de vue 58 537 vers 49 799, 0 carte différente sur 400, parcours identiques 429 fois sur 521. (c) Lu : BulbTurn.ts:32, observeForBulb précède followerPlanning.

</details>
