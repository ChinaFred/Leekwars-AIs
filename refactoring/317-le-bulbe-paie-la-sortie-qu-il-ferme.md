---
id: "317"
titre: "Le bulbe paie la sortie qu'il ferme : à son tour réel, une case finale qui retire une sortie à son chef coûte la perte attendue que le chef y gagne"
couloir: EQP
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [155, 316]
parallele_avec_precedente: non
autres_couloirs: [FSC]
decision_eleveur: prise
etat: a-faire
---
# 317 · Le bulbe paie la sortie qu'il ferme : à son tour réel, une case finale qui retire une sortie à son chef coûte la perte attendue que le chef y gagne

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Non : elle part de la branche de la 316 (même couloir, mêmes fichiers de bulbe). La 158 (FSC) travaille en même temps. |
| Dépend de | 155 (ébauche `ChiefExit.ts`), 316 |
| Couloir | EQP — équipe et bulbes |
| Priorité | P1 (question 40 : « oui pour les deux ») |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`, puis les fiches 151 et 155 (partie bulbe). Fiche écrite par l'orchestrateur le
4 décembre 2026, sans relecture contre le code par un tiers : relire chaque emplacement cité. Pas de déploiement sans l'accord de l'éleveur.

## Ce qui est établi

- **Exemple (mesuré, fiche 151)** : 55324909 T8, le casque du bulbe posé depuis la case 395 ferme la seule sortie de Kassbi ; T9 et T10
  `[Threat] 1/1 cells`, mort T11. J9.2 : 15 tours où Kassbi est enfermé par ses bulbes.
- **Ébauche de la 155** : `src/Team/ChiefExit.ts` dans `refactoring/outils/patches/155-repli-sortie.patch`, non testée ni branchée.
  Contraintes notées : `computeReachableCells` ne sait qu'ignorer des entités (pas bloquer une case en plus) ; le coût se retranche aux endroits
  où `env.collateral` l'est (`BeamStep.stepOf`, notation élaguée de `BeamExpand`) ; le tour du bulbe : `playBulbTurn` (`src/Team/BulbTurn.ts`),
  appelé par `BookTurn.ts` avec le profil des bulbes.
- **Question de l'agent de la 155, tranchée ici** : le prix de la sortie fermée est la perte attendue supplémentaire du chef (sa meilleure
  sortie avec la case occupée, moins sans), au poids que l'objectif du bulbe donne déjà aux PV de son chef pour une protection. C'est le revers
  d'un casque : même unité, même poids, aucun terme ni seuil nouveau. Si l'objectif n'a pas ce poids, le dire avant d'en choisir un.

## Travail demandé

1. **Mesurer d'abord** sur J9 à version 2 : tours où la case finale d'un bulbe retire au chef sa meilleure sortie ; perte attendue du chef avec
   et sans la case ; PV réellement perdus par le chef aux phases suivantes. Coût d'un parcours de la zone du chef (`bench:ops`).
2. **Le bulbe paie** (tour réel du bulbe seulement) : la carte du chef du début de son tour suffit (ses cases au-delà se lisent sur la case
   connue la plus proche) ; au plus 2 parcours de la zone du chef par case finale distincte du bulbe ; garde de budget chiffrée, coupure en
   clair (`COUPURE`). Le bulbe simulé (`playSimBulb`) reste hors périmètre.
3. **Journal** : au tour d'un bulbe, la sortie qu'il ôte à son chef (une ligne bon marché). Mettre à jour `docs/observation-et-faisceau.md`.
4. **Ne pas régresser** : 132, 146, 153, 308, 312, 315, 316. Banc sur la version 2 (`4dde5ee`) et `d4edf84` : tours de bulbe changés, tours
   où le chef est enfermé par ses bulbes avant / après, casques perdus ; coût par `bench:ops`.
5. Tests : bulbe de 55324909 T8 : il ne choisit pas 395 si une autre case permet le même casque ; garde : terrain ouvert, décision inchangée.

## Commits attendus

- `feat(equipe): un bulbe paie la sortie qu'il ferme à son chef`

Documents : `docs/strategies.md`, `docs/observation-et-faisceau.md`, une ligne dans `ChangeLog.md` (condenser, ne jamais relever un budget).

## Hors périmètre

- Le repli du chef (fiche 158) ; le bulbe simulé ; le repli gelé.

## Critères de fin

- Chiffres de l'étape 1 avec étiquette ; tests ; banc et coût ; `npm run typecheck` et `npm test` passent ; présenter le banc.
- Indicateurs en combat : tours où Kassbi est enfermé par ses bulbes (J9.2 : 15) ; morts qui suivent.
