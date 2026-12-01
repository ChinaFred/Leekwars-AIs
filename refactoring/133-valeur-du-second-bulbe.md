---
id: "133"
titre: "Un deuxième bulbe vaut aussi son soin selon le besoin restant, et son caillou après le bouclier de la cible"
couloir: FSC
priorite: P2
moteur: opus
reflexion: xhigh
taille: S
depend_de: [124, 309, 132]
parallele_avec_precedente: non
autres_couloirs: [EQP]
decision_eleveur: prise
etat: a-faire
---
# 133 · Un deuxième bulbe vaut aussi son soin selon le besoin restant, et son caillou après le bouclier de la cible

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente (132) | Non : même couloir, une fiche à la fois. |
| Dépend de | 124, 309, 132 |
| Couloir | FSC — livre et faisceau |
| Priorité | P2 (après la panne, fiche 313) |
| Taille | S |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite par l'orchestrateur le 1er décembre 2026 sur le brief du `stratege`
(analyse de J6, faille 2), à la demande de l'éleveur (question 18).

## Ce qui est établi (mesuré par le stratège, J6 `fc4719c`)

- `summonValue` (`src/Classes/Plannification/BookSummonValue.ts`) : `first = !facts.hasBulb` ; `heal = first ? … : 0`, de même la protéine
  (`lift`) et le leurre : un bulbe invoqué quand un autre vit ne vaut que son caillou. 45 des 84 invocations de J6 sont valorisées au caillou
  seul (7,5 points en moyenne) ; ces bulbes ont rendu 4 201 PV de bandage à Kassbi (93 par bulbe), lancé 41 protéines et absorbé 1 551 dégâts.
  Un premier bulbe est prévu à 32,3 points et réalise 61 PV de soin. Rapport valeur réalisée / prévue : environ 0,16 (déduit).
- Le caillou est compté sans le bouclier de la cible : 42 de ces 45 invocations visaient une cible sous un bouclier absolu d'au moins 21
  (BulbiwanKenobi 59, CowReforged 46 à 54, PROLOKS 46 à 104) ; le moteur retire le bouclier absolu à chaque coup.
- L'agent de la fiche 132 l'avait relevé (question 2) : la même règle rend la mort d'un deuxième bulbe presque gratuite.

## Travail demandé

1. **Mesurer d'abord** sur J4 à J6 : pour chaque invocation, valeur prévue par terme et valeur réalisée (soin rendu, protéines suivies d'un
   tir, dégâts absorbés, caillou).
2. **Soin et protéine du bulbe suivant** : au lieu de 0, le besoin restant après ce que les bulbes vivants apporteront (soin = poids × taux
   d'usage × min(soin du bulbe, PV manquants moins les soins attendus des bulbes vivants) ; protéine : rien si un bulbe vivant la lancera
   déjà sur le même tour). Une seule règle, pour l'invocation (fiche 124) comme pour le coût de mort (fiche 132). Pas de double compte.
3. **Caillou net du bouclier de la cible**, comme mes propres tirs (`itemNet`, exact pour tout item).
4. Tests : Kassbi qui perd environ 100 PV par tour avec un bulbe déjà vivant : terme de soin positif ; cible sous un bouclier de 59 :
   caillou à 0 ; premier bulbe : valeur inchangée (garde).
5. Banc de rejeu sur `fc4719c`, `bc1df04`, `ad5441b` (invocations ajoutées ou retirées) ; rejeu des tours de bulbe ; coût.

## Commits attendus

- `fix(livre): le bulbe suivant vaut son soin restant et son caillou net`

Documents : `docs/strategies.md` (invocation), une ligne dans `ChangeLog.md`.

## Critères de fin

- Chiffres de l'étape 1 ; tests de l'étape 4 ; banc et coût ; `npm run typecheck` et `npm test` passent. Indicateurs : rapport valeur réalisée
  / prévue par bulbe (environ 0,16), nombre de bulbes vivants par manche (risque de la fiche 313).
