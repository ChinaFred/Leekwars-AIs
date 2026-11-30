---
id: "105"
titre: "Les tours simulés partent des PT et PM pleins, pas de ce qu'il me reste"
couloir: FSC
priorite: P2
moteur: sonnet
reflexion: high
taille: S
depend_de: [02, 06]
parallele_avec_precedente: non
autres_couloirs: []
decision_eleveur: non
etat: a-faire
---
# 105 · Les tours simulés partent des PT et PM pleins, pas de ce qu'il me reste

| | |
|---|---|
| Moteur | **Sonnet** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (104) | Non : même couloir, une fiche à la fois. |
| Dépend de | 02, 06 |
| Débloque | 115 |
| Couloir | FSC — Livre et faisceau (`src/Classes/Plannification/Book*.ts`, `CombatBook.ts`, `AllySupport.ts`, `StrengthBoost.ts`) |
| Priorité | P2 — après les premières mesures |
| Taille | S (moins d'une demi-journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Les tours simulés 2 et 3 reçoivent les PT et PM restants au moment du plan : après la salutation du tour 1 (1 PT), ils sont simulés avec 9 PT au lieu de 10. Les faire partir du total de l'entité, boosts actifs retranchés.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

Chemins abrégés : `BookCatalog.ts`, `BookBeam.ts`, `BookPlanner.ts` et `CombatBook.ts` sont sous `src/Classes/Plannification/`, `BookTurn.ts` sous `src/Brain/`. Les fichiers du moteur officiel se lisent à l'adresse donnée par le contrat (section 7). « Relecture » désigne un essai fait le 29 novembre 2026 sur une copie de `dist/` modifiée hors du dépôt (non conservée) : les tests de cette fiche le refont.

### Constat 1 — confirmé, gravité moyenne, effort S

Source : vérification « tours-simules », verdict 2 ; constats d'audit : objectifs-en-combat-5.

**Ce qui est établi.** `catalogFor` calcule mes PT et PM « de base » à partir de ce qu'il me reste au moment du plan : `base.tp = me.tp − boosts de PT actifs` et `base.mp = me.mp − boosts de PM actifs` (`BookCatalog.ts:155-156`). `nextState` donne ces valeurs aux tours simulés 2 et 3 (`BookBeam.ts:1764-1765`). Or `me.tp` est un reste : au tour 1, la salutation (`BookTurn.ts:57`) a déjà coûté 1 PT avant le plan (ligne 85). Les tours 2 et 3 sont donc simulés avec 9 PT au lieu de 10 (11 au lieu de 12 après motivation). Même défaut après le tir ou la fuite du piège du coffre (`springChestTrap`, `BookTurn.ts:70`). `base.tp` a deux autres lecteurs, faussés de la même façon : `idleBoostCredit` (`BookBeam.ts:1658`) et mes dégâts par tour « à PT pleins » dans la valeur d'un bulbe (`allyTurnDamage`, `BookPlanner.ts:271`). Le même défaut avait été signalé une seconde fois dans l'étude (constat d'audit faisceau-17, 2e point) : cette fiche le couvre.

Côté moteur, relu : `say` fait `useTP(1)` avant même la limite de 2 par tour (`classes/EntityClass.java`) ; `getTP()` vaut `getTotalTP() − usedTP` (`state/Entity.java:766-780`) ; dans le pont JavaScript, `tp` est le reste et `maxTP` le total, boosts actifs compris (`src/main/resources/polyglot/objects.js:295-296`).

**Ampleur.** MESURÉ (`refactoring/sondes/tours-simules/tp9.py`, 99 tours 1 de Kassbi sur 9 versions) : 9 PT au plan dans 99 cas sur 99, un `say` avant toute action dans 99 cas sur 99. Dans les faisceaux du tour 1, le combo du tour 2 simulé ne coûte jamais 10 PT sans motivation (maximum 9, 73 nœuds) ni 12 avec motivation (maximum 11, 78 nœuds) ; témoin, aux tours 2 et suivants : 490 nœuds à 10 PT et 171 à 12 PT ; au tour 2 réel, 26 tours emploient 12 PT sur 12. Or 97 plans de tour 1 sur 99 sont sans tir, dont 87 avec au moins un boost : le choix du boost d'ouverture est jugé sur un tour 2 amputé d'un PT. Dans 17 tours 1 sur 99, deux ouvertures différentes sont à égalité en tête du faisceau. DÉDUIT : environ 23 dégâts au tour 2 du combat 55085491. Hors tour 1 : seulement les tours du piège du coffre.

