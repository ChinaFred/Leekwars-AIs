---
id: "166"
titre: "Carte élargie jamais construite pour rien : un poireau à 1 M d'opérations ne paie plus une carte de danger que le livre jette"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: S
depend_de: [219, 164, 165]
parallele_avec_precedente: oui
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 166 · Carte élargie jamais construite pour rien : un poireau à 1 M d'opérations ne paie plus une carte de danger que le livre jette

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Oui : touche `mpZoneFor` et `leapZoneFor` (`TurnObservation.ts`), `threatMapFor` (`EnemyMemory.ts`) et `ThreatMap.ts` si besoin, l'appel de `mpZone` dans `BookPlanner.ts` ; la 222 (en même temps) touche `EnemyProfile.ts`, `lossFraction`, `rateOfEntry` et la ligne `[EnemyMemory] losses` ; la 322 touche `BookTargetCap.ts`. |
| Dépend de | 219 (coût de la carte de danger), 164 et 165 (coût du livre) |
| Couloir | FSC — faisceau, score et coût de la recherche |
| Priorité | P1 (analyse des combats de la version 20, 5 décembre ; décision de l'éleveur : « les trois en parallèle ») |
| Taille | S |
| Agents | `developpeur` (skill `profil-ops`), puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche de performance : **aucune décision ne doit changer à budget égal**. Pas de déploiement
sans l'accord de l'éleveur.

## Ce qui est établi

- **Poireautecteur** (niveau 33, 1 cœur) a 1 000 000 d'opérations par tour (journal : « sur 1 000 000 permises »). Plafonds de l'IA : livre 0,90,
  carte de danger 0,60. Kassbi et GrosPoivreau ont 8 M. Aucune `COUPURE [jeu]` en version 20.
- **Mesuré par le stratège** (version 20, 2 contre 2 avec Kassbi) : en 55408641 (13 tours) et 55408642 (5 tours), le livre demande la carte de la
  zone élargie par les bottes (+2 PM, 40 à 56 cases) après la carte du tour ; cette seconde carte est coupée au plafond de 0,60 dans les 18 tours
  (`paires=0` dans 12), puis **jetée** (une carte élargie tronquée est écartée par `BookPlanner.ts`, après l'appel `context.mpZone(mpGain)`).
  Coût déduit : 83 000 à 258 000 opérations par tour. Le livre démarre alors entre 0,62 et 0,86 M et il est coupé à 0,90 M : profondeur ≤ 1
  dans les 18 tours, `retreat 0` et `support 0` au niveau 1 dans 15, `plan none` 4 fois (642 T1 et T2 : 1 PT sur 20 ; 641 T8 : 0 PT et 0 PM,
  144 PV subis ; 641 T21 : danger inconnu, repli géométrique, mort à T22). Poireautecteur meurt le premier dans les 3 défaites ; le schéma est
  absent des 2 victoires (recherche démarrant à 0,33 et 0,22 M, médianes).
- **Chiffres de l'orchestrateur** : lignes `COUPURE [carte de danger]` de Poireautecteur 24 en 641 et 5 en 642, dont 13 à `paires=0` ; son livre
  est à la profondeur 1 au plus dans 47 tours sur 90, à la profondeur 3 dans 14 %.
- **Code** (lu par le stratège) : `mpZoneFor` (`TurnObservation.ts`) → `EnemyMemory.threatMapFor` → `buildThreatMap` (`ThreatMap.ts`), qui
  prépare les options de chaque ennemi **avant** de vérifier le plafond.

## Travail demandé

1. **Mesurer d'abord** (banc de coût sur l'état de départ, combats 55408639 à 55408643 et ceux de la version 20 ; outils de profil de la 164 dans
   `scratchpad/f164/`) : coût de la carte élargie, part jetée, opérations restant au livre ; pour Poireautecteur, et pour les autres poireaux
   (Kassbi, GrosPoivreau, AIcoleek) en équipe.
2. **Réduction exacte (a)** : `mpZoneFor` et `leapZoneFor` ne construisent rien quand la carte produite serait tronquée donc jetée (carte du
   tour tronquée, compteur déjà au-delà du plafond de la carte). Test : avec une carte du tour tronquée, aucun appel à `buildThreatMap` (espion),
   même résultat pour le livre.
3. **Réduction exacte (b)**, si la mesure le justifie : la carte élargie reprend les options ennemies préparées par la carte du tour (mêmes
   entrées, même entité, mêmes corps ; attention au paramètre `near` des sauts) et ne paie que ses nouvelles cases. Exactitude prouvée par un test
   d'empreinte (nombres arrondis à 12 chiffres significatifs, comme `tests/guard-value-cost.test.mjs` : Node 22 en local, Node 24 au CI) et au
   banc d'équivalence.
4. **Effet chiffré** au banc de coût, avant et après : opérations au démarrage de la recherche, profondeur atteinte, `plan none`, pour
   Poireautecteur et les autres.
5. **Docs** : `docs/observation-et-faisceau.md` (carte élargie, coût) ; une ligne au ChangeLog (condenser, ne jamais relever un budget).
6. **Ne pas régresser** : 219, 164, 165. Banc de décision `--from` l'état de départ sur les combats des versions 20, 15 et 11 : 0 tour changé à
   budget égal ; les tours où le budget rendu change le plan sont comptés à part et expliqués.

## Commits attendus

- `perf(carte): …` (titre qui décrit le gain réel), un commit par réduction.

## Hors périmètre

- Les plafonds et la garde de temps (`Budgets.ts`) ; le modèle de perte (fiche 222, en même temps) ; la tourelle (fiche 322) ; le repli gelé ;
  toute décision de stratégie.

## Critères de fin

- Chiffres de l'étape 1 avec étiquette ; gain au banc de coût ; tests ; 0 tour changé à budget égal ; `npm run typecheck` et `npm test` passent ;
  présenter le banc.
- Indicateurs en combat (Poireautecteur en 2 contre 2) : lignes `COUPURE [carte de danger]` d'une zone élargie 18 → 0 ; `plan none` 4 → 0 ;
  opérations au démarrage de la recherche (`[Guard] search at`) en baisse ; part des tours à la profondeur ≤ 1 en baisse ; aucune `COUPURE [jeu]`.
