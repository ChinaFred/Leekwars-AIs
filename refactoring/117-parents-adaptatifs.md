---
id: "117"
titre: "Réinvestir les opérations libres : plus de parents développés par niveau"
couloir: FSC
priorite: P2
moteur: fable
reflexion: high
taille: M
depend_de: [107, 04]
parallele_avec_precedente: non
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 117 · Réinvestir les opérations libres : plus de parents développés par niveau

| | |
|---|---|
| Moteur | **Fable** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (116) | Non : même couloir, une fiche à la fois. |
| Dépend de | 107, 04 |
| Débloque | aucune |
| Couloir | FSC — Livre et faisceau (`src/Classes/Plannification/Book*.ts`, `CombatBook.ts`, `AllySupport.ts`, `StrengthBoost.ts`) |
| Priorité | P3 — à décider sur mesures |
| Taille | M (une journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Décision de l'éleveur (1er décembre 2026) : une largeur propre à chaque poireau

« Aujourd'hui, sauf erreur, on explore 5 cas par niveau » (vrai : `BEAM_WIDTH` = 5, `BookBeam.ts`, le même pour tous ; `options.width`
existe). « On pourrait avoir un nombre x calculé au début du combat ou donné dans le profil du leek, sur base des armes, de son nombre de
processeurs… du leek. » Lecture de l'orchestrateur :
- **Profil** : un niveau nommé de largeur dans `LeekProfile` (fiche 310 : `WIDTH.auto` par défaut, ou une largeur imposée lisible par l'éleveur,
  par exemple `WIDTH.etroite` = 5 d'aujourd'hui) ; le niveau `auto` calcule la largeur.
- **Calcul au début du combat, puis à chaque tour** : la largeur qui tient dans le budget de recherche du poireau, tirée de son budget
  (`System.maxOperations`, fonction de ses cœurs, `Entity.cores` : Kassbi 3 M, Poireautecteur 1 M, un bulbe dans le budget de son invocateur)
  et du coût mesuré d'un parent avec son catalogue (armes et puces : le nombre d'items fait le coût d'un nœud) ; recalée en combat sur le coût
  mesuré des nœuds (`BeamMeter`), sans dépasser le plafond de recherche. Aucun seuil de jeu : c'est un budget de recherche.
- **Garde** : ne rien faire qui rapproche du budget de temps du moteur (15 s par combat, fiche 313) ni du plafond d'opérations ; la
  fiche attend l'analyse du dépassement d'opérations de J6.1 (combat 55167566, tour 17 : recherche coupée à 2,97 M sur 3 M dès le niveau 1).

## Mission

Seul levier mesurable pour réinvestir le budget libre : développer jusqu'à 12 parents par niveau tant que le reste d'opérations couvre le nœud le plus cher déjà développé. Gain en combat non démontré : à valider sur le banc, puis en combats.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

Chemins abrégés : `BookBeam.ts`, `BookBudget.ts` et `BookPlanner.ts` sont sous `src/Classes/Plannification/`. Vocabulaire : un « niveau » est un tour simulé du faisceau (le niveau 1 est le tour joué) ; un « parent » est un nœud gardé d'un niveau, développé pour ouvrir le niveau suivant ; ses « enfants » sont les étapes gardées de son développement. Aujourd'hui `BEAM_WIDTH` (5) fixe les deux : 5 enfants par parent, 5 nœuds gardés par niveau. Le « banc » est l'outil de rejeu hors ligne de la fiche 04 (`scripts/bench/`, `npm run bench`).

### Constat 1 — confirmé avec corrections, gravité moyenne, effort M

Source : vérification « budget-recherche », verdict 1 ; constats d'audit : mesures-ops-3, faisceau-14.

