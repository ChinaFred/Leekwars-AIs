---
id: "325"
titre: "Le livre du bulbe voit toutes les cibles que son ordre compte : un ordre hors de portée ne laisse plus le bulbe inactif"
couloir: EQP
priorite: P1
moteur: opus
reflexion: high
taille: S
depend_de: [160, 302, 324]
parallele_avec_precedente: oui
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 325 · Le livre du bulbe voit toutes les cibles que son ordre compte : un ordre hors de portée ne laisse plus le bulbe inactif

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente | Oui : lancée avec la 176 (couloir FSC, autres fichiers). |
| Dépend de | 160 (bulbes de soutien ennemis), 302 (l'ordre n'impose rien), 324 (ordre de chaque bulbe) |
| Couloir | EQP — équipe |
| Priorité | P1 (analyse des combats v33, 7 décembre ; décision de l'éleveur : ouvrir la fiche, lancée avec la 176) |
| Taille | S |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` et la fiche 324. Pas de déploiement sans l'accord de l'éleveur.

## Ce qui est établi

- **Code** (lu par l'orchestrateur, à relire) :
  - `BulbTurn.ts` (l. 77-80) : le livre du bulbe ne reçoit comme cibles que la règle des cibles et la cible ordonnée
    (`hitMe: (id) => id === ordered || teamTargetRule(id)`). Une invocation de `orderTargets` (324 : part de danger > 0 sur la case du bulbe ou
    de son invocateur) qui n'a pas touché l'invocateur n'est pas dans l'état du livre : elle vaut 0 au score.
  - `BulbObjectives.ts`, `contactDamage` (l. 92-112) : dégâts lus à la meilleure distance, sans dire si la cible est atteignable ce tour ;
    `followerObjective` place la cible désignée en premier et la garde à valeur égale (comparaison stricte).
- **Mesuré par le stratège** (combats v33, 7 décembre ; tours de bulbe reconstruits depuis `fight.json`) :
  - Tests v33 : 52 tours de bulbe inactifs avec une invocation ennemie touchable (13,8 % de 377) ; 30 avec un ordre sur un poireau hors de
    portée (3 699 dégâts estimés, 7 combats), 12 avec un ordre sur une autre invocation ; 46 fois sur 47, l'invocation épargnée a ensuite
    frappé notre camp. Classés v33 : 36 inactifs, dont 18 avec un ordre sur un poireau (1 618, 4 combats). Déjà en v30 (tests) : 54 tours.
  - Objectifs d'attaque exécutés en classé : glacé 25 sur 191, rocheux 3 sur 102.
  - Tour repère : 55451385 T3, bulbe #4, ordre `attack #1 value 61.3` ; stalactite à 151 possible sur le glacé ennemi #3 sans bouger ; il reste
    sur place. Le rejeu de base reproduit 21 tours sur 21 de ce combat.
  - **Variante B rejouée** (tours de bulbe identiques au combat réel, chacun depuis l'état réel) : le livre voit aussi les cibles de
    `orderTargets` (`hitMe: (id) => id === ordered || teamTargetRule(id) || others.some((o) => o.id === id)`).
    - Test seul : 84 tours changés sur 343, 48 inactifs devenus tirs, dégâts prévus 9 975 → 14 110, lancers sur poireaux 13 → 12.
    - Classé seul : 9 sur 294 (570 → 778) ; classé équipe : 20 sur 855 (2 714 → 3 491, lancers sur poireaux 40 → 40) ; test équipe : 0.
  - Autres constats, à suivre seulement : ordres répétés sur une invocation presque morte jamais tuée (55451518, glacé #6 à 9/387 PV, tours 22,
    33, 34) ; COUPURE au tour d'un bulbe : 9 (GrosPoivreau seul, classé), 10 (Kassbi en équipe) ; 2 tours de bulbe au-delà de 90 % du budget.
- Scripts du stratège : `refactoring/sondes/v33/` (`bulbes/idle33b.py`, `bulbes/objexec.py`, `rep2.mjs`, `runvar.py`, `cmpvar.py`,
  `instr.patch`). Chemins du scratchpad d'origine, à adapter. Dans un rejeu de variante, ne compter que les tours d'avant la première
  divergence.

## Travail demandé

1. **Changement** (`BulbTurn.ts`) : le livre du bulbe voit, en plus de la règle des cibles et de la cible ordonnée, les ennemis de
   `orderTargets`. Le choix reste au score (l'ordre pèse `ORDER.suivi`) ; aucun seuil, aucune règle nouvelle ; le plan B garde la règle (repli
   gelé). Dire si `contactDamage` doit aussi dire « atteignable ce tour » ; ne le changer que si la mesure le demande (sinon : hors périmètre,
   noté comme question).
2. **Tests** qui échouent sans le changement : rejeu de 55451385 T3 (fixture comme `tests/fixtures/fights/55446392/`, modèle
   `tests/bulb-orders-fight-55446392.test.mjs`) : le bulbe #4 lance stalactite sur #3 ; test unitaire : ordre sur un poireau hors de portée et
   invocation dangereuse à portée → tir sur l'invocation ; une invocation inoffensive reste dehors (garde-fou de la 324).
3. **Banc** `--from` l'état de départ sur les combats de test v29 à v33 et les classés v33, v29, v20 et v15 : tours de bulbe changés, inactifs
   devenus tirs, lancers sur bulbes ennemis et sur poireaux, coût des tours de bulbe (unités de travail, opérations, lignes COUPURE).
4. **Docs** : `docs/strategies.md` (ordres, cibles des bulbes), `docs/observation-et-faisceau.md` si le journal change, une ligne au ChangeLog
   (condenser, ne jamais relever un budget).

## Commits attendus

- `fix(bulbes): …` avec `Version:`, `Stratégie:` (cibles du livre du bulbe avant/après, tours changés au banc, coût) et `Tests:`.

## Hors périmètre

- Le choix de l'objectif par le chef et la liste `orderTargets` (324, décisions de l'éleveur) ; le niveau d'obéissance (« suivi ») ; le poireau
  suiveur ; la valeur de mort d'un bulbe de soutien dans l'ordre ; le repli gelé.

## Critères de fin

- Tests de rejeu et unitaire ; `npm run typecheck` et `npm test` passent ; empreintes vérifiées sous Node 24 si elles changent ; banc et coût
  présentés.
- Indicateurs en combat : tours de bulbe inactifs avec une invocation touchable (test v33 52, classé 36) en forte baisse ; objectifs d'attaque
  exécutés par le glacé en classé (25 sur 191) ; garde-fou : lancers sur poireaux sans baisse nette, COUPURE au tour d'un bulbe.
