---
id: "202"
titre: "Deux économies exactes : soin attendu de l'ennemi mémorisé, caractéristiques d'items lues une fois"
couloir: ENN
priorite: P1
moteur: opus
reflexion: high
taille: S
depend_de: [201]
parallele_avec_precedente: non
etat: a-faire
---
# 202 · Deux économies exactes : soin attendu de l'ennemi mémorisé, caractéristiques d'items lues une fois

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (201) | Non : même couloir que 201. |
| Dépend de | 201 |
| Débloque | 203 |
| Couloir | ENN — Modèle de l'ennemi et carte de danger (`src/Classes/Context/`, `src/Brain/TurnObservation.ts`) |
| Priorité | P1 — à faire d'abord |
| Taille | S (moins d'une demi-journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

`expectedHeal` est recalculé à chaque état simulé du faisceau (3,9 à 7,2 % du tour) et les caractéristiques fixes des armes et puces sont relues par des accesseurs natifs facturés à chaque accès. Mémoriser les deux, sans changer aucun calcul.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

### Constat 1 — confirmé, gravité moyenne, effort S

Source : vérification « accesseurs-ops », verdict 2 ; constats d'audit : observation-2.

**Ce qui est établi.** expectedHealOf recalcule à chaque état simulé du faisceau une valeur constante sur le combat, en relisant le cooldown (15 ops) et les features (125 ops) de chaque puce connue de l'ennemi.

**Ampleur.** MODÉLISÉ sur 287 états réels : 3,9 % du tour en médiane quand tous mes boosts sont prêts (p90 9,5, max 16,4), 7,2 % avec les boosts en recharge (p90 12,2, max 18,7). L'auditeur déduisait 6 % pour 5 puces : même ordre de grandeur.

### Constat 2 — confirmé avec corrections, gravité moyenne, effort L

Source : vérification « accesseurs-ops », verdict 1 ; constats d'audit : observation-1.

**Ce qui est établi.** Coordonnées de case, obstacles et caractéristiques d'armes et de puces sont relus par des accesseurs natifs facturés à chaque accès (cell.x et cell.y 5 ops, portées et type de lancer 15, features 125) : vrai. Mais ce natif ne fait que 25 à 31 % des opérations d'un tour (39 % de l'observation) ; le reste est le JavaScript, facturé 0,6 par noeud d'expression. La part « données fixes » vaut 20 à 25 % du tour, pas environ 30 %, et elle est surtout dans le faisceau (expectedHealOf, nearestKnownOf, bestRetreat, summonCells), pas dans la carte de danger (3 à 5 % du tour, plus de 5 % seulement au-delà d'environ 300 paires).

**Ampleur.** MODÉLISÉ (monde instrumenté validé à 1-3 % sur trois phases journalisées d'un tour réel) : accesseurs de données fixes = 20 à 25 % des opérations d'un tour en médiane. Gain atteignable : items lus une fois par combat 7,8 à 9,9 % du tour ; coordonnées 9 à 12 % si elles deviennent des champs simples de nos propres entrées, environ 3 % seulement derrière des fonctions cx(cell) et cy(cell) (un appel coûte 8 noeuds, soit 4,8 ops, contre 6,2 pour l'accesseur). Trois retouches prototypées + instantané des items : 17,5 % du tour (p10 12, p90 22), profondeur 3 atteinte dans 203 états au lieu de 160. Carte de danger seule : 3 à 5 %. SUPPOSÉ par l'auditeur : 30 %.

## Travail demandé

**Pour le constat 1.** Mémoriser la valeur dans EnemyMemory.expectedHeal (invalidée quand knownChips.length change). Un cache `featuresOf` l'absorbe en grande partie, mais le mémo reste plus simple et retire aussi la boucle. Au passage, lire maxLife une fois par ennemi hors de nextState.

**Pour le constat 2.** Pas de module global à accesseurs fonctionnels. (1) Items : dans ShotPlan.ts, `featuresOf(item)` et `infoOf(item)` (coût, portées, type de lancer, zone, needsLos, maxUses, cooldown de base) mémorisés par instance dans une WeakMap, comme baseDamageCache ; les objets de l'API restent passés tels quels (actions natives, identité, currentCooldown qui est un état). (2) Coordonnées : champs x et y posés sur nos entrées là où le parcours les connaît déjà (ReachableCell, ZoneCell, KnownDanger) et clés par cell.id (ReachableCells.byKey, ThreatMap.byKey, known, cache de ligne de vue) ; les objets Cell sont gelés, rien ne peut y être rangé. Fixe sur un combat : id vers (x, y), obstacles, caractéristiques d'un item. Non fixe : entité sur une case, position, PV, PT et PM, effets, recharge courante, arme en main, listes d'armes et de puces (setLoadout existe). Ordre : nearestKnownOf ; featuresOf (couvre expectedHeal) ; bestRetreat ; infos d'items dans summonCells et ThreatMap, tableaux sx/sy des cases de tir ; géométrie du faisceau ; parcours en largeur.

## Tests de régression attendus

- **Constat 1.** Puces factices dont le getter `features` compte ses lectures : après un planBeam à profondeur 3, au plus une lecture par puce (aujourd'hui environ 55 par ennemi), et valeur égale à expectedHealOf.
- **Constat 2.** Monde de test à accesseurs comptés (getters qui incrémentent un compteur) : un tour complet lit `features` au plus une fois par item et `cell.x` au plus un nombre borné de fois ; échoue aujourd'hui. tests/threat-map-equivalence.test.mjs et tests/book-beam-equivalence.test.mjs doivent passer inchangés.

## Risques et points d'attention

- **Constat 1.** Faible. Seul piège : une puce ajoutée par observeChip doit invalider la valeur (clé sur la longueur de la liste).
- **Constat 2.** À travail égal, aucune décision ne change (prototypes : mêmes cartes, mêmes plans à profondeur égale). Mais moins d'opérations ouvre plus souvent le niveau 3 (seuil de 30 %) : 2 à 7 états sur 287 choisissent un autre plan, plus profond ; la ligne Stratégie du commit ne peut donc pas dire « aucun changement de comportement ». Clés par id : des cases factices de test sans id unique se confondraient ; un test (« enemy hypotheses are replaceable functions ») est à adapter. WeakMap par instance : exact car les items sont des singletons du pool.

## Fichiers concernés (prévision)

- src/Classes/Context/EnemyMemory.ts
- src/Classes/Context/ShotPlan.ts
- tests/
- docs/observation-et-faisceau.md

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `perf(observation): mémorise le soin attendu d'un ennemi`
- `perf(observation): caractéristiques d'armes et de puces lues une fois par combat`

## Hors périmètre

- La partie « coordonnées » du constat sur les accesseurs : fiche 207.
- Un module global à accesseurs fonctionnels : écarté.

## Critères de fin

- Seule la partie (1) « items » du constat sur les accesseurs est demandée ici.
- Équivalence prouvée et gain chiffré comme à la fiche 104.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Lu : src/Classes/Context/EnemyMemory.ts:33-45 et 205-208, appelé par BookBeam.ts:1752 (nextState, pour chaque ennemi blessé) et BookPlanner.ts:317-319 ; knownChips ne grandit que par observeChip, la sagesse lue est celle de l'identification. Pile d'appel sur 96 états réels : c'est le premier site natif du tour, 4,2 % en moyenne (p90 7,7 %) ; tour 4 rejoué du combat 55085491 (ennemi à 10 puces) : 88 350 ops natives. Prototype (valeur mémorisée par profil tant que la liste ne grandit pas) sur une copie de dist : 949 tests passent comme avant, mêmes plans.

</details>

<details>
<summary>Constat 2</summary>

Moteur relu par GET. src/main/resources/polyglot/objects.js : `get x() { return F.getCellX(this.id); }`, `get features() { return feats(F.getWeaponEffects(this.id)); }` ; cases, entités et items sont mis en pool puis gelés (Object.freeze), seul `id` est un champ, aucun cache de x/y ; `me.id` est lui-même un accesseur getEntity (5 ops). polyglot/PolyglotAPIBridge.java, makeProxy : `ai.ops(COSTS[name])` à chaque appel. PolyglotEntityAI.java : opérations = hôte + compteur x 0,6 pour JS ; sort, fill, slice, concat, join, JSON.stringify facturés 1 op par élément. StatementCounter.java : instructions + expressions, prélude exclu. leekscript SystemClass.debug : 1 op par caractère en plus des 100. Coûts relus dans FightFunctions.java et api/function/get-all (5, 5, 15, 125, 31).
Le dépôt public est bien ce qui tourne : j'ai instrumenté une copie de dist pour compter les noeuds d'expression (949 tests sur 956 passent comme sur dist, les 5 échecs lisent src/) et rejoué le tour 1 du combat 55085491 sur sa carte réelle (fight.json) : prepare 44 389 modélisé contre 44 843 au journal (-1 %), cand du niveau 1 50 804 contre 52 552 (-3 %), support 634 contre 640, zones 36 et 17 cases identiques. Sans coût natif, prepare vaudrait 22 500. Tours 2 à 4 (état approché) : hors-planification modélisé 1,01 à 1,23 fois le mesuré.
Parts sur 287 états réels distincts (45 combats, code et équipement actuels) : natif 24,9 % (tout prêt) à 31,1 % (boosts en recharge, total médian 844 k contre 808 k mesurés), coordonnées 11,3 à 14,6 %, items 8,5 à 10,3 %, grille 0,7 %. Observation : 9,4 à 12,1 % du tour ; par paire 581 ops dont 271 natives. Sondes de l'auditeur relancées : mêmes chiffres natifs (109 845, 290 960).
Sites par pile d'appel (96 états) : expectedHealOf 4,2 % du tour, nearestKnownOf 3,8 %, bestRetreat 2,3 %, bestThreat 1,3 + 0,5 %, summonCells 1,1 %.
Impact cité périmé : les 4 tours « carte à 60 % » (55041971, 55041992, 55054681, 55055180) sont des versions antérieures à 681ca8d ; les 33 coupures du combat 55084891 sont des cartes de bulbe (compteur partagé, autre lot).

</details>