## Travail demandé

Un seul commit : `fix(livre): les tours simulés partent des PT et PM pleins`. C'est une correction de modèle, sans seuil.

1. Écrire les tests de la section suivante dans `tests/combat-book-beam.test.mjs` et les voir échouer.
2. Dans `catalogFor` (`BookCatalog.ts:155-156`), partir du total de l'entité : `base.tp = max(0, (me.maxTP ?? me.tp) − removed.tp)` et `base.mp = max(0, (me.maxMP ?? me.mp) − removed.mp)`. `maxTP` et `maxMP` contiennent les boosts actifs : il faut bien retrancher `removed.tp` et `removed.mp`, comme aujourd'hui.
3. Ne pas toucher à l'état racine : `root` garde `tp: me.tp` et `mp: me.mp` (`BookPlanner.ts:208`). Le tour joué part de ce qu'il me reste vraiment.
4. Dimensionner le livre sur le même total. `bookTp` et `bookFor` (`BookCatalog.ts:91-98`) lisent `me.tp + tpGain` : les faire partir de `me.maxTP ?? me.tp`, sans jamais descendre sous `me.tp`. Sans cela, une lecture de table au-delà de `book.maxTp` est ramenée à `maxTp` sans bruit (`CombatBook.ts:501`). Relecture : avec 5 PT restants pour un total de 10, le livre est construit à 5 PT si ce point est oublié.
5. Ne pas modifier `CombatBook.ts` : la borne de la ligne 501 reste, c'est la taille du livre qui change.
6. Documents, dans le même commit : `docs/observation-et-faisceau.md`, section « Passage au tour simulé suivant » (d'où viennent les PT et PM d'un tour simulé) ; `docs/strategies.md`, section « Livre », si une phrase le dit autrement. `docs/strategies.md` est à 250 lignes pour un budget de 250 : modifier en place, ne pas ajouter de ligne.
7. Incrémenter `// file version: N` de `BookCatalog.ts`, ajouter une ligne à `ChangeLog.md`.

## Tests de régression attendus

Tous dans `tests/combat-book-beam.test.mjs` (existe). L'aide `world` du fichier ne donne pas `maxTP` ni `maxMP` : les poser sur `w.me` après la création du monde. `steps[1].plan.state` est l'état de départ du tour 2 simulé.

- **PT, sans boost.** `me.tp` 9, `me.maxTP` 10, profondeur 2. Attendu : `best.steps[1].plan.state.tp` vaut 10, et le tour 2 peut lire un combo de 10 PT (par exemple une arme à 4 PT et une puce à 6 PT), impossible à 9 PT. Échoue aujourd'hui : 9 PT (relecture).
- **PT, avec motivation.** Même monde, motivation prête. Attendu : après une motivation lancée au tour 1, le tour 2 part de 10 + gain (14 avec la motivation à +4 du fichier). Échoue aujourd'hui : 13 (relecture).
- **PM.** `me.mp` 2, `me.maxMP` 3 (un PM dépensé avant le plan). Attendu : `steps[1].plan.state.mp` vaut 3, et l'état racine garde 2. Échoue aujourd'hui : 2 (relecture).
- **Taille du livre.** `me.tp` 5, `me.maxTP` 10. Attendu : `run.catalog.book.maxTp` ≥ 10 et le tour 2 lit un combo de 10 PT. Test ajouté à la relecture : il échoue si l'étape 4 est oubliée.
- **Sans `maxTP`.** Un monde sans `maxTP` ni `maxMP` donne le même résultat qu'avant (repli sur `me.tp` et `me.mp`) : les tests existants le couvrent.

## Risques et points d'attention

