---
id: "172"
titre: "Une seule lecture d'un bulbe vivant : son prix en zone et le coût de sa mort lisent les mêmes faits"
couloir: FSC
priorite: P2
moteur: opus
reflexion: high
taille: S
depend_de: [171, 170, 168, 132, 128]
parallele_avec_precedente: non
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 172 · Une seule lecture d'un bulbe vivant : son prix en zone et le coût de sa mort lisent les mêmes faits

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente | Non : suit la 171 (même valeur de bulbe, mêmes tests d'empreinte). |
| Dépend de | 171 (taux du soin et du caillou), 170 (prix d'un bulbe ami sous ma force boostée), 168 (règle de couverture), 132 (valeur d'un bulbe vivant), 128 (coups de zone sur un ami) |
| Couloir | FSC — faisceau, score et coût de la recherche |
| Priorité | P2 (questions de l'agent de la 170, 5 décembre ; décision de l'éleveur : « fiche après la 171 ») |
| Taille | S |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`, les fiches 128, 132, 168 et 170. Pas de déploiement sans l'accord de l'éleveur.

## Ce qui est établi

- **Code** (rapporté par l'agent de la 170, à relire) : un bulbe vivant est chiffré deux fois.
  - `friendsOf` (`BookEntities.ts`) : prix d'un de ses PV dans mes coups de zone, `summonValue` sur **mes** faits du tour réel (PV
    manquants, force du catalogue avec tous les bonus, y compris d'arme, dégâts par tour), mes poids (`valueWeights` : `heal`, `attack`,
    `defense`), leurre compté s'il est seul pour son invocateur, dégâts encaissés `taken` = perte attendue de ma case.
  - `bulbLifeOf` / `bulbLifeValue` (`BookEntities.ts`, `BookSummonValue.ts`, fiche 132) : coût de sa mort, sur les faits de **son
    invocateur** (`owner.strength`, `allyTurnDamage(owner, …)`, ses PV manquants), poids `lifeWeights` (`allyHeal`, `allyBoost`, sans
    `defense`), sans leurre, `taken` 0.
  - Depuis la 170, les deux lisent `boosted: 0` : un bonus de force actif ne retire pas sa protéine.
- **Avis de l'agent de la 170** (hypothèse, non mesurée) : si le bonus actif vient de ma puce ou d'un autre bulbe, la règle de la 168
  (`boosted` = tours restants du bonus) est plus juste ; si c'est la protéine de ce bulbe, ce que sa mort retire, ce sont ses protéines
  futures, à partir de la fin de sa recharge (`currentCooldownOf`, comme `livingBulbOfEntity` le lit pour les autres bulbes).
- **Effet attendu** (supposé) : rare ; surtout en équipe (bulbe d'un poireau allié chiffré sur mes faits) et quand un bonus de force est actif.

## Travail demandé

1. **Relire** les deux chemins et confirmer ou corriger la liste des écarts ci-dessus ; dire pour chacun la lecture juste et pourquoi (le
   prix d'un PV en zone est la part de la valeur du bulbe qu'un PV perdu retire ; le coût de sa mort est cette valeur entière).
2. **Changement** : une seule fonction lit un bulbe vivant (faits de son invocateur, ses poids de vie, sa recharge de protéine et les tours
   restants du bonus de force de son invocateur, selon la règle de la 168), et les deux appelants la prennent ; le prix par PV reste sa valeur
   divisée par ses PV. Garder le leurre et `taken` hors de cette lecture comme le fait la 132, sauf si le point 1 montre qu'un appelant en a
   besoin (le dire).
3. **Tests de régression** qui échouent sans le changement : (a) le bulbe chétif d'un poireau allié touché par mon coup de zone est chiffré
   sur les faits de son invocateur ; (b) un bulbe dont la protéine est en cours sur son invocateur : sa valeur ne compte sa protéine qu'à
   partir de la fin de sa recharge ; (c) mon bonus de force de ma propre puce, 2 tours restants : sa protéine compte après.
4. **Banc** `--from` l'état de départ sur les combats des versions 20, 15 et 11, combats d'équipe compris : tours changés (coups de zone qui
   touchent un bulbe ami, protections ou soins d'un bulbe), coût (`tests/friends-price-cost.test.mjs` et les empreintes, sous Node 22 et 24).
5. **Docs** : `docs/strategies.md` (prix d'un ami en zone, valeur d'un bulbe vivant) ; une ligne au ChangeLog si une décision change au banc
   (condenser, ne jamais relever un budget : 200 lignes sur 200).

## Commits attendus

- `fix(livre): …` avec `Version:`, `Stratégie:` (lectures avant et après, tours changés) et `Tests:`.

## Hors périmètre

- Les taux d'usage du bulbe (169, 171) ; le comportement de l'IA des bulbes ; la valeur d'une invocation nouvelle (`summonValue` à
  l'invocation) ; les profils ; le repli gelé.

## Critères de fin

- Écarts relus, lecture unique ; tests de régression ; `npm run typecheck` et `npm test` passent ; empreintes vérifiées sous Node 24 si
  elles changent ; banc présenté.
- Indicateur en combat : PV de nos bulbes et de ceux de nos alliés perdus sous nos propres coups de zone, sans hausse.
