---
id: "131"
titre: "Avec la perte attendue apprise, une chaîne qui tire ne perd plus devant une fuite sans tir"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: S
depend_de: [116]
parallele_avec_precedente: non
autres_couloirs: [ENN]
decision_eleveur: prise
etat: a-faire
---
# 131 · Avec la perte attendue apprise, une chaîne qui tire ne perd plus devant une fuite sans tir

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente (130) | Non : même couloir, une fiche à la fois. |
| Dépend de | 116 |
| Couloir | FSC — livre et faisceau |
| Priorité | P1 (régression de J6, à corriger avant son déploiement) |
| Taille | S |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite par l'orchestrateur le 1er décembre 2026 sur le brief du `stratege`
(analyse de J5.2, régression de la fiche 116 passe 2), à la demande de l'éleveur (question 17).

## Ce qui est établi (mesuré par le stratège, rejeu de J6 par bissection)

- 55154104 T10 : avec la 116 passe 2 (`09a8094`), Kassbi ne tire plus (`flee no shot`, étape −447,7) alors qu'il pouvait tirer double_gun
  ×3 (329 prévus, étape +212,9) au même danger (193). Au vrai combat, ce tir (243 PV) permet la mise à mort du T12.
- 55154099 T9 : −49 dégâts. Fréquence : 2 tours sur 307 ; la 302 seule ne produit rien de tel.
- Mécanisme non isolé. Hypothèse : la fraction apprise (0,602 contre 0,503 a priori) alourdit la suite de la chaîne qui tire
  (`expectedLoss`, `lossRateAt`, `penalizeFleeNoShot`, `BookBeam.ts`).

## Travail demandé

1. Rejouer 55154104 T10 et 55154099 T9 sur `ae87113` (avant la 116) et `09a8094`, et isoler le terme qui fait perdre la chaîne qui tire
   (score de chaque étape, perte attendue lue, fraction de chaque ennemi). Le dire avec les chiffres.
2. Corriger la cause, exactement (une incohérence entre deux lecteurs de la fraction, un ennemi mort encore compté, etc.), sans seuil.
   Si la décision de J6 est juste selon le modèle (et le combat a seulement eu de la chance), le dire et ne rien changer.
3. Tests : 55154104 T10 : la chaîne qui tire double_gun ×3 est retenue ; échoue sur `09a8094` (sauf conclusion contraire de l'étape 2) ;
   garde : les tests de la 116 restent verts.
4. Banc de rejeu sur `bc1df04` (J5.2), `ad5441b`, `8423fa7` ; coût.

## Commits attendus

- `fix(livre): <ce que corrige l'étape 2>`

Documents : `docs/strategies.md` si une règle change, une ligne dans `ChangeLog.md`.

## Critères de fin

- Le mécanisme de l'étape 1, chiffré ; tests ; banc ; `npm run typecheck` et `npm test` passent.
