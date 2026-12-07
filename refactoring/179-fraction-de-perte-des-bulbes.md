---
id: "179"
titre: "Nos bulbes savent ce que l'ennemi leur prend : leur perte attendue suit une fraction mesurée, non plus 0,5 du danger"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [132, 150, 176, 177, 178, 181, 183, 221]
parallele_avec_precedente: non
autres_couloirs: [EQP]
decision_eleveur: prise
etat: a-faire
---
# 179 · Nos bulbes savent ce que l'ennemi leur prend : leur perte attendue suit une fraction mesurée, non plus 0,5 du danger

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Non : après la 183 (contact des bulbes, qui change sa base) et la 177 (même score du faisceau). |
| Dépend de | 132 (mort d’un bulbe), 150 (`BULB_DEATH`), 176 (PV des tours simulés), 177, 178, 181 (deux mondes du poireau), 183 (contact des bulbes), 221 (fraction de perte apprise) |
| Couloir | FSC — faisceau, score et coût de la recherche (touche le jeu des bulbes : EQP) |
| Priorité | P1 (question 3 de l'agent de la 176, 7 décembre ; décision de l'éleveur : ouvrir la fiche, après la 178 ; la 176 et la 325 peuvent être déployées sans elle) |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`, les fiches 132, 176 et 221. Une valeur n'est gardée que si la validation croisée par
version la confirme, estimée par moindres carrés (règle de l'éleveur, fiche 171). Pas de déploiement sans l'accord de l'éleveur.

## Ce qui est établi

- **Code** (lu par l'orchestrateur, à relire) :
  - Un poireau retranche la perte attendue à la fraction apprise par ennemi (`lossFraction`, `src/Classes/Context/EnemyProfile.ts` l. 55 :
    PV pris sur exposition annoncée, a priori pesé `LOSS_PRIOR_WEIGHT` ; lue par `BookOptions.lossRateOf`).
  - Le livre d'un bulbe n'a pas de fraction apprise : `TurnOutcome.rate` absente, la perte attendue prend la fraction de l'objectif,
    `DAMAGE_TAKEN_FRACTION` = 0,5 (`BookObjective.ts`, l. 135 et 282). Depuis la 176, ses PV simulés suivants perdent la même perte attendue
    (0,5 au lieu de 0,8). Sa chance de mort suit `BULB_DEATH` (mesurée sur les morts réelles, rapport borne / PV) : elle ne lit pas la fraction.
- **Mesuré par l'agent de la 176** (archive v15 et plus) : PV perdus / danger de la case, chez nos bulbes : **0,038** chez les survivants
  (n = 2 477), **0,073** en comptant les morts. Un bulbe se croit donc 7 à 13 fois plus menacé qu'il ne l'est [déduit : plus de casques sur
  lui, cases de tir évitées]. Banc v33 de la 176 : 65 tours de bulbe changés sur 1 704 ; soutiens lancés 122 → 118.
- Scripts : `refactoring/sondes/vie-simulee/` (`fit.py`, `groups.py` : vie prévue contre vie réelle ; `lethal.py`), `refactoring/sondes/v33/`
  (tours de bulbe reconstruits depuis `fight.json` : `bulbes/idle33b.py`, `bulbes/objexec.py` ; rejeu de variante `rep2.mjs`, `runvar.py`,
  `cmpvar.py`). Chemins du scratchpad d'origine, à adapter. Dans un rejeu de variante, ne compter que les tours d'avant la première divergence.

## Décision de l'éleveur (7 décembre, question 2 de l'agent de la 181)

- La 181 (version 36) juge la mort du tour simulé suivant d'un **poireau** dans deux mondes : l'ennemi touche, à p = perte attendue /
  (0,713 × exposition), et prend alors 0,713 × l'exposition (`LOSS_HIT_SHARE`), ou ne touche pas (`SimState.worlds`, `deathAt`, `fateIn`).
  Les bulbes n'en ont pas (`env.death` présent : pas de mondes), p et r ayant été mesurés sur nos poireaux.
- **Décision** : mesurer dans cette fiche, sur les mêmes données, la chance qu'un bulbe soit touché et la part prise quand il l'est (par
  version, seul et en équipe), et ne coder les deux mondes pour les bulbes que si la validation croisée par version les confirme (Brier du
  drapeau mortel et erreur de la chance de mort, comme la 181). Sinon, le dire et garder une seule perte attendue.

## Brief du stratège sur les bulbes inactifs et décision de l'éleveur (7 décembre)

- **Prémisse corrigée** (vérifié dans le code) : `BULB_WEIGHTS` met `defense` à `DEFENSE.indifferent` (0) : le terme de perte de PV du bulbe
  vaut 0. La fraction 0,5 n'agit que par (a) le **collatéral** de ses amis (`BookEntities.collateralOf` : prix d'un PV ami × fraction ×
  collatéral ; prix 2 par PV d'un poireau ami, `allyHeal` prioritaire), (b) ses PV aux tours simulés (176 ; au rejeu, `lethal 0.95` à `0.98`
  au tour simulé 2 dans presque tous les enchaînements), (c) les vols de vie. Sa mort au tour joué suit `BULB_DEATH`.
- **Mesuré** (classés v34 et v35 ; scripts `refactoring/sondes/bulbes-inactifs/`) : 95 à 97 % des tours inactifs n'ont aucun tir possible
  (distance, vue, boucliers) ; parmi les tirs possibles non pris, le collatéral en explique 3 sur 11 en v35 (6 sur 26 en v33) ; la fraction
  0,05 seule fait tirer dans 3 de ces 9 tours. Grille sur 606 tours fidèles : fraction 0,05 seule, +2 tirs, dégâts prévus +1,1 %, aides des
  chétifs −1,6 % (19 à 20 perdues pour 10 à 12 gagnées). Repère : **55489073 T3** (v35, copie `fights36`), glacé #5 : `unchosen [272>272 ice
  dmg 42.7 …] reason: collateral 93.6 > death cost 2.6` ; avec 0,05, il tire (42,7). Aussi 55489068 T29 (rockfall 69,9).
- **Décision** : corriger la fiche (collatéral dans le périmètre, `defense` nul), la garder après la 177 et le diagnostic de la distance
  des bulbes (qui peut changer son périmètre). Raison du stratège [déduit] : un ami ne perd ces PV que si l'ennemi vise le bulbe ; la bonne
  probabilité est celle du bulbe.

## Brief du stratège sur la distance des bulbes et décisions de l'éleveur (7 décembre)

- **Mesuré** (plans choisis rejoués à la version jouée ; mort = le bulbe meurt avant son tour suivant ; scripts
  `refactoring/sondes/bulbes-distance/`) : Σp prévue par `BULB_DEATH` contre morts réelles : v33 glacé 25,6 / 29, rocheux 6,1 / 11 ; v34
  glacé 10,4 / 11, rocheux 3,7 / 6 ; **v35 glacé 27,8 / 17** (z ≈ −2,0), rocheux 10,5 / 6 (z ≈ −1,4, non significatif). En v35, l'écart
  tient à la bande 0,1 à 0,3 (Σp 16,6 pour 6 morts). Tous les leviers de poids testés (survie, progrès, attaque) donnent environ +1 tir
  possible pour +1,4 à +2 morts prévues : le stratège recommande de corriger la mesure, pas l'audace.
- **Décisions** : la recalibration de `BULB_DEATH` par version entre dans cette fiche, gardée seulement si la validation croisée la confirme
  (échantillons v35 petits : 17 et 6 morts) ; la fiche passe après la 183 (contact des bulbes, qui change la valeur de leur vie) ; le profil
  des bulbes (`BULB_WEIGHTS`) reste tel quel et sera rejoué après la 183 et la 179.

## Travail demandé

1. **Lire et dire** ce que mesure le danger de la case d'un bulbe (meilleur plan ennemi contre lui, part des ennemis qui le visent) et pourquoi
   la perte réelle en est si loin ; en déduire la forme : a priori mesuré seul, fraction apprise par ennemi contre nos bulbes (comme
   `lossFraction`), ou les deux.
2. **Mesurer avant de coder** : par moindres carrés sur l'archive, par version (v15, v20, v29 à v33 ; seul et en équipe ; par type de bulbe si
   la mesure le demande) : fraction perdue / danger, erreur de la perte prévue contre la perte réelle pour 0,5 et pour la forme proposée,
   validation croisée par version. Garder la forme que la validation confirme ; sinon ne rien changer et le dire. De même pour `BULB_DEATH`
   (demi-mort et pente, par moindres carrés ou maximum de vraisemblance sur les plans choisis, v29 à v35, glacé et rocheux à part si la
   mesure le demande) : rapport Σp / morts réelles et Brier, par version, avant et après.
3. **Changement** : l'objectif du bulbe reçoit cette fraction pour son collatéral et ses PV simulés (son terme `defense` est nul) ; `BULB_DEATH`, la valeur de la vie d'un
   bulbe (132) et la fraction des poireaux (221) ne changent pas ; `BULB_DEATH` seulement si sa mesure est confirmée. Aucun seuil.
4. **Tests** qui échouent sans le changement : test unitaire (perte attendue d'un bulbe à la fraction mesurée) ; rejeu d'un tour de bulbe où la
   fraction 0,5 lui fait renoncer à un tir par le collatéral : **55489073 T3** (le glacé #5 lance ice, 42,7 ; fixture comme
   `tests/fixtures/fights/55446392/`).
5. **Banc** `--from` l'état de départ sur les tours de bulbe v33 à v35 (tests et classés ; rejeu complet de `refactoring/sondes/decoupage-182/`,
   le banc officiel ne compare pas les tours de bulbe) : tours changés, tirs ajoutés, aides des chétifs perdues, éclaboussures sur nos poireaux
   quand l'ennemi visait un bulbe, tours retenus avec une chance de mort, coût des tours de bulbe (unités de travail, opérations, lignes COUPURE).
6. **Docs** : `docs/strategies.md` (« Tours simulés », bulbes), `docs/observation-et-faisceau.md` si le journal change, une ligne au ChangeLog
   (condenser, ne jamais relever un budget).

## Commits attendus

- `fix(bulbes): …` avec `Version:`, `Stratégie:` (fraction avant/après, erreur mesurée, tours changés au banc) et `Tests:` ; sinon
  `docs(strategies): …` qui note la mesure sans changer la règle.

## Hors périmètre

- La valeur de la vie d'un bulbe (132, 183) ; `BULB_WEIGHTS` ; la fraction des poireaux (221) ; la survie du poireau aux tours simulés (178) ; les
  ordres du chef (324, 325) ; le repli gelé.

## Critères de fin

- Mesure par version présentée ; tests ; `npm run typecheck` et `npm test` passent ; empreintes vérifiées sous Node 24 si elles changent ; banc.
- Indicateurs en combat : tirs possibles non pris pour collatéral, tours de bulbe inactifs, tirs des bulbes, rapport Σp / morts réelles des
  bulbes (0,8 à 1,2 par version) ; garde-fou : bulbes morts par tour exposé et tours de vie par bulbe.
