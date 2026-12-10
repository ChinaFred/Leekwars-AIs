---
id: "200"
titre: "Boosts visés : un boost brut multiplié par les cibles lancé sur une zone ennemie (Convoitise, Précipitation)"
couloir: EQP
priorite: P2
moteur: opus
reflexion: high
taille: M
depend_de: [198]
parallele_avec_precedente: non
autres_couloirs: [FSC]
decision_eleveur: prise
etat: fait
---
# 200 · Boosts visés : un boost brut multiplié par les cibles lancé sur une zone ennemie

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente | Non : suit la 199 dans le couloir EQP. |
| Dépend de | 198 (PT et PM bruts × cibles, lanceur non compté) |
| Couloir | EQP — équipement et puces |
| Priorité | P2 (10 décembre : suite de la 198 ; règle de l'éleveur, tout item équipable traité exactement ; ouverte par l'orchestrateur) |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` et la fiche 198. Pas de déploiement par l'agent. L'équipement choisi reste la décision de
l'éleveur : la fiche rend la puce jouable, elle ne juge pas s'il faut la porter.

## Ce qui est établi (fiche 198, API officielle et moteur lus le 8 décembre)

- Convoitise (120) : coût 2, portée 0 à 8, ligne de vue, zone X 2, effet RAW_BUFF_TP de 1 sur 2 tours, cibles 29 (ennemis, lanceur,
  poireaux et invocations, pas les alliés), modificateurs 6 (multiplié par le nombre de cibles, appliqué au lanceur ; le lanceur n'est
  jamais compté parmi les cibles). Précipitation (122) : la même chose en PM.
- Depuis la 198, sur ma case la puce vaut 0 : le livre ne la lance plus jamais. Lancée sur une zone qui touche k ennemis, elle donne k PT
  (ou PM) pendant 2 tours pour 2 PT. Le faisceau résout les boosts par variante, pas par case visée : ce lancer n'est pas un candidat.
- GrosPoivreau porte Convoitise depuis la v42 (5 combats, 7 lancers à vide avant la 198).

## Travail demandé

1. **Lire** comment le faisceau tire une puce de zone sur une case (candidats de tir, cases visées, cibles touchées) et comment il crédite un
   boost (variante, `statGainOf`, crédit futur).
2. **Ajouter** le lancer visé : pour tout effet brut multiplié par les cibles et appliqué au lanceur, chaque case de tir légale est un
   candidat, son gain vaut l'effet × le nombre de cibles comptées par le moteur dans la zone (mêmes règles que les tirs de zone), au tour
   joué et aux tours simulés. Générique, sans cas par item ; aucun seuil (le score décide si 2 PT pour k PT valent mieux qu'un tir).
3. **Tests** qui échouent sans le changement : un état à 2 ennemis en X où le lancer visé est retenu ; un état à 1 ennemi où il ne l'est que
   si le score le dit ; aucune régression des tests d'items (`tests/item-reach.test.mjs`).
4. **Banc** contre la branche d'intégration : combats v42 et suivants de GrosPoivreau qui portent Convoitise (rejeu), banc v33 à v39 (aucun
   item concerné : tours inchangés attendus) ; ops et COUPURE.
5. **Docs** : `docs/strategies.md` (règle des boosts), `docs/observation-et-faisceau.md` si les candidats changent, ChangeLog.

## Commits attendus

- `feat(livre): …` avec `Version:`, `Stratégie:` et `Tests:`.

## Hors périmètre

- L'équipement de GrosPoivreau (éleveur) ; les poids de profil ; la valeur du score ; le repli gelé (correctif seulement).

## Critères de fin

- Le lancer visé est un candidat exact ; aucun tour du banc v33 à v39 changé ; ops et COUPURE sans hausse nette ; `npm run typecheck` et
  `npm test` passent ; documents au budget.

## Mesure (10 décembre)

**Mesure seule, aucun code livré.** Le lancer visé a été construit en entier (prototype), mais le faisceau ne l'accueille pas sans coût net :
sur les combats de GrosPoivreau qui portent Convoitise, +9,0 % d'opérations par tour et 24 lignes de coupure au lieu de 14 [mesuré]. Le
prototype reste hors du dépôt (patch et fichiers nouveaux dans le scratchpad, `f200/wip-200.patch`, `f200/wip-untracked/`).

### Prototype (ce qu'il faisait)

- Puce dont chaque effet est un PT ou PM brut multiplié par les cibles et posé sur le lanceur (`ShotPlan.aimedBoostOf`, `Catalog.aimed`) :
  gain = round(valeur × entités vivantes de la zone de la case visée que les cibles de l'effet retiennent), moi jamais compté (moteur
  `Attack.applyOnCell`, `EffectRawBuffTP`, `EffectRawBuffMP`, relus le 10 décembre). Zone à masque ou case seule ; laser, premier en ligne,
  zones « alliés » et « ennemis » non lus ; un coffre non compté (minorant).
- PT visé : une variante par gain possible de l'état (avec chaque variante sans boost de PT, saut compris), lue aux seules cases de tir d'où
  ce gain est le meilleur lancer légal (portée, motif, vue, case visable). PM visé : lancé de ma case de départ (1re action), gain fixe ; tour
  0 : zone à PM + gain demandée à l'observation. Plafond de PT du livre relevé du plus grand gain sur les ennemis du tour réel.
- Plan : case visée de chaque boost visé (`useChipOnCell`, `canUseChipOnCell`), journal `boost:covetousness(+2)`. Aucun seuil.
- Tests (3, nouveau `tests/book-aimed-boost.test.mjs`, gardé avec le patch) : deux ennemis en X, lancée à +2 PT sur une case qui couvre les
  deux ; un ennemi, lancée seulement quand le score le dit (arme à 5 PT et 9 PT : oui ; arme à 4 PT et 10 PT : non) ; gain exact (portée
  depuis la case de tir, vue, moi jamais compté). Les trois échouent sur le build de la base [mesuré] ; `npm test` passait avec le prototype.

### Banc (mesuré, ops modélisées : le modèle sous-estime d'environ 10 %)

Rejeu (`bench186.mjs`) des 5 combats v42 où GrosPoivreau porte Convoitise (55586405, 55586407, 55586421, 55586426, 55586427), 15 poireaux ;
référence : banc F de la fiche 199 (build de la base de cette fiche, même outillage).

| Poireau (tours) | Ops par tour | Pic médian | Lignes de coupure | Profondeur 1 / 2 / 3 | Tours aux appels changés |
|---|---|---|---|---|---|
| GrosPoivreau (51) | 10,295 → 11,224 M (+9,0 %) | 17,98 → 17,87 M | 14 → 24 | 2/15/34 → 3/12/36 | 10 (Convoitise lancée 6 fois, 0 avant) |
| AIcoleek (111) | 7,269 → 7,273 M | 11,11 → 11,11 M | 0 → 0 | inchangée | 0 |
| PsyKeDiLeek (96) | 3,481 → 3,484 M | 6,20 → 6,20 M | 0 → 0 | inchangée | 0 |

Phases de GrosPoivreau (moyenne par tour, `[Book] ops`) : candidats niveau 1 +17,7 %, niveau 2 +22,8 %, niveau 3 +11,4 % ; soutiens +16 à
+20 % ; reste et préparation stables (±2 %). Le coût vient des candidats : à chaque case d'où la puce a une case visée utile, chaque variante
sans boost de PT est lue une fois de plus, à tous les tours simulés où la puce est prête. Banc v33 à v39 non rejoué : aucun item visé n'y est
porté (déduit), le surcoût hors Convoitise est celui d'AIcoleek et PsyKeDiLeek (+0,06 %, +0,09 %).

### Ce qu'il faudrait (hypothèse, à mesurer avec le même banc)

- Un gain au plus égal au coût (Convoitise : 1 ou 2 PT pour 2 PT, sauf trois cibles dans un même X) n'agrandit jamais le combo du tour : il
  n'a pas besoin d'être une variante. Il peut être une option du raffinement, comme soin et bouclier sur les groupes gardés : combo relu à
  PT − (coût − gain) (`reread`), case de tir du groupe relue pour la légalité et le gain. Coût en groupes gardés × cases au lieu de cases ×
  ennemis × variantes. Variante entière seulement pour un gain plus grand que le coût.
- Sinon, décision de l'éleveur : accepter +9 % d'opérations et +10 lignes de coupure sur les tours de GrosPoivreau.
