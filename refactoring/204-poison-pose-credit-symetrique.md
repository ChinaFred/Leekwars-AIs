---
id: "204"
titre: "Poison posé : crédit symétrique entre l'antidote, la victoire et la mort de l'empoisonneur"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [196, 201]
parallele_avec_precedente: non
autres_couloirs: [EQP]
decision_eleveur: prise
etat: a-faire
---
# 204 · Poison posé : crédit symétrique entre l'antidote, la victoire et la mort de l'empoisonneur

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Non. |
| Dépend de | 196 (poison posé, perte sûre), 201 (antidote candidat) |
| Couloir | FSC — score |
| Priorité | P1 (10 décembre : signal rouge de la 201 sur l'échantillon v43, −2,21 mises à mort ; ouverte par l'orchestrateur) |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`, les fiches 196 et 201 (sections « Mesure »). Pas de déploiement par l'agent. Correction
d'un biais du modèle : aucune valeur nouvelle, aucun seuil.

## Ce qui est établi (fiche 201, mesuré)

- Depuis la 201, l'étape qui lance l'antidote gagne `sureLoss(min(PV de fin de tour, poison posé restant des lanceurs vivants))`
  (`poisonLeftOf`). Une étape qui gagne le combat ou tue l'empoisonneur évite aussi ce poison (le moteur retire les effets d'un mort), sans
  crédit : depuis la 196 le poison posé entre dans la limite létale mais jamais dans le score.
- Banc v33 à v42 : mises à mort au tour joué +0,7 et +1,0, tours létaux en baisse. Échantillon v43 riche en poison (49 combats) : −2,21
  (55627339 T4 : victoire 0,48 → 0 ; 55627347 T12 ; 55624656 T9) — **signal rouge**.
- Le crédit couvre tous les ticks restants ; les tours simulés suivants voient peut-être déjà ces ticks (`SimState.poison`) : double compte
  possible, à vérifier.

## Travail demandé

1. **Lire** comment le poison posé entre dans le score de chaque étape et des tours simulés (étape gagnée, empoisonneur tué, antidote, rien),
   et dire où est l'asymétrie et s'il y a double compte.
2. **Corriger** pour que les trois façons d'éviter le poison soient comptées pareil : soit le poison posé est une perte sûre de toute étape
   non gagnée (`expandTurn` compris) et rien n'est crédité à part, soit la victoire et la mort de l'empoisonneur reçoivent le même crédit que
   l'antidote. Choisir la forme exacte et la moins chère, sans double compte avec les tours simulés.
3. **Antidote sur un allié** (cibles 30 du moteur) et **antidote comme soin** sans poison posé : les ajouter si le crédit d'équipe et le soin
   existants les notent exactement sans hausse nette d'ops ; sinon les noter dans la fiche.
4. **Tests** qui échouent sans le changement : 55627339 T4 (la victoire passe devant l'antidote) ; un test unitaire de la symétrie.
5. **Banc** contre la branche d'intégration : banc v33 à v39, rejeu v40 à v42, échantillon v43 riche en poison de la 201 : mises à mort au
   tour joué, antidotes, tours létaux, ops et COUPURE.
6. **Docs** : `docs/strategies.md`, `docs/observation-et-faisceau.md` si le journal change, ChangeLog.

## Commits attendus

- `fix(score): …` avec `Version:`, `Stratégie:` et `Tests:`.

## Hors périmètre

- La courbe de mort, `LETHAL_PENALTY`, la perte attendue et sa part (session parallèle) ; les poids de profil ; le repli gelé.

## Critères de fin

- Aucune mise à mort au tour joué perdue contre la branche d'intégration sur les trois échantillons ; ops et COUPURE sans hausse nette ;
  `npm run typecheck` et `npm test` passent ; documents au budget.
