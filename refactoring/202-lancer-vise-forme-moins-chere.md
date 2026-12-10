---
id: "202"
titre: "Lancer visé d'un boost × cibles : la forme moins chère (option du raffinement)"
couloir: EQP
priorite: P2
moteur: opus
reflexion: xhigh
taille: M
depend_de: [200, 201]
parallele_avec_precedente: non
autres_couloirs: [FSC]
decision_eleveur: prise
etat: fait
---
# 202 · Lancer visé d'un boost × cibles : la forme moins chère (option du raffinement)

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Non : suit la 201 dans le couloir EQP (mêmes fichiers : catalogue et variantes). |
| Dépend de | 200 (prototype et mesure), 201 |
| Couloir | EQP — équipement et puces |
| Priorité | P2 (10 décembre : le prototype de la 200 coûte +9 % d'ops à GrosPoivreau, signal rouge ; ouverte par l'orchestrateur) |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` et la fiche 200 (section « Mesure »). Prototype : `refactoring/sondes/vise-200/prototype/`
(`wip-200.patch`, `BeamAimedBoost.ts.proto`, `book-aimed-boost.test.mjs`). Pas de déploiement par l'agent.

## Ce qui est établi (fiche 200, mesuré)

- Prototype générique et exact (cibles comptées comme `Attack.applyOnCell`) : sur les 5 combats v42 de GrosPoivreau avec Convoitise, ops par
  tour +9,0 %, lignes de coupure 14 → 24, candidats des niveaux 1 à 3 +11 à +23 %. Convoitise lancée 6 fois.
- Le prototype touchait `BookPlanner.ts` (session parallèle) pour `env.cellAt`, le gain du PM visé au tour 0, `catalogFor(me, enemies)` et
  `boostCell`.
- Forme proposée : le lancer visé devient une option du raffinement des groupes gardés quand son gain ne dépasse pas son coût, une variante
  seulement au-delà ; coût en groupes gardés × cases au lieu de cases × ennemis × variantes (non mesuré).

## Travail demandé

1. **Coder la forme moins chère** à partir du prototype, sans seuil (la frontière option / variante est une comparaison exacte gain contre
   coût, pas une valeur choisie). Générique, exact ; limites du prototype notées dans la fiche 200 à lever si leur coût est nul.
2. **Tests** : ceux du prototype, plus un test de coût qui échoue avec la forme du prototype.
3. **Banc** contre la branche d'intégration : 5 combats v42 de GrosPoivreau avec Convoitise, combats v43 où il la porte, banc v33 à v39
   (aucun tour changé attendu) ; ops, COUPURE, lancers.
4. Si la forme reste en hausse nette d'ops ou de COUPURE : mesure seule (section « Mesure », `etat: fait`, commit `docs(refactoring)`).
5. **Docs** : `docs/strategies.md` (boosts), `docs/observation-et-faisceau.md` (candidats), ChangeLog.

## Commits attendus

- `feat(livre): …` avec `Version:`, `Stratégie:` et `Tests:`, ou la mesure seule.

## Hors périmètre

- L'équipement de GrosPoivreau (éleveur) ; la valeur du score ; le repli gelé.

## Critères de fin

- Ops et COUPURE sans hausse nette pour GrosPoivreau ; aucun tour changé sur le banc v33 à v39 ; `npm run typecheck` et `npm test` passent ;
  documents au budget.

## Mesure (10 décembre, banc contre `621ad1e` ; ops modélisées, le modèle sous-estime d'environ 10 %)

**Mesure seule, aucun code livré.** La forme moins chère est codée et ses tests passent. Elle coûte bien moins que le prototype dans la boucle
des candidats, mais reste en hausse nette pour GrosPoivreau : ops par tour +8,3 % sur les 5 combats v42, +1,8 % sur 39 combats v43 ; lignes de
coupure 18 → 22 et 150 → 168 [mesuré]. Elle change aussi 2 tours du banc v33 à v39 (bord du budget). Le code reste hors du dépôt : patch contre
`621ad1e` et fichiers nouveaux dans le scratchpad (`f202/wip-202.patch`, `f202/wip-202/`, versions de fichier à incrémenter).

### Forme codée

- Gain plus grand que le coût : variante de la boucle des candidats, comme la 200, mais une par gain au-dessus du coût (Convoitise : trois
  cibles ou plus dans le X), lue aux seules cases de tir d'où ce gain est le meilleur lancer.
- Gain au plus égal au coût : option du raffinement (`BeamRefine`, à côté des soutiens) sur chaque étape gardée dont la variante n'a pas de
  boost de PT : mêmes actions, lancer depuis la case de tir du groupe (meilleur gain légal, lu une fois par état et case), PT du tour − (coût −
  gain), combo relu seulement s'il ne tient plus, + gain aux tours suivants. Copie exacte : l'objectif ne lit ni les PT dépensés ni le nombre de
  boosts (vérifié dans le code). Comparaison exacte gain contre coût, aucun seuil.
- Repris du prototype : PM visé depuis ma case de départ, plafond de PT du livre relevé du plus grand gain sur les ennemis du tour réel, case
  visée dans le plan. Limites de la 200 (laser, premier en ligne, zones alliés et ennemis, coffre) non levées : sans objet pour Convoitise.
- Tests (5, `book-aimed-boost.test.mjs` du scratchpad) : les 3 du prototype ; frontière (trois ennemis dans un X : variante à +3 PT, combo
  de 8 PT avec 7 PT, deux tirs d'arme) ; coût (deux ennemis, gains 2 et 1 pour 2 PT : aucune variante visée dans la boucle, étapes hors options
  identiques à celles d'un monde sans la puce, PT exacts de chaque option). Le test de coût échoue avec le prototype (variantes de gain 0, 2
  et 1 au lieu de 0 seule) ; sur la base, le fichier échoue au chargement (module absent) [mesuré]. Monde de ce test : 209 unités de travail sans la puce, 218 avec
  la forme (3 options), 439 avec le prototype [mesuré].

### Banc (rejeu `bench186.mjs`, tours de GrosPoivreau hors bulbes)

| Échantillon (tours) | Forme | Ops par tour | Même profondeur | Pic médian | Lignes de coupure | Profondeur 1/2/3 | Appels changés (Convoitise) |
|---|---|---|---|---|---|---|---|
| v42, 5 combats (51) | prototype 200 | 10,159 → 11,210 M (+10,3 %) | +7,9 % (41) | 16,48 → 17,71 M | 18 → 22 | 2/16/33 → 3/14/34 | 13 (8) |
| v42, 5 combats (51) | forme 202 | 10,159 → 10,999 M (+8,3 %) | +2,5 % (44) | 16,48 → 16,94 M | 18 → 22 | 2/16/33 → 2/9/40 | 13 (6) |
| v43, 39 combats sur 154 (461) | forme 202 | 7,252 → 7,380 M (+1,8 %) | +1,7 % (401) | 10,97 → 12,53 M | 150 → 168 | 20/110/331 → 20/106/335 | 89 (32) |
| v43, idem (461) | essai sans relever le plafond | 7,252 → 7,302 M (+0,7 %) | +0,6 % (404) | 10,97 → 12,79 M | 150 → 158 | 20/110/331 → 20/103/338 | 84 (29) |

- Combats v42 : 55586405, 55586407, 55586421, 55586426, 55586427 ; v43 : un combat sur quatre. Lignes de coupure : `COUPURE` et `SEARCH CUT`
  (une paire par coupure) ; en v43, celles du livre passent de 24 à 33 COUPURE, celles de la carte de danger ne bougent pas. Convoitise n'est
  jamais lancée côté référence.
- Candidats (v42, par tour) : niveau 1 +2,7 % (prototype +17,9 %), niveau 2 +2,1 % (+24,4 %). La boucle n'est plus le coût.
- Profondeur (v42) : 7 tours passent de 2 à 3 niveaux, 8,16 → 12,62 M. Base et base + Convoitise font deux tours 1 différents : le faisceau
  ne saute plus le niveau 3 (« unanimous turn 1 ») : le prix d'un vrai choix [déduit].
- Plafond (v43) : sur 328 tours de même profondeur et mêmes appels, ops +1,9 % pour +0,16 % d'unités de travail ; tables du livre 20 910 →
  21 520 [mesuré]. Plafond du livre 15 → 20 PT (14 PT + 2). Sans le relever, +0,7 % : il pèse environ 1,1 point [déduit des deux bancs]. Mais
  le gain des tours suivants serait lu à 15 PT (+1 au lieu de +2) : inexact, non retenu.
- Autres poireaux (v42) : AIcoleek (111 tours) et PsyKeDiLeek (96) : appels identiques, ops +0,09 % et +0,12 %.
- Banc v33 à v39 (422 poireaux, 12 791 tours, référence : côté N de la fiche 201, même build) : aucune puce visée lancée ; ops +0,11 % (AIcoleek)
  à +0,23 % (PsyKeDiLeek), venues des candidats (Kassbi, GrosPoivreau : +0,2 à +0,4 %) ; lignes de coupure 4 922 → 4 944 sur 19 tours ; 2 tours aux appels changés au
  bord du budget (55487816 T1 GrosPoivreau : garde de temps atteinte ; 55528916 T1 Kassbi).

### Ce qu'il faudrait (hypothèse, à mesurer avec le même banc)

- Sans puce visée, sauter les lectures visées à chaque case : supprimerait les +0,1 à +0,4 % et les 2 tours changés hors Convoitise.
- Le reste du coût n'est plus une boucle à alléger : c'est le niveau 3 que le choix de Convoitise ouvre, et le plafond du livre.
- Décision de l'éleveur : accepter environ +2 à +8 % d'ops et des coupures en plus sur GrosPoivreau pour une puce que l'IA ne lance jamais
  aujourd'hui, ou retirer Convoitise de son équipement (hors périmètre). L'effet en combat n'est pas mesuré.
