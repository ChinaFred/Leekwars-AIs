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
etat: a-faire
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
