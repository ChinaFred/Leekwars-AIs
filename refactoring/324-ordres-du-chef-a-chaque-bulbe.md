---
id: "324"
titre: "Ordres du chef à chaque bulbe : le chef choisit par son score l'ordre de chacun de ses bulbes, bulbes ennemis compris"
couloir: EQP
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [160, 302, 308, 323]
parallele_avec_precedente: non
autres_couloirs: [FSC]
decision_eleveur: prise
etat: a-faire
---
# 324 · Ordres du chef à chaque bulbe : le chef choisit par son score l'ordre de chacun de ses bulbes, bulbes ennemis compris

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Non : suit la 323 (mêmes combats, même faille). |
| Dépend de | 160 (bulbes de soutien ennemis), 302 (l'ordre n'impose rien), 308 (objectif d'un allié qui suit le chef), 323 |
| Couloir | EQP — équipe (touche aussi le score du livre, FSC) |
| Priorité | P1 (fiche 323, 6 décembre ; décision de l'éleveur : « Je ne veux pas de règles hardcodées et les bulbes doivent suivre les ordres du leader. Le leader doit donc leur donner des ordres. » ; obéissance : garder « suivi », × 1,5) |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` et les fiches 302, 308, 160 et 323 (sa mesure est dans `docs/strategies.md`). Pas de déploiement
sans l'accord de l'éleveur.

## Ce qui est établi

- **Code** (lu par l'orchestrateur, à relire) :
  - Le chef publie en fin de tour **une seule cible pour l'équipe** : `issueOrders(me, plan?.target ?? null)` puis `publishOrders`
    (`src/Brain/BookTurn.ts`, vers la l. 147 ; `src/Team/TeamOrders.ts`) : la cible de son plan, sinon l'ennemi le plus proche (`designatedFocus`,
    `ruleTargets`). Ses bulbes la lisent sur le tableau du module (`boardOrders`, `designatedOf`).
  - Chaque bulbe en tire son objectif (`followerObjective`, `src/Team/BulbObjectives.ts`) : soigner, booster ou protéger un poireau allié, ou tirer
    sur la cible désignée, l'action qui vaut le plus à ses poids ; son livre la multiplie par `orderFactor` (`ORDER.suivi`, 1,5 ; fiche 302 :
    l'ordre n'impose rien, il pèse).
  - La règle des cibles du livre du bulbe (`teamTargetRule` → `mayHaveHitMe`, `Targets.targetEnemies`) écarte une invocation ennemie qui n'a pas
    touché l'invocateur. À vérifier : une cible désignée qui est une invocation passe-t-elle ce filtre dans le livre du bulbe (commentaire de
    `BulbTurn.ts` : « cible désignée : aucun filtre du livre ») ?
  - La carte de danger lit déjà le danger de chaque ennemi, invocations comprises (`[Book] danger by enemy … iced_bulb #3 summon 150.6`) ; la
    mort simulée d'un bulbe de soutien retire ses effets (160).
- **Mesuré** (fiche 323 et stratège, combats de test v29 et v30) : 102 tours inactifs de nos bulbes où un bulbe ennemi touchable était
  « not targeted » ; dans 12 combats, les bulbes ennemis ont infligé 5 175 dégâts à nos bulbes et en ont tué 6. Une règle locale « a blessé
  notre camp » ne retrouve que 48,5 % de ces tours (l'IA ne sait pas qui a porté un coup instantané) : refusée par l'éleveur.
- Tour repère : 55446392 T4 et T5, glacé #2 : stalactite à 151 possible sur le glacé ennemi #3, dangereux sur la carte du bulbe.

## Travail demandé

1. **Lire et dire** comment l'ordre circule aujourd'hui (chef, tableau, objectif du bulbe, livre du bulbe) et si une cible désignée qui est une
   invocation ennemie est bien créditée par le livre du bulbe ; sinon, c'est le premier changement (le bulbe suit la cible que le chef lui donne).
2. **Un ordre par bulbe** : à la fin de son tour, le chef choisit pour chacun de ses bulbes vivants l'ordre qui vaut le plus **à son score**
   (mêmes termes que le livre : dégâts au poids `attack`, prime de mise à mort, danger retiré à notre camp quand l'ennemi meurt, soin, boost ou
   protection d'un allié), parmi : tirer sur un ennemi vivant (poireau ou invocation), soigner, booster ou protéger un allié. Aucune règle de cible
   à part : une invocation ennemie n'est ordonnée que si le score la place devant. Les valeurs nouvelles (danger retiré par la mort d'une
   invocation, par exemple) viennent du modèle existant ou sont mesurées (moindres carrés, validation croisée par version) ; le dire.
3. Le bulbe garde son livre et son profil : l'ordre pèse `orderFactor` (`ORDER.suivi`, 1,5, décision de l'éleveur). Le poireau suiveur
   (message) garde l'ordre d'équipe actuel ; ne le change que si c'est nécessaire, et le dire.
4. **Coût** : le chef calcule ces ordres une fois par tour ; mesure-le (unités de travail du banc, empreintes sous Node 22 et 24). Kassbi est à
   91 % de ses opérations en médiane de ses pics (v29).
5. **Tests** qui échouent sans le changement : rejeu de 55446392 (tour 4 ou 5, le premier où le chef pouvait ordonner #3) : l'ordre du bulbe #2
   vise #3 et le bulbe lance la stalactite ; test unitaire : un bulbe ennemi inoffensif n'est jamais ordonné, un poireau ennemi reste ordonné quand
   il vaut plus.
6. **Banc** `--from` l'état de départ sur les combats de test v29 à v32 et les classés v29, 20 et 15 : ordres changés, tours de bulbe changés,
   lancers sur bulbes ennemis ajoutés, lancers sur poireaux ennemis retirés, coût.
7. **Docs** : `docs/strategies.md` (ordres du chef, cibles des bulbes), `docs/observation-et-faisceau.md` si le journal change (ligne `[Team]
   orders`), une ligne au ChangeLog (condenser, ne jamais relever un budget).

## Commits attendus

- `feat(equipe): …` avec `Version:`, `Stratégie:` (ordres par bulbe, tours changés au banc, coût) et `Tests:`. Un commit séparé si l'étape 1
  demande de corriger le crédit d'une cible désignée.

## Hors périmètre

- Une règle de cible locale au bulbe (refusée) ; `explainLoss` et la suspicion (157) ; le niveau d'obéissance (gardé à « suivi ») ; les alliés du
  bulbe qui sont des invocations ; la position du chef ; le repli gelé.

## Critères de fin

- Circulation de l'ordre décrite ; tests de rejeu et unitaire ; `npm run typecheck` et `npm test` passent ; empreintes vérifiées sous Node 24 si
  elles changent ; banc et coût présentés.
- Indicateurs en combat (tests contre des robots qui invoquent) : tours inactifs avec un bulbe ennemi touchable (102) en baisse ; dégâts des bulbes
  ennemis sur nos bulbes (5 175 dans 12 combats) ; nos bulbes tués par des bulbes ennemis (6). Garde-fou : lancers de nos bulbes sur des poireaux
  ennemis sans baisse nette ; coût du tour du chef.
