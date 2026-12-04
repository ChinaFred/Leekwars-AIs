---
id: "157"
titre: "Trop d'ennemis : le livre garde les ennemis les plus dangereux comme cibles au lieu de rendre la main, et un bulbe n'est suspect que si son item explique la perte"
couloir: ENN
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [147, 152, 153]
parallele_avec_precedente: oui
autres_couloirs: [FSC]
decision_eleveur: prise
etat: a-faire
---
# 157 · Trop d'ennemis : le livre garde les ennemis les plus dangereux comme cibles au lieu de rendre la main, et un bulbe n'est suspect que si son item explique la perte

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Oui : la 155 et la 156 travaillent en même temps dans le faisceau ; garder ici des changements petits dans `BookPlanner.ts`. |
| Dépend de | 147 (garde de temps), 152, 153 (version 2) |
| Couloir | ENN — mémoire de l'ennemi (livre : FSC) |
| Priorité | P1 (question 38 : « Oui vas-y » ; faille F2 de l'analyse de la version 2) |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite par l'orchestrateur le 4 décembre 2026 sur l'analyse de la version 2 (agent
`stratege`, faille F2), sans relecture complète du code par un tiers : relire chaque emplacement cité. Pas de déploiement sans l'accord de
l'éleveur : présenter le banc.

## Ce qui est établi

- **Exemple (mesuré par le stratège)** : 55352224 (défaite contre WaffleWrath, attendu 0,70). T23 : WaffleWrath touche Kassbi pour 248 au
  magnum. T24 : `[EnemyMemory] puny_bulb may have hit me (life lost without attribution, offensive item in reach)` cinq fois, puis
  `COUPURE [livre] : trop d'ennemis … SEARCH CUT [livre] cause=enemies bound (6 > 4)` et `[Reserve] candidate cap; partial heuristic, not optimum`.
  Kassbi (521/534 PV, 10 PT, à 2 cases de WaffleWrath) tire double_gun ×2 sur puny_bulb #3 puis recule (`danger unknown`) ; T25 et T26 aussi
  au plan B ; 482 PV mis sur des bulbes ; WaffleWrath finit à 288 PV, Kassbi meurt vers T30. T23, la carte : `WaffleWrath #1 leek 251.6,
  puny_bulb … 22.5` par bulbe. Second cas : 55352336 T24 (PsyKeDiLeek). Version 2 : 12 tours au plan B (10 par « trop d'ennemis »).
- **Code (vérifié par l'orchestrateur)** : `BookPlanner.planBeam` : `if (enemies.length > TACTICAL_LIMITS.enemies)` journalise la coupure et
  rend null (`TACTICAL_LIMITS.enemies` = 4, `TacticalTypes.ts`) ; le plan conjoint coupe de même (`TacticalPlanner.ts`, repli gelé : ne pas
  y toucher). `EnemyMemory.suspect` (`EnemyMemory.ts`) : avec plusieurs ennemis vivants, une perte non attribuée rend suspect tout ennemi
  qui a un item offensif à portée ; `isCompatible` (item compatible avec la perte, force, PT, durée) n'est appliqué que quand un seul
  ennemi est vivant (`attributeDamage`, `aliveEnemies <= 1`). La règle des cibles (`mayHaveHitMe`) écarte une invocation non suspecte.
- **Mesuré (stratège)** : de J9 à la version 1, 271 lignes de suspicion et 0 coupure « enemies bound » ; la coupure vient de l'adversaire.
- **Taille** : `EnemyMemory.ts` 44,2 Ko, `BookPlanner.ts` 48,4 Ko ; limite 50 000 octets testée : nouveau fichier si besoin.

## Travail demandé

1. **Mesurer d'abord** sur J9 à version 2 : pour chaque suspicion d'une invocation, l'item observé des autres ennemis ce tour-là explique-t-il
   la perte (`isCompatible`) ? L'invocation a-t-elle ensuite réellement touché ? Faux suspects et suspects justes, avant / après la règle
   de l'étape 2. Lire pourquoi le plafond vaut 4 dans le livre (coût, masques, garde) et ce que coûterait un 5e ou 6e ennemi présent comme
   source de danger seulement.
2. **Suspicion** : avec plusieurs ennemis vivants, si l'item observé d'un ennemi (son tour vient d'être lu) explique la perte, les autres ne
   deviennent pas suspects ; sinon, règle actuelle. Lecture générique des items.
3. **Plafond du livre** : au-delà de `TACTICAL_LIMITS.enemies`, ne plus rendre null : garder comme cibles du livre les ennemis de plus grand
   danger sur moi (part de la carte, `ThreatMap.breakdownAt` ou équivalent déjà calculé), jusqu'au plafond ; les autres restent dans l'état
   comme sources de danger, sans être visés. Garde de budget chiffrée (coût mesuré par `bench:ops`) ; journaliser les ennemis écartés
   (ligne bon marché, contexte PLANNING) ; la coupure `enemies bound` ne sort plus que si le livre ne peut vraiment pas jouer.
4. **Ne pas régresser** : 129, 140, 141 (cibles), 152, 154 ; banc sur la version 2 (`4dde5ee`) et `d4edf84` : tours changés, tours au plan B,
   part des dégâts de Kassbi sur des invocations ; coût par `bench:ops`.
5. Tests : état de 55352224 T24 : le livre rend un plan qui vise WaffleWrath #1 (échoue aujourd'hui) ; `EnemyMemory` : deux ennemis
   vivants, un magnum observé compatible avec la perte : le bulbe n'est pas suspect (échoue aujourd'hui) ; garde : perte sans item
   compatible observé, suspicion inchangée.

## Commits attendus

- `fix(memoire): un ennemi n'est suspect que si aucun item observé n'explique la perte`
- `feat(livre): au-delà de 4 ennemis, le livre vise les plus dangereux`

Documents : `docs/strategies.md` (cibles), `docs/observation-et-faisceau.md` (mémoire, journal), une ligne par commit dans `ChangeLog.md`
(condenser, ne jamais relever un budget).

## Hors périmètre

- Le repli gelé (plan conjoint, plan B) ; la valeur des bulbes ennemis.

## Critères de fin

- Chiffres de l'étape 1 avec étiquette ; tests ; banc et coût ; `npm run typecheck` et `npm test` passent ; présenter le banc.
- Indicateurs en combat : coupures `enemies bound` et tours au plan B (version 2 : 10) ; part des dégâts de Kassbi sur des invocations (18 %).