**Ce qui est établi.** Le faisceau laisse la plus grande part des opérations inemployée, et rien ne la réinvestit : largeur (`BEAM_WIDTH`, `BookBeam.ts:28`), profondeur (`BEAM_DEPTH`, ligne 30) et nombre de groupes raffinés (`REFINE_KEEP`, ligne 34) sont des constantes, et le calcul des parents payables (`affordable`, lignes 1841-1850) ne sait que réduire. Parmi les façons d'élargir la recherche, une seule change le tour 1 de façon mesurable : le nombre de parents développés par niveau. La marge mesurée ne décrit pas le code actuel : 443 des 459 tours viennent de versions d'avant le plafond à 95 %, l'invocation, la suite « achever puis entamer » et la réserve du chef.

**Ampleur.**

- MESURÉ dans les journaux (`refactoring/sondes/budget-recherche/extract.py` et `stats.py`, 443 combats) : Kassbi, versions `51a215f` à `c7da0ca`, 34 combats, 459 tours avec une ligne `Operations:`, 3 M d'opérations par tour. Médiane 26,9 % du maximum, 9e décile 53,5 % ; 88,2 % des tours finissent sous 50 %. Marge moyenne sous le plafond de 95 % : 1 902 688 opérations, soit 63,4 % du budget ; elle vaut 3,64 faisceaux complets en médiane (1er décile 1,53). Recherche complète dans 422 tours sur 443.
- MESURÉ, par période : depuis le plafond à 95 %, Kassbi n'a que 16 tours, médiane 54,9 % du maximum. Avec mes bulbes vivants : médiane 43,5 % (1 bulbe, 36 tours) et 60,8 % (2 bulbes, 14 tours), contre 26,4 % sans bulbe. La version actuelle n'est pas mesurée (17 publications séparent ces journaux du code courant).
- MESURÉ sur 2 000 mondes simulés, pas des combats (`refactoring/sondes/budget-recherche/variants.mjs` : cartes 18 × 18 et obstacles de 40 combats archivés, statistiques et équipement réels lus dans `fight.json` et dans l'API officielle, états tirés au hasard ; copie de `dist/` paramétrée, identique à `dist/` sur 60 mondes de contrôle). Part des mondes où le total à 3 tours est strictement meilleur avec un autre tour 1 : 8 parents par niveau, 6,8 % (tour 1 changé 7,4 %, pire 0,2 %, travail × 1,46) ; 12 parents, 9,9 % (× 2,07) ; 20 parents, 12,3 % (× 3,29) ; 40 parents, 13,8 % (× 6,13). Le gain vient du nombre de parents, pas du nombre d'enfants par parent : 8 parents à 5 enfants donnent 7,1 %, pour le même travail. Vu à la relecture : dans le script conservé, ces variantes passent par l'option `width`, qui règle à la fois les parents et les enfants, et aucune variante « 12 parents à 5 enfants » n'y figure. Le chiffre de 9,9 % vaut donc pour 12 parents et 12 enfants ; pour 12 parents à 5 enfants il est déduit du cas à 8, pas mesuré.
- MESURÉ, mêmes mondes, par distance à l'ennemi, à 8 parents : 2,9 % à 8 cases ou moins, 7,3 % de 9 à 14, 11,4 % à 15 et plus.
- MESURÉ, autres leviers : 20 groupes raffinés 0,0 % ; tous les groupes raffinés 0,1 % ; deux cases par groupe au tour 1, en largeur 5 : 1,3 % meilleurs contre 2,8 % pires ; éclaireur d'approche seul 0,8 % ; profondeur 4 (poids 0,25 ajouté) : tour 1 changé dans 4,0 % des mondes pour un travail × 1,23, qualité non jugeable.
- MESURÉ par une première sonde, relancée à l'identique (scripts `quality.mjs` et `rootdiv.mjs` non conservés) : largeur 10, 6,2 % ; 20, 10,0 % ; 40, 11,7 % ; tous les groupes raffinés, 0,3 %.
- MESURÉ : sur les 13 mondes figés de `tests/book-beam-equivalence.test.mjs`, aucune variante de largeur ne change le tour 1 (0 sur 13). Ces mondes ne permettent pas de trancher.
- DÉDUIT des coûts par niveau des journaux : 8 parents = + 320 k opérations par tour en moyenne (médiane projetée 36 % du maximum, 9e décile 64 %) ; 12 parents = + 747 k (médiane 48 %, 9e décile 85 %, 5,9 % des tours au-dessus de 95 %).
- SUPPOSÉ : le gain en victoires.

## Travail demandé

Un seul commit : `feat(livre): jusqu'à 12 parents par niveau quand le budget le permet`.

Les fiches 107 et 04 sont intégrées avant de commencer. La fiche 107 a réécrit le budget de `runBeam` : une garde par parent (avant chaque parent après le premier, le niveau s'arrête si le reste d'opérations ne couvre pas le parent le plus cher déjà développé dans ce niveau), un niveau partiel gardé, et le saut d'un niveau dont tous les nœuds partagent le même tour 1. Relis `runBeam` tel qu'il est et retrouve chaque endroit par son nom : les numéros de ligne de cette fiche ne valent plus.

Le score du faisceau reste seul juge : on élargit l'ensemble des candidats examinés, on n'ajoute aucune règle.

1. Écris d'abord les tests de la section suivante. Vois le premier échouer.
2. Dans `BookBeam.ts`, ajoute une constante pour le nombre maximal de nœuds gardés entre deux niveaux : 12. Écris dans son commentaire d'où elle vient (mondes simulés : 9,9 % de totaux meilleurs pour un travail × 2,07 ; gain en combat non démontré). `BEAM_WIDTH` (5) reste le minimum garanti et le nombre d'enfants gardés par parent : ne le change pas.
3. Dans `runBeam`, quand un niveau sera développé ensuite, `selectNodes` garde jusqu'à 12 nœuds classés au lieu de 5. Les 5 premiers doivent être exactement ceux d'aujourd'hui, dans le même ordre ; les suivants viennent après eux. Lis la deuxième ligne des « Risques » : demander 12 nœuds à `selectTop` puis prendre les 5 premiers ne donne pas toujours les 5 d'aujourd'hui.
4. Au développement d'un niveau (`k ≥ 1`), les 5 premiers parents sont développés comme aujourd'hui, garde de la fiche 107 comprise. Les suivants, du 6e au 12e, sont développés un par un, tant que le reste d'opérations (`env.budget.remainingOps()`) couvre le coût du parent le plus cher déjà développé dans ce niveau. C'est la garde par parent de la fiche 107, appliquée aux parents en plus.
5. Sans compteur d'opérations (hors du jeu, `remainingOps()` rend `Infinity` et aucun coût n'est mesuré), n'étends pas : 5 parents, comme aujourd'hui. Les tests et leurs valeurs figées en dépendent.
6. Ne change pas le nombre d'enfants par parent (`selectTop(sink, width, …)` et le paramètre `keep` de `expandTurn`).
7. Le dernier niveau n'a pas de suite : le faisceau rendu (`BeamResult.beam`) garde 5 nœuds au plus. Des tests figent sa taille et son contenu (`tests/book-beam-equivalence.test.mjs` ; `tests/combat-book-beam.test.mjs:70` ; `tests/combat-book-standoff-fight-55005067.test.mjs:406`), et `planBeam` écrit une ligne `[Book] beam` par nœud.
8. L'arrêt dans les parents en plus n'est pas une coupure : pas de `BookCut`, pas de ligne rouge `SEARCH CUT`. Le nombre de parents développés se lit déjà dans la ligne `[Book] ops` (`2:9n/…`) et dans `BeamResult.levels[i].nodes`.
9. Ne fais pas ce qui a été mesuré nul ou négatif : n'augmente pas `REFINE_KEEP`, n'ajoute pas de profondeur 4 (elle exige un 4e poids dans `TURN_WEIGHTS`, donc un changement de modèle), ne multiplie pas les cases par groupe. L'éclaireur d'approche (fiche 115) n'est pas le levier du budget libre : ne le reprends pas ici.
10. Documents, dans le même commit : `docs/observation-et-faisceau.md`, point « Sélection » (ligne 190 : « on garde les 5 meilleurs candidats »), section « Profondeur et budget » (lignes 214-222), ligne `[Book] ops` de la liste des lignes de journal ; `docs/strategies.md`, section « Livre » (ligne 120 : « faisceau (5 enchaînements, jusqu'à 3 tours) »), en place, sans ajouter de ligne (250 lignes pour un budget de 250). Mets aussi à jour le commentaire d'en-tête de `BookBeam.ts` (lignes 19-27) et celui de `runBeam`.
11. Passe le banc de la fiche 04 avant de rendre la main, entre la branche d'intégration et ta branche. Donne : nombre d'états rejoués, part des tours 1 différents, coût. Le banc tourne hors du jeu, sans compteur d'opérations : par l'étape 5, l'extension ne s'y déclenche pas seule. Prévois de quoi imposer le nombre de parents pour le banc et pour les tests (option de `BookOptions` comme `width` et `depth`, ou budget factice), et dis ce que tu as utilisé.
12. Incrémente `// file version: N` de chaque fichier `.ts` modifié, ajoute une ligne à `ChangeLog.md`. Ligne `Stratégie:` : nombre de parents avant et après, opérations en plus par tour (attendu, déduit : + 747 k en moyenne à 12 parents), et le fait que le gain en combat n'est pas démontré.

## Tests de régression attendus

- **Test 1 — `tests/combat-book-beam.test.mjs` (existe).** Budget factice : une sous-classe de `BookBudget` dont `ops()` et `remainingOps()` suivent les unités de travail, sur le modèle des tests « levels: … » du fichier (ligne 597 au commit `791ed05` ; la fiche 107 les a réécrits). Le reste couvre 9 nœuds au coût mesuré. Attendu : le niveau 2 développe 9 parents (`result.levels[1].nodes` vaut 9). Échoue aujourd'hui : 5.
- **Test 2 — même fichier.** Même monde sans compteur d'opérations : 5 parents, et le faisceau rendu a 5 nœuds. Garde-fou : passe aujourd'hui, doit passer après.
- **Test 3 — `tests/book-beam-equivalence.test.mjs` (existe).** Valeurs figées inchangées, sans les régénérer. Garde-fou.
- **Test 4 — `tests/combat-book-beam.test.mjs`** (ajout de la relecture). Budget factice dont le reste ne couvre aucun parent en plus : 5 parents, aucune ligne `SEARCH CUT`. Garde-fou de l'étape 8.

## Risques et points d'attention

- **Gain non démontré.** Le tour 1 change dans 7 à 10 % des états sans preuve de gain en combat : le total à 3 tours repose sur le modèle des tours simulés. D'où le banc, puis des combats avant tout déploiement.
- **Les 5 premiers nœuds (étape 3).** Déduit par lecture de `selectTop` (`BookBeam.ts:774-795`), non essayé : la sélection prend d'abord le meilleur de chaque groupe d'actions, puis complète par score, puis trie. Avec moins de 5 groupes, demander 12 nœuds fait entrer des nœuds du même groupe qui passent, au tri, devant le meilleur d'un autre groupe : les 5 premiers ne sont alors plus ceux de `selectNodes(next, 5)`. Calcule d'abord les 5 d'aujourd'hui, puis ajoute les suivants. Les tests 2 et 3 le vérifient.
- **Budget.** Les tours avec bulbes vivants sont déjà à 43-61 % du maximum. Sans la garde par parent de la fiche 107, un niveau élargi serait coupé puis jeté : ne commence pas sans elle.
- **`BEAM_WIDTH`.** Il doit rester le minimum garanti : le passer à 8 fait échouer 18 tests figés (mesuré par mutation, `refactoring/sondes/budget-recherche/mutate-check2.mjs`).
- **Saut d'un niveau unanime (fiche 107).** Ce saut regarde si tous les nœuds à développer partagent le même tour 1. Avec jusqu'à 12 nœuds gardés, dis sur quels nœuds tu le juges (les 5 garantis, ou tous les nœuds gardés) et pourquoi.
- **Journal.** Plus de parents, c'est plus d'opérations par tour, pas plus de lignes : seule la valeur `Nn` de `[Book] ops` change. `refactoring/sondes/budget-recherche/extract.py` lit cette ligne.
- **Mondes de test.** Les 13 mondes de `tests/book-beam-equivalence.test.mjs` ne distinguent aucune largeur : ils servent de garde-fou, pas de preuve.
- **Sondes.** `refactoring/sondes/budget-recherche/` (`extract.py`, `stats.py`, `variants.mjs`, `mutate-check2.mjs`) : points de départ non maintenus. Chemins absolus à adapter ; `variants.mjs` dépend d'un module `kworld.mjs` et d'une copie modifiée de `dist/` (`P/dist`) qui ne sont pas conservés. Il ne tourne pas tel quel : le banc de la fiche 04 le remplace.

## Fichiers concernés (prévision)

- `src/Classes/Plannification/BookBeam.ts` (`runBeam`, `selectNodes`, nouvelle constante, commentaires)
- `src/Classes/Plannification/BookPlanner.ts` (seulement si une option de `BookOptions` impose le nombre de parents)
- `tests/combat-book-beam.test.mjs`
- `docs/observation-et-faisceau.md`
- `docs/strategies.md`
- `ChangeLog.md`

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `feat(livre): jusqu'à 12 parents par niveau quand le budget le permet`

## Hors périmètre

- Profondeur 4, plus de groupes raffinés, deux cases par groupe : mesurés nuls ou négatifs.

## Critères de fin

- Résultat du banc donné avant toute publication : part des tours 1 différents et coût.
- Sans compteur d'opérations (tests), 5 parents comme aujourd'hui.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.
- Aucun fichier d'un autre couloir n'est touché. Les valeurs figées de `tests/book-beam-equivalence.test.mjs` ne sont pas régénérées.

## À trancher par l'éleveur

Si le banc montre des tours 1 différents sans mesure de gain, accepte-t-on environ 747 000 opérations de plus par tour (déduit) pour un gain en combat non démontré ?

**Recommandation de l'étude.** Non sans gain mesuré sur le banc.

**Décision de l'éleveur (30 novembre 2026).** Recommandation acceptée.

L'agent applique cette décision. Si elle contredit une étape de « Travail demandé », la décision l'emporte et il le dit dans sa réponse.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Extraction refaite par mon propre script (refactoring/sondes/budget-recherche/extract.py, stats.py) sur les 443 combats : mêmes chiffres que l'auditeur (459 tours avec ligne Operations ; médiane 26,9 % du max, p90 53,5 % ; 88,2 % sous 50 % ; marge moyenne sous 95 % : 1 902 688 ops, soit 63,4 % ; recherche complète dans 422 tours sur 443 ; marge = 3,64 faisceaux complets en médiane, p10 1,53). Lecture : BookBeam.ts:28-34 sont des constantes, et `affordable` (l. 1841-1850) ne sait que réduire. Sondes de l'auditeur faisceau relancées (quality.mjs, rootdiv.mjs) : sorties identiques (largeur 10 : 6,2 % ; 20 : 10,0 % ; 40 : 11,7 % ; tous les groupes raffinés : 0,3 %). Ce que j'ajoute : (1) par période, Kassbi depuis le plafond à 95 % = 16 tours, médiane 54,9 % du max ; avec mes bulbes vivants, médiane 43,5 % (1 bulbe, 36 tours) et 60,8 % (2 bulbes, 14 tours) contre 26,4 % sans bulbe ; (2) 2 000 mondes « Kassbi » (refactoring/sondes/budget-recherche/variants.mjs : cartes 18 × 18 et obstacles de 40 combats archivés, statistiques et équipement réels lus dans fight.json et dans l'API officielle, états tirés au hasard ; copie de dist/ paramétrée, identique à dist/ sur 60 mondes de contrôle) : voir Ampleur ; (3) sur les 13 mondes figés de tests/book-beam-equivalence.test.mjs, aucune variante de largeur ne change le tour 1 (0 sur 13) : ils ne permettent pas de trancher.

</details>
