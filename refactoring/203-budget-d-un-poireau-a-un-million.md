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
etat: fait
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

## Mesure (10 décembre)

**Codé : le plafond de la carte est relu avant chaque ennemi d'une case (`5c6003c`). Part de la carte (0,60) gardée.** Rejeu modélisé contre
`72a54b9` (même build instrumenté) ; décision d'un tour complet = même état rejoué à 40 M d'opérations.

- **Combats v43 (journal réel).** Poireautecteur a 1 cœur (1 M) jusqu'au 9 décembre 12 h 56 UTC, **5 cœurs (5 M) depuis 12 h 59** (`cores` de
  `fight.json`, lignes `Operations:`) : aucun de nos poireaux n'est plus à 1 M (Kassbi 7 M, les autres 20 M). v43 à 1 M, en équipe (299 tours) :
  niveau 1 coupé 82, 9 « plan none » (8 à 0 PT, 1 joué par le plan B), 21 tours au-dessus de 95 % ; seul (457 tours) : niveau 1 coupé 8, aucun.
  Les 9 sont dans 55588012 T7 à T10, 55588018 T2 et T4, 55588064 T6 à T8 : carte coupée à 0,60-0,64 M (3 à 5 ennemis armés, 4 à 33 cases lues),
  recherche ouverte vers 0,70 M, reste fixe du niveau 1 de 150 à 210 k, niveau 1 coupé à 0,90 M sans candidat, repli et plan B coupés. Tour complet
  (40 M) : connaissance + guérison (159 à 225 PV) dans 5, bouclier dans 4. v43 à 5 M (2 463 tours) : niveau 1 coupé 0, plan none 0.
- **Part carte / recherche** (137 combats de Poireautecteur à 1 cœur, v33 à v43 ; en équipe 1 486 tours) : accord avec le tour complet 58,9 %
  (part 0,30), 64,0 (0,40), 66,1 (0,50), 66,3 (0,55), **66,4 (0,60)**, 66,1 (0,65), 65,3 (0,70) ; plans none 1, 1, 1, 2, 7, 29, 71 ; COUPURE
  5 376 → 3 936. Moindres carrés (accord ~ a + b x + c x²) en laissant une version de côté : sommet entre 0,55 et 0,60, et sur la version laissée
  la part ajustée ne bat 0,60 dans aucune des 7 (égale 5, perd 2). Seul (847 tours) : 89,1 % de 0,50 à 0,70. Moins de carte ôte des plans none
  sans rapprocher les choix du tour complet : 0,60 gardé.
- **Plafond relu avant chaque ennemi** (codé) : dépassement du plafond dans les journaux réels à 1 M (310 coupures, v33 à v43) : médiane 10,6 k,
  p90 57 k, max 218 k ; aucun tour interrompu en cours de combat (dernier tour sans ligne `Operations:` : 55489246 T54, 55580286 T2). Rejeu : 55580286 T2 1 049 254 → 821 764 (repli joué au lieu d'un tour au-delà
  du maximum). Banc v33 à v39 (422 poireaux-combats, 7 120 tours) : ops +0,03 %, COUPURE 4 792 → 4 794, 2 tours changés (Poireautecteur en
  équipe, carte arrêtée 12 k plus tôt, un déplacement de plus). Rejeu v40 à v42 et des 39 combats v43 où Poireautecteur a 1 cœur (3 960 tours) :
  ops +0,03 %, COUPURE 4 438 → 4 434, 9 tours changés (Poireautecteur en équipe ; 3 au bord du budget sans changement de carte), au-delà de 1 M
  1 → 0, plans none 7 → 6, niveau 1 coupé 125 → 125. Autres poireaux : aucun tour changé.
- **Majorant de `vulnerablePlan`** : 0,2 % des ops de Poireautecteur en équipe (v40 à v42, 303 tours, profil de la fiche 199), 103 k des 1,05 M de
  55580286 T2. Sous 5 % : non codé.
- Reste du coût à 1 M : le reste fixe du niveau 1 (`walkOf`, `firingCells` : 200 à 230 k au rejeu des tours perdus). Sans poireau à 1 M, non traité.
