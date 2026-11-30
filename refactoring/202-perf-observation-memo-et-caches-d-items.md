---
id: "202"
titre: "Deux économies exactes : soin attendu de l'ennemi mémorisé, caractéristiques d'items lues une fois"
couloir: ENN
priorite: P1
moteur: opus
reflexion: high
taille: M
depend_de: [02, 06]
parallele_avec_precedente: non
autres_couloirs: [FSC]
decision_eleveur: prise
etat: a-faire
---
# 202 · Deux économies exactes : soin attendu de l'ennemi mémorisé, caractéristiques d'items lues une fois

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (201) | Non : même couloir, une fiche à la fois. |
| Dépend de | 02, 06 |
| Débloque | aucune |
| Couloir | ENN — Modèle de l'ennemi et carte de danger (`src/Classes/Context/`, `src/Brain/TurnObservation.ts`) |
| Priorité | P1 — à faire d'abord |
| Taille | M (une journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

`expectedHeal` est recalculé à chaque état simulé du faisceau (3,9 à 7,2 % du tour) et les caractéristiques fixes des armes et puces sont relues par des accesseurs natifs facturés à chaque accès. Mémoriser les deux, sans changer aucun calcul.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

Chemins abrégés : `EnemyMemory.ts`, `EnemyProfile.ts`, `ShotPlan.ts` et `ThreatMap.ts` sont sous `src/Classes/Context/` ; `BookBeam.ts`, `BookPlanner.ts` et `BookSummon.ts` sous `src/Classes/Plannification/`. Les autres fichiers cités par leur seul nom sont uniques dans `src/`. « Item » veut dire arme ou puce. « Natif » veut dire : lecture facturée par le jeu à chaque accès (coûts officiels : `features` 125 opérations ; coût, portées, type de lancer, zone, utilisations, recharge de base 15 ; `needsLos` 10 ; `cell.x` et `cell.y` 5).

Les parts « du tour » de cette fiche sont déduites du modèle de coût de l'étude (coûts natifs officiels + 0,6 opération par nœud d'expression JavaScript), validé à 1 à 3 % près sur trois phases journalisées d'un tour réel. Ce ne sont pas des mesures en combat.

### Constat 1 — confirmé, gravité moyenne, effort S

Source : vérification « accesseurs-ops », verdict 2 ; constats d'audit : observation-2.

**Ce qui est établi.** `expectedHealOf` (`EnemyMemory.ts`, lignes 33 à 44) calcule le soin attendu d'un ennemi par une boucle sur ses puces connues. Pour chaque puce elle relit la recharge de base (15 opérations) et les `features` (125 opérations). Le faisceau appelle `EnemyMemory.expectedHeal` (lignes 205 à 208) à chaque état simulé, pour chaque ennemi encore vivant (`BookBeam.ts` ligne 1752, dans `nextState`), et à la préparation (`BookPlanner.ts`, lignes 317 à 319). Or la valeur ne change pas tant que la liste des puces connues ne grandit pas : les caractéristiques d'une puce sont fixes, la sagesse lue est celle de l'identification (`profile.stats.wisdom`), et `knownChips` ne grandit que par `observeChip`.

**Ampleur.**

- Déduit du modèle, sur 287 états réels : 3,9 % du tour en médiane quand tous mes boosts sont prêts (9e décile 9,5 ; maximum 16,4), 7,2 % avec les boosts en recharge (9e décile 12,2 ; maximum 18,7). Une première estimation donnait 6 % pour 5 puces : même ordre de grandeur.
- Déduit du modèle, par pile d'appel sur 96 états réels : c'est le premier site natif du tour, 4,2 % en moyenne (9e décile 7,7 %). Tour 4 rejoué du combat 55085491 (ennemi à 10 puces) : 88 350 opérations natives.
- Mesuré sur un prototype (valeur mémorisée par profil tant que la liste ne grandit pas, sur une copie de `dist/` non conservée) : 949 tests passent comme avant, mêmes plans.

### Constat 2 — confirmé avec corrections, gravité moyenne, effort L

Source : vérification « accesseurs-ops », verdict 1 ; constats d'audit : observation-1.

**Ce qui est établi.** Coordonnées de case, obstacles et caractéristiques d'armes et de puces sont relus par des accesseurs natifs facturés à chaque accès. Le pont JavaScript du moteur ne garde rien en cache, et ses objets (cases, entités, items) sont mis en pool puis gelés : rien ne peut y être rangé. Mais ce natif ne fait que 25 à 31 % des opérations d'un tour (39 % de l'observation) ; le reste est le JavaScript. La part « données fixes » vaut 20 à 25 % du tour ; une première estimation donnait environ 30 %. Elle est surtout dans le faisceau (`expectedHealOf`, `nearestKnownOf`, `bestRetreat`, `summonCells`), pas dans la carte de danger (3 à 5 % du tour, plus de 5 % seulement au-delà d'environ 300 paires).

