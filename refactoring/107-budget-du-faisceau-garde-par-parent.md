---
id: "107"
titre: "Budget du faisceau : garde par parent, niveau partiel gardé, fin de la règle des 30 %"
couloir: FSC
priorite: P1
moteur: fable
reflexion: high
taille: M
depend_de: [106]
parallele_avec_precedente: non
etat: a-faire
---
# 107 · Budget du faisceau : garde par parent, niveau partiel gardé, fin de la règle des 30 %

| | |
|---|---|
| Moteur | **Fable** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (106) | Non : même couloir. |
| Dépend de | 106 |
| Débloque | 108, 117 |
| Couloir | FSC — Livre et faisceau (`src/Classes/Plannification/Book*.ts`, `CombatBook.ts`, `AllySupport.ts`, `StrengthBoost.ts`) |
| Priorité | P1 — à faire d'abord |
| Taille | M (une journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Un niveau du faisceau coupé en cours est jeté en entier (1,64 M d'opérations perdues dans le seul cas récent) et une règle périmée (30 % dépensés) empêche le 3e tour simulé dans 19 tours sur 20 arrêtés à la profondeur 2. Garder le travail déjà fait, puis retirer la règle des 30 %, sauter un niveau qui ne peut pas changer le tour joué, et donner une marge absolue aux poireaux à 1 M.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

### Constat 1 — confirmé avec corrections, gravité moyenne, effort M

Source : vérification « budget-recherche », verdict 2 ; constats d'audit : mesures-ops-5, faisceau-5.

**Ce qui est établi.** La marge 0,55 sous-estime le coût d'un nœud du niveau suivant (rapport mesuré niveau 3 / niveau 2 par nœud : médiane 0,91, p90 1,41, max 3,37) et un niveau coupé en cours est jeté en entier. Mais recalibrer la marge ne corrige pas le seul cas récent journalisé : il faut une garde par parent à l'intérieur du niveau et garder le niveau partiel.

**Ampleur.** MESURÉ : 1 niveau coupé sur 443 tours récents de Kassbi (0,2 %), 1,64 M ops perdues ce tour-là ; 33 sur 910 tours avant 51a215f. Rare aujourd'hui parce que le budget est rarement tendu ; devient le cas courant dès qu'on élargit la recherche ou qu'on retire la règle des 30 %. Le code du cas mesuré (bulbes simulés dans le faisceau) a été réécrit depuis : fréquence actuelle non mesurée.

### Constat 2 — confirmé avec corrections, gravité mineure, effort S

Source : vérification « budget-recherche », verdict 3 ; constats d'audit : mesures-ops-4.

**Ce qui est établi.** `deepenOk` (30 % des ops dépensées depuis la création du budget, `prepare` compris) est la cause de 19 des 20 tours de Kassbi arrêtés à la profondeur 2 dans les versions 51a215f à c7da0ca. C'est un garde de budget périmé, pas une règle tactique, et son retrait n'est sûr qu'après la garde par parent.

**Ampleur.** MESURÉ : 4,3 % des tours (19 sur 443) perdent le 3e tour simulé. DÉDUIT : le niveau 3 change le tour 1 de la profondeur 2 dans 10,9 % des mondes simulés, soit environ 0,5 % des tours réellement touchés. Version actuelle : non mesuré.

### Constat 3 — confirmé avec corrections, gravité mineure, effort S

Source : vérification « budget-recherche », verdict 4 ; constats d'audit : faisceau-11.

**Ce qui est établi.** Quand tous les nœuds à développer partagent le même tour 1, un niveau de plus ne peut pas changer le plan joué. Vrai par construction, mais l'économie est plus petite qu'annoncée, et nulle tant que les opérations libérées ne sont pas réinvesties.

**Ampleur.** DÉDUIT : 12 à 19 % des tours × 26 à 30 % du tour = 3 à 6 % des opérations, sans effet sur les décisions. Le majorant de l'auditeur (42 % × 30 %) est environ trois fois trop haut.

### Constat 4 — confirmé, gravité mineure, effort S

Source : vérification « bulbes-compteur », verdict 6 ; constats d'audit : execution-repli-budget-8, mesures-ops-12.

**Ce qui est établi.** La marge laissée après la recherche est une part du maximum (5 %), alors que le dépassement de la garde et la fin de tour coûtent un nombre d'opérations à peu près fixe : à 1 000 000 d'ops, 5 % (50 000) est du même ordre que ce coût. Précision : la somme de 65 000 à 73 000 additionne deux maxima de tours différents ; le pire tour réel est à 61 958.

**Ampleur.** MESURE pour les coûts absolus (sur des poireaux à 2 et 3 M). HYPOTHESE pour 1 M : jamais observé, 0 coupure au plafond sur 286 tours. Sans effet sur Kassbi (3 M : marge 150 000).

## Travail demandé

**Pour le constat 1.** Dans `runBeam`, pour k ≥ 1 : (1) avant chaque parent après le premier, arrêter le niveau si `remainingOps()` est inférieur au coût du nœud le plus cher déjà développé dans ce niveau (premier parent : coût par nœud du niveau précédent × 1,0) ; (2) dans le `catch`, si au moins 2 parents sont complets, tronquer `next` à leurs enfants, `beam = selectNodes(next, width)`, `reached = k + 1` ; avec un seul parent complet, garder le niveau précédent ; (3) NODE_COST_MARGIN ne sert plus qu'au premier parent. Mettre à jour docs/observation-et-faisceau.md (phrase sur la marge) et le sens du `!` dans la ligne `[Book] ops`.

**Pour le constat 2.** Supprimer `deepenOk` et BOOK_DEEPEN_FRACTION une fois la garde par parent et le niveau partiel en place. Ne pas relever le seuil à 0,5 : ce serait garder une constante non mesurée.

**Pour le constat 3.** Dans `runBeam`, après le découpage par le budget : si les nœuds à développer ont tous le même `steps[0].key` (un seul nœud compris), ne pas ouvrir le niveau et journaliser `skipped level N: unanimous turn 1`. À livrer avec la garde par parent : seul, il n'apporte rien.

**Pour le constat 4.** Plafond de recherche = min(SEARCH_GLOBAL, 1 - 100 000 / max) dans searchGlobalCap (et operationsCeiling qui le lit) : 0,90 à 1 M, 0,95 inchangé à 2 et 3 M. 100 000 = pire tour mesuré (62 000) + garde d'exécution à 1 M (environ 20 000) + marge. Paramètre de budget, pas une règle tactique.

## Tests de régression attendus

- **Constat 1.** System factice dont les opérations franchissent le plafond pendant le 3e parent du niveau 3 : résultat de profondeur 3 construit sur 2 parents (profondeur 2 aujourd'hui). Second cas : coût par nœud qui double au niveau 3 ; le niveau s'arrête avant le parent qui ne tient plus, sans ligne `SEARCH CUT … operations reserve`.
- **Constat 2.** Budget factice à 45 % dépensés après le niveau 2, avec un reste qui couvre 5 nœuds au coût mesuré : profondeur 3 atteinte (profondeur 2 aujourd'hui).
- **Constat 3.** Monde où les 5 nœuds partagent le tour 1 après le niveau 2 : profondeur 2 et même plan que le faisceau de profondeur 3 ; monde non unanime : profondeur 3 inchangée.
- **Constat 4.** tests/search-reserve.test.mjs : searchGlobalCap() vaut 0,90 avec maxOperations 1 000 000 et 0,95 avec 3 000 000 ; le livre lève BookCut à 900 000 sur un monde à 1 M.

## Risques et points d'attention

- **Constat 1.** Quatre tests échouent avec une marge de 1,0 (mutation refaite) : « heavy turn: 2.0 x the measured node cost… », « fight 55027536… » et deux tests de réserve du chef ; ils sont à réécrire. Un niveau partiel ne compare que les meilleurs parents (même biais que la borne actuelle). Les scripts d'analyse qui lisent le `!` changent de sens.
- **Constat 2.** Retiré seul, il rouvre le cas 55085491 tour 1 (niveau ouvert, coupé, jeté, tour fini à 96,7 %). Le test « the book may open its 3rd turn while it has spent less than 30 %… » échoue (mutation refaite) et doit être réécrit.
- **Constat 3.** `TacticalPlan.later` (arme équipée pour la suite) et le score journalisé viennent alors de la profondeur 2. Les valeurs figées de book-beam-equivalence changent pour les cas unanimes (travail × 0,90 sur les 13 cas).
- **Constat 4.** Poireautecteur perd 5 points d'un plafond qu'il n'a jamais approché. Aucun pour Kassbi.

## Fichiers concernés (prévision)

- src/Classes/Plannification/BookBeam.ts (`runBeam`)
- src/Classes/Plannification/BookBudget.ts
- src/Toolbox/Budgets.ts
- tests/
- docs/observation-et-faisceau.md
- docs/strategies.md

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `fix(livre): garde par parent et niveau partiel gardé quand le budget coupe`
- `fix(livre): retire la règle des 30 % qui fermait le 3e tour simulé`
- `perf(livre): saute un niveau quand tous les nœuds partagent le même tour 1`
- `fix(budget): marge absolue de 100 000 opérations sous le plafond de recherche`

## Hors périmètre

- Élargir le faisceau : fiche 117.
- Recalibrer seulement la marge 0,55 : ne corrige pas le cas mesuré.

## Critères de fin

- Ordre des commits imposé : la règle des 30 % ne se retire qu'après la garde par parent.
- Le sens du `!` dans la ligne `[Book] ops` est mis à jour dans `docs/observation-et-faisceau.md`.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Recalcul sur les niveaux complets (stats.py) : Kassbi 51a215f à c7da0ca, niveau 3 / niveau 2 par nœud n = 423, p10 0,55, médiane 0,91, p90 1,41, max 3,37, au-dessus de 0,55 dans 90 % des tours ; niveau 2 / racine n = 443, médiane 0,84, p90 1,52 ; Poireautecteur : médianes 1,18 et 0,91. Niveaux marqués coupés dans l'archive : 34 (19,56 M ops), dont 33 avant 51a215f et 1 depuis (combat 55085491 tour 1, `3:5n/1638962!`, tour fini à 96,7 %). Lecture de BookBeam.ts:1871-1883 : pour k ≥ 1 rien n'est gardé. Cas 55085491 tour 1 refait à la main : à l'ouverture du niveau 3 il restait environ 1,61 M ops et un nœud du niveau 2 avait coûté 171 890 ; les 5 nœuds sont ouverts avec une marge de 0,55 (17 possibles), de 1,0 (9) comme de 1,5 (6) ; il aurait fallu au moins 1,88. La proposition de mesures-ops-5 (1,0, puis 1,5 quand le reste est court) n'aurait donc rien évité. Sonde anytime.mjs (1 500 mondes Kassbi, coupure simulée après i parents du niveau 3) : niveau partiel gardé = borne `affordable` de même taille dans 6 000 cas sur 6 000 ; gardé après 1 parent : 0 des 164 tours que le niveau 3 change est corrigé ; après 2 : 34 % ; 3 : 65 % ; 4 : 84 % ; 2 à 4 tours dégradés sur 1 336.

</details>

<details>
<summary>Constat 2</summary>

Recompté : 20 tours à profondeur 2 sur 443, 19 avec `cause=deepen fraction`, 1 coupure au plafond global ; ces 19 tours finissent entre 37 et 68 % des ops, médiane 47,4 % ; avec un niveau 3 estimé à 0,84 fois le niveau 2, 17 sur 19 tiennent sous 95 % (15 à 1,0 ; 12 à 1,41). Faisceau seul sous 30 % : 7 tours, dont 5 avec un `prepare` de 220 à 453 k et 2 à la limite (17 k et 40 k). Lecture : BookBudget.ts:79 et BookPlanner.ts:169, le budget naît avant `prepare`. Corrections : 15 des 19 tours sont de la version 51a215f (plafonds à 80 %) et 3 de la version à bulbes simulés, réécrite depuis ; sur 55085491 tour 2, `affordable` à 0,55 aurait ouvert 5 nœuds avec un reste de 1,22 M pour un niveau qui en aurait coûté 1,18 à 1,30 M : fin de tour vers 95 %, ou niveau coupé et jeté.

</details>

<details>
<summary>Constat 3</summary>

Lecture : BookPlanner.ts:375-388 ne lit que `steps[0]` (et `laterOf`, l. 445, pour l'arme des tours suivants) ; les nœuds d'un niveau descendent tous du faisceau précédent. Sonde unanim.mjs relancée : 115 mondes unanimes sur 600 après le niveau 2, 0 tour 1 changé, 10,8 % des unités de travail. Ma sonde (2 000 mondes Kassbi, arrêt ajouté dans la copie de dist/) : 231 arrêts (11,6 %), 0 tour 1 changé, 4 % d'unités en moins. Journaux recomptés : faisceau final unanime dans 161 tours sur 403 pour Kassbi (40 %) et 132 sur 277 pour Poireautecteur ; ce n'est qu'un majorant : dans mes mondes, 38,0 % d'unanimité finale pour 11,6 % après le niveau 2. Cas voisin trouvé : un niveau ouvert sur un seul parent (`affordable` = 1, BookBeam.ts:1842) ne change jamais le tour 1 (0 sur 164 dans anytime.mjs) ; 2 lignes `beam nodes bound (5 > 1)` dans l'archive.

</details>

<details>
<summary>Constat 4</summary>

Recalcul (opsdist.py) sur les 443 journaux : 26 coupures `operations reserve (global cap)` (18 à 2 M, 8 à 3 M ; 25 au plafond 0,80, 1 à 0,95). Dépassement à la détection : médiane 7 256, 9e décile 24 285, maximum 29 685. Opérations entre la coupure et la ligne `Operations:` : médiane 25 393, 9e décile 33 586, maximum 35 913. Pire tour : 55031486, 29 685 + 32 273 = 61 958. Garde d'exécution (ExecutionBudget.ts:36) : reste > 1 % + 2 x plus gros segment. A 1 M, coupure avec un dépassement de 24 000 ou plus : il reste environ 20 000 pour une exigence d'environ 20 000 : AUCUNE action n'est jouée (tour perdu), pas seulement un plan tronqué. Avec le livre, les 286 tours à 1 M (Poireautecteur) culminent à 62,2 % ; les tours à 1 M au-dessus de 75 % (29, dont 98,0 % au combat 54942202) sont tous antérieurs au livre.

</details>
