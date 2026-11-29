---
id: "116"
titre: "Séparer la perte attendue de la garde létale, puis caler la fraction sur les combats"
couloir: FSC
priorite: P3
moteur: fable
reflexion: xhigh
taille: M
depend_de: [115, 01]
parallele_avec_precedente: non
etat: a-faire
---
# 116 · Séparer la perte attendue de la garde létale, puis caler la fraction sur les combats

| | |
|---|---|
| Moteur | **Fable** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente (115) | Non : même couloir. |
| Dépend de | 115, 01 |
| Débloque | aucune |
| Couloir | FSC — Livre et faisceau (`src/Classes/Plannification/Book*.ts`, `CombatBook.ts`, `AllySupport.ts`, `StrengthBoost.ts`) |
| Priorité | P3 — à décider sur mesures |
| Taille | M (une journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Le danger d'une case est un quasi-majorant lu de trois façons (100 % pour la garde létale, 0,5 dans le score, 50 % pour les PV du tour suivant) et jamais calé sur ce que l'ennemi fait (réalisé : 0,38 en moyenne, 0,50 en duel, 0,18 avec invocations). Séparer les deux notions dans le code, journaliser prévu et subi par ennemi, puis caler.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

### Constat 1 — confirmé avec corrections, gravité moyenne, effort M

Source : vérification « tours-simules », verdict 3 ; constats d'audit : objectifs-en-combat-1.

**Ce qui est établi.** Le danger de la case finale est un quasi-majorant lu de trois façons : à 100 % pour la garde létale, pondéré 0,5 dans le score, et à 50 % pour les PV du tour simulé suivant. Il n'est jamais calé sur ce que l'ennemi fait. Je confirme la confusion. Je corrige le chiffre et sa lecture : le réalisé est de 0,38 sur un échantillon deux fois plus large, et de 0,50 en duel pur. Le taux de 50 % n'est donc pas contredit en moyenne ; ce qui cloche est la dispersion et les invocations ennemies.

**Ampleur.** MESURÉ : 316 tours à danger > 0 ; biais moyen de +20 PV par tour avec la fraction 0,5 ; prix de mes PV dans le score de 1,0 point (duel) à 2,8 points (avec invocations). MESURÉ : la fraction apprise par ennemi gagne 5 % d'écart quadratique sur la meilleure constante, 11 % sur l'actuelle. SUPPOSÉ : l'effet sur le taux de victoire. Risque illustré par le combat 55082494 : 8 observations à 0,07 ou moins, puis 351 PV perdus sur 547 de danger au tour 17.

## Travail demandé

**Pour le constat 1.** En trois temps, sans seuil.
1. Séparer les deux notions dans le code : une fonction unique de perte attendue (fraction x exposition), lue par le terme de défense, par les PV du tour suivant et par `taken` du bulbe. La garde létale reste sur le majorant, au tour 1 comme aux tours simulés (PV du pire cas, ou pas de pénalité létale aux tours simulés : à trancher par essai). Le poids `defense` ne porte alors plus que le prix de mes PV.
2. Journaliser à chaque tour le danger prévu de la case finale PAR ENNEMI (`ThreatMap.breakdownAt`) et les dégâts subis attribués : la part des invocations n'est pas séparable dans les journaux actuels.
3. Caler ensuite la fraction sur ces mesures, par type d'entité d'abord (poireau, invocation). La fraction apprise par ennemi ne vient qu'après, son gain mesuré étant faible.

## Tests de régression attendus

- **Constat 1.** Deux mondes identiques sauf la fraction de perte attendue (0,2 et 0,8) : le plan retenu doit différer, et les PV du tour 2 simulé doivent valoir PV - fraction x exposition avec la MÊME fraction que le terme de défense. Troisième assertion : un plan dont l'exposition atteint mes PV reste classé après tout plan non mortel, quelle que soit la fraction.

## Risques et points d'attention

- **Constat 1.** Baisser la fraction rend le poireau plus hardi contre un ennemi qui réalise tout son danger (0,87 au combat 55085491). Une fraction apprise suit mal un ennemi passif qui déclenche une rafale (55082494, tour 17). Changer la garde des tours simulés déplace beaucoup de scores : valeurs de référence des tests à revoir.

## Fichiers concernés (prévision)

- src/Classes/Plannification/BookBeam.ts
- src/Classes/Plannification/BookObjective.ts
- src/Brain/TurnObservation.ts (journal)
- tests/
- docs/strategies.md

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `refactor(livre): une seule fonction de perte attendue`
- `feat(journal): danger prévu et dégâts subis par ennemi`
- calage : commit séparé, après au moins 20 combats

## Hors périmètre

- Changer la garde létale : elle reste sur le majorant.

## Critères de fin

- Le calage ne se fait que sur des combats archivés de la version courante.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

MESURE refaite avec mon propre relevé (parse.py puis danger.py) : actions de fight.json pour les PV perdus entre la fin de mon tour et mon tour suivant, ligne « [Book] chosen » pour le danger prévu, tours gardés seulement si la case finale réelle est celle du plan et si un ennemi a joué. Kassbi, 98 combats, 9 versions (201cbee à c7da0ca), 864 tours dont 316 à danger > 0.
- Ensemble : subi / prévu = 0,38 en agrégé ; par tour, moyenne 0,40, écart-type 0,41, médiane 0,35, quartiles 0,00 et 0,73, 90e centile 1,00 ; 37 % des tours à 0 ; 9 % au-dessus du danger (excès moyen 17 %).
- L'ennemi a tiré (201 tours, 64 %) : 0,59 en agrégé, moyenne 0,63, écart-type 0,34, médiane 0,61, quartiles 0,38 et 0,88, 15 % au-dessus du danger.
- L'ennemi n'a pas tiré (115 tours, 36 %) : 0 exactement.
- Sans invocation ennemie : 0,51 (216 tours ; 0,50 à un seul ennemi). Avec : 0,18 (100 tours).
- Par version : de 0,23 (1290bf4) à 0,59 (5b54a62). Par combat (39 combats de 3 observations ou plus) : moyenne 0,37, écart-type 0,22, de 0,00 à 0,70. Archive entière (598 tours) : 0,47.
COHÉRENCE : le poids 0,5 et la fraction 0,5 sont cohérents ENTRE EUX (un PV que je m'attends à perdre vaut un point de dégât infligé). Ils sont cohérents avec la mesure en duel pur (0,50) et faux d'un facteur 2,8 dès qu'une invocation ennemie porte une part du danger (0,18). Aucun des deux ne décrit un tour donné : le réalisé vaut 0 (36 %) ou environ 0,6.
GARDE LÉTALE : bien placée. 50 tours joués à danger >= PV, 27 morts ; 30 tours entre 75 % et 100 % des PV, 0 mort.
OÙ LE CODE CONFOND : un seul nombre `exposed` (BookBeam.ts:613-614) sert (a) de garde, `exposed >= limit` (:644-645), usage légitime ; (b) d'espérance par un poids, `w.defense * o.exposed` (BookObjective.ts:110-111) ; (c) d'espérance par une constante, PV suivants (:1763) et `taken` du bulbe (:640). Surtout (d) : la garde létale des tours SIMULÉS compare le majorant à des PV déjà réduits par l'espérance (:1369, :1403, :644), ni garde ni espérance, et pèse -1000 x 0,6 dans le total. Dans les journaux récents, 31 meilleurs enchaînements ont un tour 1 non mortel et un tour simulé noté mortel ; la mort a suivi 9 fois (29 %). Le duel ajoute deux réglages sur le même nombre (`riskScale` au score, `accept` à la garde, :643-652).
PROPOSITION de l'auditeur (fraction apprise par ennemi, lissée vers 0,5), testée sur les 316 tours (danger2.py) : erreur absolue moyenne sur les PV perdus 59,8 avec 0,5 fixe, 56,9 avec 0,4 fixe, 50,6 avec la fraction apprise ; écart quadratique 79,1, 74,2, 70,6. Corrélation entre première et seconde moitié d'un combat : 0,42 sur 31 combats récents (l'auditeur : 0,60 sur 17).

</details>
