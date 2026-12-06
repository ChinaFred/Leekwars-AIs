---
id: "323"
titre: "Bulbes ennemis qui frappent nos bulbes : une invocation qui a blessé notre camp devient la cible de nos bulbes"
couloir: EQP
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [157, 160, 174, 302]
parallele_avec_precedente: non
autres_couloirs: [ENN]
decision_eleveur: prise
etat: a-faire
---
# 323 · Bulbes ennemis qui frappent nos bulbes : une invocation qui a blessé notre camp devient la cible de nos bulbes

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Non : lancée après l'intégration de la 174 (décision de l'éleveur). |
| Dépend de | 157 (suspicion, `explainLoss`), 160 (bulbes de soutien), 302 (cible désignée par le chef), 174 |
| Couloir | EQP — équipe (touche aussi la mémoire de l'ennemi, ENN) |
| Priorité | P1 (analyse des tours inactifs des bulbes, 6 décembre ; décision de l'éleveur : « ouvrir la fiche », critère « a blessé notre camp », correction du journal ajoutée) |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` et les fiches 157 et 160. Pas de déploiement sans l'accord de l'éleveur.

## Ce qui est établi

- **Code** (lu par l'orchestrateur, à relire) :
  - Le tour du bulbe passe `hitMe: teamTargetRule` (`src/Team/BulbTurn.ts`, l. 54) ; `teamTargetRule = (id) => enemyMemory.mayHaveHitMe(id)`
    (`src/Brain/TurnObservation.ts`, l. 434) ; `mayHaveHitMe` est vrai si `damageToMe > 0 || suspectedHit` (`EnemyMemory.ts`, l. 454-457).
    Le « me » est l'invocateur : les coups reçus par nos bulbes ne comptent jamais.
  - `targetEnemies` (`src/Classes/Context/Targets.ts`, l. 49-52) écarte une invocation pour laquelle `hitMe` est faux, tant qu'un poireau ennemi vit.
  - `enemyMemory` est une instance du module (`TurnObservation.ts`, l. 21), lue par le poireau et par ses bulbes.
  - Aucune API ne dit qui a porté un coup instantané (`EnemyMemory.ts`, l. 899-903 : `Effect.caster` seulement pour les effets sur la durée).
    Avec plusieurs ennemis vivants, une perte n'est attribuée à personne (l. 981) ; l'ennemi devient suspect (`suspect`, l. 909-931) si la perte
    n'est pas expliquée par les effets, s'il a un objet offensif connu et pouvait m'atteindre (PM + portée max), sauf si l'arme tenue d'un autre
    ennemi explique la perte (`explainLoss`, fiche 157).
  - Les alliés du bulbe excluent les invocations (`BulbTurn.ts`, l. 58, `!isAllySummon`) : choix de conception, hors de cette fiche.
- **Mesuré par le stratège** (combats de test v29 et v30, classés v29, archive classée v9 à v20 ; tours reconstruits depuis `fight.json`, qui
  nomme l'auteur de chaque coup) :
  - Aucun tour inactif de nos bulbes n'est dû à la recharge. GrosPoivreau : rocheux inactif 62 % en test, 69 % en classé hors nul ; glacé 77 %
    en test. Surtout hors de portée (29 à 49 %) et hors de vue ; en classé, aussi les boucliers adverses (29 %).
  - **69 tours inactifs en test, dans 12 combats** (35 du glacé, 34 du rocheux), avec un tir de plus de 5 dégâts nets possible sur un bulbe
    ennemi ; le journal écrit `[Book] enemy bulbs: support none; not targeted …`. Meilleur tir manqué : 100 en médiane, environ 7 200 au total
    [estimé]. Combats : 55444520, 55446320, 55446392, 55446452, 55446478, 55447490, 55447518, 55447534, 55447549, 55447566, 55447572.
  - Dans ces combats, les bulbes ennemis ont infligé 5 175 dégâts à nos bulbes et 3 129 à GrosPoivreau, et tué 6 de nos bulbes.
  - Avant ces 69 tours, la cible n'avait blessé que nos bulbes 46 fois, avait touché GrosPoivreau sans attribution 8 fois, n'avait blessé
    personne 15 fois. Le critère « a blessé notre camp » garderait 54 tours sur 69 (78 %) **ex post** : la reconstruction connaît l'auteur
    du coup, l'IA ne le connaît pas en combat.
  - Classé v29 : 0 tour de ce type (aucun adversaire de GrosPoivreau n'invoquait) ; archive v9 à v20 : 57 pour le rocheux [déduit].
  - Borne haute (rejeu, toutes les invocations cibles du bulbe) : 119 tours inactifs deviennent un lancer (environ 12 000 dégâts prévus) ;
    16 tours actifs qui frappaient un poireau changent (8 avec plus de dégâts prévus, ex. 55446392 T5 : 46,6 sur Betalpha → 152,6) ; 43 tours
    d'aide (casque) changent, dont 27 deviennent un tir ; rocheux classé inchangé, chétif de Kassbi : 3 tours.
  - Bulbes des robots en test (notre code) : ils frappent nos bulbes (rocheux 20 lancers sur nos bulbes contre 12 sur GrosPoivreau), parce que
    nos bulbes ont touché le robot ; inactifs 21 % (rocheux) et 55 % (glacé).
  - Tour repère : 55446392 T3/T4, glacé #2 : stalactite à 151 possible sur le glacé ennemi #3, que sa propre carte de danger lit
    `danger by enemy … iced_bulb #3 summon 150.6`.
- **Point secondaire mesuré** : 28 tours inactifs portent le motif « lethal » ; sur 6 tours instrumentés (55431791 T3/T4, 55446392 T8/T9,
  55447466 T7, 55447554 T13), le collatéral retiré au score (121 à 469) dépasse de loin le coût de mort (1,7 à 8,6). Le libellé vient de
  `BookJournal.ts` (l. 203-207, `alt.lethal`) ; collatéral : `BeamStep.ts` l. 441, `collateralOf` (`BookEntities.ts`, l. 211).
- Scripts du stratège (hors dépôt, à lire) : `recon.py`, `bsplit2.py`, `agg.py`, `enemybulb.py`, `replay_json.mjs`, `batchvar.py`, `cmpvar.py`
  dans le dossier `bulbes` du scratchpad (chemin dans le bloc commun) ; rejeux dans `rep_varA/` et `rep_varB/`.

## Travail demandé

1. **Vérifier d'abord** : que les bulbes lisent bien la même `enemyMemory` que leur invocateur en combat réel (documentation officielle sur les
   variables globales des invocations ; `types/leekwars.d.ts` est un sous-ensemble local) ; ce que `Effect.caster` dit des effets sur nos bulbes.
2. **Mesurer avant de coder** (combats de test v29 et v30, archive classée v9 à v30, hors combats internes) : appliquer aux pertes de PV de
   nos bulbes (depuis la fin de leur tour) la même règle que pour l'invocateur (effets lus, attribution quand un seul ennemi vit, suspicion avec
   `explainLoss`), et comparer à l'auteur réel lu dans `fight.json` : part des 69 tours retrouvés ; invocations inoffensives devenues cibles (la
   157 en comptait 3 sur 51 pour Kassbi). Si la règle retrouve moins de la moitié des 69 tours, ou rend cibles plus d'invocations inoffensives que
   de bulbes qui frappent, **ne code pas le changement de cible** : dis-le et pose la question à l'éleveur (variante proposée par le stratège :
   invocation armée dont le danger sur la carte du bulbe est positif).
3. **Changement**, au tour du bulbe seulement : une invocation ennemie est sa cible si `mayHaveHitMe(id)` ou si elle a blessé (attribué ou
   suspect) un membre de notre camp, bulbes compris. La règle du chef (son livre, plan conjoint, plan B), `mayHaveHitMe`, les bulbes de soutien
   (160) et le plafond de cibles (157, 322) ne changent pas. Aucun seuil : la règle est celle de l'invocateur, étendue.
4. **Tests** qui échouent sans le changement : rejeu de 55446392 tour 4, glacé #2 (fixture comme `tests/fixtures/fights/55428082/`, modèle
   `tests/bulb-objective-fight-55133601.test.mjs`) : une stalactite sur #3 ; test unitaire : une invocation qui n'a blessé qu'un de nos bulbes
   devient cible du bulbe, pas du chef ; une invocation inoffensive reste dehors.
