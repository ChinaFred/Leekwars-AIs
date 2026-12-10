---
id: "204"
titre: "Poison posé : crédit symétrique entre l'antidote, la victoire et la mort de l'empoisonneur"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [196, 201]
parallele_avec_precedente: non
autres_couloirs: [EQP]
decision_eleveur: prise
etat: fait
---
# 204 · Poison posé : crédit symétrique entre l'antidote, la victoire et la mort de l'empoisonneur

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Non. |
| Dépend de | 196 (poison posé, perte sûre), 201 (antidote candidat) |
| Couloir | FSC — score |
| Priorité | P1 (10 décembre : signal rouge de la 201 sur l'échantillon v43, −2,21 mises à mort ; ouverte par l'orchestrateur) |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`, les fiches 196 et 201 (sections « Mesure »). Pas de déploiement par l'agent. Correction
d'un biais du modèle : aucune valeur nouvelle, aucun seuil.

## Ce qui est établi (fiche 201, mesuré)

- Depuis la 201, l'étape qui lance l'antidote gagne `sureLoss(min(PV de fin de tour, poison posé restant des lanceurs vivants))`
  (`poisonLeftOf`). Une étape qui gagne le combat ou tue l'empoisonneur évite aussi ce poison (le moteur retire les effets d'un mort), sans
  crédit : depuis la 196 le poison posé entre dans la limite létale mais jamais dans le score.
- Banc v33 à v42 : mises à mort au tour joué +0,7 et +1,0, tours létaux en baisse. Échantillon v43 riche en poison (49 combats) : −2,21
  (55627339 T4 : victoire 0,48 → 0 ; 55627347 T12 ; 55624656 T9) — **signal rouge**.
- Le crédit couvre tous les ticks restants ; les tours simulés suivants voient peut-être déjà ces ticks (`SimState.poison`) : double compte
  possible, à vérifier.

## Travail demandé

1. **Lire** comment le poison posé entre dans le score de chaque étape et des tours simulés (étape gagnée, empoisonneur tué, antidote, rien),
   et dire où est l'asymétrie et s'il y a double compte.
2. **Corriger** pour que les trois façons d'éviter le poison soient comptées pareil : soit le poison posé est une perte sûre de toute étape
   non gagnée (`expandTurn` compris) et rien n'est crédité à part, soit la victoire et la mort de l'empoisonneur reçoivent le même crédit que
   l'antidote. Choisir la forme exacte et la moins chère, sans double compte avec les tours simulés.
3. **Antidote sur un allié** (cibles 30 du moteur) et **antidote comme soin** sans poison posé : les ajouter si le crédit d'équipe et le soin
   existants les notent exactement sans hausse nette d'ops ; sinon les noter dans la fiche.
4. **Tests** qui échouent sans le changement : 55627339 T4 (la victoire passe devant l'antidote) ; un test unitaire de la symétrie.
5. **Banc** contre la branche d'intégration : banc v33 à v39, rejeu v40 à v42, échantillon v43 riche en poison de la 201 : mises à mort au
   tour joué, antidotes, tours létaux, ops et COUPURE.
6. **Docs** : `docs/strategies.md`, `docs/observation-et-faisceau.md` si le journal change, ChangeLog.

## Commits attendus

- `fix(score): …` avec `Version:`, `Stratégie:` et `Tests:`.

## Hors périmètre

- La courbe de mort, `LETHAL_PENALTY`, la perte attendue et sa part (session parallèle) ; les poids de profil ; le repli gelé.

## Critères de fin

- Aucune mise à mort au tour joué perdue contre la branche d'intégration sur les trois échantillons ; ops et COUPURE sans hausse nette ;
  `npm run typecheck` et `npm test` passent ; documents au budget.

## Mesure (10 décembre, banc contre `0717c26`, même build instrumenté ; ops modélisées)

**Lecture.** Avant cette fiche, le poison posé sur moi entrait dans la limite létale et la chance de mort (196), jamais au score. La 201
créditait l'étape qui lance l'antidote de `sureLoss(min(PV de fin de tour, tous les ticks à venir des lanceurs vivants))`, au poids de cette
étape. Gagner ou tuer le lanceur évitaient le même poison sans crédit : c'est l'asymétrie. Pas de double compte avec les tours simulés :
`nextState` retire déjà ce poison des PV simulés, et les tours suivants ne le voient que par leurs PV et leur limite. Mais le crédit comptait
au poids 1 les ticks des tours simulés suivants (pondérés 0,6 et 0,4 partout ailleurs) et ceux d'après l'horizon.

**Code (`fix(score)`).** Le poison posé qui tombe avant mon prochain tour est une perte sûre de toute étape (`TurnStep.poisonLoss` : ticks
bruts des lanceurs vivants, au plus mes PV de fin de tour, au prix `sureLoss`), dans `stepOf`, dans la notation sans étape d'`expandTurn`
(suites, mondes tué et gagné) et dans le plafond du raffinement. Rien si l'étape gagne, à mon dernier tour, ou si elle lance l'antidote ;
lanceur tué : ses ticks ne comptent pas ; mise à mort au jet : chaque monde à sa chance. Le crédit de l'antidote (`poisonLeftOf`) est retiré.
Chaque tour simulé paie le tick qui tombe avant son prochain tour, une fois, à son poids ; après l'horizon, rien, comme l'exposition. L'autre
forme (crédit à la victoire et au lanceur tué) ne rend pas 55627339 T4 : 648 + 0,48 × 673 = 971 < 1 017 pour l'étape à l'antidote [déduit, à
l'étape]. Coût : ticks bruts lus dans le même passage que le poison net (`poisonDueOf(..., fall)`), un seul test par candidat sans poison
posé. Une première version faisait deux passages par étape construite : +0,18 % d'ops sur les tours sans poison posé, car le poison des plans
ennemis remplit aussi `SimState.poison` [mesuré]. Notation sans étape égale à l'étape construite sur 7 664 candidats de 6 tours empoisonnés ;
4 écarts, létaux à deux mondes ; le même écart existe sur `0717c26` (22 au seul 55627347 T12) [mesuré, contrôle en scratchpad].

**Banc** (mêmes échantillons et même rejeu que les fiches 196 et 201 ; scripts en scratchpad).

| Échantillon | Tours de poireau | Antidotes | Tours changés (avec antidote) | Tours létaux | Σ chance de mort | Mises à mort au tour joué | Ops par tour | COUPURE |
|---|---|---|---|---|---|---|---|---|
| v33 à v39 (422 poireaux) | 7 120 | 121 → 112 | 18 (3) | 302 → 302 | 169,2 → 169,1 | 409,66 → 411,00 | 0,0 % seul, −0,06 % équipe | 4 928 → 4 928 |
| v40 à v42 (168) | 2 717 | 60 → 54 | 8 (0) | 146 → 146 | 79,2 → 79,2 | 146,28 → 145,28 | −0,07 % seul, −0,13 % équipe | 2 284 → 2 288 |
| v43, 49 combats riches en poison (107) | 2 269 | 267 → 250 | 23 (3) | 96 → 99 | 53,2 → 55,8 | 104,09 → 106,52 | +1,4 % seul, −0,1 % équipe | 470 → 476 |

- **Mises à mort perdues par la 201 sur v43** (rejeu direct, builds `72a54b9`, `0717c26` et ce correctif). 55627339 T4 : victoire 0,48 →
  antidote (crédit 673) → victoire 0,48, rendue. 55627347 T12 : victoire 0,22 → antidote (crédit 156) → victoire 0,22, rendue. 55624656 T9 :
  mise à mort 0,24 à la hache seule (la double grenade y était létale, limite baissée de 110 de poison) → grenade et éboulement avec antidote →
  la même étape (s 975,5 → 808,5), non rendue : l'antidote relève la limite et rend jouables 707 dégâts au lieu de 340, effet réel et non
  crédit. 55625197 T6 : mise à mort sûre mais létale 0,56 → éboulement et antidote, non létal → la même, non rendue : sans antidote, l'iceberg
  reste létal (0,50). 55624656 T62 (AIcoleek, sans antidote) : 1 → 0,76 → 0,76, non rendue : changement de la 201 hors antidote (soin posé lu).
- **Mises à mort contre `0717c26`.** v43 : +2,44 sur 15 tours changés, aucune perdue (55627339 T4 +0,48, 55627347 T12 +0,22, 55587937 T10
  +0,93, 55587958 T5 0,10 → 0,83, 55587932 T13 et 55588004 T5 +0,04). v33 à v39 : +1,34, aucune perdue (55487811 T4 +0,76, 55452069 T15
  0,23 → 0,80). v40 à v42 : −1,00, 55586357 T6 : un bulbe ennemi (141 PV) tué à coup sûr par l'éboulement de l'étape à l'antidote. Sans le
  crédit (106 : deux ticks de 53 au poids 1), la ligne au stéroïde (victoire 0,49 au 3e tour) passe devant de 2,8 points sur 316 ; aux poids du
  faisceau, l'antidote y vaut 53 + 0,6 × 53 = 84,8 [mesuré au rejeu]. Critère « aucune mise à mort perdue » : manqué d'une, sur un quasi-ex aequo.
- **Tours létaux.** v43 : +3, Σ chance +2,6 : 55587958 T5 et 55624652 T16 (victoire 0,83 et 0,89, létale 1,00 dans le monde raté) et 55587937
  T10 (mise à mort 0,93, létale 0,59), au lieu de l'antidote. La Σ compte la chance du monde raté entière : environ 0,9 mort attendue sur ces
  trois tours [déduit]. v33 à v42 : nombre inchangé.
- **Morts par poison** (dernier coup reçu ; étape du dernier tour rejoué) : v33 à v39, 24 sur 145, antidote 10 → 10, marque létale 15 → 15 ;
  v40 à v42, 8 sur 68, 6 → 6 et 6 → 6 ; v43, 21 sur 46, 14 → 13 et 8 → 9 (55587958 T5) [mesuré au banc].
- **Ops et COUPURE** [mesuré, modélisé]. Tours aux appels identiques sans poison lu : −0,13 % (v33 à v42), −0,07 % (v43). Avec poison lu :
  +0,29 % (v33 à v39), −0,31 % (v40 à v42), +0,50 % (v43, la moitié sur 10 tours dont la profondeur change). COUPURE : 0, +4, +6. À appels
  identiques, les écarts vont par 2 dans les deux sens, aussi sur des tours sans poison à ops égales ou moindres (effet de seuil) ; v43 : +4 sur
  deux tours empoisonnés près du plafond (55587937 T9, 55625197 T6), +2 sur un tour changé.
- **Non fait.** Antidote sur un allié (cibles 30 du moteur) : le crédit de soin d'allié ne lit pas le poison posé sur l'allié ; le noter
  exactement demande de lire les effets des alliés à chaque tour (ops nouvelles) ; poids `allyHeal` de GrosPoivreau : 0, indifférent. Antidote
  comme simple soin (25 + jet × 10) : le soin existant le noterait, mais le proposer à chaque recharge double les sous-ensembles de soutiens, et
  la phase de soutien pèse 8 à 12 % des ops d'un tour (55627339 T1 : 357 387 sur 4 094 638 au niveau 2) : hausse nette [déduit]. Ticks d'après
  l'horizon : comptés nulle part, comme l'exposition.
- **Question à l'éleveur** : accepter 55586357 T6 (bulbe sûr laissé pour une victoire 0,49 deux tours plus tard) et les trois tours « gagner
  ou mourir » de v43 qui remplacent l'antidote ?
