---
id: "176"
titre: "Vie des tours simulés : la perte retranchée suit ce que l'ennemi prend vraiment, sans compter deux fois son coup"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [132, 143, 150, 221, 175, 324]
parallele_avec_precedente: non
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 176 · Vie des tours simulés : la perte retranchée suit ce que l'ennemi prend vraiment, sans compter deux fois son coup

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Non : lancée après l'intégration de la 324 et de la 175 (score du livre). |
| Dépend de | 132 (ma vie a un prix), 143 (effets ennemis attendus), 150 (létalité apprise, `LEEK_DEATH`), 221 (fraction de perte apprise), 175, 324 |
| Couloir | FSC — faisceau, score et coût de la recherche |
| Priorité | P1 (analyse des combats classés v32 de GrosPoivreau, 6 décembre ; décision de l'éleveur : ouvrir les trois fiches 175, 176, 177) |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` et les fiches 132, 150 et 221. Une valeur n'est **gardée que si la validation croisée par
version la confirme**, estimée par moindres carrés (règle de l'éleveur, fiche 171). Pas de déploiement sans l'accord de l'éleveur.

## Ce qui est établi

- **Code** (lu par l'orchestrateur, à relire) :
  - `nextState` (`src/Classes/Plannification/BeamNext.ts`, l. 337) : vie du tour simulé suivant = vie − `HIT_LOSS_FRACTION` × (exposition + poison
    qui tombe), comme si l'ennemi tirait à coup sûr. `HIT_LOSS_FRACTION = 0.8` (`BeamTypes.ts`, l. 44-50) : mesuré sur J2, Kassbi seul, 65 tours
    où un ennemi a tiré (0,82, IC 95 % 0,72 à 0,91) ; « il ne tire pas dans 40 % des tours ». Le commentaire dit que c'est voulu pour que la garde
    létale juge le cas où il tire.
  - Le score du tour, lui, retranche la perte attendue à la fraction apprise par ennemi (`lossFraction`, 221 ; a priori 0,503 pour un poireau seul).
  - Le coût de mort d'un tour simulé applique la courbe `LEEK_DEATH` (`BookObjective.ts`, l. 196 ; `deathChance`, `BeamFacts.ts` l. 418) à cette vie
    déjà amputée : si la courbe a été mesurée sur la vie réelle (fiche 150), le coup est compté deux fois (déduit, à vérifier).
  - `BeamShackle.ts` (l. 119) emploie la même constante pour les entraves ennemies (143).
- **Mesuré par le stratège** (rejeu instrumenté du build fc603c3, qui reproduit le choix réel sur 163 tours sur 163 ; 4 classés v32, 15 classés v29,
  10 tests v32) :
  - Vie prévue au tour 2 : en classés v32, 230 PV sous la vie réelle en moyenne, trop basse sur 23 tours sur 23 ; en tests v32, +36, trop basse
    sur 12 sur 20. Ramdamm touche 9 tours exposés sur 17 et retire 0,56 du danger annoncé quand il touche (0,36 en tout).
  - Sur 24 tours où un enchaînement plus offensif était comparable, le coût de mort fait basculer 11 tours (−3 810 au total), dont 76 % aux tours
    simulés 2 et 3. Tours repères : 55449885 T12 (stalactite + rockfall 419 dégâts écartée par la mort au tour 2, −657, vie simulée 158 =
    605 − 0,8 × 574), 55449964 T10 (534 dégâts contre 89 joués), 55449885 T3, 55449964 T5.
  - Variante du stratège : retrancher `min(1, 0,8 × taux appris / 0,503)` × exposition. Biais en classés −230 → −154 (erreur moyenne 230 → 178),
    tests +36 → +59 ; rejeu propre : 55449885 T12 tire 419, aucun tour de test ne change. **Non retenue telle quelle** : la forme et l'échelle
    sont à mesurer ici. Écartée : 0,5 fixe (55449885 T6 de 400 à 137 dégâts, biais +143 en test).
- Scripts du stratège (hors dépôt) : `lifecal.py`, `calib.py`, `replay.mjs`, `trace.py`, `clean.py`, `mkvar3.py`, `runvar.sh`, `instr/`, dossier
  `gp32` du scratchpad, copiés dans `refactoring/sondes/grospoivreau-v32/` (build `fc603c3` instrumenté par `instr-BookBeam.js.patch`). Dans un rejeu de variante, la fraction apprise diverge dès le premier tour qui change : ne
  compter que les tours d'avant.
- **Version 33** (stratège, 7 décembre ; vie prévue au tour 2 moins vie réelle, tours exposés à 100 ou plus) : classé seul −43 (médiane −53,
  23 sur 38 trop bas), classé équipe −214 (médiane −215, 53 sur 66), tests −46 seul et −112 équipe. Tir plus fort écarté par le coût de mort
  des tours simulés : 3 sur 22 en seul (55452069 T8, 55452070 T6 et T10), 6 sur 51 en équipe. Le défaut porte surtout sur le jeu en équipe :
  mesurer par contexte (seul, équipe), sans ajouter de valeur par contexte que la validation croisée ne confirme pas. Scripts : `refactoring/sondes/v33/`.

## Travail demandé

1. **Lire et dire** sur quelle vie la courbe `LEEK_DEATH` a été mesurée (fiche 150) et ce que la garde létale du tour lit ; en déduire si la vie
   simulée doit être la vie attendue ou la vie « s'il tire ».
2. **Mesurer avant de coder** : biais et erreur de la vie prévue au tour 2 contre la vie réelle, par version (classés v32, v29, 20, 15 ; tests v29
   à v32 ; Kassbi seul et en équipe), pour la règle actuelle et pour une perte suivant la fraction apprise de l'ennemi (forme et échelle par
   moindres carrés, validation croisée par version). Garder la forme que la validation confirme ; sinon ne rien changer et le dire.
3. **Changement** dans `nextState` (et `BeamShackle` seulement si la mesure le demande ; le dire). La perte attendue du score, la courbe de mort et
   la garde létale du tour joué ne changent pas.
4. **Tests** qui échouent sans le changement : rejeu de 55449885 T12 (fixture comme `tests/fixtures/fights/55428082/`) : un tir d'au moins 400
   dégâts ; test unitaire de `nextState` : la vie suivante suit la forme mesurée.
5. **Banc** `--from` l'état de départ sur les mêmes combats : tours changés, dégâts ajoutés, tours où le tir plus fort était écarté par les tours
   simulés (7 dans 4 classés v32), PT en soin et bouclier sans tir, coût en opérations. Risque à chiffrer : plus d'exposition face aux ennemis qui
   touchent peu (55449964 perdu à l'usure).
6. **Docs** : commentaire de `HIT_LOSS_FRACTION`, `docs/strategies.md` (« Fraction d'une case », PV simulés suivants), une ligne au ChangeLog
   (condenser, ne jamais relever un budget).

## Commits attendus

- `fix(livre): …` avec `Version:`, `Stratégie:` (vie simulée avant/après, biais mesuré, tours changés au banc) et `Tests:` ; sinon
  `docs(strategies): …` qui note la mesure sans changer la règle.

## Hors périmètre

- La courbe `LEEK_DEATH` et le prix de la mort ; la fraction de perte du score (221) ; la prime de mise à mort (177) ; la pénalité de fuite (175) ;
  `TURN_WEIGHTS` ; le repli gelé.

## Critères de fin

- Mesure par version présentée ; tests de rejeu et unitaire ; `npm run typecheck` et `npm test` passent ; empreintes vérifiées sous Node 24 si
  elles changent ; banc présenté.
- Indicateurs en combat : biais de la vie prévue au tour 2 en classés (−230) vers −150 ou mieux ; tours « tir plus fort écarté par les tours
  simulés » ; part des PT en soin et bouclier (29 % en classés v32). Garde-fou : morts de nos poireaux par tour exposé.
