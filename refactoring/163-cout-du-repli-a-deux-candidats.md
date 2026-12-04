---
id: "163"
titre: "Coût du repli à deux candidats : la lecture des sorties de la 158 ne mange plus les niveaux 2 et 3"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [107, 158, 161]
parallele_avec_precedente: oui
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 163 · Coût du repli à deux candidats : la lecture des sorties de la 158 ne mange plus les niveaux 2 et 3

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Oui : part de la version 9 ; touche `BeamRetreatExit.ts` et `BeamRefine.ts`, que ni la 162 ni la 320 ne touchent. |
| Dépend de | 107 (garde par parent), 158 (repli à deux candidats), 161 (temps réel du tour) |
| Couloir | FSC — livre et faisceau |
| Priorité | P1 (analyse de la version 9 par l'orchestrateur ; décision de l'éleveur du 4 décembre : « lance les trois ») |
| Taille | M |
| Agents | `developpeur` (skill `profil-ops`), puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`, puis la fiche 158 (faite). Fiche écrite par l'orchestrateur le 4 décembre 2026 ;
chiffres et emplacements relus par l'orchestrateur. Pas de déploiement sans l'accord de l'éleveur.

## Ce qui est établi

- **Mesuré au banc de coût (orchestrateur, modèle `bench:ops`, mêmes états)** : phase « niveau 1 : retreat » du combat 55375826 (Kassbi
  seul, version 9), selon le build :

  | Tour | 1a77a01 (v3) | 139592e (158) | 77462ca (v6) | 38834d2 (v9) |
  |---|---|---|---|---|
  | T3 | 50 849 | 476 646 | 477 111 | 477 114 |
  | T5 | 25 050 | 421 270 | 421 623 | 421 626 |
  | T8 | 71 522 | 356 556 | 357 357 | 357 359 |

  Au T3, le niveau 2 passe de 1 522 461 (v3) à 868 276 (158) : la recherche est coupée par la garde de temps (4 M) plus tôt. En équipe,
  55375808 T4, AIcoleek : retreat 8 248 (v3) -> 220 256 (158). La 158 annonçait +3 % (travail médian +7,1 % avec 4 sorties, version 2).
- **Mesuré au journal (combats réels, autres adversaires : ordre de grandeur seulement)** : Kassbi seul, version 9 (105 tours) contre
  version 3 (620 tours) : « niveau 1 retreat par parent » médiane 268 897 contre 28 700 ; tours qui atteignent le 3e tour simulé 48 % contre
  66 % ; tours avec `COUPURE [livre]` 57 % contre 37 % ; garde de temps atteinte 4,8 % contre 2,9 %.
- **Code** : `BeamRetreatExit.ts` (fiche 158) lit, pour chaque groupe d'actions au tour joué, la meilleure sortie de ses `RETREAT_EXITS` (4)
  cases de repli (`bestExitOf`, ennemi avancé par `moveEnemy`), avec un mémo par case et une garde `COUPURE [repli]` par groupe.
  `RETREAT_EXITS` = 4 est la plus petite valeur qui corrige 55324908 T52 (fiche 158).

## Travail demandé

1. **Mesurer d'abord** (`npm run bench:ops -- --played 38834d2 --turns`, `--turn 55375826:3`, et `--build 1a77a01` pour comparer) :
   - où partent les ~400 000 opérations de la lecture des sorties : cases lues, appels à `moveEnemy`, lectures du danger, ratés du mémo,
     groupes lus par tour ;
   - distribution par tour (combats de la version 9 et de la version 3) : part des tours où la lecture dépasse 100 000 et 200 000 opérations.
2. **Réduire le coût sans changer les décisions** (fiche de performance : skill `profil-ops`) : par exemple partager le mémo entre groupes et
   entre cases voisines, lire une seule fois l'ennemi avancé par tour, ne lire la sortie que des groupes dont le repli diffère d'une case déjà
   lue. 0 tour changé visé au banc de décision ; tout tour changé est expliqué.
3. **Si l'exactitude ne suffit pas** : une garde chiffrée qui protège les niveaux 2 et 3 (part du budget du tour que la lecture des sorties
   peut prendre), coupure en clair (`COUPURE [repli]`), mesurée au banc (tours changés, 55324908 T52 toujours corrigé). Pas de seuil de
   décision ; ne pas baisser `RETREAT_EXITS` sans le mesurer.
4. **Journal** : la ligne `[Book] ops` porte déjà `retreat` par niveau ; rien de plus sauf besoin. Mettre à jour
   `docs/observation-et-faisceau.md` (repli à deux candidats, coût).
5. **Ne pas régresser** : 107, 158 (55324908 T52, replis en coin), 159, 161. Banc de décision (`--from 38834d2 --to <branche>`) sur les
   combats de la version 9, de la version 3 et de la version 2 ; banc de coût avant et après sur les mêmes tours.
6. **Tests** : 55324908 T52 reste corrigé ; si un mémo ou un partage change la structure, un test d'équivalence (même case de meilleure
   sortie qu'avant sur des mondes simulés).

## Commits attendus

- `perf(livre): lecture des sorties du repli partagée` (ou le titre qui décrit le gain réel) ; une garde chiffrée, si elle est nécessaire,
  dans un commit à part.

Documents : `docs/observation-et-faisceau.md`, une ligne dans `ChangeLog.md` (condenser, ne jamais relever un budget).

## Hors périmètre

- Le repli gelé ; la règle de la 158 (deux candidats, 0,6 × la perte de la sortie) ; la garde de temps (4 M, fiche 161) ; le coût des tours de
  bulbe (à part).

## Critères de fin

- Chiffres de l'étape 1 avec étiquette ; gain par `bench:ops` (phase « niveau 1 : retreat » et niveau 2, avant et après) ; tours changés ;
  `npm run typecheck` et `npm test` passent ; présenter le banc.
- Indicateurs en combat : « niveau 1 retreat par parent » (version 9 : médiane 268 897 pour Kassbi seul) ; part des tours qui atteignent le
  3e tour simulé (version 9 : 48 % ; version 3 : 66 %) ; `COUPURE [livre]`.