- **À VÉRIFIER AVANT D'AGIR : la fiche d'origine annonçait « les scores des tours 1 changent : valeurs de référence des tests à revoir ».** Vu à la relecture : avec le correctif (étapes 2 et 4), aucun test existant ne change, 962 sur 962. Aucun monde de test ne donne `maxTP` à celui qui planifie, donc tous retombent sur `me.tp`. Si un test existant change quand même, s'arrêter et comprendre pourquoi avant de régénérer une valeur.
- **Risque : faible.** `maxTP` contient les boosts actifs (`objects.js:296`, `getStat` = base + boosts) : oublier de retrancher `removed.tp` compterait un boost deux fois.
- **Après la fiche 104.** Elle aura modifié `bookFor` (un livre gardé par entité) : relire la fonction, ses lignes auront bougé. Garder la règle qui reconstruit le livre quand son `maxTp` est trop petit.
- **Plan du chef pour un allié.** `viewOf` (`src/Team/TeamPlans.ts:177-186`) fabrique un `Me` sans `maxTP`, avec `tp` déjà égal au total de l'allié : le repli sur `me.tp` y donne la bonne valeur. Ne pas toucher à ce fichier (couloir EQP).
- **Lien avec la fiche 306.** Elle déplace la salutation après le plan : une fois intégrée, le plan du tour 1 voit 10 PT et le symptôme du tour 1 disparaît. Cette correction reste nécessaire pour tout PT ou PM dépensé avant le plan (piège du coffre). Les tests ci-dessus posent `tp` et `maxTP` directement : ils ne dépendent pas de la salutation.
- **En combat.** Les notes des tours 1 changent (un PT de plus aux tours simulés) : le choix du boost d'ouverture peut changer. À regarder dans les prochains combats : les PT du combo du tour 2 simulé dans les lignes `[Book] beam` du tour 1 (aujourd'hui jamais 10 sans motivation, jamais 12 avec).
- **Sonde.** `refactoring/sondes/tours-simules/tp9.py` est un point de départ non maintenu : il lit un fichier intermédiaire (`turns.pkl`) et des données d'API qui n'ont pas été conservés.

## Fichiers concernés (prévision)

- `src/Classes/Plannification/BookCatalog.ts` (`catalogFor`, `bookFor`, `bookTp`)
- `tests/combat-book-beam.test.mjs`
- `docs/observation-et-faisceau.md`
- `docs/strategies.md` (si une phrase décrit les PT des tours simulés)
- `ChangeLog.md`

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `fix(livre): les tours simulés partent des PT et PM pleins`

## Hors périmètre

- Déplacer la salutation après le plan : fiche 306.
- Modifier `CombatBook.ts` : la fiche d'origine le citait pour la borne de lecture de la ligne 501 ; aucun changement n'y est nécessaire.

## Critères de fin

- Test : après 1 PT dépensé avant le plan, le tour simulé 2 lit un combo à 10 PT.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.
- L'état racine garde `me.tp` et `me.mp` ; le livre est dimensionné sur le total.
- Aucun fichier d'un autre couloir n'est touché.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

MOTEUR, relu : classes/EntityClass.java, `say` fait `useTP(1)` avant même la limite de 2 par tour ; state/Entity.java:766-780, `getTP() = getTotalTP() - usedTP` ; src/main/resources/polyglot/objects.js:295-296, `tp` = reste, `maxTP` = getTotalTP (boosts actifs compris).
CODE : src/Brain/BookTurn.ts:57 (salutation) et :70 (coffre) avant le plan (:85) ; BookCatalog.ts:155-156 ; BookBeam.ts:1764-1765. Trois lecteurs de `base.tp` : l'état suivant, `idleBoostCredit` (BookBeam.ts:1658) et `allyTurnDamage` (BookPlanner.ts:271).
JOURNAUX (refactoring/sondes/tours-simules/tp9.py, 99 tours 1 de Kassbi, 9 versions) :
- 9 PT au plan dans 99 cas sur 99, un `say` avant toute action dans 99 cas sur 99, 10, 12 ou 13 PT en fin de tour ;
- faisceaux du tour 1 : sans motivation, le combo du tour 2 simulé ne coûte jamais 10 PT (maximum 9, 73 nœuds) ; avec motivation, jamais 12 (maximum 11, 78 nœuds) ;
- témoin, faisceaux des tours 2 et suivants : 490 nœuds à 10 PT et 171 nœuds à 12 PT ;
- tour 2 réel : 26 tours à 12 PT sur 12 utilisés.

</details>
