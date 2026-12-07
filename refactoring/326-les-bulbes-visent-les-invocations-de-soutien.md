---
id: "326"
titre: "Nos bulbes comptent aussi les invocations ennemies de soutien dont la mort a une valeur au livre"
couloir: EQP
priorite: P1
moteur: opus
reflexion: high
taille: S
depend_de: [160, 324, 325, 182]
parallele_avec_precedente: non
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 326 · Nos bulbes comptent aussi les invocations ennemies de soutien dont la mort a une valeur au livre

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente | Non : lancée après l'intégration de la 182 (découpage de `BookPlanner.ts`). |
| Dépend de | 160 (bulbes de soutien ennemis), 324 (ordre de chaque bulbe, critère « part du danger »), 325 (le livre du bulbe voit les cibles de son ordre), 182 |
| Couloir | EQP — équipe |
| Priorité | P1 (brief du stratège sur les bulbes inactifs, faille 1, 7 décembre ; décision de l'éleveur : élargir le critère de la 324, petite fiche) |
| Taille | S |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`, les fiches 160, 324 et 325. Pas de déploiement sans l'accord de l'éleveur.

## Ce qui est établi

- **Code** (lu par l'orchestrateur, à relire) :
  - `orderTargets` (`src/Team/BulbTurn.ts`, l. 113 à 123) : un poireau ennemi toujours ; une invocation seulement si la règle des cibles la
    garde (`teamTargetRule`) ou si elle a une part du danger (`breakdownAt`) sur la case du bulbe ou de son chef. Une invocation de soutien
    (soin, bouclier, boost) n'a aucune part : jamais ordonnée, absente de l'état du livre du bulbe, son tir y vaut 0.
  - Le livre sait déjà ce que vaut la mort d'un bulbe de soutien ennemi (fiche 160, `BookSupportBulbs.ts` : boucliers et boosts qui quittent
    leurs porteurs, soin de l'invocateur qui s'arrête, `supportBulbsOf`, `bookEnemiesOf`) ; les coups sur lui ne valent que par les PV retirés.
- **Mesuré par le stratège** (combats classés v35 et v33, rejeux sur la mémoire fidèle ; scripts `refactoring/sondes/bulbes-inactifs/`) :
  - Tours où un tir d'au moins 5 dégâts nets était possible mais non pris : l'invocation hors de `orderTargets` en explique 6 sur 11 (v35,
    glacé) et 18 sur 26 (v33). Quand la cible touchable est comptée, le bulbe tire 22 fois sur 24 ; hors `orderTargets`, 0 fois sur 5.
  - **55489057 T2**, glacé #6 : ordre `attack #5` hors de portée ; chétif ennemi #7 touchable (ice 42 après 3 pas), noté `support puny_bulb #7`
    au journal ; cibles comptées 3, 4, 5 ; avec un ordre sur #7, le bulbe tire (42,5). Aussi 55489057 T15, 55489074 T2, 55489056 T11 et T12 ;
    v33 : 55452005 T5 à T15, 55452507 T8 et T9.
  - Hypothèse du stratège, à vérifier : en 55489074 T2, l'iced_bulb ennemi #8 a une part de 43,2 dans `[Book] danger by enemy` mais n'est pas
    compté ; la lecture de `breakdownAt` diffère peut-être des parts du livre.

## Travail demandé

1. **Lire et dire** quelles invocations ennemies le livre d'un bulbe peut valoriser aujourd'hui, et pourquoi `orderTargets` en écarte (dont
   l'hypothèse de 55489074 T2).
2. **Changement**, par le score : `orderTargets` compte aussi une invocation ennemie dont la mort a déjà une valeur au livre (support de la
   fiche 160 : effet actif lu par le faisceau sur un ennemi, soin de son invocateur). L'objectif (`followerOrder`) et le livre choisissent
   ensuite entre elle et les autres cibles ; aucune règle de priorité, aucun seuil. Ne rien changer au critère des invocations inoffensives sans
   effet (garde-fou de la fiche 160 : 1 776 dégâts sur des bulbes inoffensifs avant lui).
3. **Tests** qui échouent sans le changement : rejeu de 55489057 T2 (le glacé #6 lance ice sur le chétif #7 ; fixture à l'état réel du tour,
   comme `tests/fixtures/fights/55446392/`) ; test unitaire de `orderTargets` (une invocation de soutien comptée, une inoffensive non).
4. **Banc** `--from` l'état de départ sur les tours de bulbe v33 à v35 (tests et classés) et les tours du chef : tours de bulbe changés,
   inactifs devenus tirs, tirs sur invocations et sur poireaux (garde-fou : ceux-ci ne baissent pas), dégâts, coût (opérations, COUPURE).
5. **Docs** : `docs/strategies.md` (bulbes, cibles), `docs/observation-et-faisceau.md` si le journal change, une ligne au ChangeLog.

## Commits attendus

- `fix(bulbes): …` avec `Version:`, `Stratégie:` (cibles comptées avant/après, tours changés, tirs sur poireaux) et `Tests:`.

## Hors périmètre

- `BULB_WEIGHTS` et le profil des bulbes ; la fraction de perte des bulbes et le collatéral (179) ; la distance des bulbes (diagnostic du
  stratège en cours) ; le repli gelé.

## Critères de fin

- Tests ; `npm run typecheck` et `npm test` passent ; banc présenté.
- Indicateurs en combat : tours de bulbe inactifs avec une invocation ennemie touchable (v35 : 6 sur 11 tirs possibles non pris) en baisse ;
  garde-fou : lancers de nos bulbes sur les poireaux ennemis, dégâts sur des invocations non tuées.
