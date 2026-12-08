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
etat: a-faire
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
