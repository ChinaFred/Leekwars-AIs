---
id: "111"
titre: "Sous 50 % de PV, le livre examine de nouveau les boosts"
couloir: FSC
priorite: P2
moteur: opus
reflexion: medium
taille: S
depend_de: [110]
parallele_avec_precedente: non
etat: a-faire
---
# 111 · Sous 50 % de PV, le livre examine de nouveau les boosts

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **moyen (`medium`)** |
| Parallèle avec la fiche précédente (110) | Non : même couloir. |
| Dépend de | 110 |
| Débloque | 112 |
| Couloir | FSC — Livre et faisceau (`src/Classes/Plannification/Book*.ts`, `CombatBook.ts`, `AllySupport.ts`, `StrengthBoost.ts`) |
| Priorité | P2 — après les premières mesures |
| Taille | S (moins d'une demi-journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Sous 50 % de PV le livre n'examine aucun boost : c'est une règle à seuil posée à côté du score, contraire à la règle d'or. Retirer le test pour le livre ; le danger exposé et le classement des étapes mortelles jugent déjà.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

### Constat 1 — confirmé avec corrections, gravité moyenne, effort S

Source : vérification « budget-recherche », verdict 7 ; constats d'audit : faisceau-10, coherence-docs-code-6.

**Ce qui est établi.** Des règles à seuil décident à côté du score sur le chemin principal : aucun boost sous 50 % de PV (`bestReadyBoost`), approche passive jouée avant le livre après 3 tours passifs, constantes du duel, case d'invocation « la plus proche d'un ennemi », pénalité de fuite sans tir au tour 1. Seul le seuil des boosts pèse de façon mesurable ; deux éléments cités n'en sont pas.

**Ampleur.** Seuil des boosts : DÉDUIT sur mondes simulés, environ 9 % des tours de Kassbi (25,4 % × 36 %). Approche passive : MESURÉ, 24 tours sur 631 (3,8 %). Crédit du boost sans tir : nul aujourd'hui. Duel, case d'invocation, pénalité de fuite : non mesurés.

### Constat 2 — audit, gravité moyenne (reproduit-par-script)

Source : constat d'audit livre-preparation-5, non repris par un vérificateur : relire le code avant d'agir.

**Ce qui est établi.** Seuil de 50 % de PV : sous lui, le livre n'examine aucun boost de force, PT, agilité ou PM

**Emplacements.** src/Classes/Plannification/BookBeam.ts:370, src/Classes/Plannification/BookBeam.ts:491, src/Brain/StrengthBoost.ts:33, docs/strategies.md:149

**Effet.** Une règle à seuil du repli gelé agit dans le livre : sous 50 % de PV, ni le boost de PT qui tue, ni le boost de PM qui fuit ou atteint la cible ne sont comparés par le score. La doc ne cite ce seuil que pour le plan conjoint.

## Travail demandé

**Pour le constat 1.** Un commit par règle. 1 (effort S, dans ce lot) : retirer le test de PV de `bestReadyBoost` pour le livre ; MIN_LIFE_RATIO_FOR_BOOST reste au repli gelé ; le danger exposé et le classement des tours mortels jugent déjà. 2 : approche passive en candidat du faisceau, avec le défaut d'approche du constat faisceau-2 (autre lot, effort L). 3 : pénalité de fuite, avec le constat faisceau-4. Le crédit du boost sans tir disparaît avec la règle des 30 % (plus de profondeur 1). Mettre docs/strategies.md à jour à chaque fois.

**Pour le constat 2.** Retirer le seuil de `bestReadyBoost` et de `factsOf` dans le livre : la pénalité létale et le poids du danger arbitrent déjà. Garder le seuil dans `StrengthBoost.ts` pour le repli. Test : le cas P11 à 149 PV.

## Tests de régression attendus

- **Constat 1.** Monde à 40 % de PV, ennemi hors de portée ce tour, protéine prête : le tour 1 du meilleur enchaînement lance la protéine et son total dépasse celui du plan sans boost (aujourd'hui aucune variante de boost n'est candidate).

## Risques et points d'attention

- **Constat 1.** Sous 50 % de PV, plus de variantes de boost donc plus de travail par nœud ; le test « step 3: in a duel the beam reaches depth 2 within a fixed work limit… » échoue et doit être recalé. Comportement changé à bas PV dans environ un tour sur trois, sans mesure en combat.

## Fichiers concernés (prévision)

- src/Brain/StrengthBoost.ts (`bestReadyBoost`)
- tests/
- docs/strategies.md

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `fix(livre): le score juge les boosts sous 50 % de PV, plus un seuil`

## Hors périmètre

- `MIN_LIFE_RATIO_FOR_BOOST` reste au repli gelé.
- Les autres règles hors score du constat : fiches 115 et 306.

## Critères de fin

- Le coût en opérations sous 50 % de PV est mesuré (plus de variantes de boost par nœud).
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Lecture : BookBeam.ts:370 (retour `undefined` sous MIN_LIFE_RATIO_FOR_BOOST) et :491 (duel éteint sous le même seuil) ; BookTurn.ts:84-85 (`team?.plan ?? approach ?? planWithBook`) et PassiveApproach.ts:15 ; BookStandoff.ts:14-22 ; BookSummon.ts:357 ; BookBeam.ts:1798 et 1861. Journaux recomptés : 43 lignes `passive approach`, dont 24 sur les 60 derniers combats, pour 611 `[Book] chosen`. Mesures ajoutées : Kassbi commence 117 de ses 460 tours sous 50 % de PV (25,4 %, PV suivis dans fight.json avec les codes d'action du moteur officiel) ; sonde boost-threshold.mjs (740 mondes Kassbi sous 50 % de PV, seuil retiré dans une copie de dist/) : tour 1 changé dans 36,2 % des mondes, total à 3 tours meilleur dans 51,5 %, pire dans 3,2 %, jamais de tour 1 devenu mortel. Mutation refaite : le retrait du seuil n'est vu que par un test de limite de travail, aucun test de comportement. À retirer de la liste : BookBeam.ts:639 (pas d'invocation sur un tour qui gagne : le combat est fini, ce n'est pas un seuil) et DAMAGE_TAKEN_FRACTION (paramètre du modèle d'état, pas une règle de décision). Le crédit du boost sans tir (l. 1893-1894) ne joue qu'à profondeur 1 : 0 tour sur 443 dans les versions récentes.

</details>

<details>
<summary>Constat 2</summary>

`bestReadyBoost` rend undefined dès que PV / PV max < `MIN_LIFE_RATIO_FOR_BOOST` (0,5) ; le duel est coupé par le même seuil. Script probe_objective.mjs (P11) : ennemi 54 PV, tir 20 × 2 avec 10 PT, motivation (2 PT, +4 PT) prête. À 160/300 PV : motivation + 3 tirs, victoire (score 81). À 149/300 PV : 2 tirs, 40 dégâts, pas de victoire (score 25), variante de boost absente du faisceau.

</details>
