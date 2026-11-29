---
id: "05"
titre: "Mesurer le coût en opérations hors ligne et retirer les aides de mesure mortes"
couloir: PREP
priorite: P2
moteur: opus
reflexion: high
taille: M
depend_de: []
parallele_avec_precedente: oui
etat: a-faire
---
# 05 · Mesurer le coût en opérations hors ligne et retirer les aides de mesure mortes

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (04) | Oui. |
| Dépend de | aucune |
| Débloque | 207 |
| Couloir | PREP — Préparation : mesure, outillage, documents (fiches toutes parallèles entre elles) |
| Priorité | P2 — après les premières mesures |
| Taille | M (une journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Rendre réutilisable le modèle de coût validé pendant l'étude (coûts natifs officiels + 0,6 par nœud d'expression, écart de 1 à 3 % sur trois phases d'un tour réel) pour qu'une fiche de performance chiffre son gain avant et après sans combat. Retirer les aides de mesure que plus rien n'appelle et réécrire le skill `profil-ops` autour des lignes de journal réelles.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

### Constat 1 — confirmé, gravité mineure, effort S

Source : vérification « accesseurs-ops », verdict 10 ; constats d'audit : mesures-ops-15.

**Ce qui est établi.** La classe Operations et les fonctions debugBeginTurn, debugEndTurn, debugSet, debugMap ne sont appelées par aucun code de combat, alors que le skill profil-ops présente la classe comme l'outil de mesure par phase.

**Ampleur.** Aucun effet en combat. Prouvé par lecture.

### Constat 2 — confirmé avec corrections, gravité moyenne, effort L

Source : vérification « accesseurs-ops », verdict 1 ; constats d'audit : observation-1.

**Ce qui est établi.** Coordonnées de case, obstacles et caractéristiques d'armes et de puces sont relus par des accesseurs natifs facturés à chaque accès (cell.x et cell.y 5 ops, portées et type de lancer 15, features 125) : vrai. Mais ce natif ne fait que 25 à 31 % des opérations d'un tour (39 % de l'observation) ; le reste est le JavaScript, facturé 0,6 par noeud d'expression. La part « données fixes » vaut 20 à 25 % du tour, pas environ 30 %, et elle est surtout dans le faisceau (expectedHealOf, nearestKnownOf, bestRetreat, summonCells), pas dans la carte de danger (3 à 5 % du tour, plus de 5 % seulement au-delà d'environ 300 paires).

**Ampleur.** MODÉLISÉ (monde instrumenté validé à 1-3 % sur trois phases journalisées d'un tour réel) : accesseurs de données fixes = 20 à 25 % des opérations d'un tour en médiane. Gain atteignable : items lus une fois par combat 7,8 à 9,9 % du tour ; coordonnées 9 à 12 % si elles deviennent des champs simples de nos propres entrées, environ 3 % seulement derrière des fonctions cx(cell) et cy(cell) (un appel coûte 8 noeuds, soit 4,8 ops, contre 6,2 pour l'accesseur). Trois retouches prototypées + instantané des items : 17,5 % du tour (p10 12, p90 22), profondeur 3 atteinte dans 203 états au lieu de 160. Carte de danger seule : 3 à 5 %. SUPPOSÉ par l'auditeur : 30 %.

## Travail demandé

**Pour le constat 1.** Retirer ces aides et leurs tests, et réécrire le skill autour des lignes `[Book] ops` et `[Observe] ops` ; ou s'en servir une fois pour la ligne d'observation, puis trancher.

**Pour le constat 2.** Pas de module global à accesseurs fonctionnels. (1) Items : dans ShotPlan.ts, `featuresOf(item)` et `infoOf(item)` (coût, portées, type de lancer, zone, needsLos, maxUses, cooldown de base) mémorisés par instance dans une WeakMap, comme baseDamageCache ; les objets de l'API restent passés tels quels (actions natives, identité, currentCooldown qui est un état). (2) Coordonnées : champs x et y posés sur nos entrées là où le parcours les connaît déjà (ReachableCell, ZoneCell, KnownDanger) et clés par cell.id (ReachableCells.byKey, ThreatMap.byKey, known, cache de ligne de vue) ; les objets Cell sont gelés, rien ne peut y être rangé. Fixe sur un combat : id vers (x, y), obstacles, caractéristiques d'un item. Non fixe : entité sur une case, position, PV, PT et PM, effets, recharge courante, arme en main, listes d'armes et de puces (setLoadout existe). Ordre : nearestKnownOf ; featuresOf (couvre expectedHeal) ; bestRetreat ; infos d'items dans summonCells et ThreatMap, tableaux sx/sy des cases de tir ; géométrie du faisceau ; parcours en largeur.

## Tests de régression attendus

- **Constat 1.** Aucun test de comportement ; `npm run agents:sync` après la mise à jour du skill.
- **Constat 2.** Monde de test à accesseurs comptés (getters qui incrémentent un compteur) : un tour complet lit `features` au plus une fois par item et `cell.x` au plus un nombre borné de fois ; échoue aujourd'hui. tests/threat-map-equivalence.test.mjs et tests/book-beam-equivalence.test.mjs doivent passer inchangés.

## Risques et points d'attention

- **Constat 1.** Nul.
- **Constat 2.** À travail égal, aucune décision ne change (prototypes : mêmes cartes, mêmes plans à profondeur égale). Mais moins d'opérations ouvre plus souvent le niveau 3 (seuil de 30 %) : 2 à 7 états sur 287 choisissent un autre plan, plus profond ; la ligne Stratégie du commit ne peut donc pas dire « aucun changement de comportement ». Clés par id : des cases factices de test sans id unique se confondraient ; un test (« enemy hypotheses are replaceable functions ») est à adapter. WeakMap par instance : exact car les items sont des singletons du pool.

## Fichiers concernés (prévision)

- scripts/bench/ (outil de coût)
- src/Toolbox/Debug.ts (aides mortes)
- tests/ correspondants
- .claude/skills/profil-ops/SKILL.md

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `build(banc): modèle de coût en opérations hors ligne`
- `refactor(outils): retire les aides de mesure sans appelant` (aucun changement de comportement)

## Hors périmètre

- Les optimisations elles-mêmes : fiches 104, 202 et 207.
- Seule la partie « outil » du constat sur les accesseurs est à faire ici.

## Critères de fin

- L'outil donne, pour un état rejoué, les opérations par phase et la part native, et annonce son écart mesuré sur un tour réel journalisé.
- Point de départ : `refactoring/sondes/accesseurs-ops/` (`instrument.mjs`, `vworld.mjs`, `replay_turn.mjs`, `batch.py`).
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Recherche refaite dans src/ hors archive : seules les définitions de src/Toolbox/Debug.ts:138-201 ; les appels sont dans tests/marker, toolbox, logging et logging-policy. .claude/skills/profil-ops/SKILL.md lignes 15 et 19 renvoie à cette classe et à `--grep "# Operations"`.

</details>

<details>
<summary>Constat 2</summary>

Moteur relu par GET. src/main/resources/polyglot/objects.js : `get x() { return F.getCellX(this.id); }`, `get features() { return feats(F.getWeaponEffects(this.id)); }` ; cases, entités et items sont mis en pool puis gelés (Object.freeze), seul `id` est un champ, aucun cache de x/y ; `me.id` est lui-même un accesseur getEntity (5 ops). polyglot/PolyglotAPIBridge.java, makeProxy : `ai.ops(COSTS[name])` à chaque appel. PolyglotEntityAI.java : opérations = hôte + compteur x 0,6 pour JS ; sort, fill, slice, concat, join, JSON.stringify facturés 1 op par élément. StatementCounter.java : instructions + expressions, prélude exclu. leekscript SystemClass.debug : 1 op par caractère en plus des 100. Coûts relus dans FightFunctions.java et api/function/get-all (5, 5, 15, 125, 31).
Le dépôt public est bien ce qui tourne : j'ai instrumenté une copie de dist pour compter les noeuds d'expression (949 tests sur 956 passent comme sur dist, les 5 échecs lisent src/) et rejoué le tour 1 du combat 55085491 sur sa carte réelle (fight.json) : prepare 44 389 modélisé contre 44 843 au journal (-1 %), cand du niveau 1 50 804 contre 52 552 (-3 %), support 634 contre 640, zones 36 et 17 cases identiques. Sans coût natif, prepare vaudrait 22 500. Tours 2 à 4 (état approché) : hors-planification modélisé 1,01 à 1,23 fois le mesuré.
Parts sur 287 états réels distincts (45 combats, code et équipement actuels) : natif 24,9 % (tout prêt) à 31,1 % (boosts en recharge, total médian 844 k contre 808 k mesurés), coordonnées 11,3 à 14,6 %, items 8,5 à 10,3 %, grille 0,7 %. Observation : 9,4 à 12,1 % du tour ; par paire 581 ops dont 271 natives. Sondes de l'auditeur relancées : mêmes chiffres natifs (109 845, 290 960).
Sites par pile d'appel (96 états) : expectedHealOf 4,2 % du tour, nearestKnownOf 3,8 %, bestRetreat 2,3 %, bestThreat 1,3 + 0,5 %, summonCells 1,1 %.
Impact cité périmé : les 4 tours « carte à 60 % » (55041971, 55041992, 55054681, 55055180) sont des versions antérieures à 681ca8d ; les 33 coupures du combat 55084891 sont des cartes de bulbe (compteur partagé, autre lot).

</details>
