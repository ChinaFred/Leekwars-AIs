---
id: "170"
titre: "Prix d'un bulbe ami dans un coup de zone : sa protéine n'est plus retirée quand ma force est boostée"
couloir: FSC
priorite: P2
moteur: opus
reflexion: high
taille: S
depend_de: [169, 168, 132, 128]
parallele_avec_precedente: non
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 170 · Prix d'un bulbe ami dans un coup de zone : sa protéine n'est plus retirée quand ma force est boostée

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente | Non : suit la 169 (même valeur de bulbe, mêmes tests d'empreinte). |
| Dépend de | 169 (taux de la protéine du bulbe), 168 (protéine du bulbe après la mienne), 132 (valeur d'un bulbe vivant), 128 (coups de zone sur un ami) |
| Couloir | FSC — faisceau, score et coût de la recherche |
| Priorité | P2 (question de l'agent de la 168, 5 décembre ; décision de l'éleveur : « aligner ») |
| Taille | S |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`, les fiches 128, 132 et 168. Pas de déploiement sans l'accord de l'éleveur.

## Ce qui est établi

- **Code** (lu par l'orchestrateur) : `friendsOf` (`BookEntities.ts`) chiffre le prix d'un PV d'un bulbe ami que mes coups de zone touchent par
  `summonValue` sur les faits du tour réel, avec `boosted = +∞` dès qu'un bonus de force est actif sur moi : la protéine du bulbe sort de son
  prix sur tout l'horizon, même quand ce bonus est la protéine de ce bulbe lui-même.
- `bulbLifeValue` (`BookSummonValue.ts`, fiche 132) chiffre le même bulbe vivant avec `boosted: 0` et l'explique : un bonus de force actif ne
  retire pas la protéine, V̄ en compte une par cycle de sa recharge, le bonus actif est celle du cycle en cours ou tombe avant la fin de
  l'horizon. La 168 a gardé ces deux lectures (consigne : ne pas toucher la valeur d'un bulbe vivant) et a signalé l'écart.
- **Déduit** : quand Kassbi est boosté, un bulbe ami coûte moins cher à toucher en zone que ce que vaut sa vie ailleurs dans le livre.

## Travail demandé

1. **Lire et dire** les autres écarts entre le prix de `friendsOf` et `bulbLifeValue` (dégâts encaissés `taken`, leurre, soin), sans les
   changer : les rapporter.
2. **Changement** : le prix d'un bulbe ami suit la lecture de la fiche 132 pour la force boostée (`boosted: 0`, même commentaire), par le
   chemin le plus simple (mêmes faits, ou appel commun). Si la règle de la 168 (`boosted` = tours restants de mon bonus) te paraît plus juste
   pour les deux lectures, le dire en question, sans l'appliquer à `bulbLifeValue`.
3. **Test de régression** qui échoue sans le changement : un bulbe chétif ami, Kassbi sous protéine active : son prix par PV est le même
   qu'à force non boostée (à force égale), et non plus sans protéine.
4. **Banc** `--from` l'état de départ sur les combats des versions 20, 15 et 11 : tours changés (tirs de zone qui touchent un bulbe ami
   ajoutés ou retirés), et coût (`tests/friends-price-cost.test.mjs` et les empreintes, sous Node 22 et Node 24).
5. **Docs** : `docs/strategies.md` (prix d'un ami dans un coup de zone) ; une ligne au ChangeLog si une décision change au banc (condenser,
   ne jamais relever un budget : 200 lignes sur 200).

## Commits attendus

- `fix(livre): …` avec `Version:`, `Stratégie:` (prix avant et après, tours changés) et `Tests:`.

## Hors périmètre

- Les autres écarts du point 1 (rapportés seulement) ; `bulbLifeValue` ; le taux de la protéine (169) ; la valeur d'un boost d'allié ;
  les profils ; le repli gelé.

## Critères de fin

- Écarts rapportés ; test de régression ; `npm run typecheck` et `npm test` passent ; banc présenté.
- Indicateur en combat : PV de nos bulbes perdus sous nos propres coups de zone quand Kassbi est boosté, sans hausse.
