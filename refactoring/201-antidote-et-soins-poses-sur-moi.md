---
id: "201"
titre: "Antidote et soins posés sur moi : retirer un poison sûr devient un candidat"
couloir: EQP
priorite: P1
moteur: opus
reflexion: high
taille: M
depend_de: [196]
parallele_avec_precedente: oui
autres_couloirs: [FSC]
decision_eleveur: prise
etat: fait
---
# 201 · Antidote et soins posés sur moi : retirer un poison sûr devient un candidat

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente | Oui : couloir à part de la 203 ; la 202 suit dans ce couloir. |
| Dépend de | 196 (poison posé sur moi, perte sûre) |
| Couloir | EQP — équipement et puces |
| Priorité | P1 (10 décembre : suite de la 196 ; règle de l'éleveur, tout item équipable traité exactement ; ouverte par l'orchestrateur) |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` et la fiche 196 (section « Mesure »). Pas de déploiement par l'agent.

## Ce qui est établi (fiche 196, code et journaux lus)

- Depuis la 196, le poison déjà posé sur moi est une perte sûre (limite létale, chance de mort, PV simulés).
- GrosPoivreau porte l'antidote (puce 110), que le livre ne lance jamais : `supportOf` refuse une puce dont tous les effets ne sont pas des
  soins, et aucun « support:antidote » n'apparaît dans les journaux des 1 900 combats copiés. 55579809 T50 (danger 0, 74 de poison sur
  16 PV) et 55583849 T2 (334 de poison) : il aurait retiré le poison (déduit, 196).
- Soin sur la durée déjà posé sur moi au tour réel : la racine ne le lit pas ; son tick peut passer avant le poison selon l'ordre des
  effets (55579815 T8 : 54 de soin, 253 de poison).

## Travail demandé

1. **Vérifier l'effet officiel** de la puce 110 et de tout effet qui retire un poison ou un effet périodique (API publique `chip/get-all`,
   moteur officiel, GET seulement) : ce qui est retiré, sur qui, à quel moment, ordre des ticks au début du tour.
2. **Ajouter** le lancer d'un effet qui retire un poison posé (sur moi, et sur un allié si le moteur le permet) comme candidat du livre :
   son gain au score est la perte sûre évitée, lue comme la 196 la compte (aucune valeur nouvelle, aucun seuil). Générique : tout item dont
   l'effet est de ce type.
3. **Lire** le soin sur la durée posé sur moi au tour réel, dans l'ordre exact des ticks du moteur.
4. **Tests** qui échouent sans le changement : 55579809 T50 ou 55583849 T2 rejoué (antidote retenu si le score le veut) ; test unitaire du
   gain ; ordre poison et soin posés.
5. **Banc** contre la branche d'intégration : banc v33 à v39, rejeu des combats v40 à v43 (`LWGarden/Data/hq-fights`) ; tours changés,
   antidotes lancés, morts par poison, mises à mort au tour joué, ops et COUPURE.
6. **Docs** : `docs/strategies.md`, `docs/observation-et-faisceau.md` si la racine change, ChangeLog.

## Commits attendus

- `feat(livre): …` avec `Version:`, `Stratégie:` et `Tests:`.

## Hors périmètre

- La courbe de mort (`deathChance`, `LETHAL_PENALTY`), la perte attendue et sa part (session parallèle) ; l'équipement choisi (éleveur) ; le
  repli gelé (correctif seulement).

## Critères de fin

- L'antidote est un candidat exact ; aucune mise à mort au tour joué perdue ; ops et COUPURE sans hausse nette ; `npm run typecheck` et
  `npm test` passent ; documents au budget.

## Mesure (10 décembre, banc contre `72a54b9`, même build instrumenté ; ops modélisées, le modèle sous-estime d'environ 10 %)

**Effet officiel (GET du 10 décembre).** `https://leekwars.com/api/chip/get-all` : antidote (puce 110) = effet 23 `ANTIDOTE` (valeur 100,
durée 0, cibles 30) puis effet 2 soin (25 + jet × 10, cibles 30) ; 3 PT, portée 0 à 4, vue, recharge 4. Aucune autre puce ni arme
(`weapon/get-all`) ne porte l'effet 23 ; Libération (34, effet 9) et Exaspération (425, effet 60) réduisent les effets (poisons et mes boosts
compris) sans les retirer : hors de cette fiche. Moteur (`leek-wars-generator`, branche `master`) : `effect/EffectAntidote.java` appelle
`Entity.clearPoisons`, qui retire tout `EffectPoison` de la cible, de tout lanceur, au lancer (durée 0) ; cibles 30 = alliés, lanceur, poireaux,
invocations (`Attack.filterTarget`) : moi ou un allié. `Entity.startTurn` : chaque effet périodique tick dans l'ordre de la liste `effects`
(ordre d'ajout ; `classes/EntityClass.getEffects` la rend dans cet ordre), arrêt à la mort ; `EffectPoison.applyStartTurn` : min(PV, valeur),
0 si invincible ; `EffectHeal.applyStartTurn` : plafonné aux PV manquants.

**Code (`feat(livre)`).** Puce dont un effet `ANTIDOTE` m'atteint : soutien sur moi (`SupportItem.cleanses`), proposé seulement quand un poison
posé au tour réel est encore sur moi ; son étape : rien ne tombe (limite, PV simulés), score + `defense` × poison posé évité (ticks des lanceurs
vivants avant la fin du combat, au plus mes PV de fin de tour). Soin sur la durée posé sur moi lu (`myHealingOf`, `SimState.healing`) ; dans la
limite, un poison est net du soin posé avant lui (`PendingPoison.cover`). Journal : ` cleanse <n>`.

**Banc** (les combats réels n'ont jamais lancé l'antidote : rejoué depuis l'état réel, il est prêt à chaque tour empoisonné ; en combat, une
fois tous les 4 tours [déduit]).

| Échantillon | Tours de poireau | Antidotes | Tours changés (avec antidote) | Tours létaux | Σ chance de mort | Mises à mort au tour joué | Ops par tour | COUPURE |
|---|---|---|---|---|---|---|---|---|
| v33 à v39 (422 poireaux) | 7 120 | 0 → 121 | 165 (116) | 311 → 302 | 178,0 → 169,3 | 366,39 → 367,11 | +0,16 % | 4 922 → 4 922 |
| v40 à v42 (168) | 2 717 | 0 → 60 | 80 (59) | 151 → 145 | 84,9 → 78,8 | 126,10 → 127,11 | −0,2 % seul, 0,0 % équipe | 2 276 → 2 288 |
| v43, 49 combats où GrosPoivreau subit un poison (107) | 2 269 | 0 → 267 | 330 (260) | 110 → 96 | 63,7 → 53,2 | 75,47 → 73,26 | +0,8 % seul, +0,4 % équipe | 466 → 468 |

- **Morts par poison** (dernier coup reçu : un tick de poison) de GrosPoivreau, dernier tour rejoué : v40 à v42, 6 sur 6 avec antidote, plus
  marqué létal dans 2 (55579809 T50, 55583849 T2), Σ chance 4,31 → 2,12 ; v33 à v39, 10 sur 10, plus létal dans 7, 7,83 → 1,14 ; v43, 14 sur 14,
  4,58 → 0,96 [mesuré au banc]. Kassbi, PsyKeDiLeek, AIcoleek, Poireautecteur (sans antidote) : inchangés.
- **Tours changés sans antidote** (21, 49, 70) : soin sur la durée posé lu (vaccin d'un allié sur PsyKeDiLeek, 55583945 T6) et ordre des ticks.
- **Mises à mort** : v33 à v39, une sûre perdue (55452062 T3, 1 → 0,71) et une gagnée (55489071 T4) ; v40 à v42, une gagnée (55586352 T3,
  perdue par la 196) ; v43, −2,21 sur 49 tours changés : 55625197 T6 (sûre mais létale 0,56 → antidote, non létal), 55627339 T4 (victoire 0,48),
  55627347 T12 (0,22), 55624656 T9 (0,24), 55624656 T62 (1 → 0,76, sans antidote). Biais lu : le crédit de l'antidote n'a pas de pendant dans un
  monde gagné (le poison n'y tombe plus, rien ne l'y compte) ; il favorise l'antidote face à une victoire incertaine [déduit]. Question à l'éleveur.
- Ops et COUPURE : sans hausse nette sur v33 à v42 ; +0,4 à +0,8 % sur l'échantillon v43, choisi riche en poison [mesuré, modélisé].
- Non fait : antidote sur un allié (le moteur le permet ; poids `allyHeal` de GrosPoivreau : indifférent, 0) ; antidote comme simple soin sans
  poison (non proposé, comme avant) ; relance d'un soin sur la durée encore posé (recharge ≥ durée pour vaccin et sérum : sans cas).
