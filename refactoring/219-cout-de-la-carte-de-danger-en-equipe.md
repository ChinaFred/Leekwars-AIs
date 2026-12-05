---
id: "219"
titre: "Coût de la carte de danger en équipe : rendre à la recherche les opérations que la carte prend sous la garde de temps"
couloir: ENN
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [216, 147, 161]
parallele_avec_precedente: oui
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 219 · Coût de la carte de danger en équipe : rendre à la recherche les opérations que la carte prend sous la garde de temps

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Oui : touche `src/Classes/Context/Threat*.ts` et `GeometricShotCells.ts` ; la 321 (en cours) touche `AllyGuard.ts` et `BeamGuard.ts`. |
| Dépend de | 216 (découpage de la carte), 147 (garde de temps), 161 (temps réel du tour) |
| Couloir | ENN — modèle de l'ennemi et carte de danger |
| Priorité | P1 (combats de la version 11 ; décision de l'éleveur du 5 décembre, question 47 : « oui, en parallèle ») |
| Taille | M |
| Agents | `developpeur` (skill `profil-ops`), puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite par l'orchestrateur le 5 décembre 2026, chiffres relevés par lui dans les
journaux des combats de la version 11 (`c2ff850`, archivés le 5 décembre). Fiche de performance : **aucune décision ne doit changer**. Pas de
déploiement sans l'accord de l'éleveur.

## Ce qui est établi

- **Garde de temps** (`OPS_BUDGET.TIME_GUARD` = 4 M, `TIME_GUARD_COLD` = 2,3 M au 1er tour d'un contexte, `Budgets.ts` l. 53 à 69) : le jeu coupe
  une exécution de plus de 5 s de temps réel. GrosPoivreau et AIcoleek ont 20 M d'opérations permises, mais ne dépassent jamais 4 M. **Ne pas
  changer la garde.**
- **Mesuré au journal** (version 11, lignes `[Observe] ops: … threat N`, `[Guard] search at`, `[Threat] … pairs, … LoS`, `COUPURE [livre]`) :

  | Poireau, combats | Carte de danger, médiane (p90) | Début de la recherche, médiane | Tours coupés au livre | 1er niveau coupé |
  |---|---|---|---|---|
  | AIcoleek, équipe | 1,31 M (2,34 M) | 1,47 M | 90 % (v9 95 %) | 28 sur 197 (v9 53 sur 320) |
  | GrosPoivreau, équipe | 0,69 M (1,24 M) | 0,96 M | 89 % (v9 85 %) | 15 sur 181 |
  | PsyKeDiLeek, équipe | 0,66 M (1,28 M) | 0,79 M | 28 % | 0 sur 192 |
  | Kassbi seul | 0,49 M (0,98 M) | 0,69 M | 50 % (v9 57 %) | 1 sur 267 |

  Taille de la carte, médianes : AIcoleek 50 cases, 4 ennemis armés, 803 paires, 587 lignes de vue (environ 1 600 opérations par paire) ;
  Kassbi seul 59 cases, 1 ennemi armé, 385 paires, 365 lignes de vue. Exemple : 55388476 (AIcoleek, tour 5) : carte 1,85 M, recherche à
  2,02 M, 2e niveau coupé à 3,68 M.
- **Code** : `buildThreatMap` (`ThreatMap.ts` l. 50), options par ennemi (`ThreatOptions.ts`), plan d'une paire (`ThreatOutcome.ts`), cases de tir
  et lignes de vue (`GeometricShotCells.ts`), collatéral (`ThreatCollateral.ts`). Déjà fait (28 novembre) : table par distance, arrêt anticipé
  par majorant.

## Travail demandé

1. **Mesurer d'abord** (skill `profil-ops` ; banc de coût `npm run bench:ops`, outil hors dépôt permis : le dire) sur les combats d'équipe de la
   version 11 (55387711 à 55387722, 55388419 à 55388476 ; Kassbinette) et de la version 9 : où partent les opérations de la carte par paire
   (options d'un ennemi, cases de tir, lignes de vue, plan d'une paire, collatéral, bulbes et corps), relectures sous les mêmes entrées. La carte
   se calcule à l'observation, avant tout message d'équipe : l'état rejoué de `fight.json` suffit pour la mesurer, même aux tours d'équipe que le
   banc de décision ne valide pas (le dire).
2. **Réduire le coût de façon exacte** : même carte (danger, parts par ennemi, `truncated`) sur les tours rejoués, comparée case par case par un
   test d'équivalence. Par exemple : mémo partagé entre ennemis qui ont les mêmes items, lignes de vue lues une fois par (case, case de tir),
   paires inutiles écartées par un majorant exact. Aucun seuil, aucune approximation de la carte.
3. **Effet attendu, à chiffrer** : début de la recherche et part des tours qui atteignent le 2e et le 3e niveau, au banc de coût, avant et après,
   pour AIcoleek, GrosPoivreau, PsyKeDiLeek et Kassbi.
4. **Docs** : `docs/observation-et-faisceau.md` (carte de danger, coût) ; une ligne dans `ChangeLog.md` (condenser, ne jamais relever un
   budget).
5. **Ne pas régresser** : 215, 216, 218, 159 (carte coupée), 161. Banc de décision `--from c2ff850` sur les combats des versions 11, 9 et 3 :
   0 tour changé à horizon égal (tout tour changé est expliqué).

## Commits attendus

- `perf(carte): …` (titre qui décrit le gain réel), un commit par réduction.

## Hors périmètre

- La garde de temps (4 M, 2,3 M) ; le repli gelé ; la recherche du livre (fiche 163 pour le repli) ; la carte des alliés calculée par le chef
  (à part, si la mesure la montre lourde : le dire).

## Critères de fin

- Chiffres de l'étape 1 avec étiquette ; gain par `bench:ops` (carte, début de recherche, niveaux atteints) ; test d'équivalence ; 0 tour changé ;
  `npm run typecheck` et `npm test` passent ; présenter le banc.
- Indicateurs en combat : `[Observe] ops … threat` (AIcoleek médiane 1,31 M), `[Guard] search at`, `COUPURE [livre]` et 1er niveau coupé par
  poireau d'équipe.
