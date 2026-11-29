---
id: "111"
titre: "Sous 50 % de PV, le livre examine de nouveau les boosts"
couloir: FSC
priorite: P1
moteur: opus
reflexion: medium
taille: S
depend_de: [107]
parallele_avec_precedente: non
etat: a-faire
---
# 111 · Sous 50 % de PV, le livre examine de nouveau les boosts

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **moyen (`medium`)** |
| Parallèle avec la fiche précédente (110) | Non : même couloir. Ne dépend que de 107 : peut passer avant 108, 109 et 110. |
| Dépend de | 107 |
| Débloque | 112 |
| Couloir | FSC — Livre et faisceau (`src/Classes/Plannification/Book*.ts`, `CombatBook.ts`, `AllySupport.ts`, `StrengthBoost.ts`) |
| Priorité | P1 — à faire d'abord |
| Taille | S (moins d'une demi-journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Sous 50 % de PV le livre n'examine aucun boost : c'est une règle à seuil posée à côté du score, contraire à la règle d'or. Retirer le test pour le livre ; le danger exposé et le classement des étapes mortelles jugent déjà.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

### Constat 1 — confirmé avec corrections, gravité moyenne, effort S

Source : vérification « heuristiques », verdict 1 ; constats d'audit : livre-preparation-5, objectifs-en-combat-2.

**Ce qui est établi.** Dans le livre (chemin principal), `bestReadyBoost` rend undefined dès que PV / PV max < 0,5 (`MIN_LIFE_RATIO_FOR_BOOST`, constante du repli gelé importée par BookBeam.ts) : sous ce seuil aucune variante de boost de force, PT, agilité ou PM n'entre au faisceau, et la zone à PM + gain n'est même pas demandée (BookPlanner.ts:218). Famille 1 : la règle RETIRE des candidats.

**Ampleur.** MESURÉ : 51 tours dans 10 des 33 combats de Kassbi de la fenêtre (146 tours, 1 252 PT, 37 combats sur toute l'archive). DÉDUIT (borne basse : tirs inchangés, protéine lancée avant eux avec les PT restants, bouclier retiré coup par coup, recharge de 3 tours respectée) : +618 dégâts sur la fenêtre pour 22 lancers, dont 473 dans le seul combat 55082504 (défaite, l'adversaire finit à 208 PV mais se soigne : bascule non prouvée), 33 à 58 dans trois autres, 0 dans quatre ; +954 sur l'archive (67 lancers). Aucune issue de combat renversée n'est démontrée.

### Constat 2 — confirmé avec corrections, gravité moyenne, effort S

Source : vérification « budget-recherche », verdict 7 ; constats d'audit : faisceau-10, coherence-docs-code-6.

**Ce qui est établi.** Des règles à seuil décident à côté du score sur le chemin principal : aucun boost sous 50 % de PV (`bestReadyBoost`), approche passive jouée avant le livre après 3 tours passifs, constantes du duel, case d'invocation « la plus proche d'un ennemi », pénalité de fuite sans tir au tour 1. Seul le seuil des boosts pèse de façon mesurable ; deux éléments cités n'en sont pas.

**Ampleur.** Seuil des boosts : DÉDUIT sur mondes simulés, environ 9 % des tours de Kassbi (25,4 % × 36 %). Approche passive : MESURÉ, 24 tours sur 631 (3,8 %). Crédit du boost sans tir : nul aujourd'hui. Duel, case d'invocation, pénalité de fuite : non mesurés.

## Travail demandé

**Pour le constat 1.** Supprimer la condition de PV de `bestReadyBoost` (une ligne) : les variantes de boost sont déjà notées par le score (dégâts du tour et des tours simulés, danger, limite létale), aucun terme nouveau n'est nécessaire. Laisser la constante au repli gelé (StrengthBoost.ts) et au duel (:491). Mettre à jour les commentaires de BookBeam.ts:366-368 et :404-407, docs/strategies.md et docs/observation-et-faisceau.md.

**Pour le constat 2.** Un commit par règle. 1 (effort S, dans ce lot) : retirer le test de PV de `bestReadyBoost` pour le livre ; MIN_LIFE_RATIO_FOR_BOOST reste au repli gelé ; le danger exposé et le classement des tours mortels jugent déjà. 2 : approche passive en candidat du faisceau, avec le défaut d'approche du constat faisceau-2 (autre lot, effort L). 3 : pénalité de fuite, avec le constat faisceau-4. Le crédit du boost sans tir disparaît avec la règle des 30 % (plus de profondeur 1). Mettre docs/strategies.md à jour à chaque fois.

## Tests de régression attendus

- **Constat 1.** Monde à PV 110/540, équipement réel, cible à bouclier absolu 73 que seul le flash atteint, protéine prête : le plan doit contenir `boost:protein` et infliger 44,4 (aujourd'hui flash seul, 14,1). Second cas : cible de 150 PV à 9 cases, 0 PM : le plan doit tuer avec protéine + étincelle + flash.
- **Constat 2.** Monde à 40 % de PV, ennemi hors de portée ce tour, protéine prête : le tour 1 du meilleur enchaînement lance la protéine et son total dépasse celui du plan sans boost (aujourd'hui aucune variante de boost n'est candidate).

## Risques et points d'attention

- **Constat 1.** Coût : sous 50 % de PV le faisceau retrouve les variantes des autres tours, soit 2,5 à 3,5 fois plus d'unités de travail dans mes sondes (probe_lowlife2.mjs) ; dans les journaux la planification passerait d'une médiane de 15,3 % à environ 22,4 % du maximum (valeur mesurée au-dessus de 50 %), et la zone à PM + gain serait calculée quand les bottes sont prêtes. Recherche : la saturation du faisceau par des variantes de boost à score égal (faisceau-2, hors de mon lot ; reproduite ici : largeur 5 -> 0,0, largeur 10 -> 54,0) s'étend alors aux tours à PV bas : à traiter dans la foulée. Profils à soin ou bouclier (Poireautecteur, bulbes) : le boost concurrence le soin sous 50 %, le score tranche.
- **Constat 2.** Sous 50 % de PV, plus de variantes de boost donc plus de travail par nœud ; le test « step 3: in a duel the beam reaches depth 2 within a fixed work limit… » échoue et doit être recalé. Comportement changé à bas PV dans environ un tour sur trois, sans mesure en combat.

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

- Le coût en opérations sous 50 % de PV est mesuré : 2,5 à 3,5 fois plus d'unités de travail attendues dans ce cas (sonde).
- Seule la règle 1 du second constat (seuil de PV) est à faire ici ; les autres règles hors score ont leurs fiches (115, 302, 306, 307).
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Code relu : src/Classes/Plannification/BookBeam.ts:370 (seuil), :411 (variantes), :491 (même constante pour le duel, règle distincte) ; src/Brain/StrengthBoost.ts:33. Recompte par mon propre script (walk.py + lowlife2.py, PV et effets reconstruits depuis fight.json, PT depuis les lignes [History]) sur la fenêtre 51a215f..2f97ffa, Kassbi hors 55084887 : 99 tours sous 50 % de PV, 467 PT restants, 51 tours (430 PT, 10 combats) où protéine ou motivation était prête et payable : chiffres de l'auditeur retrouvés à l'unité. Ce que le score choisit sans la règle (probe_lowlife.mjs, équipement RÉEL de Kassbi lu dans l'API, mêmes PV absolus 110, seul maxLife change 540 -> 220 ; maxLife n'entre ailleurs dans le livre que par le soin et le coffre, absents ici) : S1 (reconstitution de 55082504 T12, bouclier absolu adverse 73) flash seul 14,1 avec la règle, protéine + flash 44,4 sans, puis 85,3 contre 25,7 au tour simulé suivant (faisceau 39,8 -> 105,8) ; S4 cible de 150 PV : 149,9 sans mise à mort (score 100) avec la règle, protéine + étincelle + flash qui tue (score 175) sans. Deux corrections : (1) la sonde P11 de livre-preparation-5 utilise une motivation fictive (2 PT, +4 PT ; la vraie coûte 4 PT pour +2 PT) : le « boost de PT qui tue » dans le tour n'existe pas avec la vraie puce, c'est la protéine qui le fait (S4). (2) « 430 PT laissés » surestime l'enjeu : seuls 23 de ces 51 tours (148 PT) sont des tours où Kassbi tire.

</details>

<details>
<summary>Constat 2</summary>

Lecture : BookBeam.ts:370 (retour `undefined` sous MIN_LIFE_RATIO_FOR_BOOST) et :491 (duel éteint sous le même seuil) ; BookTurn.ts:84-85 (`team?.plan ?? approach ?? planWithBook`) et PassiveApproach.ts:15 ; BookStandoff.ts:14-22 ; BookSummon.ts:357 ; BookBeam.ts:1798 et 1861. Journaux recomptés : 43 lignes `passive approach`, dont 24 sur les 60 derniers combats, pour 611 `[Book] chosen`. Mesures ajoutées : Kassbi commence 117 de ses 460 tours sous 50 % de PV (25,4 %, PV suivis dans fight.json avec les codes d'action du moteur officiel) ; sonde boost-threshold.mjs (740 mondes Kassbi sous 50 % de PV, seuil retiré dans une copie de dist/) : tour 1 changé dans 36,2 % des mondes, total à 3 tours meilleur dans 51,5 %, pire dans 3,2 %, jamais de tour 1 devenu mortel. Mutation refaite : le retrait du seuil n'est vu que par un test de limite de travail, aucun test de comportement. À retirer de la liste : BookBeam.ts:639 (pas d'invocation sur un tour qui gagne : le combat est fini, ce n'est pas un seuil) et DAMAGE_TAKEN_FRACTION (paramètre du modèle d'état, pas une règle de décision). Le crédit du boost sans tir (l. 1893-1894) ne joue qu'à profondeur 1 : 0 tour sur 443 dans les versions récentes.

</details>
