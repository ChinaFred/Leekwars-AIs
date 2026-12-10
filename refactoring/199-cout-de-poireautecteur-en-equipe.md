---
id: "199"
titre: "Coût de Poireautecteur en équipe et carte de danger à 5 ennemis"
couloir: EQP
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [194, 198]
parallele_avec_precedente: non
autres_couloirs: [FSC]
decision_eleveur: prise
etat: fait
---
# 199 · Coût de Poireautecteur en équipe et carte de danger à 5 ennemis

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Non : suit la 198 dans le couloir EQP. |
| Dépend de | 194 (coût de la recherche, version 42) |
| Couloir | EQP (soigneur en équipe) ; observation (carte de danger) |
| Priorité | P1 (8 décembre : combats réels v42, stratège de la session parallèle ; reste de la 194 ; ouverte par l'orchestrateur) |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` et la fiche 194 (section non faite : carte de danger). Pas de déploiement par l'agent.

## Ce qui est établi

- **Poireautecteur en équipe, v42** (stratège) : niveau 1 coupé 43 fois sur 152 tours, profondeur 1 dans 80 % des tours, un « plan none »
  à 0 PT (55586461 T3). Non amélioré par la 194 (confondu avec son passage de 4 à 5 PM). Kassbi en duo, lui, est revenu sous la v39.
- **Carte de danger à 5 ennemis** (194, mesuré sur 55580286, tournoi) : T1 `prepareOptions` 500 k dont `topOf` 389 k ; T2 1,04 M (`topOf`
  502 k, `bodyOption` 154 k) plus `computeLeapCells` 385 k, soit 1,19 M pour 1 M permis : tour coupé par le jeu. Pistes de la 194 : un
  majorant moins cher que `topOf` pour trier les options (valeur exacte gardée là où `ThreatCollateral` la lit), options d'un ennemi gardées
  d'un tour à l'autre quand ses entrées n'ont pas changé, ennemis hors de portée de nos cases écartés plus tôt.

## Travail demandé

1. **Profiler** les tours de Poireautecteur en équipe (combats v42 copiés dans `LWGarden/Data/hq-fights`, outils de `sondes/cout-194/`) :
   où partent les ops avant et pendant le niveau 1 ; ce qu'est le « plan none » de 55586461 T3 (tour perdu ou plan vide voulu).
2. **Réduire** sans changer les choix (calculs partagés, lectures paresseuses, coupes exactes), carte de danger à 5 ennemis comprise.
   Aucun seuil.
3. **Tests** : un test de coût ou d'équivalence qui échoue sans le changement ; si le « plan none » est un défaut, un rejeu de 55586461 T3.
4. **Mesure** : banc de référence contre la version 42 et rejeu des combats v40 à v42 : ops, pics, niveau 1 coupé, profondeur, COUPURE, par
   poireau, seul et en équipe ; choix inchangés hors budget.
5. **Docs** : `docs/observation-et-faisceau.md` (carte de danger, recherche), ChangeLog (condenser).

## Commits attendus

- `perf(…): …` avec `Version:`, `Stratégie:` et `Tests:` ; un commit par réduction.

## Hors périmètre

- Les valeurs du score ; les poids de profil ; la part de la perte (session parallèle) ; le repli gelé.

## Critères de fin

- 55580286 T2 sous 1 M ; Poireautecteur en équipe : niveau 1 coupé et profondeur 1 en baisse ; choix inchangés hors budget ; `npm run
  typecheck` et `npm test` passent ; empreintes sous Node 24 si elles changent ; documents au budget.

## Mesure (rejeu modélisé, banc contre `3ef0501`, même build instrumenté)

- « plan none » de 55586461 T3 (journal réel v42) : tour perdu faute d'opérations, pas un plan vide voulu (carte 550 k, recherche à 674 k,
  niveau 1 coupé à 905 k, profondeur 0, repli tactique coupé à 959 k, 0 PT). Le rejeu modélisé ne le reproduit pas (plan trouvé) : pas de
  test de rejeu.
- Trois réductions à résultat identique : plus grand plan d'une option lu à la demande (`topOf`), plan d'une paire non calculé si son majorant
  ne bat pas (`exceeds`), zone de saut sans vue par anneaux. Carte de Poireautecteur en équipe (v40 à v42, 303 tours) : 96,2 M → 87,1 M ;
  ops par tour presque inchangées (rendues au livre).
- Poireautecteur en équipe : v40 à v42, niveau 1 coupé 69 → 61, profondeur 1 215 → 206, « plan none » 3 → 3 (seul 55580286 T2 commun) ; v33 à v39
  (883 tours), 120 → 111, 517 → 500, 3 → 0. Tous : ops −0,65 % (v33-v39), −0,75 % (v40-v42) ; COUPURE 4 872 → 4 792 et 2 150 → 2 096.
  Tours de poireau changés : 52 et 39. Les 8 tours changés sans ligne de coupe (bulbes compris, 5 combats) ne le sont plus à 40 M d'ops :
  choix inchangés hors budget.
- Non atteint : 55580286 T2 reste au-dessus de 1 M (1,19 → 1,05 M). Sa 1re case de carte coûte 540 k (`planShots` 444 k, dont un
  ennemi qui pose une vulnérabilité : `vulnerablePlan`, sans majorant) et le plafond de la carte n'est lu qu'entre deux cases. Le lire
  plus finement change les coupes : à trancher.
