---
id: "192"
titre: "Ce qu'un ennemi donne à son camp au-delà de l'horizon (soins, boucliers, boosts) : la valeur de sa mort complétée, rejouée sur la 190"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [177, 185, 190, 191]
parallele_avec_precedente: non
autres_couloirs: [EQP]
decision_eleveur: a-prendre
etat: a-faire
---
# 192 · Ce qu'un ennemi donne à son camp au-delà de l'horizon : la valeur de sa mort complétée, rejouée sur la 190

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Non : complète la mesure de la 191, sur l'état qui porte la 190. |
| Dépend de | 177 (mesure sur la v40), 185 (mesure des alliés), 190 (chance de vie, intégrée), 191 (valeur de la mort, mesurée) |
| Couloir | FSC — faisceau, score et coût de la recherche (invocations ennemies de soutien : EQP) |
| Priorité | P1 (8 décembre : la 191 laisse non mesuré ce qu'un ennemi donne à son camp sans frapper ; décision de l'orchestrateur : compléter avant de poser la question à l'éleveur) |
| Taille | M |
| Agents | `developpeur` (mesure) |

Avant de commencer : lire `refactoring/CONTRAT.md`, les sections « Mesure » des fiches 177 et 191, et la fiche 190. **Aucun code dans `src/`** :
la fiche présente une mesure. La base de la prime change le sens des niveaux `KILL` lus par HQ : l'éleveur décide ensuite, sur ces chiffres.

## Ce qui est établi

- **191** (mesuré, archive v15 à v39) : au-delà de l'horizon, la mort d'un poireau ennemi qui n'est pas le dernier épargne ≈ 160 + 0,19 × sa
  part du danger de nos cases (saut des presque morts, 6 versions sur 7) ; une invocation ennemie n'ôte presque rien (13 PV en moyenne).
  **Non mesuré** : ce qu'un ennemi donne à son camp sans frapper (soins, boucliers, boosts, invocations). Or les bulbes de soutien (fiches 326
  et 327) soignent leur invocateur : c'est ce que leur mort retire, et c'est là que le prototype M1 perd le plus (invocations −21 %).
- **Prototype M1 sur la v40** (191, banc de référence) : 19 mises à mort au tour joué perdues (9 invocations, 8 poireaux, 2 derniers), 7 gagnées,
  espérance −17,55. Sans la 190, que la 191 recommandait de corriger d'abord.
- **190 intégrée** : une cible visée au jet incertain ne vit plus qu'à 1 − P ; les 10 tours de type 2 de la 177 rejouent la mise à mort sûre.

## Travail demandé

1. **Mesurer** sur les mêmes paires que la 191 (archive v15 et plus, poireaux et invocations à part, dernier poireau à part) ce que l'ennemi
   donne à son camp à ses tours j ≥ 3 : PV soignés (à lui-même et aux autres), dégâts absorbés par ses boucliers, et si la donnée le permet
   le surcroît de dégâts de ses boosts. Tous en PV que mon équipe doit ôter de nouveau. Moindres carrés, validation croisée par version ; même
   lecture du saut que la 191 (presque morts au bord de l'horizon) ; dire la forme la plus simple confirmée, ou aucune.
2. **Base complétée** : ôtés à mon équipe + donnés à son camp. Comparer aux bases de la v40 et de la 191 sur les mises à mort de l'archive.
3. **Banc** (prototype hors commit sur l'état d'arrivée, 190 comprise) contre l'état d'arrivée : (b) base complétée pour tous, (c) base
   complétée pour les poireaux ennemis seulement, invocations à la base actuelle. Mises à mort au tour joué gagnées et perdues par sorte de
   cible, espérance, tours changés, corrigés et dégradés, dégâts, lancers des bulbes sur les poireaux et les invocations, ops, COUPURE.
4. **Chaque mise à mort perdue** : décomposer les deux chaînes terme par terme (outils de `sondes/prime-177-v40/`) et dire si la perte est
   voulue par la mesure (cible qui vaut moins que l'autre choix) ou un défaut du modèle.
5. **Présenter** : forme et erreur hors version, le tableau du sens des niveaux `KILL` mis à jour (valeurs inchangées), et la question à
   l'éleveur avec ta recommandation, en une seule question.

## Commits attendus

- Un seul `docs(refactoring): …` : section « Mesure » dans cette fiche (chiffres étiquetés mesuré, déduit, supposé). Aucun code.

## Hors périmètre

- Tout changement de `src/`, `tests/`, `docs/` ; les valeurs des niveaux `KILL` et les profils (choix de l'éleveur) ; la chance de vie (190) ;
  P et c_k ; la courbe de mort d'un poireau et `lossFraction` (session parallèle) ; le repli gelé.

## Critères de fin

- Mesure présentée avec validation croisée par version (ou absence de forme dite) ; banc des variantes (b) et (c) contre l'état d'arrivée ;
  question à l'éleveur rédigée ; `controle.py` sans problème nouveau.
