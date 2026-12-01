---
id: "135"
titre: "La garde de budget du livre contrôle chaque étape et réserve la fin du tour"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [134]
parallele_avec_precedente: non
autres_couloirs: [EQP]
decision_eleveur: prise
etat: a-faire
---
# 135 · La garde de budget du livre contrôle chaque étape et réserve la fin du tour

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente (134) | Non : même couloir, une fiche à la fois. |
| Dépend de | 134 |
| Couloir | FSC — livre et faisceau |
| Priorité | P1 (J7) |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite par l'orchestrateur le 1er décembre 2026 sur le brief du `stratege`
(analyse de J6.1, priorité 1), à la demande de l'éleveur (question 21 : « Vas-y »). Garde de budget, pas décision de jeu : toute borne est
chiffrée et dite.

## Ce qui est établi (mesuré ou modélisé par le stratège)

- **55167566 T17** : `SEARCH CUT [livre] cause=operations reserve (global cap) ops=2973432/3000000`, puis `[1002, 0]`, type 8 code 101 et
  type 6 code 113 : dépassement de la **limite d'opérations du tour** (le moteur lève `TOO_MUCH_OPERATIONS` pour ce tour seulement). T18 : coupure
  à 2 905 458, plan trouvé, exécution arrêtée (`execution: global operations reserve; stop`, PT 0/10), fin à 99,0 %. Deux tours perdus.
- **Défaut ancien** : rejoué au plafond réel (0,88 × 3 M modélisé), J5.2 dépasse aussi (100,5 %). Causes :
  1. `BookBudget.tick` ne contrôle le plafond que toutes les 64 unités : écart entre deux contrôles médian 63 122, 9e décile 104 870, maximum
     327 280 (773 tours de Kassbi de J6 et J6.1) ;
  2. quatre travaux ne comptent aucune unité : `selectTop` (`BeamRank.ts`), `bulbsRound` / `playSimBulb` (`BeamSummon.ts`, `BookSummon.ts`),
     `bestSummon` et `bestRetreat` (`BeamRefine.ts`, → `stepOf`, `summonOf`, `withFreed` de `BeamFacts.ts`) : jusqu'à 190 640 sans contrôle même en contrôlant
     chaque unité ;
  3. la fin de tour après une coupure n'est pas réservée : dans le `catch` de `runBeam`, `penalizeFleeNoShot` et `selectTop` trient tout le
     puits du niveau 1 (95 326 au T17), puis le journal du livre (11 000 à 17 000), puis la garde d'exécution exige 1 % du maximum + deux
     segments. `BOOK_END_MARGIN` = 100 000 n'a aucun effet à 3 M : min(0,95 ; 1 − 100 000 / 3 M) = 0,95.

## Travail demandé

1. **Contrôle à chaque unité** dans `BookBudget.tick` (limite calculée une fois à la construction : min(maximum × plafond global ; début +
   maximum × part du livre) ; une seule comparaison par appel). Coût à mesurer (estimé à 5 opérations par appel, 800 à 3 500 appels par tour).
2. **Unités dans les quatre travaux** cités (au moins une unité par candidat, par bulbe simulé, par case de retraite ; `selectTop` : sélection
   partielle ou `tick(n)` avant le tri). Critère : plus grand écart modélisé entre deux contrôles ≤ 50 000 sur les 773 tours.
3. **Marge de fin** : `BOOK_END_MARGIN` = max(100 000 ; maximum / 12) (à 1 M : 0,90 inchangé ; à 2 M et 3 M : plafond 0,917). Le dire et le
   chiffrer (fin après coupure, garde d'exécution, exécution, fin de tour, dépassement résiduel).
4. Tests : `BookBudget` avec un faux `System` (une montée de 200 000 entre deux ticks d'une unité lève `BookCut` au tick suivant ; échoue
   aujourd'hui) ; `bookSearchCap()` rend 0,9167 à 3 M et 0,90 à 1 M ; banc : 55167566 T17 et T18 au plafond 0,88 : fin sous 100 %, aucune
   exécution arrêtée (outil : /tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/stratege-j61/tools/simguard.mjs).
5. Banc de rejeu (tours changés seulement dans les tours qui touchent le plafond) ; coût.

## Commits attendus

- `fix(budget): le livre contrôle son plafond à chaque étape et réserve la fin`

Documents : `docs/strategies.md` (budgets), `docs/observation-et-faisceau.md` si utile, une ligne dans `ChangeLog.md`.

## Critères de fin

- Tests de l'étape 4 ; chiffres ; `npm run typecheck` et `npm test`. Indicateurs : 0 `too_much_ops`, coupure « global cap » au plus 50 000
  au-dessus du plafond, 0 ligne `execution: global operations reserve; stop`.
