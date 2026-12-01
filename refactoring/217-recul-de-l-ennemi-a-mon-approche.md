---
id: "217"
titre: "L'ennemi simulé peut garder sa distance quand j'approche : deux mondes pesés par ce qu'il a fait"
couloir: ENN
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [214, 216]
parallele_avec_precedente: non
autres_couloirs: [FSC]
decision_eleveur: prise
etat: a-faire
---
# 217 · L'ennemi simulé peut garder sa distance quand j'approche : deux mondes pesés par ce qu'il a fait

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente (216) | Non : même couloir, une fiche à la fois. |
| Dépend de | 214, 216 |
| Couloir | ENN — modèle ennemi et carte de danger |
| Priorité | P1 (J7) |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite par l'orchestrateur le 1er décembre 2026 sur le brief du `stratege`
(analyse de J6.1, faille N1 ; suite de la question 1 de l'agent de la fiche 214), à la demande de l'éleveur (question 21).

## Ce qui est établi (mesuré par le stratège)

- Avancée exposée sans tir suivie, au tour suivant, d'un recul sans tir : J6.1 10 tours sur 272 (4 seulement tirent ensuite, 5 reculent sans
  tirer ; 92 PV subis en moyenne, 920 au total) ; J6 9 sur 442 ; J5.2 3 sur 238. 55167564 : 7 cas (T7, T9, T15, T22, T24, T31, T33) ; aux T7,
  T9, T22 et T31, 393 PV subis sans aucun dégât infligé au tour suivant. Autres : 55167566 T9, 55167722 T4, 55167573 T5.
- Exemple, 55167564 T7 : WaffleWrath, avance observée −1,0 ; faisceau 130,5 : tour 1 avancée case 319 sans tir (danger 245, s −41,8), tour 2
  stalactite depuis 252 (259 prévus) ; au T8 l'ennemi a reculé de 11 à 14 cases, aucun tir possible, Kassbi recule après avoir subi 99 PV.
- **Cause** : `advanceSteps`, `moverByAdvance` (`BookEnemyModel.ts`) : l'ennemi avance de sa moyenne sur 2 tours, bornée entre 0 et ses PM
  (« éloigné, il reste là ») ; sa réaction à MON approche n'est pas modélisée. L'agent de la 214 avait proposé deux mondes pesés (sa question 1).

## Travail demandé

1. **Mesurer d'abord** sur l'archive, par ennemi : après une fin de tour de Kassbi à sa portée (ou en approche), la part des tours où il
   s'éloigne ; a priori (tous ennemis), dit comme tel.
2. **Deux mondes au tour simulé 2** (au moins) : « il reste » (règle de la 214) et « il garde sa distance » (il recule de ses PM pour sortir de
   ma portée, ou de ce qu'il a fait), pesés par p = sa part observée (a priori sinon). La valeur d'un enchaînement est (1 − p) × V(reste) +
   p × V(garde sa distance) pour les étapes concernées ; le danger du tour 1 reste certain. Préférer une valeur espérée par étape à deux
   faisceaux complets (coût). Aucun seuil.
3. Tests : état de 55167564 T7 : le tour 1 n'est plus `319>319 -` (avancée exposée sans tir) ; garde : un ennemi qui s'approche à chaque tour
   reste anticipé.
4. Banc de rejeu (`64ad7bd`, `fc4719c`, `bc1df04`) ; coût (attention aux coupures, déjà à 25 % chez Kassbi seul en J6.1).

## Commits attendus

- `feat(livre): l'ennemi simulé peut garder sa distance quand j'approche`

Documents : `docs/strategies.md` (tours simulés), une ligne dans `ChangeLog.md`.

## Hors périmètre

- La garde de budget (fiche 135) et le soin de l'allié (fiche 136).

## Critères de fin

- Chiffres de l'étape 1 ; tests ; banc et coût ; `npm run typecheck` et `npm test`. Indicateurs : avancée exposée sans tir suivie d'un recul
  sans tir (1,8 pour 100 tours de Kassbi en J6.1), PV subis après une avancée sans tir (92).
