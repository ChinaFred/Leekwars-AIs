---
id: "160"
titre: "Bulbes de soutien ennemis : un bulbe qui a lancé un effet sur un ennemi de l'état devient une cible, et sa mort retire ce qu'il a lancé"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: L
depend_de: [118, 149, 152, 157, 158, 159, 218]
parallele_avec_precedente: non
autres_couloirs: [ENN]
decision_eleveur: prise
etat: a-faire
---
# 160 · Bulbes de soutien ennemis : un bulbe qui a lancé un effet sur un ennemi de l'état devient une cible, et sa mort retire ce qu'il a lancé

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Non : elle part de la version 4 intégrée (après 158, 159, 218 et 317 ; mêmes fichiers `BookPlanner.ts`, `BeamFacts.ts`). |
| Dépend de | 118 (boucliers ennemis), 149 (soin ennemi appris), 152 (réduction d'effets), 157 (plafond de 4 cibles), 158, 159, 218 |
| Couloir | FSC — livre et faisceau (règle des cibles : ENN) |
| Priorité | P1 (question 43 : « Oui » ; faille F2 de l'analyse de la version 3) |
| Taille | L |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`, puis la fiche 120 (remplacée par celle-ci) pour ses constats et le garde-fou d'origine
du filtre. Fiche écrite par l'orchestrateur le 4 décembre 2026, emplacements relus par l'orchestrateur. À lancer après la version 4. Pas de
déploiement sans l'accord de l'éleveur.

## Ce qui est établi

- **Stratège, version 3 (supposé, 0,3 à 1,8 point)** : les bulbes qui soignent ou protègent l'ennemi ne sont jamais des cibles (« never hit
  me » : 91 %, chiffre du stratège, sans sa définition) ; contre WaffleWrath, ils portent la moitié de son bouclier par coup. Combat de référence :
  55360495 (Kassbi contre WaffleWrath), 60 lignes `[Book] summons not targeted (never hit me): puny_bulb #2` (compté par l'orchestrateur), T60.
- **Fiche 120 (mesuré le 29 novembre)** : 55082504, le casque du bulbe #4 donne 17 des 73 points de bouclier absolu de Guirum pendant 16 des
  tours 11 à 35. **Garde-fou d'origine du filtre** : avant lui, 7 défaites sur 7 contre des invocateurs et 1 776 dégâts sur des bulbes qui
  n'avaient jamais touché Kassbi ; le repli gelé, 623 dégâts et 51 PT sur des bulbes inoffensifs.
- **Moteur** : à la mort d'une entité, tous les effets qu'elle a lancés sont retirés de leurs porteurs (`Entity.die`) ; ses invocations
  meurent avec elle.
- **Code (relu par l'orchestrateur)** :
  - `bookTargets` (`BookEntities.ts`) = `livingTargets(context.hitMe)` : une invocation à qui aucun dégât sur moi n'a été attribué est écartée
    tant qu'un ennemi non invoqué vit (`Targets.targetEnemies`) ; ligne `[Book] summons not targeted` dans `BookPlanner.planBeam`.
  - La même règle sert au repli gelé (`TacticalPlanner.ts`, `ReservePlan.ts`), aux ordres d'équipe (`TeamOrders.ts`) et à l'observation du
    tour (`TurnObservation.ts` : PV, distance et nombre d'ennemis lus sur les cibles) : elle ne change pas pour eux.
  - Plafond de 4 cibles (fiche 157, `BookTargetCap.capTargets`) : au-delà, le livre garde les plus dangereuses sur ma case ; seule une
    invocation dont l'invocateur est un poireau cible peut être écartée. Un bulbe de soutien a un danger nul : il serait écarté le premier.
  - Victoire : `BeamFacts.wins` (aucune cible vivante) ; une invocation meurt avec son invocateur (`killSummonsOfDead`, `BeamEnv.summoners`).
  - Boucliers par lanceur déjà lus : `BookShieldReading.ts` (lanceur et puce de chaque bouclier) ; réduction d'effets de la fiche 152
    (`BeamRelease.ts`, `SimEnemy.released`, `enemyShieldAt(env, enemy, k, released)`) : la mort d'un bulbe est une réduction totale des
    effets qu'il a lancés, irréductibles compris.
- La question de la fiche 120 sur 4 bulbes vivants est réglée par la 157 (plafond, plus de plan B).

## Travail demandé

1. **Mesurer d'abord** sur J9 à version 3 :
   - tours où un bulbe ennemi écarté a un effet actif lancé sur un ennemi de l'état (bouclier, boost, soin par tour) ;
   - part du bouclier et du soin de cet ennemi qui vient de lui ;
   - PV du bulbe, et PT pour le tuer depuis ma zone atteignable ;
   - nombre de cibles de l'état s'il y entrait (plafond de 4).

   Pour 55360495 T60, dire quel plan le livre choisirait avec l'étape 2.
2. **Dans le livre seulement** :
   - Un bulbe ennemi qui a lancé au moins un effet encore actif sur un ennemi de l'état entre dans l'état comme cible.
   - Quand il meurt dans la simulation, il retire ses effets lancés de leurs porteurs pour le reste de leur durée (chemin de la 152, à
     100 %, irréductibles compris). Il retire aussi la part du soin appris (149) qui lui revient si elle est lisible ; sinon, le dire.
   - Les dégâts qui ne le tuent pas ne valent que par les PV qu'ils lui retirent dans l'état simulé : aucun crédit de dégâts propre, pour
     garder le garde-fou d'origine.
   - Un bulbe sans effet lancé reste hors de l'état.
   - Aucun seuil, aucune règle sur un item nommé.
3. **Plafond** : au-delà de 4 cibles, l'ordre des invocations écartables lit aussi la valeur de leur mort, dans l'unité du score. Si cette
   unité n'existe pas, le dire avant d'en choisir une. Aucune coupure `enemies bound` nouvelle due aux bulbes ajoutés.
4. **Victoire et progrès** : tuer le dernier poireau ennemi gagne, même avec un bulbe de soutien vivant dans l'état. Le progrès se mesure vers
   les poireaux, pas vers le bulbe le plus proche, sauf si le score l'y mène.
5. **Inchangé** : la règle des cibles du repli gelé, des ordres d'équipe et de l'observation. `tests/summon-targets-fallback.test.mjs` passe
   sans modification.
6. **Journal** : remplacer `[Book] summons not targeted` par une ligne bon marché qui donne, pour chaque bulbe gardé, ce que sa mort retire
   (points de bouclier, soin), et les bulbes écartés. Mettre à jour `docs/strategies.md` (« Invocations ennemies ») et
   `docs/observation-et-faisceau.md` (« Cibles », journal).
7. **Coût** : `bench:ops` sur la version 3 et la version 4. Une garde de budget seulement chiffrée, coupure en clair (`COUPURE`).
8. **Ne pas régresser** : 152, 157, 158, 159, 218. Banc sur la version 3 (`1a77a01`), la version 2 (`4dde5ee`) et `d4edf84` :
   - tours changés ;
   - tirs sur des bulbes de soutien ;
   - PV mis sur des bulbes sans effet lancé, qui doivent rester à 0 ;
   - coupures `enemies bound`.
9. **Tests** :
   - 55360495 T60, ou un monde factice qui le reproduit : un poireau sous 73 de bouclier absolu dont 17 lancés par un bulbe à portée et
     tuable ce tour. Le livre tue le bulbe si le score y gagne (échoue aujourd'hui).
   - Garde-fou : un bulbe de 30 PV sans effet lancé, tuable, et un poireau de 1 000 PV. La cible reste le poireau (passe, doit passer).
   - Victoire : dernier poireau tuable avec un bulbe de soutien vivant, l'étape est une victoire.
   - Plafond : un poireau et 4 bulbes qui ne m'ont jamais touché, dont un de soutien. Le livre rend un faisceau, sans `enemies bound`.

## Commits attendus

- `feat(livre): la mort d'un bulbe de soutien ennemi retire ses effets`

Documents : `docs/strategies.md`, `docs/observation-et-faisceau.md`, une ligne dans `ChangeLog.md` (condenser, ne jamais relever un budget).

## Hors périmètre

- Le repli gelé et sa règle des cibles ; un bulbe qui m'a touché (il est déjà une cible entière) ; un tir sur deux cibles sans mise à mort
  de la première.

## Critères de fin

- Chiffres de l'étape 1 avec étiquette ; garde-fou d'origine relu et couvert par le score ; tests ; banc et coût ; `npm run typecheck` et
  `npm test` passent ; présenter le banc.
- Indicateurs en combat : lignes de bulbes de soutien écartés (version 3 : 60 dans 55360495), bulbes de soutien tués, PV mis sur des bulbes
  sans effet, résultats corrigés contre les invocateurs (WaffleWrath).
