---
id: "173"
titre: "Mort de mon propre bulbe : comptée avec mes poids, comme l'aide qu'il m'apporte"
couloir: FSC
priorite: P2
moteur: opus
reflexion: high
taille: S
depend_de: [172, 132]
parallele_avec_precedente: non
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 173 · Mort de mon propre bulbe : comptée avec mes poids, comme l'aide qu'il m'apporte

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente | Non : suit la 172 (même lecture d'un bulbe vivant, mêmes tests). |
| Dépend de | 172 (une seule lecture d'un bulbe vivant), 132 (valeur d'un bulbe vivant) |
| Couloir | FSC — faisceau, score et coût de la recherche |
| Priorité | P2 (question de l'agent de la 172, 5 décembre ; décision de l'éleveur : « fiche d'alignement ») |
| Taille | S |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`, les fiches 132 et 172. Pas de déploiement sans l'accord de l'éleveur : il décidera
au vu du banc.

## Ce qui est établi

- **Code** (rapporté par l'agent de la 172, à relire) : l'aide que mon bulbe m'apporte est chiffrée avec **mes** poids partout dans le
  livre (`BeamSummon.bulbValue` : soin sur moi au poids `heal`, protéine par mes dégâts au poids `attack` ; `summonValue` à l'invocation ;
  depuis la 172, son prix dans mes coups de zone). Le coût de sa mort lu par une protection (`guardFactsOf` → `bulbLifeOf`,
  `BookEntities.ts`) prend les poids d'un allié (`lifeWeights` : `allyHeal`, `allyBoost`).
- **Déduit par l'agent de la 172** : chez Kassbi (`allyBoost` « indifférent »), la protéine de son bulbe vaut 0 dans le coût de sa mort ;
  prix par PV de son bulbe chétif 1,891 avec mes poids, 0,427 avec les poids de vie. Le prix × PV ne vaut donc plus le coût de sa mort pour
  mes propres bulbes. Le bulbe d'un allié garde les poids de vie dans les deux lectures (juste : il aide son invocateur, pas moi).

## Travail demandé

1. **Relire** les appelants de `bulbLifeOf` / `bulbLifeValue` (protections, plan conjoint, bulbes qui planifient, `BeamFacts`) et dire pour
   chacun si le bulbe chiffré est le mien ou celui d'un allié, et quels poids il prend.
2. **Changement** : la mort de **mon** bulbe (invocateur = le poireau qui planifie) se compte avec mes poids (ceux de `summonValue` à
   l'invocation, sans le leurre comme la 132), celle du bulbe d'un allié garde les poids de vie. Une seule règle, lue au même endroit que la
   172 ; prix en zone × PV = coût de sa mort pour tous les bulbes.
3. **Test de régression** qui échoue sans le changement : le bulbe chétif de Kassbi, profil `Kassbi_Book` : coût de sa mort = prix par PV ×
   ses PV, protéine comprise (aujourd'hui 0,427 × PV contre 1,891 × PV).
4. **Banc** `--from` l'état de départ sur les combats des versions 20, 15 et 11 : tours changés, protections de mes bulbes ajoutées ou
   retirées, PT passés des tirs aux protections (et l'inverse), dégâts prévus et danger. Le présenter tel quel : l'éleveur décide du
   déploiement au vu de ce banc.
5. **Docs** : `docs/strategies.md` (valeur d'un bulbe vivant, protections) ; une ligne au ChangeLog si une décision change au banc
   (condenser, ne jamais relever un budget : 200 lignes sur 200).

## Commits attendus

- `fix(livre): …` avec `Version:`, `Stratégie:` (poids avant et après, tours changés, PT déplacés) et `Tests:`.

## Hors périmètre

- Le leurre dans le prix ou la mort d'un bulbe (question posée à l'éleveur à part) ; les taux d'usage ; la valeur d'une invocation
  nouvelle ; les profils ; le repli gelé.

## Critères de fin

- Appelants relus ; règle unique ; test de régression ; `npm run typecheck` et `npm test` passent ; empreintes vérifiées sous Node 24 si
  elles changent ; banc présenté.
- Indicateurs en combat : protections posées sur nos propres bulbes et PT qu'elles prennent ; dégâts de Kassbi par tour sans baisse nette.
