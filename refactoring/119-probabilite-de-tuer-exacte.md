---
id: "119"
titre: "Juger la certitude d'une mise à mort sur le jet, pas sur la moyenne × 1,1"
couloir: FSC
priorite: P3
moteur: fable
reflexion: xhigh
taille: L
depend_de: [103, 118]
parallele_avec_precedente: non
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 119 · Juger la certitude d'une mise à mort sur le jet, pas sur la moyenne × 1,1

| | |
|---|---|
| Moteur | **Fable** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente (118) | Non : même couloir, une fiche à la fois. |
| Dépend de | 103, 118 |
| Débloque | 120 |
| Couloir | FSC — Livre et faisceau (`src/Classes/Plannification/Book*.ts`, `CombatBook.ts`, `AllySupport.ts`, `StrengthBoost.ts`) |
| Priorité | P3 — à décider sur mesures |
| Taille | L (plusieurs sessions) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Une mise à mort est dite certaine quand la moyenne dépasse 1,1 × les PV : des victoires certaines sont comptées mortelles, des victoires à 80 % sont comptées sûres. Remplacer la marge par la probabilité de tuer calculée sur les jets.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

Chemins abrégés : `BookBeam.ts`, `BookObjective.ts`, `CombatBook.ts` et `TacticalScore.ts` sont sous `src/Classes/Plannification/`. Les combats cités sont dans `LWGarden/Data/fights/<id>/` (`fight.json`, `logs.json`) ; « T12 » veut dire tour 12. Vocabulaire : une étape est « gagnante » (`outcome.won`) quand elle tue le dernier ennemi vivant ; `sure` est le booléen du code qui tient une mise à mort pour certaine. Le « jet minimal » d'un combo est la somme des plus petits dégâts de chacun de ses tirs, sans critique, boucliers de la cible retirés à chaque coup.

### Constat 1 — nouveau, trouvé pendant la vérification

Source : vérification « victoire », constat nouveau 1.

**Ce qui est établi.** Le livre tient une mise à mort pour certaine quand les dégâts moyens du combo, critiques espérés compris, atteignent 1,1 × les PV de la cible (`KILL_MARGIN`, `TacticalScore.ts:301`). La certitude est donc jugée sur la moyenne, pas sur le jet : le livre ne garde d'un item que la moyenne de chaque effet de dégâts (`bookItemOf`, `CombatBook.ts:93` ; champ `BookItem.hits`). Deux erreurs en sortent, en sens opposés :

- sens 1 : un combo dont le jet minimal tue, mais dont la moyenne reste sous 1,1 × PV, n'est pas tenu pour certain. Il garde toute l'exposition de sa case et peut être classé mortel : une victoire certaine est refusée ;
- sens 2 : un combo dont la moyenne dépasse 1,1 × PV, mais dont un jet faible ne tue pas, est tenu pour certain. S'il vise le dernier ennemi, `won` annule l'exposition et le caractère mortel (`BookBeam.ts:547`, `:614` et `:645`) : si le jet échoue, le poireau reste sur une case dont le danger n'a pas été compté.

**Emplacements.** Le test « moyenne ≥ PV × `KILL_MARGIN` » est écrit sept fois dans `BookBeam.ts`, et ces sept endroits doivent rester d'accord : `finishedOf` (lignes 516 et 518), `stepOf` (lignes 544 et 545), `readClass` (ligne 1217), `finisherOf` (ligne 1275 : recherche du combo le moins cher qui tue) et `followOf` (ligne 1320). La constante vit dans `TacticalScore.ts`, fichier du repli gelé, qui la lit aussi (`killsLastEnemy`, ligne 353).

**Ampleur.**

