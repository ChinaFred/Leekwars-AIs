---
id: "123"
titre: "Un boost est crédité sur tous les tours qu'il couvre, même au-delà de l'horizon du faisceau"
couloir: FSC
priorite: P2
moteur: opus
reflexion: xhigh
taille: M
depend_de: [105, 111]
parallele_avec_precedente: non
autres_couloirs: []
decision_eleveur: non
etat: a-faire
---
# 123 · Un boost est crédité sur tous les tours qu'il couvre, même au-delà de l'horizon du faisceau

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente (122) | Non : même couloir, une fiche à la fois. |
| Dépend de | 105, 111 |
| Couloir | FSC — livre et faisceau |
| Priorité | P2 |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite le 30 novembre 2026 d'après l'analyse des combats de J1
(agent `stratege`), sans relecture contre le code par un tiers : relire chaque emplacement cité.

## Mission

Kassbi lance Motivation au tour 1, trop tôt : ses +2 PT tombent pendant l'approche et la puce est en recharge au contact. Le
faisceau ne voit que 3 tours : un boost lancé au tour 1 est crédité sur 3 tours, lancé au tour 2 sur 2 seulement, et la recharge
qui empêche ensuite le bon lancer n'est jamais vue. Créditer chaque boost sur tous les tours qu'il couvre, au-delà de l'horizon.

## Ce qui est établi

- **Mesuré** (combats archivés de J1, `f0b5f68`) : Motivation au tour 1 dans 9 combats sur 19 (4 sur 20 avec `7ed890c` : le 10e PT
  de la fiche 306 l'a rendue plus fréquente). Dans 6 des 9, les +2 PT sont perdus (tours 2 et 3 à 0 PT sur 12 dans 55102636,
  55102854, 55102860, 55102869 ; tour 2 dans 55102856, 55102862), soit 20 PT ; puis le contact se fait à 10 PT (55102856 tours 4 à 6,
  55102869 tour 5). Lancée la veille du contact, Motivation sert deux tours à 12 sur 12 (55098045, 55098049, 55102847, 55102853).
- **Mesuré** (table des puces de l'API et combat 55102867) : Motivation = +2 PT pendant 3 tours, le tour du lancer compris, puis
  6 tours de recharge (intervalle observé dans 55102852, tours 2 et 8).
- **Mesuré** : aucun lien établi avec le résultat (Motivation au tour 1 : 5 victoires, 3 défaites, 1 nul ; sans : 4, 5, 1).
- **Déduit** : deux biais. L'ennemi simulé au tour 1 avance de tous ses PM, faute d'observation ; l'horizon s'arrête au 3e tour
  (`BEAM_DEPTH`, `BookBeam.ts`, et le décompte des boosts dans `nextState`).
- Journal de 55102636, tour 1 : `[Book] beam 148.3: [443>443 - boost:motivation summon:puny_bulb@392 …] [426>426 spark+spark+spark
  boost:protein dmg 84.3 …]` ; au vrai tour 2, aucun tir, distance 11 → 13, 0 PT sur 12.

## Travail demandé

1. Relire comment `nextState` et le score créditent un boost actif aux tours simulés, et comment la recharge est suivie.
2. Créditer un boost lancé pour les tours qu'il couvre au-delà du dernier tour simulé, avec le gain qu'il apporte et le poids du
   3e tour simulé (le dernier connu), et retirer de la même façon la valeur que sa recharge empêche (le lancer plus tard n'est plus
   possible pendant la recharge). C'est une valeur lue par le score : aucun seuil de distance ni de tour.
3. Choisir la forme la plus simple qui rende les deux tests de l'étape 4 justes ; l'écrire dans `docs/strategies.md` (section
   Livre › Boosts) comme hypothèse de modèle.
4. Tests (`tests/combat-book-beam.test.mjs`) :
   - ennemi à 18 cases, contact au tour 3 : Motivation lancée au tour 2, pas au tour 1 (échoue aujourd'hui) ;
   - contact au tour 2 : Motivation au tour 1 gardée (garde).
5. Mesurer sur le banc de rejeu (`npm run bench -- --played f0b5f68 --from <base> --to dist --cache <temporaire>`) combien de
   tours 1 changent, et dans combien Motivation est déplacée.

## Commits attendus

- `fix(livre): un boost est crédité sur tous les tours qu'il couvre`

## Hors périmètre

- Une règle « pas de boost loin de l'ennemi » : seuil à côté du score, interdit par la règle d'or.
- Allonger l'horizon du faisceau (profondeur 4) : écarté par l'étude.

## Critères de fin

- Les deux tests de l'étape 4, le premier échouant sans le changement.
- Le chiffre du banc de l'étape 5, avec son étiquette.
- Indicateur à suivre en combat : part des Motivation suivies de deux tours à 11 PT utilisés ou plus (3 sur 9 au tour 1 avec J1).
- `npm run typecheck` et `npm test` passent.
