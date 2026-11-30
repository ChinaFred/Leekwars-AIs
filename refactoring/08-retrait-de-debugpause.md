---
id: "08"
titre: "Retirer `debugPause`, qui n'a plus d'appelant"
couloir: PREP
priorite: P2
moteur: sonnet
reflexion: medium
taille: S
depend_de: [05]
parallele_avec_precedente: oui
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 08 · Retirer `debugPause`, qui n'a plus d'appelant

| | |
|---|---|
| Moteur | **Sonnet** |
| Niveau de réflexion | **moyen (`medium`)** |
| Parallèle avec la fiche précédente (07) | Oui : ne touche que `src/Toolbox/` et ses tests. |
| Dépend de | 05 |
| Couloir | PREP — préparation |
| Priorité | P2 |
| Taille | S (moins d'une demi-journée d'agent) |
| Agents | `developpeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`.

## Mission

La fiche 05 a retiré les aides de mesure sans appelant de `src/Toolbox/Debug.ts`. Elle a gardé `debugPause` et le drapeau
`DEBUGS.CONST_DEBUG_PAUSE`, faute de réponse de l'éleveur. Ils n'ont plus aucun appelant dans `src/`.

**Décision de l'éleveur (30 novembre 2026) : `debugPause` peut être retiré.**

## Travail demandé

1. Chercher tous les usages de `debugPause` et de `CONST_DEBUG_PAUSE` dans `src/`, `tests/`, `docs/`, `README.md` et les skills.
   Vérifier qu'aucun code de combat ne les appelle. Si un appelant existe, s'arrêter et le dire.
2. Retirer `debugPause` et `DEBUGS.CONST_DEBUG_PAUSE`. Ne retirer `pauseFight` et ce qui l'entoure que si plus rien d'autre ne
   s'en sert ; sinon les laisser et le dire.
3. Retirer des tests les seules assertions qui portaient sur le code retiré (`tests/marker.test.mjs`, test « legacy pause »),
   en gardant l'intention des autres. Mettre à jour les documents qui citent ces aides.
4. Incrémenter `// file version: N` des fichiers `.ts` modifiés.

## Commits attendus

- `refactor(outils): retire debugPause, sans appelant` (Stratégie : aucun changement de comportement)

## Hors périmètre

- Toute autre aide de `Debug.ts` : `logTurnOperations`, `logTurnRam`, `logBulbOperations`, `readOperations`, `noteLeekTurnEnd`
  servent au journal.

## Critères de fin

- Aucune occurrence de `debugPause` ni de `CONST_DEBUG_PAUSE` dans `src/` et `tests/`.
- `npm run typecheck` et `npm test` passent.
- La réponse dit ce qui a été retiré et ce qui a été gardé, et pourquoi.
