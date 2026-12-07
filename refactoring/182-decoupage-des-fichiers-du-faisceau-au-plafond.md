---
id: "182"
titre: "Découper les fichiers du faisceau arrivés au plafond de 50 000 octets avant la prime de mise à mort"
couloir: FSC
priorite: P1
moteur: opus
reflexion: high
taille: S
depend_de: [134, 216, 181]
parallele_avec_precedente: non
autres_couloirs: [ENN]
decision_eleveur: prise
etat: a-faire
---
# 182 · Découper les fichiers du faisceau arrivés au plafond de 50 000 octets avant la prime de mise à mort

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente | Non : lancée après le déploiement de la version 36 (180 et 181), avant la 177. |
| Dépend de | 134 et 216 (découpage en modules de 50 Ko au plus), 181 |
| Couloir | FSC — faisceau, score et coût de la recherche (touche `EnemyMemory.ts` : ENN) |
| Priorité | P1 (question 4 de l'agent de la 181, 7 décembre ; décision de l'éleveur : petite fiche de découpage avant la 177) |
| Taille | S |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`, les fiches 134 et 216. Aucun changement de comportement. Pas de déploiement sans
l'accord de l'éleveur.

## Ce qui est établi

- `tests/source-size.test.mjs` (fiches 134 et 216) refuse tout fichier actif de `src/` au-delà de 50 000 octets (repli gelé excepté). Raison
  (fiche 134) : sur le site, un gros fichier se transpile lentement et peut échouer en silence (« does not provide an export named »), et l'IA
  reste inerte tout le combat.
- Tailles mesurées sur la version 36 (`cd3be2c`) : `BeamExpand.ts` 49 999 octets, `BeamTypes.ts` 49 996, `BookPlanner.ts` 49 939,
  `EnemyMemory.ts` 49 211. La 177 (prime de mise à mort) touche le score du faisceau : elle dépasserait le plafond.

## Travail demandé

1. Découper ces quatre fichiers par responsabilité, chaque morceau **sous 40 000 octets** pour laisser de la marge. Noms exportés inchangés,
   importeurs à jour. Dire pour chaque nouveau fichier sa responsabilité en une ligne.
2. Aucun cycle d'imports à l'exécution (graphe) ; aucun changement de comportement : banc `--from` la version 36 à 0 tour changé (combats v33
   et v32, validés et équipe, tours de bulbe compris) ; empreintes inchangées, aussi sous Node 24.
3. Coût : opérations par `bench:ops` avant et après (un import de plus ne doit rien coûter de mesurable) ; temps de transpilation par fichier
   avant et après, comme la fiche 216.
4. `// @version:5.8` puis `// file version: 1` pour chaque nouveau fichier ; `file version` incrémentée dans chaque fichier modifié.
5. Documents : chemins dans `docs/strategies.md`, `docs/observation-et-faisceau.md` et `README.md` si un fichier cité change ; une ligne au
   ChangeLog (condenser, ne jamais relever un budget).

## Commits attendus

- `refactor(livre): …` avec `Version:` (« aucun changement de comportement »), `Stratégie:` (« aucun changement de comportement », tailles
  avant/après, banc à 0 tour changé) et `Tests:`.

## Hors périmètre

- Tout changement de logique, de score ou de seuil ; le repli gelé (`TacticalPlanner.ts`) ; les autres fichiers sous le plafond.

## Critères de fin

- Aucun fichier actif au-dessus de 40 000 octets parmi ceux découpés ; aucun cycle ; 0 tour changé au banc ; empreintes inchangées ;
  `npm run typecheck` et `npm test` passent.
