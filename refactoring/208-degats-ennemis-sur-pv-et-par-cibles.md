---
id: "208"
titre: "Carte de danger : dégâts selon les PV (LIFE_DAMAGE) et multipliés par le nombre de cibles"
couloir: ENN
priorite: P2
moteur: opus
reflexion: high
taille: S
depend_de: [204]
parallele_avec_precedente: non
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 208 · Carte de danger : dégâts selon les PV (LIFE_DAMAGE) et multipliés par le nombre de cibles

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (207) | Non : même couloir, une fiche à la fois. |
| Dépend de | 204 |
| Couloir | ENN — modèle de l'ennemi et carte de danger |
| Priorité | P2 |
| Taille | S |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite par l'orchestrateur le 30 novembre 2026, sans relecture contre le
code par un tiers.

## Mission

L'agent de la fiche 204 a relevé deux familles d'effets ennemis absentes de la carte : les dégâts qui dépendent des PV
(`LIFE_DAMAGE`, par exemple `punishment`) et les effets multipliés par le nombre de cibles (`MULTIPLIED_BY_TARGETS`). Par la
règle de l'éleveur (le code doit être exact pour tout item du jeu), les compter.

## Travail demandé

1. Relire dans le moteur officiel (`effect/EffectLifeDamage.java` ou équivalent, et le traitement de `MULTIPLIED_BY_TARGETS` dans
   `attack/Attack.java`) la formule exacte de ces effets.
2. Les ajouter au candidat de tir ennemi de la fiche 204 (`threatCandidate`, `ShotPlan.ts`), avec la même lecture des cibles et des
   modificateurs. Le danger reste un majorant.
3. Tests avec des items réels de la table officielle, qui échouent aujourd'hui.
4. Banc de rejeu : nombre de tours 1 changés sur `7ed890c` et `f0b5f68`.

## Commits attendus

- `fix(danger): dégâts selon les PV et multipliés par les cibles`

## Critères de fin

- `npm run typecheck` et `npm test` passent.
