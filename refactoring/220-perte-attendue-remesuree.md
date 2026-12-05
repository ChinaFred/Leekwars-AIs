---
id: "220"
titre: "Perte attendue remesurée : les a priori de la fiche 116 face aux combats récents"
couloir: ENN
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [116, 149, 218]
parallele_avec_precedente: oui
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 220 · Perte attendue remesurée : les a priori de la fiche 116 face aux combats récents

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Oui : touche `src/Classes/Context/EnemyProfile.ts` ; la 164 (en même temps) touche la recherche du livre. |
| Dépend de | 116 (perte attendue apprise par ennemi), 149 (soin appris), 218 (vol de vie) |
| Couloir | ENN — modèle de l'ennemi et carte de danger |
| Priorité | P1 (analyse des combats de la version 15 ; décision de l’éleveur du 5 décembre : « les deux en parallèle ») |
| Taille | M |
| Agents | `stratege` (skill `analyse-combats`) pour la mesure, puis `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite par l'orchestrateur le 5 décembre 2026. Fiche de **mesure d'abord** : on ne
change une valeur que si la mesure la contredit. Pas de déploiement sans l'accord de l'éleveur.

## Ce qui est établi

- **Code** : `lossFraction` (`EnemyProfile.ts` l. 48) = part des phases où l'ennemi me touche × part du danger annoncé qu'il prend quand il
  touche. A priori `LOSS_FIRE_SHARE` 0,706 (divisé par les poireaux vivants de mon camp, poids `LOSS_FIRE_WEIGHT` 4 phases) et `LOSS_HIT_SHARE`
  0,713 (poids `LOSS_HIT_WEIGHT` 10 tirs), mesurés sur J3 à J5.1 (`f877e74`, `8423fa7`, `ccd531f`, `ad5441b`), quand Kassbi avait 573 PV.
  Lue par `BookTurn.ts` l. 109 (`lossRateOf`) et `BulbTurn.ts` l. 69 ; journal `[EnemyMemory] losses since my turn: … fraction F`
  (`TurnObservation.ts` l. 177). Perte attendue (`BookObjective.expectedLoss`) = fraction × exposition, au plus mes PV (fiche 131).
- **Indice de l'orchestrateur** (mesure grossière, versions publiées 11 à 15) : ligne `[Book] danger by enemy at … exposed E, loss L` du plan
  retenu contre tous les PV perdus jusqu'à mon tour suivant (`fight.json`, actions 101, 108 à 111), sans filtre sur la case finale ni sur les
  sources (bulbes, ancien poison). Tours à exposition ≥ 200 :

  | Poireau, combats | Tours | Perte prévue, moyenne | Subi, moyenne | Subi / prévu |
  |---|---|---|---|---|
  | Kassbi seul, victoires | 60 | 126 | 147 | 1,17 |
  | Kassbi seul, défaites | 54 | 128 | 170 | 1,33 |
  | Kassbi seul, nuls | 49 | 138 | 203 | 1,48 |
  | Kassbi en équipe, défaites | 16 | 60 | 118 | 1,95 |
  | AIcoleek seul, défaites | 39 | 138 | 248 | 1,80 |
  | GrosPoivreau seul, victoires et défaites | 57 | 147 | 143 | 0,87 à 1,04 |

  Sous 200 d'exposition, Kassbi et GrosPoivreau sont calés (0,95 et 1,09). Exemple : 55393485 (Kassbi contre Carlson) 1 455 PV perdus pour
  1 071 prévus sur le combat. 55393481 tour 14 (GrosPoivreau) : exposition 982,6, perte prévue 380,9, subi 771 (mort) ; tour en mode duel
  (danger compté × 0) : la perte n'entrait pas au score, ce tour n'est pas l'objet de la fiche.
- **Méthode de référence** : fiche 116, « Preuves détaillées », constat 1, et le relevé qui a posé les a priori (commentaire de
  `LOSS_FIRE_SHARE`) : tours où la case finale réelle est celle du plan et où un ennemi a joué ; perte de chaque ennemi lue dans `fight.json`
  (ses coups pendant son tour et le 1er tick du poison qu'il pose). Point de départ non maintenu : `refactoring/sondes/tours-simules/`.

## Travail demandé

1. **Mesurer** (étiquette : mesuré) avec la méthode de référence, sur l'archive récente : J9 et J9.2 (`de569fe`, `d4edf84`) et les versions
   publiées 1 à 15 (ligne `Version :` du journal ; `LWGarden/Data/publications.json`). Par poireau (Kassbi, GrosPoivreau, AIcoleek,
   Poireautecteur, PsyKeDiLeek), seul ou en équipe, et par tranche d'exposition (0, moins de 200, 200 à 500, 500 et plus) : part des phases où
   l'ennemi touche, part du danger annoncé prise quand il touche, subi / prévu avec la fraction réellement utilisée au tour (lue au journal),
   moyenne et écart-type. Dire si l'indice ci-dessus se retrouve, et sinon d'où vient l'écart (sources comptées, filtre de la case finale).
2. **Validation croisée**, comme pour les a priori actuels : chaque version jugée avec des a priori relevés sur les autres ; erreur quadratique
   de la perte prévue par ennemi, avec les a priori actuels et avec ceux remesurés ; poids 4 et 10 revérifiés.
3. **Si la mesure contredit les a priori** (valeur remesurée hors de ce que la validation croisée tolère) : mettre à jour `LOSS_FIRE_SHARE`,
   `LOSS_HIT_SHARE` (et les poids si la validation le montre) avec la valeur mesurée et les combats d'où elle vient ; test de régression qui
   échoue sans le changement ; `docs/strategies.md` (ligne « Perte attendue ») et le commentaire de `EnemyProfile.ts`. Sinon : ne rien changer,
   et le dire.
4. **Si l'écart dépend de l'exposition, du poireau ou du nombre d'invocations** (une fraction unique ne décrit pas les tranches) : ne rien coder.
   Décrire dans « questions » le modèle que la mesure soutient (mesuré, déduit, supposé) pour que l'éleveur décide. Aucun seuil.
5. **Banc de décision** (`npm run bench -- --played …`) sur les combats des versions 15, 14 et 11 si une valeur change : tours changés, et pour
   chacun le sens (plus prudent, plus offensif) ; tours sans action et dégâts prévus avant et après.

## Commits attendus

- Si une valeur change : `feat(ennemi): …` (titre qui dit les valeurs), avec `Version:`, `Stratégie:` (valeurs avant et après) et `Tests:`.
- Sinon : seulement la fiche (`docs(refactoring): fiche 220 faite`), mesures dans la réponse.

## Hors périmètre

- Le mode duel (`BookStandoff.ts`), la garde létale (fiches 129, 150), le poids `defense`, le soin appris (149), le repli gelé.
- La recherche du livre et son coût : fiche 164, en même temps.

## Critères de fin

- Chiffres des étapes 1 et 2 avec étiquette ; décision (changer ou non) justifiée par la validation croisée ; `npm run typecheck` et `npm test`
  passent ; banc présenté si une valeur change.
- Indicateurs en combat (20 combats de Kassbi après déploiement) : subi / prévu entre 0,9 et 1,1 sur les tours à exposition ≥ 200 ; tours sans
  action au plus 18 % ; dégâts par tour au moins 76 (versions 14-15).
