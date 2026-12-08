---
id: "190"
titre: "Une cible visée au jet incertain ne vit plus qu'à 1 − P : ce qu'on gagne encore sur elle aux tours suivants à ce poids"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [119, 177, 185, 186, 187, 188]
parallele_avec_precedente: non
autres_couloirs: [EQP]
decision_eleveur: prise
etat: a-faire
---
# 190 · Une cible visée au jet incertain ne vit plus qu'à 1 − P : ce qu'on gagne encore sur elle aux tours suivants à ce poids

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Non : suit la mesure de la 177 sur la version 40 ; la 191 (mesure seule, aucun code) tourne en parallèle. |
| Dépend de | 119 (chance P), 177 (sa mesure sur la v40), 185 (chance pour tout ennemi, crédit d'équipe), 186 (calibration), 187 (coût), 188 (c_k) |
| Couloir | FSC — faisceau, score et coût de la recherche (touche le tour simulé de mes bulbes : EQP) |
| Priorité | P1 (8 décembre : correction 1 de la mesure de la 177, tranchée par l'orchestrateur, mode de travail sans question) |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`, les fiches 119, 185, 188 et la section « Mesure sur la version 40 » de la 177. Pas de
déploiement sans l'accord de l'éleveur.

## Ce qui est établi

- **Version 40** (déployée, `f3c318f`) : une étape qui tue au jet incertain vaut P × monde tué + (1 − P) × monde raté (P au tour joué,
  c_k × P au tour simulé k, `BeamKill.ts`). L'enchaînement continue ensuite dans le monde raté (lecture prudente du 30 novembre, décision de
  l'éleveur : la létalité et le rang y sont lus en entier) **avec un poids 1**.
- **Défaut mesuré par la 177** (type 2, 10 tours sur le banc de référence de la v40, prototype de la prime) : dans le monde raté, la cible est
  encore frappée ou tuée aux tours suivants (mon étape du tour 2, ou le tour simulé de mes bulbes `bulbValue`), et ce gain compte en entier alors
  qu'elle n'y vit qu'à la chance 1 − P. L'enchaînement préfère alors un combo moins sûr au tour joué : 55487850 T9 (#3 sûre → P 0,97, monde tué
  −129,6), 55451887 T3 (#3 sûre → P 0,90, −451,6), 55451801 T3 (#5 sûre → P 0,98, tour de mes bulbes −1 136,1). Le défaut existe en v40 ; il y
  pèse peu parce que la prime y porte sur les PV que le monde raté laisse [déduit par la 177].
- P est calibrée au tour joué (186 : c 0,99) et c_k mesuré (188) : la correction est un calcul de probabilité, sans constante nouvelle.

## Travail demandé

1. **Chance de vie portée par l'état** : chaque ennemi garde sa chance d'être encore en vie dans le monde raté, produit des (1 − P) des étapes
   qui ont tenté de le tuer (P au tour joué, c_k × P ensuite). Les **gains** liés à cette cible aux tours suivants (dégâts, prime de mise à
   mort, crédit d'équipe de la 185, danger ôté par sa mort) sont multipliés par cette chance, dans mes étapes comme dans le tour simulé de mes
   bulbes. Le **danger** qu'elle fait peser et la létalité restent lus en entier (lecture prudente, décision de l'éleveur). Aucun seuil.
2. **Mesurer avant de garder** : sur le banc de référence de la v40 (même banc que la 177), mises à mort au tour joué gagnées et perdues
   (poireaux et bulbes à part), sûres devenues P et l'inverse, espérance des mises à mort au tour joué, tours changés, dégâts prévus au tour
   joué, lancers des bulbes sur les poireaux, ops et COUPURE. Regarder aussi les 3 pertes de la v40 contre la v39 attribuées à la valeur
   (55487843 T5, 55528835 T7, 55452094 T5) : relèvent-elles de ce défaut ?
3. **Tests** qui échouent sans le changement : un test unitaire de la chance de vie portée (deux tentatives successives sur la même cible) et,
   si le banc en montre un, un tour réel de la v40 qui change (fixture comme `tests/fixtures/fights/55428082/`).
4. **Rejouer le prototype Kc de la 177** sur l'état d'arrivée (`sondes/prime-177-v40/`) : combien des 10 tours de type 2 sont retrouvés.
5. **Docs** : `docs/strategies.md` (mise à mort incertaine, monde raté), `docs/observation-et-faisceau.md` si le journal change, ChangeLog
   (condenser).

## Commits attendus

- `fix(score): …` avec `Version:`, `Stratégie:` (avant/après au banc) et `Tests:` ; aucun commit de code si le banc perd une mise à mort au tour
  joué contre la v40 hors lecture prudente et budget (présenter la mesure à la place).

## Hors périmètre

- La lecture prudente (rang et létalité du monde raté) ; P et c_k ; la base de la prime (191, mesure seule) ; la prime de la 177 ; les poids de
  profil ; la courbe de mort d'un poireau et `lossFraction` (session parallèle) ; le repli gelé.

## Critères de fin

- Contre la v40 : aucune mise à mort au tour joué perdue hors lecture prudente et budget ; espérance des mises à mort au tour joué sans baisse ;
  lancers des bulbes sur les poireaux sans baisse ; ops et COUPURE sans hausse nette.
- `npm run typecheck` et `npm test` passent ; empreintes sous Node 24 si elles changent ; documents au budget.
