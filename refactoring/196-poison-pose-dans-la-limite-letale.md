---
id: "196"
titre: "Le poison déjà posé compte dans la limite létale du tour joué"
couloir: FSC
priorite: P1
moteur: opus
reflexion: high
taille: S
depend_de: [150, 181]
parallele_avec_precedente: oui
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 196 · Le poison déjà posé compte dans la limite létale du tour joué

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente | Oui : couloir à part de la 198 ; la 197 suit dans ce couloir. |
| Dépend de | 150 (chance de mort), 181 (deux mondes) |
| Couloir | FSC — faisceau, score et coût de la recherche |
| Priorité | P1 (8 décembre : 4 morts par poison sans marque létale, stratège de la session parallèle ; ouverte par l'orchestrateur) |
| Taille | S |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Pas de déploiement par l'agent. Correction d'un défaut : aucune valeur nouvelle.

## Ce qui est établi (journaux réels v40 à v42, stratège, non rejoué)

- Limite létale du tour joué : `fateIn` (`BeamFacts.ts`) calcule `limit = (life + restored − self) × accept` ; `BeamStep.stepOf` l'appelle.
  Le poison déjà posé sur moi, qui tombera avant mon prochain tour, n'y figurerait pas [à vérifier : il peut être dans `bound` ou ailleurs].
- 4 morts par poison sur 8 sans marque létale au dernier tour : **55583849 T2** (816 PV, 334 de poison à tomber, danger 502 ; mort au T3 à
  0 PV), 55579815 T8, 55579809 T50, 55583901 T47. Combats dans `LWGarden/Data/hq-fights` (copie locale, non suivie).

## Travail demandé

1. **Lire** où le poison posé sur moi entre dans l'état suivant (`BeamNext`), dans `bound`, dans `fateIn` et dans la chance de mort ; dire
   pourquoi 55583849 T2 n'est pas marqué létal.
2. **Corriger** : le poison qui tombe avant mon prochain tour (durée et dégâts du moteur, antidote et soins compris) compte dans la limite
   létale et dans la chance de mort, dans les deux mondes, sans double compte avec `bound`. Aucun seuil.
3. **Tests** qui échouent sans le changement : rejeu de 55583849 T2 (fixture comme `tests/fixtures/fights/55428082/`) marqué létal ; test
   unitaire de `fateIn` avec poison posé.
4. **Banc** contre la version 42 (banc de référence v33 à v39, et les combats v40 à v42 copiés) : tours marqués létaux, chance de mort, tours
   changés, mises à mort au tour joué, tirs des bulbes, ops et COUPURE.
5. **Docs** : `docs/strategies.md` (limite létale), `docs/observation-et-faisceau.md` si le journal change, ChangeLog (condenser).

## Commits attendus

- `fix(score): …` avec `Version:`, `Stratégie:` et `Tests:`.

## Hors périmètre

- La courbe de mort d'un poireau, `deathChance`, `deathCost`, `lossFraction`, la part de la perte (session parallèle) ; la lecture prudente ;
  le repli gelé.

## Critères de fin

- 55583849 T2 marqué létal ; aucune mise à mort au tour joué perdue contre la v42 ; ops et COUPURE sans hausse nette ; `npm run typecheck` et
  `npm test` passent ; empreintes sous Node 24 si elles changent ; documents au budget.