- MESURÉ par sonde, sens 1 (`refactoring/sondes/victoire/sure_test.mjs`, équipement réel de Kassbi) : un flash (32 à 35 de base, × 2,6 à force 160, soit 83 à 91) sur un dernier ennemi à 80 PV tue à coup sûr (jet minimal 83), mais sa moyenne, 87,4, est sous 88 (80 × 1,1). L'étape est notée exposée et mortelle (score −1 005) et le faisceau préfère ne rien faire (1,3). Sur 461 groupes candidats qui tuent sans la marge, 33 tuent pourtant à coup sûr.
- MESURÉ par la même sonde, sens 2, sur les mondes à un ennemi de 6 000 mondes aléatoires : sur 1 042 tours 1 `won` retenus, 116 ont une probabilité exacte de tuer sous 100 % et 39 sous 90 % (étincelle × 3 sur 85 PV : 80,4 %).
- MESURÉ dans l'archive (`refactoring/sondes/victoire/killfail.py`) : 4 tours `won` sur 105 ont laissé l'ennemi en vie (3,8 %) : 55007921 T11, 55055190 T8, 55082496 T12 (289 dégâts subis sur 327), 55085297 T5.
- DÉDUIT : le rang de victoire de la fiche 102 s'appuie sur `won`. Sa fiabilité compte davantage une fois ce rang en place.
- SUPPOSÉ : l'effet sur le taux de victoire.

## Travail demandé

Deux commits, dans cet ordre : le premier rend la certitude exacte, le second remplace le tout-ou-rien par une probabilité. Effort estimé par l'étude : M à L (table, `stepOf` et notation des tours simulés dans `expandTurn`).

Les fiches 102, 103 et 118 sont intégrées avant de commencer, avec tout le couloir jusqu'à 118. Ce qu'elles ont laissé et que cette fiche prolonge :

- 102 : au tour joué, une étape gagnante passe devant toute autre étape non mortelle (comparateur des étapes du tour joué, et même rang dans `selectNodes`) ;
- 103 : entre deux étapes gagnantes, celle dont le jet minimal tue passe devant. Le jet minimal d'un combo y est déjà calculé, pour ces étapes-là : pars de ce calcul, n'en écris pas un second ;
- 118 : le bouclier de la cible dépend du tour simulé.

Relis `BookBeam.ts` tel qu'il est et retrouve chaque endroit par son nom.

### Commit 1 — `fix(livre): une mise à mort est certaine quand le jet minimal tue`

1. Écris d'abord les tests 1 et 2 de la section suivante. Vois-les échouer.
2. Fais porter aux items du livre leur jet minimal et leur étendue. Dans `bookItemOf` (`CombatBook.ts:89-112`), à côté de `hits` (la moyenne), garde pour chaque effet de dégâts sa valeur minimale et son écart (`maxValue − minValue`). `withSplashItems` (lignes 65-80) applique le facteur d'éclaboussure. Si la fiche 103 a déjà ajouté le minimum par item, complète-le, ne le double pas.
3. Écris en un seul endroit le test « le jet minimal du combo tue la cible » : somme, sur les tirs du combo, du plus petit jet de chaque coup × (1 + force / 100), sans critique, boucliers de la cible retirés à chaque coup (relatif, puis absolu, plancher 0 ; bouclier du tour simulé, fiche 118). La force est celle de l'étape : force de base, boosts actifs, boosts lancés par la variante. Un item de poison pur (`BookItem.poison`) n'inflige rien ce tour : il compte pour 0.
4. Remplace la définition de `sure` aux sept endroits listés dans le constat : une mise à mort est certaine quand le jet minimal tue. La marge de 10 % sur la moyenne ne sert plus qu'à défaut, quand le jet minimal d'un item du combo n'est pas connu (item construit sans minimum, comme dans certains tests).
5. Garde l'accord entre la construction complète (`stepOf`) et la notation sans construction des tours simulés (`readClass`, `followOf`, et la boucle de `expandTurn`) : même règle, même résultat. `tests/book-beam-equivalence.test.mjs` le contrôle.
6. `finisherOf` cherche par dichotomie le plus petit nombre de PT dont le combo tue avec la marge : il suppose des dégâts moyens croissants avec les PT. Le jet minimal du meilleur combo ne croît pas forcément avec les PT. Si tu y mets la nouvelle règle, remplace la dichotomie par un parcours de la ligne (31 entrées au plus), et dis-le.
7. Ne modifie pas `TacticalScore.ts` : il est gelé (contrat, section 1). `KILL_MARGIN` y reste, lue par le repli (`killsLastEnemy`) et, à défaut, par le livre.
8. Mets à jour les commentaires qui décrivent l'ancienne règle : `finishedOf` (`BookBeam.ts:508-513`), `TurnOutcome.exposed` (`BookObjective.ts:20-24`), `FollowUp`, `Finisher`.
9. Documents, dans le même commit : `docs/strategies.md` (section « Livre », ligne 120 : « tue sa cible A avec la marge `KILL_MARGIN` » ; ligne `defense` du tableau des poids, ligne 168 ; « Limites connues », ligne 245), en place, sans ajouter de ligne (250 lignes pour un budget de 250) ; `docs/observation-et-faisceau.md` (lignes 149-165 : « avec la même marge de 10 % que la victoire », « avec 10 % de marge »).
10. Réécris les tests qui figent la marge du livre, en gardant leur intention : `tests/book-follow-up.test.mjs` l'écrit en dur (lignes 103 et 235). Régénère les valeurs figées de `tests/book-beam-equivalence.test.mjs` si elles changent, et dis lesquelles (contrat, section 3).
11. Incrémente `// file version: N` de chaque fichier `.ts` modifié, ajoute une ligne à `ChangeLog.md`. Ligne `Stratégie:` : avant, certitude = moyenne ≥ 1,1 × PV ; après, jet minimal ≥ PV ; exemples des deux sens.

