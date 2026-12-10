---
id: "203"
titre: "Budget d'un poireau à 1 M d'opérations : tours perdus de Poireautecteur, plafond de la carte entre deux ennemis"
couloir: FSC
priorite: P2
moteur: opus
reflexion: xhigh
taille: M
depend_de: [199]
parallele_avec_precedente: oui
autres_couloirs: [EQP]
decision_eleveur: prise
etat: a-faire
---
# 203 · Budget d'un poireau à 1 M d'opérations : tours perdus de Poireautecteur, plafond de la carte entre deux ennemis

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Oui : couloir à part de la 201. |
| Dépend de | 199 (coût de la carte et du saut) |
| Couloir | FSC — budget de la recherche |
| Priorité | P2 (10 décembre : questions de la 199 ; ouverte par l'orchestrateur) |
| Taille | M |
| Agents | `stratege` (lecture des combats v43), `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` et la fiche 199 (section « Mesure »). Pas de déploiement par l'agent. Une règle de budget
n'est changée que si une mesure la justifie : aucune valeur choisie à la main.

## Ce qui est établi (fiche 199, mesuré)

- Poireautecteur (1 M d'ops par tour) en équipe : après la 199, niveau 1 coupé 20 % des tours (v40 à v42), plans « none » rares mais à
  0 PT (55586461 T3 : carte 550 k, recherche à 674 k, niveau 1 coupé à 905 k, repli coupé à 959 k).
- Le plafond de la carte (0,60 du budget) n'est vérifié qu'entre deux cases ; une case peut coûter 540 k (55580286 T2 : ennemi qui pose une
  vulnérabilité, `vulnerablePlan` sans majorant, 36 appels).
- Reste fixe du niveau 1 d'environ 210 k : au bord, rien ne reste pour les candidats.

## Travail demandé

1. **Lire** (stratège) les combats v43 de Poireautecteur (`LWGarden/Data/hq-fights`, copiés le 10 décembre ; la v43 date du 8 décembre
   21:27 UTC) : tours perdus faute d'ops, PT perdus, ce qu'un tour complet aurait joué.
2. **Mesurer** les règles candidates sur le banc et le rejeu : plafond vérifié entre deux ennemis d'une case ; majorant de `vulnerablePlan` ;
   partage carte / recherche tiré d'une mesure (valeur du tour contre ops, moindres carrés, validation croisée par version), pas d'une valeur
   choisie. Garder la règle actuelle si rien ne la bat.
3. **Coder** ce qui est confirmé ; tests (55580286 T2 sous 1 M, un tour perdu rejoué).
4. **Banc** contre la branche d'intégration : par poireau, seul et en équipe : ops, plans none, niveau 1 coupé, profondeur, COUPURE, tours
   changés.
5. **Docs** : `docs/observation-et-faisceau.md` (budget), `docs/strategies.md` si une règle de budget change, ChangeLog.

## Commits attendus

- `perf(…)` ou `fix(…)` avec `Version:`, `Stratégie:` et `Tests:`, ou la mesure seule.

## Hors périmètre

- Les valeurs du score ; les poids de profil ; la part de la perte (session parallèle) ; le repli gelé.

## Critères de fin

- Plans none de Poireautecteur en baisse sans hausse nette d'ops ou de COUPURE pour les autres ; `npm run typecheck` et `npm test` passent ;
  documents au budget.
