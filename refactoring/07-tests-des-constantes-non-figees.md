---
id: "07"
titre: "Figer par des tests les seize constantes que rien ne protège"
couloir: PREP
priorite: P2
moteur: sonnet
reflexion: medium
taille: S
depend_de: []
parallele_avec_precedente: oui
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 07 · Figer par des tests les seize constantes que rien ne protège

| | |
|---|---|
| Moteur | **Sonnet** |
| Niveau de réflexion | **moyen (`medium`)** |
| Parallèle avec la fiche précédente (06) | Oui (tests seuls). |
| Dépend de | aucune |
| Débloque | aucune |
| Couloir | PREP — Préparation : mesure, outillage, documents (fiches toutes parallèles entre elles) |
| Priorité | P2 — après les premières mesures |
| Taille | S (moins d'une demi-journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Seize poids ou constantes peuvent changer sans qu'aucun test échoue. Écrire les quatre tests courts qui les figent, pour que les fiches suivantes ne les fassent pas dériver sans le voir.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier. Les emplacements et les valeurs ont été relus dans le code à la relecture de cette fiche, au même commit.

### Constat 1 — confirmé, gravité mineure, effort S

Source : vérification « budget-recherche », verdict 6 ; constats d'audit : coherence-docs-code-10.

**Ce qui est établi.** Seize valeurs peuvent changer sans qu'aucun test échoue :

- 6 poids du littéral de `src/Main/Kassbi_Book.ts:17-19` : `kill`, `selfHeal`, `allyHeal`, `allyBoost`, `progress`, `survival` (seuls `attack` et `defense` sont vus, par l'égalité de jeu avec le subalterne) ;
- 2 poids du littéral de `src/Main/Kassbi_Subordinate.ts:17-19` : `kill`, `selfHeal` ;
- les 3 taux de `BULB_BEHAVIOR` (`src/Classes/Plannification/BookSummonValue.ts:45`) : `heal` 0,48, `boost` 0,33, `pebble` 0,13 ; `tests/summon-value.test.mjs` importe la constante au lieu de la fixer ;
- `STANCE_WINDOW` (5, `src/Classes/Context/EnemyBehavior.ts:8`) et `STANCE_MARGIN` (0,34, l. 14), lus par le modèle ennemi du livre ;
- `LEADER_NAME` (« Kassbi », `src/Team/TeamRoles.ts:17`) : l'élection par le nom n'est testée que là où Kassbi a aussi le plus petit id (`tests/team-bulbs.test.mjs:20-26`) ;
- `CRITICAL_FACTOR` (1,3, `src/Classes/Plannification/AllySupport.ts:16`, constante non exportée) ;
- `OPS_BUDGET.NEXT_TURN` (0,05, `src/Toolbox/Budgets.ts:64`), qui appartient au repli gelé.

**Ampleur.** Mesuré par mutation pendant l'étude (une valeur changée dans une copie de `dist/`, puis toute la suite lancée) : 16 mutations sur 16 non détectées, 962 tests réussis à chaque fois. Témoins bien détectés par la même sonde : `NODE_COST_MARGIN` à 1,0 (4 échecs), `BOOK_DEEPEN_FRACTION` à 0,95 (1), `REFINE_KEEP` à 20 (3), `BEAM_WIDTH` à 8 (18). Effet en combat nul aujourd'hui : le littéral de Kassbi égale `DEFAULT_PLAN_WEIGHTS`, que `tests/profile-weights.test.mjs:10` fixe. Le risque est une dérive silencieuse, surtout pour les 3 taux qui fixent la valeur d'une invocation.

### Constat 2 — audit, gravité moyenne (reproduit-par-script)

Source : constat d'audit coherence-docs-code-10, non repris par un vérificateur : relire le code avant d'agir.

**Ce qui est établi.** C'est le même constat, vu par l'audit. Le profil réel de Kassbi peut s'écarter de `DEFAULT_PLAN_WEIGHTS` sans alerte : le code dit « `DEFAULT_PLAN_WEIGHTS`, ceux de Kassbi » (`src/Classes/LeekProfile.ts:12`, `src/Classes/Plannification/BookObjective.ts:79`), mais rien ne l'impose. Les trois taux qui fixent la valeur d'une invocation peuvent changer sans test rouge. La règle du chef par le nom n'est pas protégée. `CLAUDE.md:42` demande pourtant, pour tout changement de seuil, un test de régression qui échoue sans lui.

**Emplacements.** `src/Main/Kassbi_Book.ts:17`, `src/Main/Kassbi_Subordinate.ts:17`, `src/Classes/Plannification/BookSummonValue.ts:45`, `src/Classes/Context/EnemyBehavior.ts:8`, `src/Classes/Context/EnemyBehavior.ts:14`, `src/Team/TeamRoles.ts:17`, `src/Classes/Plannification/AllySupport.ts:16`, `CLAUDE.md:42`.

**Ampleur.** Mesuré pendant l'audit : 93 mutations essayées, chacune suivie des 72 fichiers de test (scripts d'audit non conservés) ; les 16 valeurs ci-dessus passent sans échec.

## Travail demandé

Un seul commit, de tests seulement. Tu ne modifies aucune valeur, aucun fichier de `src/`, aucun test existant.

1. **Un seul fichier nouveau** : `tests/frozen-constants.test.mjs` (nom proposé). `npm test` lance tous les `tests/*.test.mjs` : il sera pris sans autre réglage. Les tests importent `dist/` : lance-le par `npm run test:only -- tests/frozen-constants.test.mjs`.
2. **Test 1 — profils de `src/Main/`.** Pour chacune des trois entrées qui déclarent un profil (`Kassbi_Book`, `Kassbi_Subordinate`, `Poireautecteur_Book`), joue un tour dans un monde de test (`installGlobals`, `makeTurnWorld`, `captureLines` de `tests/helpers/turn-world.mjs`, comme le fait `tests/subordinate-entry.test.mjs`) et compare la ligne `[Book] profile weights …` à un texte écrit en dur :
   - `Kassbi_Book` et `Kassbi_Subordinate` : `[Book] profile weights attack 1, kill 0.5, defense 0.5, shield 0, selfHeal 0.5, allyHeal 0.5, allyBoost 0.5, progress 1.25, survival 1` ;
   - `Poireautecteur_Book` : la même ligne avec `selfHeal 2, allyHeal 2`.
   Le profil est une constante privée de chaque module : cette ligne de journal permet de le lire sans toucher à `src/`. Garde les littéraux de `src/Main/` : c'est l'endroit où un profil se règle.
3. **Test 2 — `summonValue` avec des nombres en dur** (`dist/Classes/Plannification/BookSummonValue.js`). N'importe pas `BULB_BEHAVIOR`. Exemple vérifié sur le code du commit `791ed05` : `summonValue({ heal: 30, boost: 100, cover: 2, cycle: 3, pebble: 20 }, { attack: 1, selfHeal: 1 }, { missing: 1000, taken: 0, force: 0, boosted: false, damage: 100, hasBulb: false })` rend `heal` 14,4 (0,48 × 30), `boost` 66 (0,33 × 2 × 100) et `pebble` 2,6 (0,13 × 20). Compare avec une tolérance (nombres flottants).
4. **Test 3 — posture** (`assessStance`, `dist/Classes/Context/EnemyBehavior.js`). Frontière de `STANCE_MARGIN` : 2 points agressifs contre 1 défensif (écart 1/3 = 0,333) donne `mixed` ; 5 contre 2 (écart 3/7 = 0,429) donne `aggressive`. Fenêtre `STANCE_WINDOW` : avec 7 tours enregistrés, `turns` vaut 5. Valeurs vérifiées sur le code.
5. **Test 4 — élection** (`electLeader`, `dist/Team/TeamRoles.js`). Deux poireaux vivants, non invoqués : `{ id: 3, name: "Poireautecteur" }` et `{ id: 8, name: "Kassbi" }`. Attendu : 8. Kassbi est élu par son nom alors qu'il n'a pas le plus petit id.
6. **Test 5 — `CRITICAL_FACTOR` d'`AllySupport`.** La constante n'est pas exportée : passe par `allyTurnDamage` (`dist/Classes/Plannification/AllySupport.js`). Un allié dont la seule arme coûte 5 PT et fait 40 à 60 de dégâts : `allyTurnDamage(allié, 100, 10, 500)` vaut 230 (200 × (1 + 0,3 × 500 / 1000)), avec une tolérance. Ce cinquième test ne figure pas dans la liste de départ (« quatre tests ») ; le critère de fin l'exige, car la mutation de `CRITICAL_FACTOR` fait partie du constat et aucun des quatre autres ne la voit.
7. **Preuve par mutation.** Pour chacune des 15 valeurs (toutes sauf `NEXT_TURN`) : change la valeur, relance le fichier de test, vois un échec, remets la valeur. Deux façons :
   - à la main dans `src/`, puis `git checkout -- src` ; ne committe jamais une valeur mutée ;
   - avec `refactoring/sondes/budget-recherche/mutate-check.mjs` et `mutate-check2.mjs`, qui listent les 16 mutations et quatre témoins. Ce sont des points de départ non maintenus : le chemin absolu du dépôt (`R`) est à adapter, et ils attendent à côté d'eux un dossier `mut/` qui contient une copie de `dist/` et de `tests/`. Copie les scripts hors du dépôt avant de les lancer, pour ne rien créer sous `refactoring/`.
8. **Validation.** `npm run typecheck`, puis `npm test`.

### Ce qu'il ne faut pas faire

- Ne modifie aucune valeur.
- Ne remplace pas les littéraux de `src/Main/` par `DEFAULT_PLAN_WEIGHTS` (autre voie proposée par l'audit, écartée).
- N'écris pas de test pour `OPS_BUDGET.NEXT_TURN` : la constante appartient au repli gelé, la fiche la laisse.

## Tests de régression attendus

Tous dans `tests/frozen-constants.test.mjs` (nouveau fichier). Ils passent aujourd'hui : ils figent des valeurs en place. Chacun doit échouer sous la mutation indiquée.

- **Profils.** La ligne `[Book] profile weights …` de chaque entrée de `src/Main/` égale le texte attendu. Échoue si un des 6 poids non protégés de `Kassbi_Book` change (par exemple `kill` 0,5 → 0,4, `progress` 1,25 → 1), ou `kill` ou `selfHeal` du subalterne.
- **Valeur d'invocation.** `summonValue` sur des entrées en dur rend 14,4, 66 et 2,6. Échoue si `BULB_BEHAVIOR.heal` passe à 0,4, `boost` à 0,3 ou `pebble` à 0,1.
- **Posture, marge.** Écart 0,333 : `mixed` ; écart 0,429 : `aggressive`. Échoue si `STANCE_MARGIN` passe à 0,5.
- **Posture, fenêtre.** 7 tours enregistrés : `turns` vaut 5. Échoue si `STANCE_WINDOW` passe à 4 ou à 3.
- **Élection.** Kassbi (id 8) est élu devant un poireau d'id 3. Échoue si `LEADER_NAME` change.
- **Critique de l'allié.** `allyTurnDamage` à 500 d'agilité vaut 230. Échoue si `CRITICAL_FACTOR` passe à 1,2.
- **Critère d'acceptation.** Les mutations de `refactoring/sondes/budget-recherche/mutate-check.mjs` et `mutate-check2.mjs` deviennent détectées, sauf `NEXT_TURN`.

## Risques et points d'attention

- **Constat 1.** Aucun risque en combat : tests seuls.
- Une fiche qui change volontairement une de ces valeurs (par exemple un recalibrage des taux de `BULB_BEHAVIOR`) devra mettre ce test à jour dans le même commit et le dire. C'est le but de cette fiche.
- Le test des profils lit une ligne de journal. Si une fiche change le texte de `[Book] profile …`, ce test est à adapter.

## Fichiers concernés (prévision)

- `tests/frozen-constants.test.mjs` (nouveau ; nom proposé)
- Aucun fichier de `src/`, aucun test existant, aucun document : aucun seuil ne change.

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `test(profils): fige les poids et constantes sans test`

## Hors périmètre

- Modifier une valeur.
- Les constantes du repli gelé (`NEXT_TURN`).
- Construire Kassbi et le subalterne avec `DEFAULT_PLAN_WEIGHTS` au lieu des littéraux (autre voie proposée par l'audit) : écartée, le littéral de `src/Main/` est l'endroit où le profil se règle.

## Critères de fin

- Chaque mutation listée dans le constat fait échouer au moins un test.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.
- Précision : `OPS_BUDGET.NEXT_TURN` est la seule des seize valeurs laissée sans test (repli gelé). Quinze mutations doivent être détectées.
- Aucun fichier d'un autre couloir n'est modifié : un seul fichier nouveau sous `tests/`, qui lit `dist/`.

## À trancher par l'éleveur

Faut-il aussi figer OPS_BUDGET.NEXT_TURN par un test ? La fiche l'exclut au nom du gel du repli, mais un test ne fait pas évoluer le repli.

**Recommandation de l'étude.** Oui : un test ne fait pas évoluer le repli.

**Décision de l'éleveur (30 novembre 2026).** Recommandation acceptée.

L'agent applique cette décision. Si elle contredit une étape de « Travail demandé », la décision l'emporte et il le dit dans sa réponse.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Mutations refaites une par une sur ma propre copie de dist/ et de tests/ (mutate-check.mjs, mutate-check2.mjs) : suite de référence 962 tests réussis ; pour chacune des 16 mutations : 962 réussis, 0 échec. Témoins bien détectés par la même sonde : NODE_COST_MARGIN à 1,0 (4 échecs), BOOK_DEEPEN_FRACTION à 0,95 (1), REFINE_KEEP à 20 (3), BEAM_WIDTH à 8 (18).

</details>

<details>
<summary>Constat 2</summary>

Sonde par mutation (mutate.mjs, mutate2.mjs dans le dossier de sonde) : chaque valeur est changée dans une copie de dist/, puis les 72 fichiers de test sont lancés. 93 mutations en tout.

Aucun test n'échoue pour :
- le littéral de Kassbi_Book.ts : kill, selfHeal, allyHeal, allyBoost, progress, survival. Seuls attack et defense sont vus, par l'égalité avec le subalterne ;
- le littéral de Kassbi_Subordinate.ts : kill, selfHeal ;
- `BULB_BEHAVIOR` : heal 0,48, boost 0,33, pebble 0,13. Les tests importent la constante au lieu de la fixer ;
- `STANCE_WINDOW` (5 → 4 et 5 → 3) et `STANCE_MARGIN` (0,34 → 0,5), lus par le modèle ennemi du livre ;
- `LEADER_NAME` (« Kassbi » → autre) : l'élection par le nom n'est testée que là où Kassbi a aussi le plus petit id ;
- `CRITICAL_FACTOR` d'AllySupport ;
- `OPS_BUDGET.NEXT_TURN` (repli).

CLAUDE.md:42 exige « un test de régression qui échoue sans lui » pour tout changement de seuil.

</details>
