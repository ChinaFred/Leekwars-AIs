---
id: "184"
titre: "Un bulbe garde son coup de grâce : les mises à mort perdues par la 179 se lisent terme par terme et se corrigent par le score"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: S
depend_de: [132, 176, 178, 179, 181, 183]
parallele_avec_precedente: non
autres_couloirs: [EQP]
decision_eleveur: prise
etat: a-faire
---
# 184 · Un bulbe garde son coup de grâce : les mises à mort perdues par la 179 se lisent terme par terme et se corrigent par le score

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Non : elle reprend la 179, intégrée et non déployée. |
| Dépend de | 132 (mort d'un bulbe), 176 (PV des tours simulés), 178 (survie), 179 (fraction de perte d'un bulbe), 181 (deux mondes), 183 (contact) |
| Couloir | FSC — faisceau, score et coût de la recherche (touche le jeu des bulbes : EQP) |
| Priorité | P1 (signal rouge de la 179, 7 décembre ; décision de l'éleveur : diagnostiquer d'abord, puis déployer la 179 en version 39 si la correction rétablit les mises à mort sans perdre les tirs gagnés) |
| Taille | S |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` et la fiche 179. Pas de déploiement sans l'accord de l'éleveur.

## Ce qui est établi

- **La 179** (intégrée en `4396678`, non déployée) : la perte attendue d'un de nos bulbes prend `BULB_LOSS_FRACTION` = 0,051 du danger de
  sa case (mesurée, 0,045 à 0,066 hors version) au lieu de `DAMAGE_TAKEN_FRACTION` = 0,5 (`BookObjective.ts`, posée par `planBeam` dans
  `BookPlanner.ts`) : collatéral de ses amis, PV aux tours simulés (`BeamNext.ts`), vols de vie ennemis. `AllyGuard` garde la fraction d'un
  poireau pour la protection d'un poireau.
- **Banc complet de la 179** (v33 à v35, chaque tour rejoué depuis l'état réel, base `fde0853` contre la 179 ; sorties et outils :
  `refactoring/sondes/fraction-179/`, `kills179.py` liste les mises à mort perdues ou gagnées avec les lignes choisies) : lancers des bulbes
  sur les poireaux 216 → 224, mises à mort prévues des bulbes 49 → 50, **3 perdues**, toutes sur des invocations ennemies [mesuré] :
  - **55451518 T25**, glacé : avant `move>416, ice@557` `[416>416 ice dmg 9.0 … danger 0 s 7.2]` (invocation à 9 PV tuée) ; après
    `move>308` `[308>308 - dmg 0.0 … danger 0 s -5.6 (flee no shot -9.0)]`. Coup de grâce gratuit abandonné, sans danger d'un côté ni de
    l'autre.
  - **55451566 T24**, glacé : avant `move>324, stalactite@235` `[324>324 stalactite dmg 6.0 … danger 0 s 4.8]` (6 PV) ; après `move>237`
    `[237>237 - dmg 0.0 … danger 88.128 s -4.2 lethal 0.20]`. Coup de grâce gratuit abandonné pour une case exposée.
  - **55451566 T11**, rocheux : avant `rockfall@346, move>484` (48 PV tués) ; après `move>502, rock@501` `[502>502 rock dmg 72.9 …
    danger 213.4 s 29.2]`.
  - Gagnées : 55452061 T10 (91 PV), 55452506 T3 (poireau à 15 PV), 55489056 T12 (35 PV), 55489072 T13 (40 PV).
- **Prime de mise à mort** (`objectiveOf`, `BookObjective.ts`) : `w.kill × part × PV ôtés aux cibles tuées` ; elle ne lit pas la fraction.
- **Hypothèse de l'orchestrateur, non vérifiée** : ce qu'une mise à mort vaut au bulbe passe aussi par le danger qu'elle lui ôte aux tours
  simulés, désormais à 0,051, alors que l'invocation tuée menace aussi nos poireaux (fraction 0,5) ; ou un autre terme change de plus de
  12 points dans 55451518 T25, où le danger est nul aux deux cases.

## Travail demandé

1. **Décomposer** : pour 55451518 T25 et 55451566 T24 (et T11), rejouer le tour du bulbe avant et après la 179 et dire, terme par terme et
   tour simulé par tour simulé, ce que valent le plan qui tue et le plan choisi (attaque, prime de mise à mort, progrès, survie et chance de
   mort, collatéral, tours suivants). Nommer le terme qui fait perdre le coup de grâce et pourquoi la fraction le change.
2. **Juger** : si ce terme lit une fraction qui n'est pas la bonne (par exemple le danger qu'un ennemi tué ôte à nos poireaux, pesé à la
   fraction d'un bulbe), corriger **par le score** : chaque perte lue à la fraction de celui qui la subit, comme `AllyGuard` le fait déjà.
   Aucun seuil, aucune règle « achève d'abord ». Si le choix du bulbe est juste par le score (le coup de grâce vaut vraiment moins), ne rien
   changer et le dire, chiffres à l'appui : la décision revient à l'éleveur.
3. **Tests** qui échouent sans la correction : rejeu de 55451518 T25 (le glacé tue l'invocation à 9 PV ; fixture à l'état réel du tour,
   comme `tests/fixtures/fights/55489073/`) et test unitaire du terme corrigé. Le test de la 179 (55489073 T3, le glacé #5 lance ice sur #3)
   reste vert.
4. **Banc** comme la 179 (rejeu complet v33 à v35, bulbes compris), contre `fde0853` (avant la 179) et contre l'état de départ : mises à
   mort prévues perdues et gagnées (`kills179.py`), lancers des bulbes sur les poireaux et les invocations, dégâts prévus, chance de mort,
   tours de poireau changés, ops et lignes COUPURE.
5. **Docs** : `docs/strategies.md` si une règle change, `docs/observation-et-faisceau.md` si le journal change, une ligne au ChangeLog
   (condenser, ne jamais relever un budget).

## Commits attendus

- `fix(bulbes): …` avec `Version:`, `Stratégie:` (terme corrigé, avant/après, mises à mort et lancers au banc) et `Tests:` ; ou aucun commit
  de code si l'étape 2 conclut que le choix est juste, et le diagnostic dans le compte rendu.

## Hors périmètre

- `BULB_LOSS_FRACTION` (mesurée par la 179), `BULB_DEATH`, `BULB_WEIGHTS`, `KILL_MARGIN` et la certitude d'une mise à mort (fiche 119) ; la
  prime de la 177 ; le repli gelé.

## Critères de fin

- Le terme en cause est nommé, chiffres avant/après à l'appui.
- Garde-fou du déploiement (décision de l'éleveur) : au banc, aucune mise à mort prévue perdue contre `fde0853`, et les tirs gagnés par la
  179 gardés (lancers des bulbes sur les poireaux au moins 224) ; ops et COUPURE sans hausse nette. Sinon, le dire en tête du compte rendu.
- `npm run typecheck` et `npm test` passent ; documents au budget.
