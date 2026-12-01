---
id: "313"
titre: "Un dépassement d'opérations n'arrête plus l'IA jusqu'à la fin du combat"
couloir: EQP
priorite: P1
moteur: opus
reflexion: max
taille: M
depend_de: [304, 309, 132]
parallele_avec_precedente: non
autres_couloirs: [FSC]
decision_eleveur: prise
etat: a-faire
---
# 313 · Un dépassement d'opérations n'arrête plus l'IA jusqu'à la fin du combat

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **maximal (`max`)** |
| Parallèle avec la fiche précédente (312) | Non : même couloir, une fiche à la fois. |
| Dépend de | 304, 309, 132 |
| Couloir | EQP — équipe, bulbes et déroulé du tour |
| Priorité | P1 |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite par l'orchestrateur le 1er décembre 2026 sur le brief du `stratege`
(analyse de J6, faille 1), à la demande de l'éleveur (question 18 : « Oui vas-y »). C'est une protection du budget, pas une décision
de jeu : la règle d'or ne s'y applique pas, mais toute borne posée doit être chiffrée et dite.

## Ce qui est établi (mesuré par le stratège)

- **Trois pannes** : 55163980 T51 (J6, Kassbi, action 2282 : type 8 code 101 puis type 6 code 113 `too_much_ops`), 55164010 T56 (J6, bulbe
  #17, deuxième des 3 bulbes de la manche, juste après le bulbe #19 que Kassbi venait d'invoquer, pendant l'exécution de son plan après un
  déplacement de 3 cases), 55129193 T49 (J4, bulbe #9, 4e sur 8). Après la panne, **Kassbi et tous ses bulbes ne jouent plus aucune action
  jusqu'à la fin du combat** (3 cas sur 3) ; Poireautecteur, module à part, continue. Cela contredit la lecture de la fiche 303 (seul le tour
  du bulbe perdu). 55164010 : 8 manches mortes, le dernier ennemi remonte de 171 à 334 PV : victoire probable perdue.
- **Le compteur lu par l'IA ne l'annonce pas** : 55163980, dernière ligne de Kassbi `Operations: 1697831/3000000 (56.6%)`, puis la panne,
  après la fin de notre code (ce tour-là, Kassbi a invoqué le bulbe #21) ; fins de tour de bulbe au plus 68 % en J6. L'agent de la fiche 309
  avait relu dans le moteur que la limite des instructions JavaScript vaut (budget − opérations hôte) / 0,6, et n'avait pas reproduit le cas de
  55129193 (rejeu à 34,9 %).
- **Exposition** : 3 pannes sur 6 combats où Kassbi joue après le tour 48 depuis J4 (0 sur 9 avant) ; J6 l'augmente (bulbes vivant 7,8 tours
  contre 3,5 ; manches à 3 bulbes ou plus 16 % contre 1 %).
- **Journal** : le quota (environ 490 000 à 500 000 caractères par éleveur et par combat) efface la fin des combats longs (55164010 dès T43,
  55164018 dès T45, 55129193 dès T30).

## Travail demandé

1. **Trouver la cause, dans le moteur officiel** (leek-wars-generator, relu par GET sur GitHub ; sinon le dire) : comment le moteur compte les
   opérations d'une entité invoquée qui joue dans le module de son invocateur ; ce qui s'exécute après le retour du tour (fonctions de fin, code
   de module, ramasse-miettes, journal) ; ce que coûte une invocation (création de l'entité, premier tour) ; pourquoi l'IA de l'invocateur et de
   tous ses bulbes reste ensuite inactive. Rendre la réponse avec la source.
2. **Reproduire** au moins un des trois cas (rejeu instrumenté hors dépôt, compteur du banc), ou dire pourquoi c'est impossible.
3. **Corriger la cause** si elle est trouvée, exactement. Sinon, **garde provisoire chiffrée** : pour le 2e bulbe de la manche et les suivants,
   une recherche bornée par une part du budget restant tirée des mesures (fins de bulbe J6 : médiane, maximum 68 %), et dite comme telle.
4. **Journal sous budget par combat** : garder jusqu'à la dernière manche les lignes que lit l'analyse (`Operations:`, `[Bulb] … ops`,
   `[Book] chosen`, `[Team] objective`, erreurs), en réduisant le reste quand le journal approche du quota (lire sa taille si l'API le permet,
   sinon un compte de caractères écrits).
5. Tests : une panne ne se teste pas en vrai ; tester la garde (2e bulbe sous budget réduit), le journal (lignes gardées au-delà du budget),
   et ce que la relecture du moteur permet de modéliser.
6. Banc de rejeu (0 tour de Kassbi changé hors des garde-fous) ; coût.

## Commits attendus

- `fix(bulbes): <cause trouvée ou garde provisoire>`
- `fix(journal): le journal tient tout le combat`

Documents : `docs/strategies.md` (budgets), `docs/observation-et-faisceau.md` (journal), une ligne par commit dans `ChangeLog.md`.

## Critères de fin

- La cause (ou l'absence de cause) avec sa source ; tests ; `npm run typecheck` et `npm test` passent. Indicateurs : 0 `too_much_ops`,
  journal présent jusqu'à la fin des combats de 50 tours et plus, 0 manche où Kassbi est vivant mais inactif.
