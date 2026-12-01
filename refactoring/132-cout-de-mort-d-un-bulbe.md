---
id: "132"
titre: "Un bulbe ne meurt plus pour rien : sa mort coûte ce qu'il vaut encore"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [129, 131]
parallele_avec_precedente: non
autres_couloirs: [EQP]
decision_eleveur: prise
etat: a-faire
---
# 132 · Un bulbe ne meurt plus pour rien : sa mort coûte ce qu'il vaut encore

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente (131) | Non : même couloir, une fiche à la fois. |
| Dépend de | 129, 131 |
| Couloir | FSC — livre et faisceau |
| Priorité | P1 |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite par l'orchestrateur le 1er décembre 2026 sur le brief du `stratege`
(analyse de J5.2, faille 2), à la demande de l'éleveur (question 17 ; elle répond aussi à la question 1 de l'agent de la fiche 129).

## Ce qui est établi (mesuré par le stratège, J5.2 `bc1df04` contre J5.1 `ad5441b`)

- Bulbes morts : 30 sur 40 contre 20 sur 51 ; fins de tour sur case mortelle 67 % contre 23 % ; 15 bulbes meurent après un tour vide où ils
  ont marché 3 cases vers une case mortelle (J5.1 : 6). Par bulbe : 3,9 tours de vie contre 6,7 ; 6,1 PT utiles contre 7,3 ; 48,6 PV
  soignés contre 61,6. Contrepartie : ces 15 bulbes ont absorbé 1 048 PV de coups.
- Cause : `BULB_WEIGHTS.survival = SURVIVAL.kamikaze` (0), lu par `deathCost` (fiche 129) : un pas de progrès à 3,8 points suffit à mourir.
- L'agent de la 129 avait prévenu : une survie > 0 avec un coût par tour simulé fait payer la mort jusqu'à 3 fois par enchaînement (casques
  8 -> 22 au rejeu à 0,01). Il proposait une mort comptée une fois par enchaînement, les tours suivants pesés par la chance d'être vivant.

## Travail demandé

1. **Coût de mort d'un bulbe = ce qu'il vaut encore** : sa valeur restante telle que Kassbi la chiffre en l'invoquant (`summonValue`, ligne
   `bulb …` du journal), moins sa part de leurre (fiche 124), dans les poids du bulbe (pas ceux de Kassbi : voir la remarque de l'agent de
   la 129). Comptée **une fois par enchaînement** (au premier tour simulé mortel), les tours suivants pesés par la chance d'être encore en vie.
   Un bandage (60 points) ou une protéine (95 à 130) justifient toujours le risque ; un caillou (8) ou un pas, non. Aucun seuil.
2. Kassbi et Poireautecteur (survie importante) : comportement inchangé (banc).
3. Tests : 55154091 T2 : le bulbe ne va pas sur la case 517 (danger 454) sans agir (échoue sur J6) ; 55133582 T2 (fiche 129) : la protéine
   sur Kassbi reste choisie (garde) ; plus de casque sur soi qu'avant (garde, rejeu).
4. Rejeu instrumenté des tours de bulbe de J5.2 et J5.1 : morts après un tour vide, tours de vie et PT utiles par bulbe, soins sur Kassbi.

## Commits attendus

- `fix(bulbes): la mort d'un bulbe coûte ce qu'il vaut encore`

Documents : `docs/strategies.md` (survie, bulbes), `docs/observation-et-faisceau.md` si le journal change, une ligne dans `ChangeLog.md`.
Le niveau nommé de la survie du bulbe (`WeightLevels.ts`) s'adapte : le nommer s'il change.

## Critères de fin

- Tests de l'étape 3 ; chiffres du rejeu ; `npm run typecheck` et `npm test` passent. Indicateurs : bulbes morts après un tour vide (J5.2 :
  15), tours de vie et PT utiles par bulbe, bandages et protéines sur Kassbi.
