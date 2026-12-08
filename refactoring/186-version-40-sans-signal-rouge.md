---
id: "186"
titre: "Version 40 sans signal rouge : coût de la chance de tuer et mises à mort sûres cédées à une tentative"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [119, 185]
parallele_avec_precedente: non
autres_couloirs: [EQP]
decision_eleveur: prise
etat: en-cours
---
# 186 · Version 40 sans signal rouge : coût de la chance de tuer et mises à mort sûres cédées à une tentative

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Non : corrige la 119 et la 185, intégrées et non déployées ; la 177 est rejouée après. |
| Dépend de | 119 (chance de tuer sur le jet), 185 (chance pour tout ennemi, crédit d'équipe) |
| Couloir | FSC — faisceau, score et coût de la recherche (touche le jeu des bulbes : EQP) |
| Priorité | P1 (8 décembre : la version 40 = 119 + 185 garde deux signaux rouges contre la version 39 ; règle de l'éleveur : ne pas déployer, corriger) |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`, les fiches 119 et 185 et leur code (`BeamKill.ts`, `BeamStep.ts`, `BeamTeam.ts`). Une valeur
n'est gardée que si la validation croisée par version la confirme (moindres carrés). Pas de déploiement sans l'accord de l'éleveur.

## Ce qui est établi

- **Banc de la 185** (422 poireaux v33 à v39, `refactoring/sondes/equipe-185/`, côtés `V39`, `START`, `F`), version 39 → 119 + 185, mesuré :
  - ops moyennes modélisées 4,352 -> 4,567 M (**+4,9 %**), lignes COUPURE 5 330 -> 5 744 (**+7,8 %**), médiane des pics 6,431 -> 6,445 M ;
    part de la 119 +2,5 % (COUPURE -> 5 486), chance P de la 185 +2,7 % (COUPURE +108), crédit d'équipe +0,3 %. Exemple : 55451867 T2
    (GrosPoivreau) 11,1 -> 17,8 M : le niveau 2 grossit de 18 % et la recherche atteint le niveau 3 (cause déduite : plafonds plus hauts, pas une
    boucle chère) ;
  - mises à mort de poireau au tour joué **perdues 6**, gagnées 34 (dont 27 tentatives à P moyenne 0,20) ; lancers des bulbes sur poireaux
    125 -> 124.
- **Les 6 pertes**, toutes en combat d'équipe :
  - **55487810 T11** (GrosPoivreau) : destroyer+stalactite tue #11 (493 PV) à coup sûr ; joué : axe+axe sur #3 (1 268 PV, 757 dégâts) pour
    une tentative à P 0,25 deux tours simulés plus tard. **55452514 T2** (GrosPoivreau) : b_laser × 2 tue #5 (520 PV) ; joué : stalactite +
    rockfall sur #3 (1 266 PV, 1 043 dégâts). Une mise à mort sûre ce tour cède à une tentative incertaine d'un tour simulé suivant.
  - **55487811 T4** (GrosPoivreau : stalactite sur #4 à 272 PV, plus sûre, depuis une case mortelle dans le monde raté ; joué : soutien seul)
    et **55487811 T24** (AIcoleek : les deux plans mortels, le moins mortel retenu) : conséquence de la **lecture prudente décidée par l'éleveur
    le 30 novembre** (`DECISIONS.md`, ligne 119 : une mise à mort à moins de 100 % depuis une case mortelle ne se joue pas s'il existe un plan
    non mortel). Ne pas y toucher ; les compter à part.
  - **55528886 T6** (Kassbi : laser+flash tue #2 à 125 PV ; joué : saut et invocation) : à vérifier ; cas dégénéré probable du dernier ennemi
    (P = 1 à l'arrondi sans mort sûre : le monde raté garde des dégâts constants, souvent 0, et un plan laser est écarté), déjà présent depuis
    la 119 ; la 185 l'a corrigé pour les autres ennemis (`0b75e24`).
  - **55487843 T5** (Kassbi : l'ancienne étape tuait #4 avec 0 dégât, flash + invocation) : douteuse, comme 55427139 T3 (fiche 119).
- P d'une tentative à un tour simulé suivant se lit sur l'état porté du monde raté (cible à PV − dégâts moyens des tours d'avant, fiche 119) :
  la loi des dégâts des tours d'avant n'est pas comptée. Effet sur la calibration de P à ces tours : non mesuré.

## Travail demandé

1. **Coût** : ramener ops moyennes et lignes COUPURE au niveau de la version 39 (écart d'au plus 1 % sur le banc), sans relever le budget. Par
   ordre : coupes exactes (aucun choix changé : mémo, monde tué lu seulement quand il peut changer le rang ou le plafond, plafonds `ceilingOf`
   resserrés sans cesser de majorer), puis seulement si elles ne suffisent pas, une approximation dont l'écart de choix est mesuré.
2. **Mises à mort sûres cédées à une tentative** (55487810 T11, 55452514 T2) : décomposer ces tours terme par terme (outils `coup-de-grace-184/`,
   `equipe-185/`), dire quel terme fait gagner la tentative. Mesurer sur l'archive la calibration de P aux tours simulés 2 et 3 (tentatives
   prévues contre morts réelles, quand le combat a joué la même ligne ; validation croisée par version). Si P y est mal calibré, corriger le
   modèle là où la mesure le montre (par exemple la loi des dégâts des tours d'avant), sans seuil ni règle « achève d'abord ». Si P est bien
   calibré, ne rien changer et le dire, chiffres à l'appui.
3. **Cas dégénéré du dernier ennemi** : à P = 1 à l'arrondi sans mort sûre, le monde raté ôte les PV de la cible, comme `0b75e24`. Vérifier
   que 55528886 T6 en relève ; regarder 55487843 T5.
4. **Tests** qui échouent sans chaque changement de comportement ; aucun test pour une coupe exacte (les empreintes restent égales).
5. **Banc** (même banc que la 185, v33 à v39), contre la version 39 et contre l'état de départ : signaux rouges, en séparant les 2 pertes de
   la lecture prudente ; part de chaque commit.
6. **Docs** : `docs/strategies.md`, `docs/observation-et-faisceau.md` si le journal change, ChangeLog (condenser, ne jamais relever un budget).

## Commits attendus

- `perf(livre): …` pour le coût, `fix(livre): …` pour le cas dégénéré, `fix(score): …` ou `feat(score): …` si la calibration le justifie ;
  chacun avec `Version:`, `Stratégie:` et `Tests:`.

## Hors périmètre

- La lecture prudente du 30 novembre (rang et létalité du monde raté) ; la mesure et la forme du crédit d'équipe (185) ; la prime de la 177 ;
  `BULB_LOSS_FRACTION`, `BULB_DEATH`, les poids de profil ; la courbe de mort d'un poireau (`LEEK_DEATH`, travail d'une autre session) ; le
  repli gelé.

## Critères de fin

- Contre la version 39 : ops moyennes et COUPURE à 1 % près ou moins ; aucune mise à mort sûre perdue hors des 2 cas de la lecture prudente,
  sauf si la calibration mesurée montre que la tentative vaut mieux (le dire en tête) ; lancers des bulbes sur les poireaux sans baisse.
- `npm run typecheck` et `npm test` passent ; documents au budget.
