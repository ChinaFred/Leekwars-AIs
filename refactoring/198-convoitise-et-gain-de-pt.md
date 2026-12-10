---
id: "198"
titre: "Convoitise (item 120) : le livre crédite un gain de PT que le jeu ne donne pas"
couloir: EQP
priorite: P1
moteur: opus
reflexion: high
taille: S
depend_de: []
parallele_avec_precedente: oui
autres_couloirs: [FSC]
decision_eleveur: prise
etat: fait
---
# 198 · Convoitise (item 120) : le livre crédite un gain de PT que le jeu ne donne pas

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente | Oui : couloir à part de la 196 ; la 199 suit dans ce couloir. |
| Dépend de | — |
| Couloir | EQP — équipement et puces |
| Priorité | P1 (8 décembre : nouvel équipement de GrosPoivreau, stratège de la session parallèle ; ouverte par l'orchestrateur) |
| Taille | S |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Pas de déploiement par l'agent. Le code doit traiter exactement tout item équipable,
sans cas particulier par item quand une règle générique suffit.

## Ce qui est établi (journaux réels v42, stratège, non rejoué)

- **55586407 T6** (GrosPoivreau) : plan `stalactite boost:covetousness+steroid`, la stalactite n'est jamais tirée, `TP 9/14` à la ligne
  `[History]`. Le livre a compté un gain de PT que le jeu n'a pas donné. Combat dans `LWGarden/Data/hq-fights`.
- Effet officiel (vérifié le 8 décembre 2026, GET `https://leekwars.com/api/chip/get-all`, puce 120) : coût 2, portée 0 à 8, ligne de vue, zone
  9 (X 2), recharge 2 ; un effet `RAW_BUFF_TP` (32) de 1, 2 tours, cibles 29 (ennemis, lanceur, poireaux, invocations : pas d'allié),
  modificateurs 6 (multiplié par le nombre de cibles + sur le lanceur). Moteur (`Attack.applyOnCell`, `EffectRawBuffTP`) : le lanceur n'est
  jamais compté ; gain = 1 × ennemis de la zone. Lancée sur ma case sans ennemi en diagonale : 0 PT. Même lecture pour Précipitation (122, PM).

## Travail demandé

1. **Vérifier l'effet officiel** de l'item 120 (documentation ou API publique du jeu, GET seulement) : type d'effet, cible, valeur, durée,
   moment où il s'applique, conditions.
2. **Lire** comment le code modélise cet effet (tables d'items, boosts de PT, ordre des actions) et trouver l'écart.
3. **Corriger** de façon générique (tout effet du même type), ou dire pourquoi l'effet ne peut pas être modélisé exactement.
4. **Tests** qui échouent sans le changement : rejeu de 55586407 T6 (fixture) ou test unitaire de l'effet.
5. **Banc** des combats de GrosPoivreau qui portent l'item (v41, v42) : tours changés, PT perdus.
6. **Docs** : `docs/strategies.md` si une règle d'item change, ChangeLog.

## Commits attendus

- `fix(…): …` avec `Version:`, `Stratégie:` et `Tests:`.

## Hors périmètre

- Les poids de profil et l'équipement choisi (éleveur) ; le repli gelé.

## Critères de fin

- 55586407 T6 ne compte plus de PT absents ; `npm run typecheck` et `npm test` passent ; documents au budget.
