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

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

### Constat 1 — confirmé, gravité mineure, effort S

Source : vérification « budget-recherche », verdict 6 ; constats d'audit : coherence-docs-code-10.

**Ce qui est établi.** Seize valeurs peuvent changer sans qu'aucun test échoue : 6 poids du littéral de Kassbi_Book.ts (kill, selfHeal, allyHeal, allyBoost, progress, survival), 2 du subalterne (kill, selfHeal), les 3 taux de BULB_BEHAVIOR, STANCE_WINDOW, STANCE_MARGIN, LEADER_NAME, CRITICAL_FACTOR d'AllySupport et OPS_BUDGET.NEXT_TURN.

**Ampleur.** MESURÉ : 16 sur 16. Effet en combat nul aujourd'hui (le littéral de Kassbi égale DEFAULT_PLAN_WEIGHTS, que tests/profile-weights.test.mjs fixe) ; le risque est une dérive silencieuse, surtout pour les 3 taux qui fixent la valeur d'une invocation.

### Constat 2 — audit, gravité moyenne (reproduit-par-script)

Source : constat d'audit coherence-docs-code-10, non repris par un vérificateur : relire le code avant d'agir.

**Ce qui est établi.** Seize constantes ou poids ne sont fixés par aucun test, dont les profils déclarés dans Main/

**Emplacements.** src/Main/Kassbi_Book.ts:17, src/Main/Kassbi_Subordinate.ts:17, src/Classes/Plannification/BookSummonValue.ts:45, src/Classes/Context/EnemyBehavior.ts:8, src/Classes/Context/EnemyBehavior.ts:14, src/Team/TeamRoles.ts:17, src/Classes/Plannification/AllySupport.ts:16, CLAUDE.md:42

**Effet.** Le profil réel de Kassbi peut s'écarter de `DEFAULT_PLAN_WEIGHTS` sans alerte : le document dit « DEFAULT_PLAN_WEIGHTS, ceux de Kassbi », mais rien ne l'impose. Les trois taux qui fixent la valeur d'une invocation peuvent changer sans test rouge. La règle du chef par le nom n'est pas protégée.

## Travail demandé

**Pour le constat 1.** Quatre tests courts : valeurs attendues du profil de chaque fichier de Main/ (garder le littéral : c'est l'endroit où le profil se règle) ; `summonValue` avec des nombres en dur ; posture à la frontière de STANCE_MARGIN et de STANCE_WINDOW ; élection où Kassbi n'a pas le plus petit id. NEXT_TURN appartient au repli gelé : le laisser.

**Pour le constat 2.** - Un test « profil de chaque Main/ = valeurs attendues », ou construire Kassbi et le subalterne avec `DEFAULT_PLAN_WEIGHTS` au lieu de trois littéraux.
- Un test de `summonValue` avec des nombres en dur.
- Un test de posture à la frontière de `STANCE_MARGIN`.
- Un test d'élection où Kassbi n'a pas le plus petit id.

## Tests de régression attendus

- **Constat 1.** Ce sont les tests eux-mêmes ; critère d'acceptation : les mutations de mutate-check.mjs et mutate-check2.mjs deviennent détectées.

## Risques et points d'attention

- **Constat 1.** Aucun.

## Fichiers concernés (prévision)

- tests/ (nouveaux tests seulement)

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `test(profils): fige les poids et constantes sans test`

## Hors périmètre

- Modifier une valeur.
- Les constantes du repli gelé (`NEXT_TURN`).

## Critères de fin

- Chaque mutation listée dans le constat fait échouer au moins un test.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.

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
