---
id: "311"
titre: "La protéine d'un bulbe vaut les PT qu'elle épargne au chef qui comptait lancer la sienne"
couloir: EQP
priorite: P1
moteur: opus
reflexion: high
taille: S
depend_de: [308]
parallele_avec_precedente: non
autres_couloirs: [FSC]
decision_eleveur: prise
etat: a-faire
---
# 311 · La protéine d'un bulbe vaut les PT qu'elle épargne au chef qui comptait lancer la sienne

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (310) | Non : même couloir, une fiche à la fois. |
| Dépend de | 308 |
| Couloir | EQP — équipe, bulbes et déroulé du tour |
| Priorité | P1 (régression de J6, à corriger avant son déploiement) |
| Taille | S |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite par l'orchestrateur le 1er décembre 2026 sur le brief du `stratege`
(analyse de J5.2, faille 3 et régression de J6), à la demande de l'éleveur (question 17 : « Oui corrige et déploie »).

## Ce qui est établi (mesuré par le stratège, rejeu de J6 `09a8094` sur J5.2 et J5.1)

- À l'ouverture (tours 1 à 3), un bulbe ne donne plus la protéine à Kassbi et se la lance à lui-même : 5 combats seuls sur 42 (3 sur 17
  de J5.2, 2 sur 25 de J5.1). Journal du rejeu : `objective … attack #1 value 0.2` à `9.1`, puis `- boost:protein s 3.8`.
- Cause : `allyBoostValue` / `allyBoostGain` (`src/Classes/Plannification/AllySupport.ts`, `own?.includes("strength") ? 0`) donne 0
  parce que la chaîne de Kassbi prévoit sa propre protéine (`PlannedTurn.own`, fiche 308). Kassbi la paie ensuite 3 PT. C'est aussi la
  question 1 de l'agent de la fiche 308 (« faut-il la compter à la valeur de ces PT ? ») : l'éleveur a dit oui (question 17).

## Travail demandé

1. Sur un tour où l'allié prévoit lui-même ce boost, le crédit du boost lancé par le bulbe = la valeur des PT qu'il libère pour l'allié :
   dégâts prévus de ce tour ÷ PT du tour × coût de la puce (lu sur l'item, exact pour tout boost), au lieu de 0. Si l'allié ne prévoit
   pas de tir ce tour, 0. Une seule règle pour force, PT et agilité.
2. Le boost de l'allié lui-même reste bloqué s'il est déjà actif (`bestReadyBoost`) : vérifier que la protéine du bulbe ne se double pas.
3. Tests : 55154102 T1 (monde du combat) : le bulbe lance la protéine sur Kassbi ; échoue sur `09a8094`. Garde : Kassbi sans tir prévu,
   la protéine du bulbe vaut 0 ; Kassbi seul sans bulbe inchangé.
4. Rejeu instrumenté des tours de bulbe de J5.2 et J5.1 (lancers sur soi, protéines sur Kassbi) ; banc de rejeu de Kassbi.

## Commits attendus

- `fix(bulbes): la protéine d'un bulbe vaut les PT qu'elle épargne au chef`

Documents : `docs/strategies.md` (boost d'un allié), une ligne dans `ChangeLog.md`.

## Critères de fin

- Tests de l'étape 3, le premier échouant sans le changement ; chiffres du rejeu ; `npm run typecheck` et `npm test` passent.
