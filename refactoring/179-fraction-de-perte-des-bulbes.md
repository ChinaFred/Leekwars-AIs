---
id: "179"
titre: "Nos bulbes savent ce que l'ennemi leur prend : leur perte attendue suit une fraction mesurée, non plus 0,5 du danger"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [132, 150, 176, 178, 181, 221]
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
| Parallèle avec la fiche précédente | Non : lancée après l'intégration de la 178 (même score du faisceau, mesures à ne pas mêler). |
| Dépend de | 132 (mort d’un bulbe), 150 (`BULB_DEATH`), 176 (PV des tours simulés), 178, 181 (deux mondes du poireau), 221 (fraction de perte apprise) |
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

## Travail demandé

1. **Lire et dire** ce que mesure le danger de la case d'un bulbe (meilleur plan ennemi contre lui, part des ennemis qui le visent) et pourquoi
   la perte réelle en est si loin ; en déduire la forme : a priori mesuré seul, fraction apprise par ennemi contre nos bulbes (comme
   `lossFraction`), ou les deux.
2. **Mesurer avant de coder** : par moindres carrés sur l'archive, par version (v15, v20, v29 à v33 ; seul et en équipe ; par type de bulbe si
   la mesure le demande) : fraction perdue / danger, erreur de la perte prévue contre la perte réelle pour 0,5 et pour la forme proposée,
   validation croisée par version. Garder la forme que la validation confirme ; sinon ne rien changer et le dire.
3. **Changement** : le livre du bulbe reçoit cette fraction pour son terme `defense` et ses PV simulés ; `BULB_DEATH`, la valeur de la vie d'un
   bulbe (132) et la fraction des poireaux (221) ne changent pas. Aucun seuil.
4. **Tests** qui échouent sans le changement : test unitaire (perte attendue d'un bulbe à la fraction mesurée) ; rejeu d'un tour de bulbe où la
   fraction 0,5 lui fait poser un casque sur lui ou fuir sa case de tir (à choisir au banc ; fixture comme `tests/fixtures/fights/55446392/`).
5. **Banc** `--from` l'état de départ sur les tours de bulbe v33 et v32 (tests et classés) : tours changés, tirs ajoutés, casques sur soi, tours
   retenus avec une chance de mort, coût des tours de bulbe (unités de travail, opérations, lignes COUPURE).
6. **Docs** : `docs/strategies.md` (« Tours simulés », bulbes), `docs/observation-et-faisceau.md` si le journal change, une ligne au ChangeLog
   (condenser, ne jamais relever un budget).

## Commits attendus

- `fix(bulbes): …` avec `Version:`, `Stratégie:` (fraction avant/après, erreur mesurée, tours changés au banc) et `Tests:` ; sinon
  `docs(strategies): …` qui note la mesure sans changer la règle.

## Hors périmètre

- `BULB_DEATH` et la valeur de la vie d'un bulbe (132) ; la fraction des poireaux (221) ; la survie du poireau aux tours simulés (178) ; les
  ordres du chef (324, 325) ; le repli gelé.

## Critères de fin

- Mesure par version présentée ; tests ; `npm run typecheck` et `npm test` passent ; empreintes vérifiées sous Node 24 si elles changent ; banc.
- Indicateurs en combat : casques de nos bulbes sur eux-mêmes, tours de bulbe inactifs, tirs des bulbes ; garde-fou : bulbes morts par tour
  exposé et tours de vie par bulbe.
