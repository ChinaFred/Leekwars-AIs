---
id: "210"
titre: "Carte de danger : un corps que l'ennemi peut tuer ne protège pas, et ses puces de PM comptent"
couloir: ENN
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [205]
parallele_avec_precedente: non
autres_couloirs: [FSC]
decision_eleveur: non
etat: a-faire
---
# 210 · Carte de danger : un corps que l'ennemi peut tuer ne protège pas, et ses puces de PM comptent

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente (209) | Non : même couloir, une fiche à la fois. |
| Dépend de | 205 |
| Couloir | ENN — modèle de l'ennemi et carte de danger ; l'étape 3 touche `BookBeam.ts` (FSC) |
| Priorité | P1 |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite le 30 novembre 2026 d'après l'analyse des combats de J2 (agent
`stratege`), sans relecture contre le code par un tiers : relire chaque emplacement cité.

## Mission

La carte de danger croit qu'un corps qui bloque une ligne de vue ou un chemin reste en place, même quand l'ennemi peut le tuer
d'abord. Elle ignore aussi les puces de PM de l'ennemi. Mesuré sur 4 combats de J2 : 909 PV subis de plus que prévu. La faille est
ancienne (J1 a le même danger dans 3 de ces états), mais la fiche 203 a retiré la marge qui la masquait.

## Ce qui est établi (mesuré, combats de J2)

- **55109780 T3** : danger prévu 0 en case 270. Mon bulbe en 237 est sur la ligne entre Legum (221) et moi : Legum le tue d'une
  flamme, puis me flambe deux fois : 248 PV.
- **55109806 T7** : plan « flash>#3 puis stalactite>#5 », danger 0 en 271. Le bulbe #5 que je tue en 276 était sur le chemin réel de
  Guirum (259 → 276 → 293 → 275 → 257) : Guirum passe et tire deux magnums, 209 PV.
- **55109800 T15** : danger prévu 192,48 en 195. PAX53 tire au laser sur mon bulbe neuf (même ligne), le tue et me touche (218), puis
  me lance une stalactite (263) : 481 PV ; Kassbi tombe d'environ 558 à 77 PV et perd au T27.
- **55109777 T3** : danger prévu 107,7 en 269. Saffist3r lance `leather_boots` (+2 PM pendant 2 tours, 3 PT, recharge 5), marche 6
  cases et lance une stalactite : 271 PV.
- **Code** : `EnemyMemory.ts` ne retient comme boosts ennemis que la force et les PT, pas les PM ; la zone ennemie est calculée en
  ignorant seulement mon corps ; `docs/strategies.md` (Livre) dit que la part de danger d'un ennemi mort est retirée, mais pas son
  corps des lignes et des chemins.

## Travail demandé

1. **Puces de PM de l'ennemi** : ajouter aux options de l'ennemi ses puces de PM prêtes (lecture exacte des effets, pour tout item) :
   zone calculée avec PM + gain, coût en PT payé, comme la carte le fait déjà pour les boosts de force et de PT.
2. **Corps qu'un item ennemi peut tuer** : un corps posé sur une ligne de vue ou un chemin, qu'un item de l'ennemi peut tuer (dégâts
   ≥ PV du corps), est retiré au prix en PT de cet item ; le reste des PT sert à me tirer dessus. Le danger reste un majorant.
3. **Dans le livre** : l'exposition de ma case finale relit les zones et les lignes de vue ennemies sans les corps que mon plan tue
   (`TurnOutcome.killed`).
4. Tests, chacun échouant aujourd'hui : bulbe allié sur la seule ligne de vue (danger > 0) ; bottes prêtes avec une stalactite
   atteignable seulement à 6 PM ; mon tir qui libère le chemin de l'ennemi.
5. Mesures : banc de rejeu sur `37e41a9` et `f0b5f68` (tours 1 changés) ; coût avec `npm run bench:ops` (un parcours de zone de plus
   par ennemi qui a une puce de PM, des lignes de vue à recalculer).

## Commits attendus

Un par point (1, 2, 3), sujets de 72 caractères au plus.

## Hors périmètre

- Toute règle « ne pas se placer derrière un bulbe » : seuil à côté du score.

## Critères de fin

- Les trois tests de l'étape 4, chacun échouant sans son changement.
- Indicateurs à suivre : tours où le subi dépasse le prévu de plus de 10 % des PV (J2 : 6 sur 151) ; cas « corps tué puis Kassbi
  touché au-delà du prévu » (J2 : 3).
- `npm run typecheck` et `npm test` passent. L'étape 3 touche `BookBeam.ts` : ne pas intégrer pendant une fiche FSC en cours.
