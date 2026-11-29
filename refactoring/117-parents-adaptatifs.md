---
id: "117"
titre: "Réinvestir les opérations libres : plus de parents développés par niveau"
couloir: FSC
priorite: P3
moteur: fable
reflexion: high
taille: M
depend_de: [107, 04]
parallele_avec_precedente: non
etat: a-faire
---
# 117 · Réinvestir les opérations libres : plus de parents développés par niveau

| | |
|---|---|
| Moteur | **Fable** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (116) | Non : même couloir. |
| Dépend de | 107, 04 |
| Débloque | 118 |
| Couloir | FSC — Livre et faisceau (`src/Classes/Plannification/Book*.ts`, `CombatBook.ts`, `AllySupport.ts`, `StrengthBoost.ts`) |
| Priorité | P3 — à décider sur mesures |
| Taille | M (une journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Seul levier mesurable pour réinvestir le budget libre : développer jusqu'à 12 parents par niveau tant que le reste d'opérations couvre le nœud le plus cher déjà développé. Gain en combat non démontré : à valider sur le banc, puis en combats.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

### Constat 1 — confirmé avec corrections, gravité moyenne, effort M

Source : vérification « budget-recherche », verdict 1 ; constats d'audit : mesures-ops-3, faisceau-14.

**Ce qui est établi.** Sur l'échantillon mesuré (Kassbi, versions 51a215f à c7da0ca, 34 combats, 459 tours, 3 M d'ops), 88,2 % des tours finissent sous 50 % des opérations et la marge sous le plafond de 95 % vaut 63,4 % du budget ; largeur, profondeur et nombre de groupes raffinés sont des constantes qui ne la réinvestissent jamais. Ce chiffre ne décrit pas le code actuel : 443 des 459 tours viennent de versions d'avant le plafond à 95 %, l'invocation, la suite « achever puis entamer » et la réserve du chef. Pour le réinvestissement, seul le nombre de parents développés par niveau change le tour 1 de façon mesurable.

**Ampleur.** MESURÉ dans les journaux : marge de 63,4 % sur 459 tours, dont 443 jouent du code antérieur de 17 publications ; version actuelle non mesurée. MESURÉ sur mondes simulés (pas des combats), part des mondes où le total à 3 tours est strictement meilleur avec un autre tour 1 : 8 parents par niveau 6,8 % (tour 1 changé 7,4 %, pire 0,2 %, travail × 1,46) ; 12 parents 9,9 % (× 2,07) ; 20 : 12,3 % (× 3,29) ; 40 : 13,8 % (× 6,13). Le gain vient du nombre de parents, pas du nombre d'enfants par parent (8 parents à 5 enfants : 7,1 %, même travail). Par distance à l'ennemi, à 8 parents : 2,9 % à 8 cases ou moins, 7,3 % de 9 à 14, 11,4 % à 15 et plus. Groupes raffinés 20 : 0,0 % ; tous : 0,1 %. Deux cases par groupe au tour 1 : 1,3 % meilleurs contre 2,8 % pires en largeur 5. Éclaireur d'approche seul : 0,8 %. Profondeur 4 (poids 0,25 ajouté) : tour 1 changé dans 4,0 % des mondes pour × 1,23, qualité non jugeable. DÉDUIT des coûts par niveau des journaux : 8 parents = + 320 k ops par tour en moyenne (médiane projetée 36 % du max, p90 64 %) ; 12 parents = + 747 k (médiane 48 %, p90 85 %, 5,9 % des tours au-dessus de 95 %). Gain en victoires : SUPPOSÉ.

## Travail demandé

**Pour le constat 1.** Ne pas augmenter REFINE_KEEP, ne pas ajouter de profondeur 4 (elle exige un 4e poids, donc un changement de modèle), ne pas multiplier les cases par groupe, ne pas commencer par l'éclaireur. Réinvestir dans le nombre de parents développés aux niveaux 2 et 3 : `selectNodes` garde jusqu'à 12 nœuds classés ; les 5 premiers sont développés comme aujourd'hui, les suivants un par un tant que le reste d'opérations couvre le nœud le plus cher déjà développé dans le niveau (garde par parent du verdict sur la marge). Sans compteur d'opérations (tests), 5 parents comme aujourd'hui. Le score du faisceau reste seul juge : la règle d'or est respectée. À faire après la garde par parent et le niveau partiel gardé, et à valider sur le banc (voir « nouveaux ») avant tout déploiement.

## Tests de régression attendus

- **Constat 1.** Budget simulé (System factice) dont le reste couvre 9 nœuds au coût mesuré : le niveau 2 développe 9 parents (5 aujourd'hui) ; même monde sans System : 5 parents et valeurs figées de book-beam-equivalence inchangées.

## Risques et points d'attention

- **Constat 1.** Le tour 1 change dans 7 à 10 % des états sans preuve de gain en combat : le total à 3 tours repose sur le modèle des tours simulés. Les tours avec bulbes vivants sont déjà à 43-61 % du max ; sans la garde par parent, un niveau élargi serait coupé et jeté. BEAM_WIDTH doit rester le minimum garanti : le passer à 8 fait échouer 18 tests figés (mutation refaite).

## Fichiers concernés (prévision)

- src/Classes/Plannification/BookBeam.ts (`selectNodes`, `runBeam`)
- tests/
- docs/observation-et-faisceau.md
- docs/strategies.md

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `feat(livre): jusqu'à 12 parents développés par niveau quand le budget le permet`

## Hors périmètre

- Profondeur 4, plus de groupes raffinés, deux cases par groupe : mesurés nuls ou négatifs.

## Critères de fin

- Résultat du banc donné avant toute publication : part des tours 1 différents et coût.
- Sans compteur d'opérations (tests), 5 parents comme aujourd'hui.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Extraction refaite par mon propre script (extract.py, stats.py) sur les 443 combats : mêmes chiffres que l'auditeur (459 tours avec ligne Operations ; médiane 26,9 % du max, p90 53,5 % ; 88,2 % sous 50 % ; marge moyenne sous 95 % : 1 902 688 ops, soit 63,4 % ; recherche complète dans 422 tours sur 443 ; marge = 3,64 faisceaux complets en médiane, p10 1,53). Lecture : BookBeam.ts:28-34 sont des constantes, et `affordable` (l. 1841-1850) ne sait que réduire. Sondes de l'auditeur faisceau relancées (quality.mjs, rootdiv.mjs) : sorties identiques (largeur 10 : 6,2 % ; 20 : 10,0 % ; 40 : 11,7 % ; tous les groupes raffinés : 0,3 %). Ce que j'ajoute : (1) par période, Kassbi depuis le plafond à 95 % = 16 tours, médiane 54,9 % du max ; avec mes bulbes vivants, médiane 43,5 % (1 bulbe, 36 tours) et 60,8 % (2 bulbes, 14 tours) contre 26,4 % sans bulbe ; (2) 2 000 mondes « Kassbi » (variants.mjs : cartes 18 × 18 et obstacles de 40 combats archivés, statistiques et équipement réels lus dans fight.json et dans l'API officielle, états tirés au hasard ; copie de dist/ paramétrée, identique à dist/ sur 60 mondes de contrôle) : voir Ampleur ; (3) sur les 13 mondes figés de tests/book-beam-equivalence.test.mjs, aucune variante de largeur ne change le tour 1 (0 sur 13) : ils ne permettent pas de trancher.

</details>
