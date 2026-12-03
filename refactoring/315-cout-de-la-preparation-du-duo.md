---
id: "315"
titre: "Préparation du livre moins coûteuse quand les corps alliés se multiplient, à résultat identique"
couloir: EQP
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [128, 136, 140, 147, 308]
parallele_avec_precedente: oui
autres_couloirs: [FSC, ENN]
decision_eleveur: prise
etat: a-faire
---
# 315 · Préparation du livre moins coûteuse quand les corps alliés se multiplient, à résultat identique

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente (314) | Oui. La fiche 150 travaille en même temps dans `BookEntities.ts`, `AllyGuard.ts`, `BookObjective.ts`, `BookSummon.ts`, `Beam*.ts` : y garder des changements petits. |
| Dépend de | 128, 136, 140, 147, 308 |
| Couloir | EQP — équipe (livre : FSC ; carte de danger : ENN) |
| Priorité | P1 (question 35 : « Oui vas-y ») |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite par l'orchestrateur le 3 décembre 2026 sur l'analyse des failles de J9 et
J9.2 (agent `stratege`, faille 3) et les questions Q5 et 140 Q1, sans relecture contre le code par un tiers : relire chaque emplacement
cité. C'est une baisse de coût, pas une décision de jeu : **aucune décision ne change à budget égal**.

## Ce qui est établi

- **Mesuré par le stratège (J9.2, `d4edf84`)** : Poireautecteur (plafond 1 M d'opérations) atteint le plafond du tour dans 47 de ses 166
  tours (28 %), dont 36 dans 55324901 ; J9 : 42 sur 344. Dans ces tours, 354 des 500 PT sont perdus (71 %, contre 56 % hors coupure) ;
  profondeur ≤ 1 dans 75 % de ses tours. Kassbi en duo : profondeur 3 dans 36 % des tours (68 % en J9).
- **Exemple** : 55324901 T28 : `[Observe] ops: … threat 373080` ; `COUPURE [carte de danger] … 601 236 opérations utilisées sur 1 000 000` ;
  `[Book] friends in my zone shots: #0 2.00/HP, #4 0.35/HP, … #8 0.35/HP` ; `prepare 338192` ; `SEARCH CUT [livre] cause=operations reserve
  (global cap) … niveau_atteint=0` ; `plan none` ; du tour 28 au tour 42, 10 tours à 0 PT.
- **Mesuré** : la préparation coûte 28 000 à 40 000 opérations avec 0 à 2 corps amis tarifés, 300 000 à 410 000 avec 5 à 8, soit environ
  +45 000 par corps. **Déduit, non profilé** : la part de `friendsOf` (`BookEntities.ts`, prix d'un corps ami, fiches 128 et 308), de
  `bulbAidTargets`, `allyHealersOf` (`BeamAllyHeal.ts`) et `needyAids` ; tous les bulbes ont le même prix par PV, recalculé pour chacun.
- **Bilan du plan** : la carte de danger tronquée des poireaux à 1 M (vers 615 000 opérations) est la première cause de passage au repli
  gelé (J9.2 : 11 tours du plan B, presque tous dans 55324901). `BookPlanner.ts` fait 49 002 octets : aucun fichier de `src/` ne doit
  dépasser 50 Ko (un nouveau fichier est permis).

## Travail demandé

1. **Mesurer d'abord** : `bench:ops --turns` sur les états de 55324901 (T22 à T45) et d'autres tours à 5 corps alliés ou plus (J9, J9.2) ;
   coût par phase (préparation détaillée par fonction, carte de danger, niveaux) et par corps allié.
2. **Baisser le coût sans changer un résultat** : prix calculé une fois par modèle de bulbe (et par recherche), tables précalculées, pas
   de travail refait par corps quand il ne dépend pas du corps ; un seul parcours des zones pour toutes les cibles (140 Q1) ; ne tarifer
   un corps que si un de mes coups de zone peut le toucher ce tour (portée + rayon), ce qui est exact : un corps hors d'atteinte ne change
   aucun score. Même travail pour la carte de danger si l'étape 1 y montre un coût par corps allié.
3. **Ne pas régresser** : banc de rejeu sur `d4edf84` et `de569fe` à budget égal : 0 tour changé ; puis au budget réel, lister les tours
   qui changent parce que la recherche va plus loin. Coût par `bench:ops`, avant et après, par nombre de corps alliés.
4. Tests : la préparation d'un état à 7 bulbes coûte moins qu'avant (chiffre) avec des prix identiques ; garde : sans corps allié, coût et
   prix inchangés.

## Commits attendus

- `perf(equipe): préparation moins coûteuse avec beaucoup de corps alliés`

Documents : `docs/strategies.md` (budgets) si une valeur y est citée ; une ligne dans `ChangeLog.md`.

## Hors périmètre

- Réserver ou retirer l'éclaireur de Poireautecteur, toute garde qui change le résultat, tout changement de prix d'un PV de bulbe
  (question à part, avec les aides apprises) ; le repli gelé.

## Critères de fin

- Chiffres de l'étape 1 avec étiquette ; gain de l'étape 2 ; tests ; banc et coût ; `npm run typecheck` et `npm test` passent.
- Indicateurs en combat : tours de Poireautecteur au plafond (J9.2 : 47 sur 166) et PT perdus dans ces tours (71 %) ; profondeur atteinte ;
  tours du plan B.