### Commit 2 — `feat(livre): la certitude d'une mise à mort vient du jet`

1. Écris d'abord le test 3 de la section suivante.
2. Calcule P, la probabilité que le combo tue sa cible, à partir du jet minimal et de l'étendue de ses tirs. Règles du moteur (contrat, section 8) : un seul jet uniforme par tir, commun à tous ses effets ; critique × 1,3 avec une probabilité de agilité / 1000 ; boucliers retirés à chaque coup ; arrondi. P vaut 1 quand le jet minimal tue, 0 quand le jet maximal, critique compris, ne tue pas. Entre les deux, la méthode de calcul est à toi : dis laquelle et son erreur. `refactoring/sondes/victoire/killprob.mjs` donne la probabilité exacte par convolution : c'est la référence des tests, trop chère pour le combat, et elle ignore les boucliers de la cible.
3. Dans le score d'une étape qui vise le dernier ennemi : valeur = P × (issue gagnée) + (1 − P) × (issue exposée, pénalité mortelle comprise). L'« issue gagnée » est celle d'un `won` d'aujourd'hui (exposition nulle, pas de pénalité) ; l'« issue exposée » est celle d'une mise à mort non certaine d'aujourd'hui.
4. Applique le même calcul dans `stepOf` et dans la notation sans construction de `expandTurn`.
5. Lis la première ligne des « Risques » avant d'écrire : les rangs « mortel en dernier » et « gagnant d'abord » ne sont pas des scores. Ne pose aucun seuil sur P.
6. Une cible tuée sans gagner (`finishes`, `followSure`) garde la certitude du commit 1 : le constat ne porte que sur la victoire.
7. État suivant : `nextState` ne porte qu'une issue par étape. Dis laquelle il porte quand P est entre 0 et 1 (cible morte ou vivante), et pourquoi.
8. Ne calcule P que là où il sert : quand le jet minimal ne tue pas et que le jet maximal tue. Mesure le coût en opérations du calcul sur les mêmes états, avant et après (lignes `[Book] ops` ; outil de la fiche 05 s'il est intégré), et donne-le.
9. Documents et commentaires comme au commit 1. `docs/strategies.md` dit comment P est calculé et ce qu'il remplace.
10. Incrémente `// file version: N`, ajoute une ligne à `ChangeLog.md`. Ligne `Stratégie:` : valeurs avant et après sur les deux cas des tests.

## Tests de régression attendus

Tous dans `tests/combat-book-beam.test.mjs` (existe). Les montages viennent de `refactoring/sondes/victoire/sure_test.mjs`, qui ne tourne pas tel quel (voir « Risques ») : recopie les valeurs ci-dessous.

- **Test 1, commit 1 — victoire certaine refusée (sens 1).** Moi : 100 PV sur 567, force 160, agilité 10, 3 PT, 2 PM ; une puce de type flash (3 PT, dégâts 32 à 35) qui touche à 10 cases en ligne. Dernier ennemi à 80 PV, aligné, à 12 cases. Toute case à 10 cases ou moins de l'ennemi a un danger de 150. Attendu : le tour 1 retenu avance de 2 cases et tue au flash (`outcome.won` vrai, étape non mortelle). Échoue aujourd'hui (mesuré par la sonde) : l'étape est notée mortelle (−1 005) et le faisceau ne fait rien (1,3).
- **Test 2, commit 1 — victoire incertaine comptée sûre (sens 2).** Force 160, trois étincelles (dégâts 8 à 16, valeur déduite du calcul de la sonde : moyenne 3 × 12 × 2,6 = 93,6 pour un seuil de 93,5) sur un dernier ennemi à 85 PV, depuis une case exposée. Jet minimal : 3 × 21 = 63, sous 85. Attendu : l'étape n'est plus `won`, son exposition est comptée. Échoue aujourd'hui : `won` vrai, exposition 0.
- **Test 3, commit 2 — valeur pondérée.** Même monde que le test 2 : la note de l'étape vaut P × note gagnée + (1 − P) × note exposée, avec P à quelques points de 80,4 % (probabilité exacte de la sonde ; dis la tolérance retenue). Et aux bornes : P = 1 dans le monde du test 1, P = 0 quand le jet maximal ne tue pas. Échoue après le commit 1 seul : la note y est celle de l'issue exposée.
- **Garde-fou.** `tests/book-beam-equivalence.test.mjs` : la notation sans construction donne le même faisceau que la construction complète, avant et après.

## Risques et points d'attention

- **À VÉRIFIER AVANT D'AGIR : la formule ne dit rien des rangs.** La fiche donne une valeur, P × issue gagnée + (1 − P) × issue exposée. Vu à la relecture : le choix ne se fait pas que sur la valeur. Un tour mortel est classé après tout tour qui ne l'est pas, quel que soit son score (`betterStep`, `BookBeam.ts:764-767` ; `selectNodes`, lignes 1899-1902 ; règle écrite dans `BookObjective.ts:68-72`), et depuis la fiche 102 une étape gagnante passe devant les autres. L'étude ne dit pas comment une étape de probabilité entre 0 et 1 entre dans ces deux rangs. Lecture prudente, à défaut d'autre décision : seul P = 1 donne le rang de victoire, et une étape dont le jet raté me laisse sur une case mortelle reste « mortelle » pour le rang ; P n'agit alors que sur le score. Toute autre lecture change l'appétit de risque de l'IA : arrête-toi et pose la question. Un seuil sur P (« jouer si P ≥ x ») est interdit (contrat, section 1).
- **Commit 1, effet attendu.** Les 116 tours `won` sur 1 042 dont le jet n'est pas certain cessent d'être `won` : ils perdent le rang de victoire et retrouvent leur exposition. L'IA devient plus prudente sur ces tours tant que le commit 2 n'est pas là. Dis-le dans la ligne `Stratégie:`.
- **Sept endroits, une règle.** Un endroit oublié donne des tours simulés notés autrement qu'ils ne sont construits : le garde-fou d'équivalence le détecte.
- **Critiques.** La moyenne du livre contient le critique espéré (`criticalFactorOf`) ; le jet minimal n'en contient pas.
- **Coût en opérations.** P est demandé pour chaque candidat qui vise le dernier ennemi, à tous les niveaux. Non mesuré : c'est un critère de fin.
- **Validation en combat.** Sans P dans le journal, on ne peut pas comparer la probabilité annoncée aux mises à mort réussies. Si tu l'ajoutes à la ligne `[Book] chosen`, mets-le sans changer le reste de la ligne : des tests la lisent par motif.
- **Limite du jet minimal.** Il suppose connus les dégâts de base de mes items et les boucliers de la cible ; une vulnérabilité (bouclier négatif) est ramenée à 0 par `itemNet` : le jet minimal reste alors un minorant.
- **Sondes.** `refactoring/sondes/victoire/` : points de départ non maintenus, chemins absolus à adapter. `sure_test.mjs` et `pstats.mjs` importent `world.mjs` et `randworld.mjs`, qui ne sont pas conservés ; `killfail.py` lit un fichier `blocks.pkl` qui ne l'est pas non plus. Seul `killprob.mjs` est autonome.

## Fichiers concernés (prévision)

- `src/Classes/Plannification/CombatBook.ts` (commit 1 : `BookItem`, `bookItemOf`, `withSplashItems`, `keyOf`)
- `src/Classes/Plannification/BookBeam.ts` (commits 1 et 2 : `finishedOf`, `stepOf`, `readClass`, `finisherOf`, `followOf`, notation des tours simulés dans `expandTurn`, `nextState`)
- `src/Classes/Plannification/BookObjective.ts` (commentaires de `TurnOutcome` ; un champ si P passe par l'issue du tour)
- `src/Classes/Plannification/BookPlanner.ts` (seulement si P entre dans le journal)
- `src/Classes/Plannification/TacticalScore.ts` : lu, jamais modifié (repli gelé)
- `tests/combat-book-beam.test.mjs` (tests 1 à 3)
- `tests/book-follow-up.test.mjs` (commit 1 : marge écrite en dur)
- `tests/book-beam-equivalence.test.mjs` (valeurs figées, si elles changent)
- `docs/strategies.md`, `docs/observation-et-faisceau.md`
- `ChangeLog.md`

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `fix(livre): une mise à mort est certaine quand le jet minimal tue` (ajout de la relecture : l'étape intermédiaire du constat change le comportement à elle seule, elle a son commit, avant l'autre)
- `feat(livre): la certitude d'une mise à mort vient du jet`

## Hors périmètre

- Modifier le repli gelé.
- Poser un seuil sur la probabilité de tuer (« jouer si P ≥ x ») : ce serait une règle à côté du score (ajout de la relecture).

## Critères de fin

- Le coût en opérations du calcul est mesuré.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.
- Aucun fichier d'un autre couloir n'est touché. `TacticalScore.ts` fait partie du repli gelé (contrat, section 1) : il n'est pas modifié.
- La réponse finale dit comment une étape de probabilité entre 0 et 1 est classée par les rangs « mortel en dernier » et « gagnant d'abord ».

## À trancher par l'éleveur

Une mise à mort à moins de 100 % depuis une case mortelle (étincelle × 3 à 80 %) : la joue-t-on ? Aujourd'hui oui (marge de 10 % sur la moyenne). La fiche retient la lecture prudente : non s'il existe un autre plan non mortel.

**Recommandation de l'étude.** Garder la lecture prudente de la fiche.

**Décision de l'éleveur (30 novembre 2026).** Recommandation acceptée.

L'agent applique cette décision. Si elle contredit une étape de « Travail demandé », la décision l'emporte et il le dit dans sa réponse.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Script refactoring/sondes/victoire/sure_test.mjs sur dist/, kit réel de Kassbi.
Sens 1 : flash (32 à 35 x 2,6 = 83 à 91) sur un dernier ennemi à 80 PV tue à coup sûr (jet minimal 83), mais la moyenne 87,4 est sous 88. L'étape est notée exposée et mortelle (score -1 005) et le faisceau préfère ne rien faire (1,3). Sur 461 groupes candidats qui tuent sans la marge, 33 tuent pourtant à coup sûr.
Sens 2 : sur 1 042 tours 1 `won` retenus, 116 ont une probabilité exacte de tuer sous 100 % et 39 sous 90 % (spark x 3 sur 85 PV : 80,4 %), alors que `won` annule l'exposition et le caractère mortel.
Archive (refactoring/sondes/victoire/killfail.py) : 4 tours `won` sur 105 ont laissé l'ennemi en vie (55007921 T11, 55055190 T8, 55082496 T12 avec 289 dégâts subis sur 327, 55085297 T5).

</details>
