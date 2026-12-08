---
id: "187"
titre: "Coût de la version 40 au niveau de la version 39, sans seuil sur la chance de tuer"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [119, 185, 186]
parallele_avec_precedente: non
autres_couloirs: []
decision_eleveur: prise
etat: en-cours
---
# 187 · Coût de la version 40 au niveau de la version 39, sans seuil sur la chance de tuer

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Non : suite de la 186 ; la 188 suit. |
| Dépend de | 119, 185, 186 (intégrées, non déployées) |
| Couloir | FSC — faisceau, score et coût de la recherche |
| Priorité | P1 (8 décembre : signal rouge de coût encore allumé après la 186 ; règle de l'éleveur : ne pas déployer, corriger) |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`, les fiches 119, 185 et 186, et le skill `profil-ops`. Pas de déploiement sans l'accord de
l'éleveur. On ne relève jamais le budget d'opérations.

## Ce qui est établi

- Banc de la 185 et de la 186 (422 poireaux v33 à v39, 7 120 tours de poireau, ops modélisées ; outils `refactoring/sondes/equipe-185/` et
  `cout-186/`), contre la version 39, mesuré : ops moyennes **+2,6 %** (4,352 -> 4,466 M), lignes COUPURE **+4,6 %** (5 330 -> 5 576), médiane
  des pics +0,3 %. Le surcoût se paie en recherches coupées : **55452514 T2** (le garde-temps arrête la recherche à 18,39 M avant la fin du
  niveau 3 ; avec un garde relevé à titre de diagnostic, b_laser × 2 tue #5 comme la v39) et **55528903 T3** (borne des nœuds du faisceau)
  perdent une mise à mort sûre.
- Profil du surcoût restant (+2,50 %, échantillonné) : 1,36 % dans le code direct de la mise à mort, 0,47 % dans le monde tué, le reste dans la
  construction des lecteurs d'étape et `withFreed`. Coupes exactes encore repérées : environ 0,6 % (déduit).
- **`KILL_ODDS_FLOOR` (0,5, commit `839d4b6`) est un seuil fixe** : P n'est pas lue quand les dégâts moyens restent sous 0,5 × les PV. Il retire
  85 % des lectures et 0,2 % de la somme des P, mais écarte de vraies chances (jusqu'à P 0,17) : contraire à la règle d'or (aucun seuil). Le jet
  maximal d'un item ne dépasse pas 1,73 fois sa moyenne, sauf unstable_destroyer à 2,34 (mesuré sur les items).

## Travail demandé

1. **Remplacer `KILL_ODDS_FLOOR` par une borne exacte** : P = 0 sans calcul quand le jet maximal du combo, critique compris, ne peut pas tuer ;
   la borne se lit à bas prix sur des rapports maximum / moyenne par item calculés une fois par combat (catalogue), pour que l'arrêt ne perde
   aucune chance réelle. Mesurer son coût contre le seuil.
2. **Coupes exactes** du surcoût restant (lecteurs d'étape, `withFreed`, monde tué, code de la mise à mort), chacune vérifiée par des empreintes
   égales.
3. **Si l'écart dépasse encore 1 %** sur les ops ou les COUPURE : chercher des économies exactes ailleurs dans le planificateur (profil v39
   contre état final sur tout le banc) ; une économie vaut où qu'elle soit, tant qu'elle ne change aucun choix autrement que par le budget.
4. **Tests** : le test (6) de la 186 remplacé par un test de la borne (P lue sous 0,5 × PV quand le jet maximal tue ; non lue quand il ne
   peut pas tuer) ; empreintes égales pour les coupes exactes.
5. **Banc** (même banc, contre la version 39 et contre l'état de départ) : ops, COUPURE, médiane des pics, mises à mort perdues et gagnées
   (55452514 T2, 55528903 T3), lancers des bulbes ; part de chaque commit.
6. **Docs** : `docs/strategies.md`, `docs/observation-et-faisceau.md`, ChangeLog (condenser, ne jamais relever un budget).

## Commits attendus

- `perf(livre): …` (un commit par coupe), `refactor(livre): …` pour la borne exacte si aucun choix ne change, sinon `fix(livre): …` ; chacun
  avec `Version:`, `Stratégie:` et `Tests:`.

## Hors périmètre

- La valeur d'une mise à mort aux tours simulés suivants (fiche 188) ; la lecture prudente du 30 novembre ; la courbe de mort d'un poireau et
  `lossFraction` (autre session) ; les poids de profil ; le repli gelé.

## Critères de fin

- Contre la version 39 : ops moyennes et COUPURE à 1 % près ou moins, sans aucun seuil sur la chance de tuer.
- `npm run typecheck` et `npm test` passent ; documents au budget.
