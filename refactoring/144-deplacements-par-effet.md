---
id: "144"
titre: "Déplacements par effet : saut et attraction, lancés par moi et attendus de l'ennemi"
couloir: FSC
priorite: P2
moteur: opus
reflexion: xhigh
taille: M
depend_de: [141]
parallele_avec_precedente: non
autres_couloirs: [ENN]
decision_eleveur: prise
etat: en-cours
---
# 144 · Déplacements par effet : saut et attraction, lancés par moi et attendus de l'ennemi

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente (143) | Non : elle part de la branche de la 143. |
| Dépend de | 141 |
| Couloir | FSC — livre et faisceau (portée ennemie : ENN) |
| Priorité | P2 (audit des effets, question 25) |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite par l'orchestrateur le 1er décembre 2026 sur l'audit des effets (agent
d'audit), à la demande de l'éleveur (question 25), sans relecture contre le code par un tiers : relire chaque emplacement cité.

## Ce qui est établi (lu par l'agent d'audit, mesuré sur l'archive)

- **TELEPORT** (10 : jump 70, kemuridama 50 hors marché) : absent ; l'agilité « sur le lanceur » du saut est proposée en boost sur moi, donc
  refusée (portée 1-3) ; le téléport est ignoré. Côté ennemi, la portée de danger ne connaît que le parcours en largeur et les boosts de PM :
  52 sauts ennemis dans l'archive.
- **ATTRACT** (46 : grapple 120) : absent des deux côtés ; 35 lancers ennemis. Moteur : l'entité glisse vers la case visée
  (`getAttractLastAvailableCell`).
- Le banc ne reproduit pas les tours qui suivent une attraction ou une poussée (limite connue de `bench.mjs`).

## Travail demandé

1. **Mesurer d'abord** : sauts et attractions ennemis dans l'archive et les coups qui les ont suivis (danger réel hors de la portée prévue).
2. **Pour moi** : un saut ajoute ses cases d'arrivée aux candidats du tour (coût en PT, portée, case libre), comme une marche ; une attraction
   déplace la cible (case d'arrivée exacte du moteur) et le tir qui suit se lit depuis là. Le score juge, sans seuil.
3. **Pour l'ennemi** : sa zone de tir s'élargit des cases qu'un saut prêt lui ouvre (comme un boost de PM) ; une attraction prête vers moi entre
   dans le danger de ma case (ma case d'arrivée et ce qu'il y frappe).
4. Coût : borné et mesuré par `bench:ops` ; une garde chiffrée si nécessaire.
5. Tests : jump proposé quand il ouvre un tir mortel ; un ennemi avec jump prêt : danger d'une case hors de sa marche mais à portée de saut ;
   grapple ennemi : danger de la case d'arrivée ; garde : sans ces items, inchangé.
6. Banc de rejeu ; coût.

## Commits attendus

- `feat(livre): sauts et attractions, les miens et ceux de l'ennemi`

Documents : `docs/strategies.md`, `docs/observation-et-faisceau.md`, une ligne dans `ChangeLog.md`.

## Critères de fin

- Chiffres de l'étape 1 ; tests ; banc et coût ; `npm run typecheck` et `npm test` passent.
