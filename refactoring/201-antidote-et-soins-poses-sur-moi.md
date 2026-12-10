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
etat: a-faire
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
