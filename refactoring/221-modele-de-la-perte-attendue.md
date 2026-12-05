---
id: "221"
titre: "Modèle de la perte attendue : perte brute, part des tirs en équipe, phases pesées par leur exposition"
couloir: ENN
priorite: P1
moteur: opus
reflexion: xhigh
taille: L
depend_de: [116, 220]
parallele_avec_precedente: oui
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 221 · Modèle de la perte attendue : perte brute, part des tirs en équipe, phases pesées par leur exposition

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Oui : touche `EnemyMemory.ts`, `EnemyProfile.ts`, leurs lecteurs et `scripts/bench/replay-state.mjs` ; la 165 (en même temps) touche `BeamStep.ts` et `BeamRefine.ts`. |
| Dépend de | 116 (perte apprise par ennemi), 220 (mesure de J9 à la version 15) |
| Couloir | ENN — modèle de l'ennemi et carte de danger |
| Priorité | P1 (décision de l'éleveur du 5 décembre, retour de la 220 : « fiche sur les trois ») |
| Taille | L |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` et le retour de la 220 (section « Ce qui est établi » ci-dessous). Fiche écrite par
l'orchestrateur le 5 décembre 2026. Chaque piste est **gardée seulement si la validation croisée par version la confirme**. Pas de déploiement sans
l'accord de l'éleveur.

## Ce qui est établi

- **Code** : `observeLosses` (`EnemyMemory.ts` l. 287) apprend, au début de mon tour, la perte de la phase adverse = PV de fin de mon tour
  précédent − mes PV − ticks de mes anciens poisons, plancher 0 ; répartie entre ennemis annoncés au prorata de leur exposition ; chacun compte
  une phase, et un tir si sa part est positive. `lossFraction` (`EnemyProfile.ts` l. 48) : part des tirs (`LOSS_FIRE_SHARE` 0,706 / n poireaux
  vivants de mon camp, poids 4 phases) × part prise (`LOSS_HIT_SHARE` 0,713, poids 10 tirs). Perte attendue : `BookObjective.expectedLoss`.
- **Mesuré par la 220** (443 combats de J9 à la version 15, 8 320 tours, 3 832 phases d'un ennemi annoncé, méthode de la fiche 116 ; extracteur
  hors dépôt `scratchpad/extract.mjs`, `phases.py`, `step1.py` à `step4c.py` du dossier de session, à reprendre) :
  - a priori non contredits : produit 0,503 dans les plis (0,475 à 0,512) ; remesurés par pli : erreur quadratique 96,29 contre 96,06 ;
  - subi / prévu 1,19 sur l'ensemble ; seul 1,09, 1,18, 1,12 (expositions < 200, 200 à 500, ≥ 500) ; en équipe 0,94, 1,34, 1,84 ; Kassbi seul
    de 200 à 500 : 1,16 sur 429 tours ;
  - **piste 1, perte nette** : Σ parts apprises 286 351 PV contre 323 225 PV de pertes réelles des ennemis annoncés (−11,4 %) ; soins reçus pendant
    la phase 38 666, au début de mon tour 24 396. Le score compte déjà ces soins ailleurs : ils comptent deux fois ;
  - **piste 2, équipe** : part réelle 0,322 à deux poireaux, 0,252 à trois, contre 0,252 et 0,168 a priori ; environ 0,516 × n^−0,65 (déduit) ;
    selon le poireau de 0,44 (PsyKeDiLeek, que l'ennemi ignore) à 2,35 (GrosPoivreau au-delà de 500) ; modèle supposé : ma part des tirs suit
    mon exposition parmi celles de mes poireaux face à cet ennemi ;
  - **piste 3, phases égales** : la part des tirs monte avec l'exposition annoncée (0,43 sous 25 PV, 0,86 de 350 à 500) et la part prise baisse
    (1,49 à 0,69) ; après 12 phases du même ennemi, la fraction vaut 0,86 fois l'a priori alors que subi / prévu monte à 1,39 ;
  - variantes, même échantillon, **sans validation par pli** (erreur ; Σs/Σp) : brute 95,06 ; 1,143 — brute et n^−0,6 93,96 ; 1,081 — un rapport
    appris en PV (Σ perdus + 600 × a priori) / (Σ annoncé + 600), brute et n^−0,6 92,80 ; 1,055 ;
  - invocations ennemies annoncées sur ma case : subi / prévu 1,16 sans, 1,54 avec une, 1,89 avec trois ou plus (à regarder, pas une piste de
    cette fiche).
- **Défaut d'outil** relevé par la 220 : `scripts/bench/replay-state.mjs` retire des PV pour l'action 107 (nova), alors que le moteur ne baisse
  que les PV max (`Entity.removeLife(pv, erosion, …)`, `EffectNovaDamage` : la valeur passe en érosion).

## Travail demandé

1. **Outil d'abord** : corriger l'action 107 dans `scripts/bench/replay-state.mjs` (PV max seulement), avec un test ; dire combien d'états du
   banc changent.
2. **Validation croisée commune** : reprendre l'extracteur de la 220 ; juger chaque variante version par version (relevée sur les autres
   versions), erreur quadratique de la perte prévue par ennemi et subi / prévu par tranche d'exposition, seul et en équipe, avec un intervalle
   par bootstrap sur les combats. Une piste est gardée si elle réduit l'erreur hors de l'intervalle ; sinon elle est écartée et dite.
3. **Piste 1, perte brute** : vérifier d'abord, dans la documentation officielle et le code, ce que le jeu permet de lire en combat des soins
   reçus pendant la phase adverse (soins de mes bulbes, que mon module joue ; soins sur la durée ; soins d'un allié). Apprendre la perte avant
   ces soins ; ce qui ne se lit pas reste net, et le dire. Aucun soin n'est compté deux fois dans le score.
4. **Piste 2, partage en équipe** : comparer le partage par n, le partage mesuré en n^−a (a appris par pli) et le partage au prorata de mon
   exposition parmi celles de mes poireaux face à cet ennemi (carte de danger des alliés si elle est lue ; sinon le dire). Garder le meilleur
   que la validation confirme.
5. **Piste 3, phases pesées** : comparer l'apprentissage par phases et tirs comptés à un rapport appris en PV (perdus / annoncés, a priori en
   PV, poids appris par pli). Garder le meilleur que la validation confirme.
6. **Coder seulement ce qui est gardé**, une piste par commit, avec un test de régression qui échoue sans elle ; `docs/strategies.md` (ligne
   « Perte attendue ») et `docs/observation-et-faisceau.md` (ligne `[EnemyMemory] losses`) ; une ligne au ChangeLog.
7. **Banc de décision** `--from` l'état de départ sur les combats des versions 15, 14 et 11 : tours changés, et pour chacun le sens (plus
   prudent, plus offensif) ; tours sans action et dégâts prévus, avant et après.

## Commits attendus

- `fix(bench): …` (action 107).
- Par piste gardée : `feat(ennemi): …`, avec `Version:`, `Stratégie:` (valeurs avant et après, subi / prévu mesuré) et `Tests:`.

## Hors périmètre

- Les a priori actuels (la 220 les confirme) ; le mode duel ; la garde létale ; le poids `defense` ; le soin appris de l'ennemi (149) ; les
  invocations ennemies (indice seulement) ; le repli gelé ; la recherche du livre (fiche 165, en même temps).

## Critères de fin

- Validation croisée par piste avec intervalle ; pistes gardées et écartées, avec la raison ; `npm run typecheck` et `npm test` passent ; banc
  présenté.
- Indicateurs en combat : subi / prévu entre 0,9 et 1,1 aux tours exposés à 200 et plus (Kassbi seul, puis en équipe) ; tours sans action de
  Kassbi au plus 18 % ; dégâts par tour au moins 76.
