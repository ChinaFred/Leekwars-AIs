---
id: "105"
titre: "Les tours simulés partent des PT et PM pleins, pas de ce qu'il me reste"
couloir: FSC
priorite: P1
moteur: opus
reflexion: medium
taille: S
depend_de: [104]
parallele_avec_precedente: non
etat: a-faire
---
# 105 · Les tours simulés partent des PT et PM pleins, pas de ce qu'il me reste

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **moyen (`medium`)** |
| Parallèle avec la fiche précédente (104) | Non : même couloir. |
| Dépend de | 104 |
| Débloque | 106, 115 |
| Couloir | FSC — Livre et faisceau (`src/Classes/Plannification/Book*.ts`, `CombatBook.ts`, `AllySupport.ts`, `StrengthBoost.ts`) |
| Priorité | P1 — à faire d'abord |
| Taille | S (moins d'une demi-journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Les tours simulés 2 et 3 reçoivent les PT et PM restants au moment du plan : après la salutation du tour 1 (1 PT), ils sont simulés avec 9 PT au lieu de 10. Les faire partir du total de l'entité, boosts actifs retranchés.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

### Constat 1 — confirmé, gravité moyenne, effort S

Source : vérification « tours-simules », verdict 2 ; constats d'audit : objectifs-en-combat-5.

**Ce qui est établi.** Les tours simulés reçoivent les PT et PM RESTANTS au moment du plan (`base.tp = me.tp - boosts actifs`). Au tour 1 la salutation a déjà coûté 1 PT : les tours 2 et 3 sont simulés avec 9 PT au lieu de 10 (11 au lieu de 12 après motivation). Même défaut après le tir ou la fuite du piège du coffre. Confirmé tel quel ; il couvre aussi le 2e point de faisceau-17.

**Ampleur.** MESURÉ : tous les tours 1 (99 sur 99). Or 97 plans de tour 1 sur 99 sont sans tir, dont 87 avec au moins un boost : le choix du boost d'ouverture est jugé sur un tour 2 amputé d'un PT. Dans 17 tours 1 sur 99, deux ouvertures différentes sont à égalité en tête du faisceau. DÉDUIT : environ 23 dégâts au tour 2 du combat 55085491. Hors tour 1 : seulement les tours du piège du coffre.

## Travail demandé

**Pour le constat 1.** Dans `catalogFor` : `base.tp = (me.maxTP ?? me.tp) - boosts de PT actifs` et `base.mp = (me.maxMP ?? me.mp) - boosts de PM actifs`. L'état racine garde `me.tp` et `me.mp`. Dimensionner aussi le livre sur ce total : `bookFor` et `bookTp` (BookCatalog.ts:91-98) lisent `me.tp`, et une lecture au-delà de `book.maxTp` est tronquée sans bruit (CombatBook.ts:501). Correction de modèle, sans seuil.

## Tests de régression attendus

- **Constat 1.** `me.tp` 9, `maxTP` 10, motivation prête : l'état du tour 2 simulé (`steps[1].plan.state.tp`) doit valoir 10 sans motivation et 10 + gain avec ; le meilleur enchaînement doit pouvoir lire un combo de 10 PT au tour 2. Même test pour `mp` après une dépense de PM.

## Risques et points d'attention

- **Constat 1.** Faible. `maxTP` contient les boosts actifs (objects.js:296) : il faut bien retrancher `removed.tp`. Les mondes de test sans `maxTP` retombent sur `me.tp`. Les scores des tours 1 changent : valeurs de référence des tests à revoir.

## Fichiers concernés (prévision)

- src/Classes/Plannification/BookCatalog.ts
- src/Classes/Plannification/CombatBook.ts
- tests/
- docs/strategies.md

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `fix(livre): les tours simulés partent des PT et PM pleins`

## Hors périmètre

- Déplacer la salutation après le plan : fiche 306.

## Critères de fin

- Test : après 1 PT dépensé avant le plan, le tour simulé 2 lit un combo à 10 PT.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

MOTEUR, relu : classes/EntityClass.java, `say` fait `useTP(1)` avant même la limite de 2 par tour ; state/Entity.java:766-780, `getTP() = getTotalTP() - usedTP` ; src/main/resources/polyglot/objects.js:295-296, `tp` = reste, `maxTP` = getTotalTP (boosts actifs compris).
CODE : src/Brain/BookTurn.ts:57 (salutation) et :70 (coffre) avant le plan (:85) ; BookCatalog.ts:155-156 ; BookBeam.ts:1764-1765. Trois lecteurs de `base.tp` : l'état suivant, `idleBoostCredit` (BookBeam.ts:1658) et `allyTurnDamage` (BookPlanner.ts:271).
JOURNAUX (tp9.py, 99 tours 1 de Kassbi, 9 versions) :
- 9 PT au plan dans 99 cas sur 99, un `say` avant toute action dans 99 cas sur 99, 10, 12 ou 13 PT en fin de tour ;
- faisceaux du tour 1 : sans motivation, le combo du tour 2 simulé ne coûte jamais 10 PT (maximum 9, 73 nœuds) ; avec motivation, jamais 12 (maximum 11, 78 nœuds) ;
- témoin, faisceaux des tours 2 et suivants : 490 nœuds à 10 PT et 171 nœuds à 12 PT ;
- tour 2 réel : 26 tours à 12 PT sur 12 utilisés.

</details>