5. **Journal** (décision de l'éleveur), commit séparé : porter le terme de collatéral sur l'étape (`TurnStep`) et faire écrire à `unchosen` le
   motif « collateral » quand il dépasse le coût de mort. Le prix du collatéral ne change pas. Test unitaire de `unchosen` ; banc : 0 tour changé.
6. **Banc** `--from` l'état de départ sur les combats de test v29 et v30 et les combats classés des versions 29, 20 et 15 : tours de bulbe changés,
   lancers sur bulbes ennemis ajoutés, lancers sur poireaux et casques retirés, coût en opérations. Le banc ne gère pas l'action 17 (PLANT_AWAKE) :
   le dire si un combat en dépend.
7. **Docs** : `docs/strategies.md` (« Cibles et invocations ennemies ») ; `docs/observation-et-faisceau.md` pour le journal ; une ligne au ChangeLog
   (condenser, ne jamais relever un budget : 200 lignes sur 200).

## Commits attendus

- `fix(journal): …` avec `Version:`, `Stratégie:` (« aucun changement de comportement ») et `Tests:`.
- `feat(bulbes): …` avec `Version:`, `Stratégie:` (part des tours retrouvés, faux suspects, tours de bulbe changés au banc) et `Tests:` ; sinon
  `docs(strategies): …` qui note la mesure, sans changer la règle des cibles.

## Hors périmètre

- Le prix du collatéral ; les alliés du bulbe (invocations exclues) ; la position du chef qui fixe la distance des bulbes ; la règle des cibles du
  chef ; la valeur de mort d'une invocation ; le repli gelé.

## Critères de fin

- Règle vérifiée et citée ; mesure du rappel et des faux suspects ; tests de rejeu et unitaires ; `npm run typecheck` et `npm test` passent ;
  empreintes vérifiées sous Node 24 si elles changent ; banc présenté.
- Indicateurs en combat (tests contre des robots qui invoquent) : tours inactifs avec un bulbe ennemi touchable (116, dont 69 confirmés par le
  journal) en baisse ; dégâts subis de bulbes ennemis (5 175 sur nos bulbes dans 12 combats) ; nos bulbes tués par des bulbes ennemis (6) ;
  inactivité du glacé (77 %). Garde-fou : lancers de nos bulbes sur des poireaux ennemis (rocheux 134, glacé 27) sans baisse nette.
