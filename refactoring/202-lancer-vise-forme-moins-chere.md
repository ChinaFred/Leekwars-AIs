---
id: "202"
titre: "Lancer visé d'un boost × cibles : la forme moins chère (option du raffinement)"
couloir: EQP
priorite: P2
moteur: opus
reflexion: xhigh
taille: M
depend_de: [200, 201]
parallele_avec_precedente: non
autres_couloirs: [FSC]
decision_eleveur: prise
etat: a-faire
---
# 202 · Lancer visé d'un boost × cibles : la forme moins chère (option du raffinement)

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Non : suit la 201 dans le couloir EQP (mêmes fichiers : catalogue et variantes). |
| Dépend de | 200 (prototype et mesure), 201 |
| Couloir | EQP — équipement et puces |
| Priorité | P2 (10 décembre : le prototype de la 200 coûte +9 % d'ops à GrosPoivreau, signal rouge ; ouverte par l'orchestrateur) |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` et la fiche 200 (section « Mesure »). Prototype : `refactoring/sondes/vise-200/prototype/`
(`wip-200.patch`, `BeamAimedBoost.ts.proto`, `book-aimed-boost.test.mjs`). Pas de déploiement par l'agent.

## Ce qui est établi (fiche 200, mesuré)

- Prototype générique et exact (cibles comptées comme `Attack.applyOnCell`) : sur les 5 combats v42 de GrosPoivreau avec Convoitise, ops par
  tour +9,0 %, lignes de coupure 14 → 24, candidats des niveaux 1 à 3 +11 à +23 %. Convoitise lancée 6 fois.
- Le prototype touchait `BookPlanner.ts` (session parallèle) pour `env.cellAt`, le gain du PM visé au tour 0, `catalogFor(me, enemies)` et
  `boostCell`.
- Forme proposée : le lancer visé devient une option du raffinement des groupes gardés quand son gain ne dépasse pas son coût, une variante
  seulement au-delà ; coût en groupes gardés × cases au lieu de cases × ennemis × variantes (non mesuré).

## Travail demandé

1. **Coder la forme moins chère** à partir du prototype, sans seuil (la frontière option / variante est une comparaison exacte gain contre
   coût, pas une valeur choisie). Générique, exact ; limites du prototype notées dans la fiche 200 à lever si leur coût est nul.
2. **Tests** : ceux du prototype, plus un test de coût qui échoue avec la forme du prototype.
3. **Banc** contre la branche d'intégration : 5 combats v42 de GrosPoivreau avec Convoitise, combats v43 où il la porte, banc v33 à v39
   (aucun tour changé attendu) ; ops, COUPURE, lancers.
4. Si la forme reste en hausse nette d'ops ou de COUPURE : mesure seule (section « Mesure », `etat: fait`, commit `docs(refactoring)`).
5. **Docs** : `docs/strategies.md` (boosts), `docs/observation-et-faisceau.md` (candidats), ChangeLog.

## Commits attendus

- `feat(livre): …` avec `Version:`, `Stratégie:` et `Tests:`, ou la mesure seule.

## Hors périmètre

- L'équipement de GrosPoivreau (éleveur) ; la valeur du score ; le repli gelé.

## Critères de fin

- Ops et COUPURE sans hausse nette pour GrosPoivreau ; aucun tour changé sur le banc v33 à v39 ; `npm run typecheck` et `npm test` passent ;
  documents au budget.
