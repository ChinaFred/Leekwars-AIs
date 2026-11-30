---
id: "310"
titre: "Les poids du profil s'écrivent par des niveaux nommés, lisibles par l'éleveur"
couloir: EQP
priorite: P1
moteur: opus
reflexion: high
taille: S
depend_de: [305]
parallele_avec_precedente: non
autres_couloirs: [FSC]
decision_eleveur: prise
etat: a-faire
---
# 310 · Les poids du profil s'écrivent par des niveaux nommés, lisibles par l'éleveur

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (309) | Non : même couloir, une fiche à la fois. |
| Dépend de | 305 |
| Couloir | EQP — équipe, bulbes et déroulé du tour |
| Priorité | P1 (avant 129 et 308, qui s'en servent) |
| Taille | S |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite par l'orchestrateur le 30 novembre 2026, à la demande de l'éleveur,
sans relecture contre le code par un tiers : relire chaque emplacement cité.

## Demande de l'éleveur (30 novembre 2026)

« Pour les profils, crée des constantes pour les alimenter (énumération ?), de manière à ce que le profil initialisé soit
compréhensible pour un humain : exemple `survival.kamikaze` ou `survival.important`. »

## Ce qui existe

- `LeekProfile` (`src/Classes/LeekProfile.ts`) porte les poids `PlanWeights` (`src/Classes/Plannification/BookObjective.ts`) :
  `attack`, `kill`, `defense` (prix d'un PV que je m'attends à perdre), `shield`, `selfHeal`, `allyHeal`, `allyBoost`, `progress`,
  `survival`. `DEFAULT_PLAN_WEIGHTS` et `BULB_WEIGHTS` sont dans `BookObjective.ts`.
- Profils déclarés en nombres nus : `src/Main/Kassbi_Book.ts`, `Kassbi_Subordinate.ts` (Kassbi : 1, 0,5, 1, 0, 0,5, 0,5, 0,5, 1,25,
  1) ; `src/Main/Poireautecteur_Book.ts` (soin de soi et d'allié à 2) ; bulbes `BULB_WEIGHTS` (0,4, 0,2, 0, 0, 0, 2, 1,5, 1,25, 0).
- Les poids voyagent aussi dans l'annonce de profil (`TeamProfiles.ts`, `encodeProfile`, `decodeProfile`) : des nombres, à garder.

## Travail demandé

1. **Une constante nommée par poids**, avec un petit nombre de niveaux dont le nom dit le sens, par exemple
   `SURVIVAL.kamikaze` (0) et `SURVIVAL.important` (1), `DEFENSE.indifferent` (0) et `DEFENSE.normal` (1), `ALLY_HEAL.accessoire`
   (0,5) et `ALLY_HEAL.prioritaire` (2). Les noms sont à choisir pour être lus par l'éleveur (français, sans accent dans les
   identifiants), un commentaire par niveau dit ce qu'il fait en combat. Chaque valeur utilisée aujourd'hui a son niveau nommé ;
   aucune valeur ne change.
2. **Profils réécrits avec ces niveaux** : Kassbi, Poireautecteur, `DEFAULT_PLAN_WEIGHTS`, `BULB_WEIGHTS`. Le profil doit se lire
   comme une phrase (un poids par ligne si c'est plus clair). Un nombre reste accepté par `LeekProfile` (tests, réglage fin), mais
   les profils du dépôt n'en écrivent plus.
3. **Aucun changement de comportement** : banc de rejeu à 0 tour changé (`ad5441b`, `8423fa7`, `f877e74`).
4. **Documents** : `docs/strategies.md` (table des poids : niveaux nommés) ; une ligne dans `ChangeLog.md`.
5. Tests : un test qui vérifie que chaque profil déclaré a exactement les valeurs d'avant (garde) et que chaque niveau nommé est un
   nombre fini positif ou nul.

## Commits attendus

- `refactor(profil): les poids du profil s'écrivent par des niveaux nommés`

## Hors périmètre

- Changer une valeur, ajouter un poids (les fiches 129 et 308 le feront, avec ces niveaux).

## Critères de fin

- `npm run typecheck` et `npm test` passent ; banc à 0 tour changé.
- La déclaration des profils de Kassbi, de Poireautecteur et des bulbes, recopiée dans la réponse finale, telle qu'elle se lit.
