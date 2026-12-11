---
id: "328"
titre: "Le bulbe paie le tir qu'il bouche : le chef publie la route de son prochain tour, une case finale de bulbe qui la ferme coûte les dégâts que le chef y perd"
couloir: EQP
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [317, 324]
parallele_avec_precedente: oui
autres_couloirs: [FSC]
decision_eleveur: prise
etat: a-faire
---
# 328 · Le bulbe paie le tir qu'il bouche : le chef publie la route de son prochain tour, une case finale de bulbe qui la ferme coûte les dégâts que le chef y perd

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Oui : la 329 ne touche que le journal du livre. |
| Dépend de | 317 (`ChiefExit.ts` : sortie défensive), 324 (ordres du chef à chaque bulbe) |
| Couloir | EQP — équipe et bulbes (touche le faisceau du chef : FSC) |
| Priorité | P1 (ticket #103, traitement validé par l'éleveur le 11 décembre) |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`, les fiches 317 et 324, `src/Team/ChiefExit.ts`, `src/Team/TeamOrders.ts`,
`src/Team/BulbTurn.ts`, `src/Team/BulbObjectives.ts`. Règle d'or : décision par le score, prix lu sur la simulation, **aucun poids ni seuil
nouveau** ; une décision d'équipe qui touche les bulbes passe par les **ordres du chef** (décision de l'éleveur, fiche 323). Pas de déploiement
par l'agent.

## Ce qui est établi (11 décembre, orchestrateur ; scripts `refactoring/sondes/tickets-101-103/`)

- **Combat 55699324 (v47 = 46.1, contre AIcoleek)** : Kassbi en 578, coin (0,16) ; AIcoleek immobile en 406 du T13 au T15, 405 au T16.
  Cases atteignables à 6 PM, avec / sans nos bulbes (`reach.mjs 55699324 12,13,14,15,16 6`) : T12 8/16, T13 7/16, T14 3/16, T15 7/16,
  T16 11/16. T12 à T15 : 0 PM, 0 PT (T13 : invocation seule). T16 : chemin 578→561→543→525→508→491→474, saut en 423, sabre 223.
  Bulbes au début des tours de Kassbi : T13 en 526 et **508** ; T14 en 473, **561** (seule sortie), 544 ; T15 en 509, 544, **508**.
  Au T13, Kassbi a invoqué en **543**, sur sa propre route (`chooseSummonCell` : case non mortelle la plus proche de l'ennemi).
- **Ce que la 317 ne couvre pas** : `ChiefExit` fait payer la hausse de la **perte attendue** du chef (côté défense). En 578, la case la
  plus sûre du chef est la sienne (`safest (0,16)`) : fermer le couloir ne coûte rien, alors qu'il lui retire son tir. Aucun terme ne prix
  le **tir perdu**.
- **Pourquoi le chef ne voit pas la route** : ses tours simulés lisent les cases atteignables avec les corps à leur place
  (`BookPlanner.ts`, vers la ligne 480, `computeReachableCells` depuis `state.cell`) ; ses bulbes y sont des murs, alors qu'ils jouent après
  lui (une invocation fraîche aussi : 3 tours de bulbe au T13). T14 et T15 : les trois tours du faisceau restent en 578 sans tir ; au T10, la
  route était libre et le faisceau prévoyait bien « attendre en 561, puis saut en 423 et flash + stalactite, 539 ».
- **Fréquence** (`sweep.mjs`, tours à 0 PT où les alliés retirent au moins la moitié des cases atteignables) : version 43, 23 tours dans 10
  combats sur 125 (0,8 % des tours) ; version 47, 3 tours dans 1 combat sur 21. À recompter avec la version 46 quand des combats arrivent.

## Travail demandé

1. **Mesurer d'abord** (rejeu ou banc des tours concernés, v43 et v46/46.1) : (a) tours où le meilleur tour 2 du chef change si ses bulbes
   ne sont pas des murs aux tours simulés ; (b) tours où une case finale de bulbe ferme la route du tour 2 retenu ; (c) dégâts du tour 2 perdus
   (avec / sans la case occupée) ; (d) coût en opérations. Dire si (a) suffit seul ou si les ordres sont nécessaires.
2. **Le chef** : aux tours simulés, ses propres bulbes ne bouchent plus ses chemins (ils jouent après lui et suivent ses ordres) ; les
   ennemis et les autres entités restent des murs. Si un bulbe ne peut pas bouger (0 PM, entouré), il reste un mur : le dire et le tester.
3. **L'ordre** : le chef publie avec son ordre (`TeamOrders`, tableau du module) la route du tour 2 de son enchaînement retenu (cases
   marchées, case d'arrivée d'un saut, case de tir) et, pour ces cases, les **dégâts de tour 2 qu'il perd** si elle est occupée : meilleur
   tour 2 du même premier tour qui l'évite, lu parmi les candidats déjà construits par son faisceau (pas de nouvelle recherche si possible).
4. **Le bulbe paie** : `ChiefExit` gagne un côté attaque. Une case finale sur la route publiée coûte ces dégâts au poids que l'objectif du
   bulbe donne déjà aux dégâts de son chef (`allyBoost`, comme `allyBoostValue` : le revers d'un boost), ajouté au côté défense de la 317.
   Si ce poids vaut 0 pour un profil de bulbe, le dire (choix de l'éleveur) sans en inventer un.
5. **La case d'invocation** : celle où Kassbi invoque est notée pareil (prix de la route publiée par le chef lui-même), au lieu du seul
   classement « non mortelle, puis plus proche de l'ennemi » quand une case de route est en jeu ; dire si le faisceau la voit déjà par (2).
6. **Journal** (bon marché) : au tour du chef, `[Book] allies block: N of M cells` quand ses bulbes lui retirent des cases ; au tour d'un
   bulbe, la case de route évitée ou payée (étendre `[Bulb] exit`). Mettre à jour `docs/observation-et-faisceau.md`.
7. **Ne pas régresser** : 317 (55324909 T8), 324 à 327 (ordres, cibles des bulbes), soins des bulbes sur le chef. Banc contre la branche
   d'intégration : tours bouchés par les alliés avant / après, tours de bulbe changés, soins et casques des bulbes, ops et COUPURE.
8. **Tests** qui échouent sans le changement : 55699324 T13 à T15 (aucun bulbe ne finit sur la route publiée quand une autre case donne le
   même soin) ; terrain ouvert : décision inchangée.

## Commits attendus

- `feat(equipe): le bulbe paie le tir qu'il bouche à son chef` avec `Version:`, `Stratégie:` et `Tests:`.

Documents : `docs/strategies.md` (ordre et condition des bulbes), `docs/observation-et-faisceau.md`, une ligne de ChangeLog (condenser,
ne jamais relever un budget).

## Hors périmètre

- Les poids de profil ; le bulbe simulé (`playSimBulb`) sauf si (2) l'exige ; le repli gelé ; le journal du plan écarté (fiche 329).

## Critères de fin

- Chiffres de l'étape 1 avec étiquette ; tours bouchés par les alliés en baisse nette au banc ; soins des bulbes sans baisse nette ; ops et
  COUPURE sans hausse nette ; `npm run typecheck` et `npm test` passent ; documents au budget.
- Indicateur en combat : tours à 0 PT où les alliés retirent au moins la moitié des cases (`sweep.mjs`).