Ce constat est partagé entre trois fiches. Celle-ci fait la partie « items ». La partie « coordonnées » est à la fiche 207. `nearestKnownOf` et `bestRetreat` sont à la fiche 104.

**Ampleur.** Déduit du modèle :

- accesseurs de données fixes : 20 à 25 % des opérations d'un tour en médiane ;
- items lus une fois par combat : gain atteignable de 7,8 à 9,9 % du tour ;
- coordonnées (hors de cette fiche) : 9 à 12 % si elles deviennent des champs simples de nos propres entrées, environ 3 % seulement derrière des fonctions (un appel coûte 8 nœuds, soit 4,8 opérations, contre 6,2 pour l'accesseur) ;
- trois retouches prototypées plus un instantané des items : 17,5 % du tour (1er décile 12, 9e décile 22), profondeur 3 atteinte dans 203 états au lieu de 160 ;
- sites par pile d'appel (96 états) : `expectedHealOf` 4,2 % du tour, `nearestKnownOf` 3,8 %, `bestRetreat` 2,3 %, `bestThreat` 1,3 + 0,5 %, `summonCells` 1,1 %.

## Travail demandé

Deux commits, dans cet ordre. La fiche 201 doit être intégrée avant de commencer.

### Commit 1 — `perf(observation): mémorise le soin attendu d'un ennemi`

1. Écrire d'abord les tests du commit 1 (section suivante). Voir échouer celui qui compte les lectures.
2. Dans `EnemyMemory.expectedHeal` (lignes 205 à 208), mémoriser la valeur par ennemi, avec le nombre de puces connues au moment du calcul. Rendre la valeur mémorisée tant que `profile.knownChips.length` n'a pas changé ; sinon recalculer avec `expectedHealOf(profile.knownChips, profile.stats.wisdom)`. Le prototype de l'étude rangeait la valeur dans le profil de l'ennemi.
3. Ne pas changer le calcul de `expectedHealOf` : même valeur, au chiffre près.
4. Au passage : `BookBeam.nextState` relit `enemy.enemy.maxLife` (ligne 1751, 15 opérations) pour chaque ennemi à chaque état simulé. Le lire une fois par ennemi, hors de `nextState`. Attention : `BookBeam.ts` est un fichier du couloir FSC (voir « Critères de fin »).
5. Mettre à jour `docs/observation-et-faisceau.md` (section « Passage au tour simulé suivant », phrase sur `EnemyMemory.expectedHeal`) : dire que la valeur est mémorisée par ennemi.
6. Incrémenter `// file version: N` de chaque fichier `.ts` modifié. Ajouter une ligne à `ChangeLog.md` (200 caractères au plus).

### Commit 2 — `perf(observation): caractéristiques d'items lues une fois par combat`

1. Écrire d'abord le test à accesseurs comptés (section suivante). Le voir échouer.
2. Dans `ShotPlan.ts`, ajouter deux lecteurs mémorisés par instance d'item dans une `WeakMap`, sur le modèle de `baseDamageCache` (ligne 8) :
   - `featuresOf(item)` : la liste `item.features` (liste vide si absente) ;
   - `infoOf(item)` : coût, portée minimale et maximale, type de lancer, zone, `needsLos`, `maxUses`, recharge de base (`cooldown`).
3. Remplacer les lectures directes par ces deux lecteurs, dans cet ordre :
   - `featuresOf` d'abord, dans `ShotPlan.ts` (toutes les boucles sur `item.features`) et `EnemyMemory.ts` (`expectedHealOf`, `suspect`, `baseDamage`) : il couvre aussi le soin attendu ;
   - puis `infoOf` dans `ShotPlan.ts` (`maxUsesOf`, `chipUsesOf`, `candidateOf`, `selfHitRadius`) et dans `ThreatMap.ts` (`GeometricShotCells.canHit` lignes 133 à 162, `dominates`, `prepare`, `distanceInfo`, `reachableLevel`, `bestThreat` lignes 1030 à 1043, zone visée lignes 1254 et 1336).
4. Dernière étape, hors du couloir : `summonCells` (`BookSummon.ts`, lignes 336 à 345) relit portées et type de lancer de la puce d'invocation dans sa double boucle. Ce site pèse 1,1 % du tour (déduit du modèle), sous le seuil de 5 % du contrat (section 2) s'il est pris seul, et `BookSummon.ts` est un fichier du couloir FSC. Ne le faire que si la mesure faite après l'étape 3 le justifie ; sinon le laisser et le dire dans la réponse finale.
5. Garder les objets de l'API passés tels quels partout (actions natives, identité des objets).
6. Ne jamais mémoriser un état. Fixe sur un combat : les caractéristiques d'un item. Non fixe : `currentCooldown` et `currentCooldownOf`, l'entité sur une case, la position, les PV, les PT et PM, les effets, l'arme en main, les listes d'armes et de puces d'une entité (`setLoadout` existe).
7. Ne pas écrire de module global à accesseurs fonctionnels : écarté par l'étude.
8. Ne changer aucun calcul. `tests/threat-map-equivalence.test.mjs` et `tests/book-beam-equivalence.test.mjs` doivent passer sans y toucher.
9. Chiffrer le gain, avant et après : nombre de lectures (mesuré par le compteur du test) multiplié par le coût officiel de chaque lecture (déduit) ; en part du tour avec le banc de la fiche 05 s'il est intégré.
10. Écrire dans la ligne `Stratégie:` des deux commits que moins d'opérations ouvre plus souvent le 3e tour simulé : ce n'est pas « aucun changement de comportement » (contrat, section 4).
11. Incrémenter `// file version: N` de chaque fichier `.ts` modifié. Ajouter une ligne à `ChangeLog.md`.

## Tests de régression attendus

- **Commit 1, lectures comptées.** `tests/combat-book-beam.test.mjs` (existe ; le test de la ligne 262 montre comment brancher `healOf: (id) => memory.expectedHeal(id)` sur `planBeam`). Ennemi dont les puces de soin factices ont un accesseur `features` qui compte ses lectures ; `planBeam` à profondeur 3. Attendu : au plus une lecture de `features` par puce. Échoue aujourd'hui : environ 55 lectures par ennemi (chiffre de l'étude).
- **Commit 1, même valeur.** Même fichier. `memory.expectedHeal(id)` rend exactement `expectedHealOf(puces, sagesse)`, au premier appel comme aux suivants. Passe aujourd'hui et doit continuer de passer.
- **Commit 1, puce apprise en cours de combat.** `tests/enemy-memory.test.mjs` (existe). Après `observeChip` d'une puce de soin nouvelle, `expectedHeal` rend la nouvelle valeur, pas l'ancienne. Passe aujourd'hui ; c'est le piège du mémo.
- **Commit 2, accesseurs comptés.** Nouveau fichier proposé : `tests/item-accessors.test.mjs` (n'existe pas). Items factices dont les caractéristiques sont des accesseurs qui incrémentent un compteur ; un tour d'observation complet (`identify`, `update`, `updateReachable`, `updateThreatMap`), puis des appels répétés à `expectedHeal`. Attendu : `features` lu au plus une fois par item. Échoue aujourd'hui (établi par l'étude sur un tour complet ; le compte exact sur ce périmètre n'est pas relevé). Le compteur de `cell.x` appartient à la fiche 207 : ne pas l'exiger ici.
- **Équivalence.** `tests/threat-map-equivalence.test.mjs` et `tests/book-beam-equivalence.test.mjs` (existent) passent inchangés.

## Risques et points d'attention

- **À VÉRIFIER AVANT D'AGIR : le test « un tour complet lit `features` au plus une fois par item » ne peut pas passer avec les seuls fichiers de cette fiche.** Relevé à la relecture : `features` est aussi lu, hors du couloir ENN, dans `BookCatalog.ts`, `BookSummon.ts`, `CombatBook.ts`, `AllySupport.ts`, `TacticalScore.ts` et `ReservePlan.ts` (repli gelé), `OpeningWeapon.ts`, `ChestTrap.ts`, `TeamOrders.ts` et `BulbSummoning.ts`. La version du test écrite ci-dessus est donc bornée au tour d'observation. Lister dans la réponse finale les lecteurs qui restent, sans les modifier.
- **Constat 1.** Risque faible. Seul piège : une puce ajoutée par `observeChip` doit invalider la valeur (clé sur la longueur de la liste).
- **Constat 2, décisions.** À travail égal, aucune décision ne change (prototypes : mêmes cartes, mêmes plans à profondeur égale). Mais moins d'opérations ouvre plus souvent le niveau 3 (seuil de 30 % au commit `791ed05`) : 2 à 7 états sur 287 choisissent un autre plan, plus profond.
- **Constat 2, mémo par instance.** Exact en combat : les items sont des objets uniques du pool du moteur. Dans les tests, cinq endroits modifient un item factice après sa création (`tests/future-position-route.test.mjs` lignes 82, 109 et 110 ; `tests/combat-book-beam.test.mjs` ligne 552 ; `tests/reserve-sequence.test.mjs` ligne 231). Si l'item a déjà été lu, le mémo garde l'ancienne valeur. Dans ce cas, créer l'item avec sa valeur finale, garder l'intention du test et le signaler (contrat, section 5).
- **Repli gelé.** Les fonctions de `ShotPlan.ts` servent aussi au repli gelé (`toCandidate`, `maxUsesOf`, `selfHitRadius`). Une baisse de coût à résultat identique y est permise, rien de plus.
- **Gain propre du commit 2.** La part « items » (8,5 à 10,3 % du tour) contient `expectedHealOf` (4,2 % en moyenne), que le commit 1 retire déjà. Le reste est proche du seuil de 5 % du contrat (déduit). Chiffrer le commit 2 seul, après le commit 1, et dire s'il passe sous le seuil.
- **Ce qui ne concerne pas cette fiche.** L'étude signalait un test à adapter, « enemy hypotheses are replaceable functions » (`tests/combat-book-beam.test.mjs` ligne 286), et des cases factices sans `id` unique. Cela vaut pour les clés par `cell.id` de la partie « coordonnées » (fiches 104 et 207), pas pour les items.
- **Sondes.** `refactoring/sondes/accesseurs-ops/` (`instrument.mjs`, `vworld.mjs`, `replay_turn.mjs`) porte le modèle de coût de l'étude. Ce sont des points de départ non maintenus : chemins absolus à adapter. La fiche 05 en fait un banc réutilisable.

## Fichiers concernés (prévision)

- `src/Classes/Context/EnemyMemory.ts` (`expectedHeal`, lectures de `features`)
- `src/Classes/Context/EnemyProfile.ts` (seulement si la valeur mémorisée est rangée dans le profil)
- `src/Classes/Context/ShotPlan.ts` (`featuresOf`, `infoOf`, lectures remplacées)
- `src/Classes/Context/ThreatMap.ts` (lectures remplacées)
- `src/Classes/Plannification/BookBeam.ts` (couloir FSC : lecture de `maxLife` dans `nextState`)
- `src/Classes/Plannification/BookSummon.ts` (couloir FSC : `summonCells`, seulement si l'étape 4 du commit 2 est faite)
- `tests/combat-book-beam.test.mjs`, `tests/enemy-memory.test.mjs`
- `tests/item-accessors.test.mjs` (nouveau)
- `docs/observation-et-faisceau.md`
- `ChangeLog.md`

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `perf(observation): mémorise le soin attendu d'un ennemi`
- `perf(observation): caractéristiques d'items lues une fois par combat`

## Hors périmètre

- La partie « coordonnées » du constat sur les accesseurs : fiche 207.
- Un module global à accesseurs fonctionnels : écarté.
- `nearestKnownOf` et `bestRetreat`, cités dans le même constat : fiche 104.
- Les lecteurs de caractéristiques d'items des autres couloirs que le constat ne nomme pas (`BookCatalog.ts`, `CombatBook.ts`, `StrengthBoost.ts`, repli gelé, `src/Team/`) : non demandés ici.

## Critères de fin

- Seule la partie (1) « items » du constat sur les accesseurs est demandée ici.
- Équivalence prouvée et gain chiffré comme à la fiche 104.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.
- Sans ouvrir la fiche 104, « comme à la fiche 104 » veut dire : chaque commit prouve l'équivalence (mêmes valeurs sur des mondes aléatoires, à travail égal) ; le gain est chiffré avant et après, avec son étiquette ; le message de commit dit que moins d'opérations ouvre plus souvent le niveau 3.
- Touche `BookBeam.ts` et, si l'étape est faite, `BookSummon.ts`, deux fichiers du couloir FSC : ne pas intégrer pendant qu'une fiche FSC est en cours d'intégration.

## À trancher par l'éleveur

Faut-il garder dans cette fiche ENN les deux retouches qui touchent des fichiers du livre (BookBeam.ts et BookSummon.ts), pour un gain faible, ou les retirer ?

**Recommandation de l'étude.** Les retirer : gain faible pour un fichier d'un autre couloir.

**Décision de l'éleveur (30 novembre 2026).** Recommandation acceptée.

L'agent applique cette décision. Si elle contredit une étape de « Travail demandé », la décision l'emporte et il le dit dans sa réponse.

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
