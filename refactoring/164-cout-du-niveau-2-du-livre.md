---
id: "164"
titre: "Coût du niveau 2 du livre : GrosPoivreau atteint la profondeur 3 sous la garde de 8 M"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [147, 161, 163, 320, 321]
parallele_avec_precedente: oui
autres_couloirs: []
decision_eleveur: prise
etat: en-cours
---
# 164 · Coût du niveau 2 du livre : GrosPoivreau atteint la profondeur 3 sous la garde de 8 M

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Oui : touche la recherche du livre (`src/Classes/Plannification/`) ; la 220 (en même temps) touche `EnemyProfile.ts`. |
| Dépend de | 147 (garde de temps), 161 (temps réel du tour), 163 (coût du repli), 320 et 321 (aides d'allié par phase) |
| Couloir | FSC — faisceau, score et coût de la recherche |
| Priorité | P1 (analyse des combats de la version 15 ; décision de l’éleveur du 5 décembre : « les deux en parallèle ») |
| Taille | M |
| Agents | `developpeur` (skill `profil-ops`), puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite par l'orchestrateur le 5 décembre 2026, chiffres relevés par lui dans les
journaux archivés. Fiche de performance : **aucune décision ne doit changer**. Pas de déploiement sans l'accord de l'éleveur.

## Ce qui est établi

- **Garde de temps** (`Budgets.ts`) : `TIME_GUARD` 8 M (décision de l'éleveur du 5 décembre), `TIME_GUARD_COLD_SHARE` 0,5 au 1er tour d'un
  contexte. **Ne pas la changer** : au pire rythme mesuré en J9 (0,85 µs par opération), 8 M font 6,8 s, au-delà des 5 s du jeu. Versions 14
  et 15 : aucune coupure du jeu, tour le plus cher 7,17 M (GrosPoivreau).
- **Mesuré au journal** (lignes `COUPURE [livre]` et `[Book] profile … depth N`, combats seuls) :

  | Poireau | Version 11 | Versions 14 et 15 |
  |---|---|---|
  | GrosPoivreau : tours coupés, profondeur 3 | 35 %, 62 % (4 combats, 63 tours) | 33 %, 57 % (13 combats, 161 tours) |
  | Kassbi : tours coupés, profondeur 3 | 52 %, 52 % (9 combats, 282 tours) | 15 %, 69 % (14 combats, 526 tours) |

  La garde à 8 M a servi Kassbi, pas GrosPoivreau.
- **Coût des niveaux** (ligne `[Book] ops: … levels`, médianes ; niveau 2 complet seulement pour Kassbi) :

  | Poireau, versions | Niveau 1 | Niveau 2 | Niveau 2 : candidats, repli, soutien, invocation, reste |
  |---|---|---|---|
  | GrosPoivreau seul, v11 | 344 404 | 921 361 | 312 153, 56 134, 242 092, 64 960, 154 759 |
  | GrosPoivreau seul, v14-15 | 619 407 | 2 310 730 | 884 105, 120 202, 563 601, 163 664, 265 191 |
  | Kassbi, v11 | 578 027 | 1 172 215 | 634 734, 144 547, 9 135, 56 503 |
  | Kassbi, v12-13 | 746 847 | 1 592 906 | 887 815, 193 738, 11 181, 100 774 |
  | Kassbi, v14-15 | 658 305 | 1 710 921 | 967 288, 188 238, 10 086, 87 794 |

  Ces combats ne jouent pas les mêmes états (adversaires, bulbes) : la hausse entre la version 11 (`c2ff850`) et la version 12 (`23bfaa1`,
  fiches 320 et 321) est un indice à vérifier au banc, pas un fait.
- **Exemple** : 55393481 tour 14 (GrosPoivreau contre FitzChevalerie, 3 à 4 bulbes ennemis) : niveau 1 1,37 M ; niveau 2 4,80 M (candidats
  1 943 925, soutien 1 877 948, invocation 431 049, repli 169 956), développé pour 4 de ses 5 parents (`beam nodes bound (5 > 4)`) ; niveau 3
  sauté (`remaining ops 745716 < 1199936`). Dans ce combat, 8 tours coupés sur 14 : `beam nodes bound` 8 fois, `remaining ops < node cost` 4
  fois.
- **Code** : niveaux du faisceau (`BookBeam.ts`, boucle l. 280 à 340), développement d'un nœud (`BeamExpand.ts`), aides d'allié et protections
  (`AllyGuard.ts`, `BeamGuard.ts`, `AllySupport.ts`), invocation (`BookSummon.ts`).

## Travail demandé

1. **Mesurer d'abord** (skill `profil-ops` ; banc de coût `npm run bench:ops -- --fights … --build <commit> --turns`) sur les mêmes états, avec
   les builds `c2ff850` (version 11), `23bfaa1` (version 12) et `8806e96` (version 15) : coût par niveau et par rubrique (candidats, repli,
   soutien, invocation, reste), pour GrosPoivreau (55388778, 55388976, 55389065, 55391822 ; 55393298 à 55393308 ; 55393479 à 55393483) et Kassbi
   (55393484 à 55393488, 55393313 à 55393324). Dire si le coût d'un même état a monté entre les versions 11 et 12, et quel changement l'a fait
   (320, 321 ou autre), ou si la hausse vient des adversaires.
2. **Réduire le coût de façon exacte** : mêmes étapes, mêmes scores, même plan retenu sur les états rejoués, vérifiés par un test d'empreinte
   (comme `tests/threat-map-cost.test.mjs` de la fiche 219). Par exemple : mémo d'une lecture refaite à chaque nœud sous les mêmes entrées,
   valeur d'une aide d'allié calculée une fois par (aide, cible, tour), parents du niveau 2 qui partagent une case. Aucun seuil, aucune
   approximation, aucune limite de volume nouvelle.
3. **Effet attendu, à chiffrer** au banc de coût, avant et après : coût médian du niveau 2, part des tours qui atteignent la profondeur 3 et
   part des tours coupés, pour GrosPoivreau et Kassbi.
4. **Docs** : `docs/observation-et-faisceau.md` (coût du faisceau) ; une ligne dans `ChangeLog.md` (condenser, ne jamais relever un budget).
5. **Ne pas régresser** : 320, 321, 163, 219, 161. Banc de décision `--from 8806e96` sur les combats des versions 15, 14 et 11 : 0 tour changé à
   horizon égal (tout tour changé est expliqué).

## Commits attendus

- `perf(livre): …` (titre qui décrit le gain réel), un commit par réduction.

## Hors périmètre

- La garde de temps (8 M, 50 %) ; le repli gelé ; la carte de danger (fiche 219, faite) ; `EnemyProfile.ts` (fiche 220, en même temps).

## Critères de fin

- Chiffres de l'étape 1 avec étiquette ; gain par `bench:ops` ; test d'empreinte ; 0 tour changé ; `npm run typecheck` et `npm test` passent ;
  présenter le banc.
- Indicateurs en combat : GrosPoivreau au moins 75 % des tours à la profondeur 3 et au plus 15 % de tours coupés ; aucune ligne
  `COUPURE [jeu]`.
