---
id: "108"
titre: "La valeur d'une invocation dépend des PV qu'il reste aux ennemis"
couloir: FSC
priorite: P1
moteur: opus
reflexion: high
taille: S
depend_de: [107]
parallele_avec_precedente: non
etat: a-faire
---
# 108 · La valeur d'une invocation dépend des PV qu'il reste aux ennemis

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (107) | Non : même couloir. |
| Dépend de | 107 |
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

### Constat 1 — nouveau, trouvé pendant la vérification

Source : vérification « victoire », constat nouveau 2.

**Ce qui est établi.** La valeur d'une invocation ne dépend pas des PV restants des ennemis

**Emplacements.** src/Classes/Plannification/BookBeam.ts:965, src/Classes/Plannification/BookBeam.ts:998, src/Classes/Plannification/BookSummonValue.ts:32

**Effet.** Après la correction du rang de victoire, il reste une invocation de 6 PT lancée contre un ennemi presque mort, et une mise à mort sans marge alourdie d'une invocation inutile (flash + invocation à 175,6 contre 120 pour magnum + flash gagnant).

## Travail demandé

**Pour le constat 1.** Plafonner les termes de dégâts de la valeur (caillou, gain de la protéine) par les PV ennemis restants après mon tour, déjà passés à `summonOf` ; le soin reste plafonné par mes PV manquants. Test dans tests/summon-value.test.mjs : la valeur baisse quand les PV ennemis passent sous les dégâts attendus sur l'horizon. Effort S.

## Tests de régression attendus

- À définir par l'agent : un test qui échoue sans le changement (règle du dépôt), ou dire pourquoi aucun test ne s'applique.

## Risques et points d'attention

- Aucun risque particulier relevé par l'étude.

## Fichiers concernés (prévision)

- src/Classes/Plannification/BookSummonValue.ts
- src/Classes/Plannification/BookBeam.ts (`summonOf`)
- tests/summon-value.test.mjs
- docs/strategies.md

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `fix(livre): la valeur d'une invocation est plafonnée par les PV ennemis restants`

## Hors périmètre

- Un terme « leurre » : deux combats contradictoires, écarté pour l'instant.
- Recalibrer les taux 0,48 / 0,33 / 0,13 : après les combats de la fiche 01.

## Critères de fin

- Le plafond est une valeur lue par le score, pas une condition d'interdiction.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Scripts summon_cap.mjs et summon_value.mjs sur dist/, kit réel de Kassbi et bulbe chétif officiel : le bulbe vaut 55,6 points (dont protéine 47,7 par cycle) que le dernier ennemi ait 5, 30 ou 600 PV. `summonOf` reçoit `left` et `followLeft` mais ne s'en sert que pour choisir la case. C'est le premier moteur des refus de victoire sur mondes aléatoires : 227 sur 577, plus 61 « mise à mort sans marge + invocation ».

</details>
