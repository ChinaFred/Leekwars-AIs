---
id: "191"
titre: "Ce que vaut la mort d'un ennemi : les PV qu'il n'ôtera plus à mon équipe, mesurés"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [177, 185]
parallele_avec_precedente: oui
autres_couloirs: []
decision_eleveur: a-prendre
etat: a-faire
---
# 191 · Ce que vaut la mort d'un ennemi : les PV qu'il n'ôtera plus à mon équipe, mesurés

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Oui : mesure seule, aucun code dans `src/` ; la 190 code en parallèle. |
| Dépend de | 177 (sa mesure sur la version 40), 185 (mesure de ce qu'un ennemi vivant inflige aux alliés, 0,123 par tour × part) |
| Couloir | FSC — faisceau, score et coût de la recherche |
| Priorité | P1 (8 décembre : correction 2 de la mesure de la 177, ouverte par l'orchestrateur ; code seulement après accord de l'éleveur) |
| Taille | M |
| Agents | `developpeur` (mesure) |

Avant de commencer : lire `refactoring/CONTRAT.md`, la fiche 185 et la section « Mesure sur la version 40 » de la 177. **Aucun code dans
`src/`** : la fiche présente une mesure. Changer la base de la prime change le sens des niveaux `KILL` lus par HQ : l'éleveur décide ensuite.

## Ce qui est établi

- **Base de la prime aujourd'hui** (v40) : `w.kill × share × killed`, où `killed` est la part des dégâts du tour qui tue. Le prototype de la 177
  la remplace par les PV de la cible au tour réel. **Aucune des deux n'est mesurée.**
- **Défaut mesuré par la 177** (type 1, 7 tours sur le banc de la v40) : avec les PV du tour réel, une grosse cible frappée maintenant et tuée au
  tour 2 passe devant une petite cible tuée tout de suite (55487848 T6 : 551 × 0,74 × 0,6 ≈ 245 contre 122 [déduit] ; 55451727 T3, 55489073 T2).
- Dans l'horizon, ce qu'un ennemi mort n'inflige plus est déjà compté (défense, `spared`, crédit d'équipe de la 185 pour les alliés). La prime
  ne devrait porter que **l'au-delà de l'horizon** : les PV qu'il aurait encore ôtés à mon équipe.

## Travail demandé

1. **Mesurer** sur l'archive (v15 et plus, combats seuls et en équipe, `LWGarden/Data/hq-fights` et les copies des bancs) : pour chaque ennemi
   qui meurt, et pour des tours voisins où un ennemi comparable vit, les PV perdus par mes poireaux et mes bulbes aux tours qui suivent
   l'horizon (au-delà de 3 tours). Régresser par moindres carrés sur la part du mort dans le danger de nos cases, ses PV, ses dégâts par tour
   mesurés, le nombre d'ennemis restants. Validation croisée par version ; dire la forme la plus simple qu'elle confirme (ou aucune).
2. **Biais à traiter** : ennemis tués parce qu'ils étaient faibles ou proches ; fin de combat (le dernier ennemi mort finit le combat : à part) ;
   invocations (bulbes ennemis) à part des poireaux.
3. **Comparer** la base mesurée aux deux bases actuelles (dégâts du tour qui tue, PV au tour réel) sur les 7 tours de type 1 et sur le banc
   de référence de la v40 si un prototype est simple (hors commit, outils de `sondes/prime-177-v40/`).
4. **Présenter** : forme, coefficients et erreur hors version ; ce que deviendrait le sens des niveaux `KILL` (nul 0, faible 0,2, normal 0,5,
   fort 1) et leurs textes `@simple` ; la question précise à poser à l'éleveur.

## Commits attendus

- Un seul `docs(refactoring): …` : section « Mesure » dans cette fiche (chiffres étiquetés mesuré, déduit, supposé). Aucun code.

## Hors périmètre

- Tout changement de `src/` ; les valeurs des niveaux `KILL` et les profils (choix de l'éleveur) ; la chance de vie de la 190 ; P et c_k ; la
  courbe de mort d'un poireau (session parallèle).

## Critères de fin

- Mesure présentée avec validation croisée par version, ou absence de forme dite ; question à l'éleveur rédigée ; `controle.py` sans problème
  nouveau.
