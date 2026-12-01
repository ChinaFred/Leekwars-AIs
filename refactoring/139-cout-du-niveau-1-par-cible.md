---
id: "139"
titre: "Le coût du niveau 1 quand des invocations presque mortes deviennent des cibles : mesurer par cible, puis réduire sans changer le choix"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [135, 137]
parallele_avec_precedente: oui
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 139 · Le coût du niveau 1 quand des invocations presque mortes deviennent des cibles : mesurer par cible, puis réduire sans changer le choix

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente (138) | Oui pour le développement : la 138 touche le score (`BookObjective`, `BeamRank`), celle-ci la génération des candidats. |
| Dépend de | 135, 137 |
| Couloir | FSC — livre et faisceau |
| Priorité | P1 (J8, question 23) |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite par l'orchestrateur le 1er décembre 2026 sur le brief du `stratege`
(analyse de J7, faille F3), à la demande de l'éleveur (question 23), sans relecture contre le code par un tiers : relire chaque emplacement cité.
C'est une fiche de coût : elle ne doit pas changer une décision, sauf par une profondeur gagnée.

## Ce qui est établi

- **Mesuré par le stratège (J7, `b473dad`), nul 55176457** : le nœud du niveau 1 coûte 0,20 à 0,27 M d'opérations aux T4 et T10, puis 1,03 à
  1,32 M de T17 à T64 ; il dépasse 0,7 M sur 53 tours, dont 0,69 à 0,99 M dans `cand`. Le livre reste en profondeur 1 sur 48 des 64 tours ;
  18 lignes `skipped level 2: remaining ops < node cost` (compte relu par l'orchestrateur).
- **Mesuré** : le saut du T17 coïncide avec la sortie de deux bulbes d'Evoleektion de la ligne `[Book] summons not targeted (never hit me)`
  (`bookTargets`, `BookPlanner.ts`) : ils deviennent des cibles et restent à 9 et 3 PV de T19 à T64. **Supposé** : ce sont eux qui triplent le coût.
- **Mesuré** : même schéma, moins marqué, dans 55167564 (J6.1), 10 tours au-dessus de 0,7 M ; 9e décile du coût du nœud du niveau 1 : 1,13 M
  en J7 contre 0,49 M en J6.1 (adversaires différents).
- **Déduit** : le plafond de la fiche 135 n'est pas la cause : au T26, il restait 1,10 M pour un nœud de 1,42 M ; l'ancien plafond (environ
  0,967) n'aurait pas suffi non plus.
- Conséquence possible (fiche 138) : en profondeur 1, le faisceau ne voit pas qu'en finissant plus près, Kassbi tirerait au double_gun au tour
  suivant.

## Travail demandé

1. **Mesurer d'abord** le coût du niveau 1 par cible : sur 55176457 (T10, T17, T24, T26) et 55167564, par `bench:ops -- --turn` et une
   instrumentation hors dépôt, les opérations et le nombre de candidats de `cand` (`expandTurn`, `BeamExpand.ts`) par cible visée, par famille
   de combinaisons et par case de tir. Confirmer ou infirmer l'hypothèse des bulbes presque morts ; si la cause est ailleurs, la nommer.
2. **Réduire sans changer le choix** : une réduction exacte de préférence, par dominance (deux candidats de même case de tir dont l'un fait
   au moins autant à chaque cible, plafonné à ses PV, pour moins ou autant de PT et de recharges : le second est dominé), ou toute autre
   réduction dont on montre qu'elle ne retire jamais un candidat qui aurait été gardé. Banc de rejeu : 0 tour changé à profondeur égale ; les
   seuls changements admis viennent d'une profondeur gagnée, et sont listés.
3. **Si une borne reste nécessaire** (garde de budget, pas décision de jeu) : la chiffrer d'après la mesure (par exemple, coût du niveau 1 au
   plus un tiers du budget du livre, environ 0,92 M à 3 M) et dire ce qu'elle coupe. Pas de borne sans mesure.
4. Tests : un état de 55176457 au T24 (ou un monde qui le reproduit) atteint la profondeur 2 ou plus ; garde : un tour à profondeur inchangée
   garde sa décision et ses unités de travail.
5. Banc de rejeu sur `b473dad`, `64ad7bd` ; coût par `bench:ops` (médiane, 9e décile, maximum ; part des tours en profondeur 1).

## Commits attendus

- `perf(livre): le niveau 1 ne génère plus les candidats dominés` (sujet à adapter à la cause mesurée)

Documents : `docs/observation-et-faisceau.md` (génération des candidats, journal), `docs/strategies.md` si une borne est posée, une ligne dans
`ChangeLog.md`.

## Hors périmètre

- Le score (fiche 138) ; la marche (fiche 314) ; la largeur du faisceau par poireau (fiche 117) ; le choix des cibles (`bookTargets`) au-delà
  de ce que la mesure impose (le dire en question).

## Critères de fin

- Chiffres de l'étape 1 avec étiquette ; réduction et preuve qu'elle ne change pas le choix ; tests ; banc et coût ; `npm run typecheck` et
  `npm test` passent.
- Indicateurs à suivre en combat : 9e décile du coût du nœud du niveau 1 (J7 : 1,13 M), part des tours en profondeur 1 sur les combats longs
  (55176457 : 48 sur 64).
