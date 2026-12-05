---
id: "165"
titre: "Partie commune des ensembles d'aides : une étape lit une fois ce qui ne dépend pas des soins et boucliers essayés"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [164, 146, 318, 320]
parallele_avec_precedente: oui
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 165 · Partie commune des ensembles d'aides : une étape lit une fois ce qui ne dépend pas des soins et boucliers essayés

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Oui : touche `BeamStep.ts`, `BeamRefine.ts` et `BeamFacts.ts` ; la 221 (en même temps) touche `EnemyMemory.ts` et `EnemyProfile.ts`. |
| Dépend de | 164 (coût du niveau 2), 146, 318, 320 (aides d'allié) |
| Couloir | FSC — faisceau, score et coût de la recherche |
| Priorité | P1 (décision de l'éleveur du 5 décembre, retour de la 164 : « fiche 165 exacte ») |
| Taille | M |
| Agents | `developpeur` (skill `profil-ops`), puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` et `refactoring/164-cout-du-niveau-2-du-livre.md`. Fiche de performance : **aucune décision
ne doit changer**. Pas de déploiement sans l'accord de l'éleveur.

## Ce qui est établi

- **Mesuré par la 164** (profil du seul poireau, version 15, niveau 2 du livre, opérations modélisées) : GrosPoivreau 448 M en propre ; `stepOf`
  (`BeamStep.ts` l. 199, environ 240 lignes) 200,8 M inclusifs (45 %) en 136 512 appels, dont 112,0 M (25 %) venus de `bestSupport`
  (`BeamRefine.ts` l. 141) : 89 054 appels pour 8 176 appels de `bestSupport`, environ 11 ensembles d'aides (soins, boucliers) chacun.
  Kassbi : `stepOf` 13 %, `expandTurn` 26 % en propre ; pas de puce de protection.
- **Déduit par la 164** : une partie de `stepOf` ne dépend pas de l'ensemble d'aides essayé (ennemis de chaque phase, coups, cibles tuées, zone,
  coups sur les amis, fraction de perte, progrès) ; la lire une fois par combo relu ferait gagner 6 à 8 % du niveau 2 de GrosPoivreau. Un mémo
  de `careAt` (`ItemCare.ts` l. 150) et `careStatsOf` (`BeamFacts.ts` l. 83) par (état, variante, soutien) : 2 à 3 %.
- **Intégré** (164, `875fb24`) : valeur d'une protection partagée entre cases finales, niveau 2 de GrosPoivreau −3,2 % ; test d'empreinte
  `tests/guard-value-cost.test.mjs`.
- **Garde de temps** : 8 M et 50 % au 1er tour ; ne pas la changer.

## Travail demandé

1. **Mesurer d'abord** (banc de coût sur l'état de départ ; outils de profil de la 164 dans le dossier de session `scratchpad/f164/`) : ce que
   `stepOf` refait pour chaque ensemble d'aides et qui ne dépend pas de lui, poste par poste, en opérations.
2. **Réduction exacte** : séparer dans `stepOf` la partie qui ne dépend pas de l'ensemble d'aides et la lire une fois par combo relu ; garder
   les mêmes étapes, les mêmes scores et le même plan, vérifiés par un test d'empreinte sur des mondes tirés à graine fixe (comme celui de la
   164) qui passe à l'identique avant et après. Puis, si la mesure le justifie, le mémo de `careAt` et `careStatsOf`. Aucun seuil, aucune
   approximation, aucune limite de volume nouvelle.
3. **Effet chiffré** au banc de coût, avant et après : coût médian du niveau 2 et des candidats, pour GrosPoivreau et Kassbi.
4. **Docs** : `docs/observation-et-faisceau.md` (coût du faisceau) ; une ligne au ChangeLog (condenser, ne jamais relever un budget).
5. **Ne pas régresser** : 164, 146, 318, 320, 321. Banc de décision `--from` l'état de départ sur les combats des versions 15, 14 et 11 : 0 tour
   changé à horizon égal.

## Commits attendus

- `refactor(livre): …` pour la séparation de `stepOf` si elle est faite seule, puis `perf(livre): …` par réduction (titre qui décrit le gain
  réel).

## Hors périmètre

- La garde de temps ; le repli gelé ; la carte de danger ; le modèle de perte (fiche 221, en même temps) ; toute décision de stratégie (moins
  de parents, approximation).

## Critères de fin

- Chiffres de l'étape 1 avec étiquette ; gain par `bench:ops` ; test d'empreinte ; 0 tour changé ; `npm run typecheck` et `npm test` passent ;
  présenter le banc.
- Indicateurs en combat : ligne `[Book] ops … 2:` de GrosPoivreau (candidats et niveau 2) ; part des tours à la profondeur 3 et des lignes
  `SEARCH CUT … beam nodes bound` ; aucune ligne `COUPURE [jeu]`.
