---
id: "189"
titre: "Garde par parent du faisceau : développer autant de parents que le budget le permet, sans relever le budget"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: S
depend_de: [187]
parallele_avec_precedente: oui
autres_couloirs: []
decision_eleveur: prise
etat: en-cours
---
# 189 · Garde par parent du faisceau : développer autant de parents que le budget le permet, sans relever le budget

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Oui : tourne en même temps que la 188 (fichiers distincts : `BookBeam.ts` ici, score et mise à mort là-bas). |
| Dépend de | 187 (coût de la version 40, intégrée) |
| Couloir | FSC — faisceau, score et coût de la recherche |
| Priorité | P1 (8 décembre : COUPURE encore à +2,6 % de la version 39 après la 187 ; décision de l'orchestrateur, sans question : la garde est un mécanisme de budget, pas une décision tactique) |
| Taille | S |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`, la fiche 187 et le skill `profil-ops`. On ne relève jamais le budget d'opérations. Pas de
déploiement sans l'accord de l'éleveur.

## Ce qui est établi

- Après la 187 (banc v33 à v39, 422 poireaux, ops modélisées ; outils `refactoring/sondes/cout-186/`, `equipe-185/`), contre la version 39,
  mesuré : ops moyennes +0,74 %, médiane des pics +0,26 %, pic 18,40 M (v39 18,38 M), mais **COUPURE +2,6 %** (5 330 -> 5 470). Les lignes en
  plus sont surtout « niveau développé en partie faute d'opérations » (`beam nodes bound`) aux niveaux 2 et 3.
- La garde par parent (`BookBeam.ts`, boucle des parents d'un niveau k ≥ 1) arrête le niveau dès que le reste ne couvre plus **le parent le plus
  cher déjà développé** (`remainingOps() < dearest`). Les parents coûtent plus cher depuis la lecture de P et du monde tué (119, 185, 186) :
  la garde s'arrête plus tôt, avec des ops encore disponibles. Les coupes exactes de la 187 (-2,8 % d'ops) l'ont à peine déplacée.
- **55528903 T3** (Kassbi) : le niveau 2 n'est développé que sur 2 parents (1,05 M d'ops par parent) contre 3 en v39 (0,78 M) ; le niveau 3 est
  ensuite sauté ; sword+sword au lieu de laser+flash : une mise à mort sûre perdue.
- La sécurité dure est ailleurs : `BookCut` (coupure du budget) arrête toute expansion en cours et garde le niveau partiel sur ses parents
  complets. Aucun tour ne doit être perdu par le jeu (action 1002, `COUPURE [jeu]`, plus de 5 s).

## Travail demandé

1. **Mesurer** sur le banc le coût réel de chaque parent d'un niveau contre ce que la garde suppose (le plus cher déjà vu), et ce que la garde
   laisse d'ops inutilisées quand elle arrête un niveau.
2. **Changer la garde**, par mesure et sans seuil choisi à la main : une estimation majorante du coût du **parent suivant** (lue sur ce qui
   le rend cher : nombre de cases, de variantes ou d'étapes candidates, coût par unité mesuré sur les parents déjà développés), ou l'ordre de
   développement, de sorte que le niveau développe tous les parents que le budget couvre. Le budget, les plafonds et `BookCut` ne changent
   pas.
3. **Tests** : un test de la garde qui échoue sans le changement (un niveau qui développe un parent de plus quand le reste le couvre) ; empreintes
   inchangées hors des tours coupés par le budget.
4. **Banc** (même banc, contre la version 39 et contre l'état de départ) : COUPURE par type, ops, médiane et maximum des pics, part des tours
   proches du plafond, mises à mort (55528903 T3), lancers des bulbes.
5. **Docs** : `docs/observation-et-faisceau.md` (garde du faisceau), ChangeLog (condenser, ne jamais relever un budget).

## Commits attendus

- `perf(livre): …` avec `Version:`, `Stratégie:` et `Tests:`.

## Hors périmètre

- Le budget et ses plafonds ; le score et la mise à mort (fiche 188, en parallèle : ne touche pas `BeamKill.ts`, `BeamStep.ts`, `BeamTeam.ts`,
  `BookObjective.ts`) ; la courbe de mort et `lossFraction` (autre session) ; les poids de profil ; le repli gelé.

## Critères de fin

- Contre la version 39 : COUPURE et ops à 1 % près ou moins ; pic maximal sans hausse ; aucune mise à mort perdue par le budget.
- `npm run typecheck` et `npm test` passent ; documents au budget.
