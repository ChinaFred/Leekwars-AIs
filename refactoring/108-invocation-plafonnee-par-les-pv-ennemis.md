---
id: "108"
titre: "La valeur d'une invocation dépend des PV qu'il reste aux ennemis"
couloir: FSC
priorite: P1
moteur: opus
reflexion: high
taille: S
depend_de: [102]
parallele_avec_precedente: non
autres_couloirs: []
decision_eleveur: non
etat: a-faire
---
# 108 · La valeur d'une invocation dépend des PV qu'il reste aux ennemis

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (107) | Non : même couloir, une fiche à la fois. |
| Dépend de | 102 |
| Débloque | 109 |
| Couloir | FSC — Livre et faisceau (`src/Classes/Plannification/Book*.ts`, `CombatBook.ts`, `AllySupport.ts`, `StrengthBoost.ts`) |
| Priorité | P1 — à faire d'abord |
| Taille | S (moins d'une demi-journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Un bulbe vaut 55,6 points que le dernier ennemi ait 5 ou 600 PV : l'invocation de 6 PT part contre un ennemi presque mort. Plafonner la valeur de l'invocation par ce que les ennemis vivants peuvent encore perdre.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

Chemins abrégés : `BookBeam.ts`, `BookSummonValue.ts` et `BookPlanner.ts` sont sous `src/Classes/Plannification/`. « Sonde » : un script de l'étude qui appelle le code compilé sur un monde construit à la main, pas un combat.

### Constat 1 — nouveau, trouvé pendant la vérification

Source : vérification « victoire », constat nouveau 2.

**Ce qui est établi.** La valeur d'un bulbe invoqué est une moyenne, calculée sans jouer le bulbe : `summonValue` (`BookSummonValue.ts`, lignes 128-141) rend `N_eff × V̄`. V̄ mêle un soin (plafonné par mes PV manquants), un caillou et le gain de dégâts d'une protéine. Aucun de ces termes ne lit les PV des ennemis (`SummonFacts`, lignes 100-113). `summonOf` (`BookBeam.ts`, lignes 965-1003) reçoit pourtant les PV de ma cible et de la cible de la suite après mon tir (`left`, `followLeft`). Elle ne s'en sert que pour choisir la case d'invocation (tableau `lives`, ligne 972), pas pour la valeur (appel de `summonValue`, ligne 998).

**Ampleur.** MESURÉ par sonde (kit réel de Kassbi, bulbe chétif officiel, ennemi hors de portée) : le bulbe vaut 55,6 points que le dernier ennemi ait 5, 30 ou 600 PV ; la protéine y pèse 47,7 points par cycle. MESURÉ sur mondes aléatoires : c'est le premier moteur des refus de victoire, 227 cas sur 577, plus 61 cas « mise à mort sans marge + invocation ». Exemple : éclair (`flash`) + invocation, noté 175,6, passe devant magnum + éclair, noté 120, qui gagne. Après la fiche 102 (rang de victoire), il reste deux défauts : une invocation de 6 PT lancée contre un ennemi presque mort, et une mise à mort sans marge alourdie d'une invocation inutile. En combat : non mesuré, aucun combat archivé ne porte ce code.

## Travail demandé

Un seul commit : `fix(livre): l'invocation est plafonnée par les PV ennemis restants`. Les fiches 101 à 107 sont intégrées : retrouve chaque endroit par son nom.

1. Écris les tests de la section suivante et vois-les échouer.
2. `SummonFacts` (`BookSummonValue.ts`, lignes 100-113) : ajoute les PV que les ennemis vivants peuvent encore perdre après mon tour (la somme de leurs PV restants). Rends ce champ facultatif, sans plafond quand il est absent : les tests existants de `tests/summon-value.test.mjs` bâtissent `facts` sans lui et doivent rester vrais.
3. `summonValue` (lignes 128-141) : plafonne les termes de dégâts par ces PV. Les termes de dégâts sont le caillou (aujourd'hui `attack` × 0,13 × dégâts d'un lancer, par tour de bulbe) et le gain de la protéine (aujourd'hui `attack` × 0,33 × tours couverts × mes dégâts par tour × gain / (100 + force), par cycle). Leur somme sur l'horizon, comptée en PV, ne dépasse pas les PV ennemis restants.
4. Ne touche pas au soin : il reste plafonné par mes PV manquants.
5. Trois propriétés à tenir. Quand les PV ennemis dépassent les dégâts attendus sur l'horizon, la valeur est exactement celle d'aujourd'hui. Elle ne monte jamais au-dessus de celle d'aujourd'hui. Elle ne croît jamais quand les PV ennemis baissent ; à 0 PV il ne reste que le soin.
6. `summonOf` (`BookBeam.ts`, lignes 965-1003) : passe à `summonValue` (ligne 998) la somme des `lives` positifs. Le tableau `lives` (ligne 972) contient déjà les PV de chaque ennemi de l'état après mon tir, cible et cible de la suite comprises.
7. C'est une valeur lue par le score. N'ajoute aucune condition du type « pas d'invocation si l'ennemi a moins de x PV » : la règle d'or l'interdit.
8. `SummonValue` (lignes 115-126) annonce `total = turns × perTurn`, et la ligne de journal `summon:… bulb <total> (<N_eff> x <V̄>: heal …, boost …, pebble …)` l'affiche ainsi (`bulbValueText`, `BookPlanner.ts`, lignes 101-105). Garde cette égalité vraie, ou mets à jour le commentaire, la ligne de journal et sa description (`docs/observation-et-faisceau.md`, lignes 250-251).
9. Documents, dans le même commit : commentaire d'en-tête de `BookSummonValue.ts` (lignes 7-25) ; `docs/observation-et-faisceau.md`, description de la valeur (lignes 183-189) ; `docs/strategies.md`, paragraphe « Équipe, chef et bulbes » (ligne 32), s'il décrit la valeur. `docs/strategies.md` est à 250 lignes pour un budget de 250 : modifie en place, n'ajoute pas de ligne.
10. Incrémente `// file version: N` de chaque fichier `.ts` modifié ; une ligne dans `ChangeLog.md`. Dans le message de commit, la ligne `Stratégie:` donne la valeur avant et après sur le cas du test B.

## Tests de régression attendus

- **Test A — `tests/summon-value.test.mjs` (existe).** `summonValue` avec les entrées `facts` du fichier (intact, force 160, 78 dégâts par tour, pas de bulbe ; total d'aujourd'hui 24,36) et des PV ennemis de 600, 30, 5 et 0. Attendu : à 600 PV, la valeur d'aujourd'hui, au centième près ; elle baisse de 30 à 5 puis à 0 ; à 0 PV, les termes de dégâts valent 0 ; blessé, le soin est le même aux quatre valeurs. Échoue aujourd'hui : `summonValue` ne lit pas les PV ennemis, la valeur est la même partout.
- **Test B — `tests/combat-book-beam.test.mjs` (existe), à côté des tests d'invocation (aides `summonBeam` et `topSummon`, lignes 658 et 671).** Le même monde avec un dernier ennemi à 600 PV puis à 5 PV, hors de portée ce tour. Attendu : la valeur du bulbe de la meilleure étape qui invoque (`step.summon.value.total`) est plus basse à 5 PV qu'à 600 PV. Échoue aujourd'hui : la même valeur (55,6 avec le kit réel de la sonde, quel que soit le nombre de PV). `summonBeam` place un ennemi à 1 000 PV : il faut lui passer les ennemis.
- **Test C — même fichier.** Le tir achève le dernier ennemi sans la marge (dégâts moyens entre ses PV et 1,1 × ses PV), puis le poireau invoque : les termes de dégâts de la valeur valent 0, parce qu'il ne reste aucun PV ennemi après mon tir. Échoue aujourd'hui : valeur pleine.
- **Tests existants.** Ceux de `tests/summon-value.test.mjs` et les tests « summon … » de `tests/combat-book-beam.test.mjs` (ennemi à 1 000 PV) doivent passer sans changement d'attendu.

## Risques et points d'attention

- **PV ennemis comptés.** Ce sont ceux des ennemis de l'état du livre (`state.enemies`), après mon tir. Les invocations ennemies qui ne m'ont jamais touché n'y sont pas (règle des cibles, `bookTargets`). Mes propres tirs des tours suivants consomment aussi ces PV : le plafond reste donc un majorant de ce que le bulbe peut infliger. Déduit par lecture.
- **Coût en opérations.** Une somme sur les ennemis de l'état, une fois par étape candidate qui invoque : négligeable (supposé, non mesuré).
- **Sondes.** `refactoring/sondes/victoire/summon_cap.mjs` et `summon_value.mjs` sont les scripts de la mesure. Ce sont des points de départ non maintenus : chemins absolus à adapter, et leurs modules d'aide `world.mjs` et `randworld.mjs` ne sont pas conservés. Les tests de cette fiche refont la mesure.

## Fichiers concernés (prévision)

- `src/Classes/Plannification/BookSummonValue.ts` (`SummonFacts`, `summonValue`, `SummonValue`, commentaire d'en-tête)
- `src/Classes/Plannification/BookBeam.ts` (`summonOf`)
- `src/Classes/Plannification/BookPlanner.ts` (`bulbValueText`, seulement si la ligne de journal change)
- `tests/summon-value.test.mjs`
- `tests/combat-book-beam.test.mjs`
- `docs/observation-et-faisceau.md`
- `docs/strategies.md`
- `ChangeLog.md`

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `fix(livre): l'invocation est plafonnée par les PV ennemis restants`

## Hors périmètre

- Un terme « leurre » : deux combats contradictoires, écarté pour l'instant.
- Recalibrer les taux 0,48 / 0,33 / 0,13 : après les combats de la fiche 01.

## Critères de fin

- Le plafond est une valeur lue par le score, pas une condition d'interdiction.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.
- Aucun fichier d'un autre couloir n'est touché.
- À regarder dans les prochains combats : les invocations lancées contre un dernier ennemi presque mort (aucune valeur de départ mesurée en combat).

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Scripts refactoring/sondes/victoire/summon_cap.mjs et summon_value.mjs sur dist/, kit réel de Kassbi et bulbe chétif officiel : le bulbe vaut 55,6 points (dont protéine 47,7 par cycle) que le dernier ennemi ait 5, 30 ou 600 PV. `summonOf` reçoit `left` et `followLeft` mais ne s'en sert que pour choisir la case. C'est le premier moteur des refus de victoire sur mondes aléatoires : 227 sur 577, plus 61 « mise à mort sans marge + invocation ».

</details>
