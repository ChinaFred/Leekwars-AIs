---
id: "115"
titre: "Un candidat d'approche dans le faisceau quand aucun tir n'existe"
couloir: FSC
priorite: P2
moteur: fable
reflexion: high
taille: M
depend_de: [105, 107, 114]
parallele_avec_precedente: non
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 115 · Un candidat d'approche dans le faisceau quand aucun tir n'existe

| | |
|---|---|
| Moteur | **Fable** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (114) | Non : même couloir, une fiche à la fois. |
| Dépend de | 105, 107, 114 |
| Débloque | 116, 118, 307 |
| Couloir | FSC — Livre et faisceau (`src/Classes/Plannification/Book*.ts`, `CombatBook.ts`, `AllySupport.ts`, `StrengthBoost.ts`) |
| Priorité | P2 — après les premières mesures |
| Taille | M (une journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Quand aucun tir n'existe ce tour, le faisceau ne garde qu'une case sans tir, choisie sur la seule note du tour : une approche en deux tours à travers le danger n'est jamais explorée. Ajouter au tour 1 un « éclaireur » (le candidat sans tir non mortel de plus grand progrès) et laisser les tours 2 et 3 décider. C'est aussi le préalable de la fiche 307 (approche passive jugée par le score).

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

Chemins abrégés : `BookBeam.ts`, `BookPlanner.ts` et `BookObjective.ts` sont sous `src/Classes/Plannification/`. Les emplacements cités ont été relus dans le code à la relecture de cette fiche. Les sondes citées sont sous `refactoring/sondes/tours-simules/` (voir « Sondes » dans les risques).

### Constat 1 — confirmé avec corrections, gravité moyenne, effort S

Source : vérification « tours-simules », verdict 6 ; constats d'audit : faisceau-2.

**Ce qui est établi.** Quand aucun tir n'existe ce tour, tous les candidats sans tir d'une même variante de boost forment un seul groupe d'actions (`idleGroup`, `BookBeam.ts:1191`). `selectTop` (lignes 774-795) prend d'abord le meilleur de chaque groupe, puis complète par note (`betterStep`, lignes 764-767). Le faisceau ne garde donc au tour 1 qu'une case sans tir : la meilleure sur la seule note du tour, soit 1,25 x progrès - 0,5 x danger avec les poids de Kassbi (`BookObjective.ts`), répétée pour chaque variante de boost. Une case qui coûte plus de 2,5 points de danger par case gagnée n'est jamais développée, quel que soit le tir qu'elle ouvre au tour 2.

Trois limites. Ce « jamais » ne vaut que pour les tours sans tir : dans les tours avec tir, les cinq enchaînements finissent le tour 1 sur plusieurs cases dans 41 % des cas. La fréquence d'abord annoncée venait de mondes artificiels, pas de combats. Et une des corrections d'abord proposées (« un groupe sans tir par case ») ferait perdre les boosts d'ouverture : voir « Hors périmètre ».

**Ampleur.** Journaux : 934 tours récents de Kassbi avec faisceau journalisé (`diversity.py`).

- Mesuré : dans les tours sans tir (291), les cinq enchaînements finissent le tour 1 sur la même case dans 234 cas (80 %).
- Mesuré : 54 tours (5,8 %, 19 combats) sont une attente en lisière : sans tir, case retenue à danger 0 alors que la zone contient du danger, aucun tir prévu sur tout le meilleur enchaînement. Les séries durent 3 tours au plus, l'approche passive prenant le relais (34 plans d'approche passive, 78 « does nothing »). Ce relevé est compatible avec le défaut ; il ne le prouve pas tour par tour.
- Mesuré par sonde, sur le scénario d'approche (ennemi immobile à 12 cases, danger 40 à 10 cases ou moins de lui, 3 PM, portée 6) : avec la largeur 5, total 1,25 et aucun tir en 3 tours ; avec la largeur 60, total 17,31.
- Mesuré par sonde, mondes artificiels (danger en rampe, PV jusqu'à 60) : 70 mondes sur 600 où un faisceau de largeur 40 fait mieux avec un autre tour 1 ; 52 de ces 70 sont des tours avec tir. Ce n'est pas un taux de combat.
- Supposé : le gain en combat.

### Constat 2 — confirmé avec corrections, gravité moyenne, effort L

Source : vérification « tours-simules », verdict 5 ; constats d'audit : objectifs-en-combat-3.

**Ce qui est établi.** Le constat d'origine portait deux affirmations, jugées séparément.

- (a) « Aucun candidat ne mène vers une meilleure case de tir quand un tir faible existe : les tours simulés repartent toujours de la case de repli. » Exagéré. Dans le combat qui servait de preuve (55082502, tour 7), le faisceau a gardé la case de tir, a vu un éclair depuis la case 239 au tour 3 et a joué cette étape : « beam 95.4: [132>132 spark+spark+spark ... danger 72] [152>152 ...] [239>239 flash+spark+spark boost:protein dmg 159.7 danger 91.8] ». Au tour 8 il recule parce que la carte a changé (danger maximal 200,9) et que l'étincelle ne fait plus que 51,8. Ce qui reste vrai, par lecture du code : après un tir, la seule case finale générée en plus est celle de moindre danger (`bestRetreat`, `BookBeam.ts:814-861`) ; « tirer puis avancer » n'est jamais un candidat.
- (b) « Les boucliers de la cible sont lus à leur valeur actuelle à tous les tours simulés, sans durée. » Exact : `shieldOf` lit `enemy.enemy.absoluteShield` de l'entité réelle pour tout `k` (`BookBeam.ts:1135`, employé ligne 1146). La fiche 118 traite ce point, pas celle-ci.

La cause principale du nul 55082502 est ailleurs (déduit) : le score crédite à chaque tour 94 dégâts que l'ennemi soigne ensuite (4 143 infligés et soignés), à danger 0, alors qu'entrer dans la zone coûte 0,5 x 92 à 201. Ce sont la valeur de la victoire (fiche 102) et le crédit du soin ennemi (fiche 113), intégrées avant celle-ci.

**Ampleur.**

- Mesuré (combat 55082502, `f502.py`) : nul en 64 tours, 4 143 dégâts infligés, 68 subis, 540 puis 472 PV, étincelle x3 choisie 54 fois, distance 11 au début de 58 tours, aucune approche passive.
- Mesuré (643 tours récents avec tir, `diversity.py`) : les cinq enchaînements finissent le tour 1 sur plusieurs cases dans 41 % des cas ; « toujours » est faux.
- Mesuré par sonde (`othercell.mjs`) : sur les 36 mondes aléatoires où un faisceau large garde le même groupe d'actions sur une autre case, la case du faisceau large est plus près de l'ennemi 21 fois.
- Non vérifié : « 6 guerres d'usure sur 19 combats non gagnés » dues à ce défaut ; l'attribution est une interprétation. La géométrie rejouée à l'origine pour (b) (ligne de vue seulement depuis une case à 15 PM) n'a pas été refaite.
- Supposé : le gain des deux propositions.

## Travail demandé

Un seul commit : `feat(livre): un éclaireur d'approche au tour 1 du faisceau`. C'est la plus petite modification de la génération des candidats : on ajoute un candidat au faisceau, on ne retire rien, on ne pose aucun seuil. C'est la valeur des tours 2 et 3 qui décide. Ce commit répond au constat 1 et à la partie (a) du constat 2 ; la partie (b) est hors périmètre.

Préalables : les fiches 105 (PT et PM pleins aux tours simulés) et 114 (danger qui suit l'ennemi simulé) sont intégrées. L'éclaireur fait reposer la décision sur le tour 2 : sans elles, il paierait l'entrée dans le danger pour un tir mal prévu. La fiche 107 a réécrit le budget de `runBeam` : relis la fonction, ses lignes ont bougé.

1. Écris les tests de la section suivante et vois échouer le premier.
2. Dans `runBeam` (`BookBeam.ts:1816-1896`), au tour 1 seulement (`k === 0`), après le choix des étapes gardées (`selectTop(sink, width, betterStep)`, ligne 1862), cherche l'éclaireur dans `sink` : l'étape sans tir (`outcome.damage === 0`), non létale, sans boost, sans soin ni bouclier, sans invocation et sans soutien d'allié, de plus grand progrès (`outcome.progress`) ; à progrès égal, celle de moindre danger (`danger`). C'est le classement « danger mis à part » que le code applique déjà aux groupes de tir pour le raffinement (`ceilingOf`, ligne 798).
3. Ajoute-la aux cinq étapes gardées si elle existe, si son progrès est positif et si elle n'y est pas déjà (même `key`). Elle passe par `nextState` comme les autres.
4. À l'issue du niveau 1, garde six nœuds : `selectNodes(next, width + 1)` pour `k === 0` (ligne 1887). Aux niveaux suivants, de nouveau cinq (`width`).
5. Ne change rien d'autre : ni la largeur des autres niveaux, ni `selectTop`, ni les groupes sans tir (`idleGroup`), ni la note d'un tour.
6. Valeurs figées : régénère les compteurs `work` de `tests/book-beam-equivalence.test.mjs` qui changent (variable d'environnement `DUMP_BOOK_BEAM`, fin du fichier) et nomme-les dans le commit. Pendant l'étude, deux changeaient : le cas 11, « hard: two enemies, 7 MP, sight chips, four boosts, walls » (41 030 devient 50 328, le monde le plus lourd), et le cas 12, « hard: two enemies, 6 MP, wounded with shields and heal, duel ». Aucun test de comportement ne changeait : si un autre test casse, arrête-toi et dis-le.
7. Re-mesure le coût sur le code courant, puisque les chiffres ci-dessous datent du commit `791ed05` : unités de travail et nœuds par niveau sur les tests et sur des mondes aléatoires ; opérations si l'outil de la fiche 05 est disponible.
8. Documents, dans le même commit : `docs/observation-et-faisceau.md`, section « Un niveau de recherche = un tour simulé », point 5 « Sélection » (cinq candidats gardés, plus l'éclaireur au tour 1) ; `docs/strategies.md`, section « Livre », en place (250 lignes pour un budget de 250).
9. Incrémente `// file version: N` de `BookBeam.ts` ; une ligne dans `ChangeLog.md`. Le commit ajoute un nœud : dis dans `Stratégie:` l'effet attendu et le coût mesuré.

Cette définition est la variante « a » mesurée pendant l'étude (`patch-scout.mjs`) ; les chiffres qui suivent valent pour elle, sur une copie de `dist/` au commit `791ed05`.

- Nœuds : un nœud de plus au niveau 2 quand l'éclaireur existe et n'est pas déjà gardé ; niveau 3 inchangé.
- Tests existants (16 fichiers, 211 tests, 413 faisceaux), mesuré : 702 157 unités de travail contre 686 824 avant (+2,2 %) ; nœuds par niveau 413 / 1 303 / 946 contre 413 / 1 299 / 946 avant ; aucun test de comportement cassé ; 2 compteurs `work` figés à mettre à jour (étape 6).
- 1 000 mondes aléatoires, mesuré : éclaireur ajouté 258 fois, +4,8 % d'unités de travail, niveau 2 de 5 000 à 5 258 nœuds, total meilleur 8 fois (médiane +31,8), pire 0 fois. Scénario d'approche : 1,25 devient 17,31 (62,63 avec boosts).
- Opérations, déduit des journaux : un nœud du niveau 2 coûte 57 138 opérations en médiane (934 tours), soit environ 1,9 % de la limite par tour où l'éclaireur est ajouté. Quand le budget manque, l'éclaireur est le premier retiré, puisqu'il est le dernier au classement (au commit `791ed05` : `affordable`, lignes 1841-1850 ; après la fiche 107 : la garde par parent).

Ce qu'il ne faut pas faire dans ce commit :

- n'ajoute pas au score un « progrès en distance de marche crédité au prorata des dégâts manquants » : c'est un nouveau terme heuristique, coûteux (un parcours inverse par cible et par tour) et sans mesure de gain. Pour la partie (a) du constat 2, c'est l'éclaireur qui laisse la valeur du tour 2 trancher ;
- n'élargis pas le faisceau à tous les niveaux, n'admets pas les tirs comme éclaireur, ne fais pas « un groupe sans tir par case » : ces trois variantes ont été mesurées et écartées (chiffres sous « Hors périmètre ») ;
- ne porte pas ici les boucliers de la cible dans `SimEnemy` (partie (b) du constat 2) : c'est la fiche 118.

## Tests de régression attendus

Nouveaux tests dans `tests/combat-book-beam.test.mjs` (existe). Les totaux cités viennent du monde de la sonde, dont l'aide n'a pas été conservée. L'aide `world` du fichier de tests équipe aussi une arme de portée 6 : affirme les cases, les tirs et les boosts, et relève les totaux à l'exécution.

- **Approche à travers le danger** (constat 1, et partie (a) du constat 2). Situation : moi en (2,5), 10 PT, 3 PM, une puce de dégâts de portée 6 ; ennemi immobile en (14,5), 1 000 PV (`approaching: () => false`) ; sa part de danger vaut 40 à 10 cases ou moins de lui ; profondeur 3. Attendu : le meilleur enchaînement finit le tour 1 en (5,5) et tire au tour 2 (total 17,31 dans la sonde). Échoue aujourd'hui : tour 1 en (3,5), aucun tir en 3 tours, total 1,25.
- **Ouverture avec boosts.** Situation : moi en (2,5), 3 PM ; ennemi à 14 cases, en (16,5), qui avance de 4 PM ; aucun danger ; protéine (durée 3) et motivation prêtes ; aucun tir possible au tour 1 ; profondeur 3. Attendu : le tour 1 garde ses boosts et le total ne baisse pas (122,41 dans la sonde, avant comme après). Ce test passe déjà aujourd'hui : il protège contre la variante « un groupe sans tir par case », qui fait tomber le total à 102,63 et retire les boosts du tour 1.
- **Six nœuds, puis cinq** (test proposé à la relecture). Sur le premier monde : quand l'éclaireur est ajouté, le niveau 2 développe six nœuds (`result.levels[1].nodes`) et le faisceau rendu garde cinq enchaînements.
- **Pour mémoire, partie (b) du constat 2** (fiche 118, à ne pas écrire ici). Cible dont le bouclier absolu expire avant mon tour suivant : le combo du tour 2 simulé doit être lu sans bouclier (dégâts nets supérieurs à ceux du tour 1), et la case finale du tour 1 doit permettre ce combo.

## Risques et points d'attention

- **Entrée payée sans toucher.** L'éclaireur entre dans le danger au tour 1 pour un tir promis au tour 2. Tant que le danger des tours simulés est figé et que la prévision de tir est fausse une fois sur quatre (mesuré avant les fiches 105 et 114), il peut payer l'entrée sans toucher. D'où l'ordre : après les fiches 105 et 114. À regarder dans les prochains combats : tours sans tir suivis d'un tir au tour d'après, dégâts subis sur ces tours, part des attentes en lisière (5,8 % des tours avant).
- **Budget.** Un nœud de plus dans des tours déjà chargés : 18 tours récents sur 934 sont au-dessus de 80 % des opérations.
- **Fiche 107.** Deux points relevés à la relecture. La garde du budget par parent remplace `affordable` : vérifie que l'éclaireur reste le dernier parent développé. Et la fiche 107 saute un niveau quand tous les nœuds partagent le même tour 1 : avec un éclaireur dans le faisceau, ce n'est plus le cas, et ces tours ouvriront le niveau 2 au lieu de le sauter. Fréquence et coût non mesurés : rends-les. Repère : dans 80 % des tours sans tir, les cinq enchaînements finissaient le tour 1 sur la même case, mais pas forcément avec les mêmes actions.
- **Profondeur 1.** Quand seul le niveau 1 est atteint, le faisceau rendu peut compter six nœuds. Vérifie ce que lisent `planWithBook` et le journal (`[Book] beam`, « les 5 suites gardées » dans `docs/observation-et-faisceau.md`), et dis ce que tu as choisi.
- **Approche en trois tours.** Elle demanderait le même ajout au niveau 2 : non mesuré. Ne l'ajoute pas ici.
- **Chiffres datés.** Tous les coûts de cette fiche ont été mesurés sur le commit `791ed05`, sans les fiches 104 à 114. Re-mesure (étape 7).
- **Partie (b) du constat 2, pour mémoire** (fiche 118). Une table de combos par valeur de bouclier, donc plus de tables et d'opérations (non mesuré) ; un ennemi qui relance son bouclier rend la prévision optimiste.
- **Sondes.** Points de départ non maintenus, chemins absolus à adapter, tous sous `refactoring/sondes/tours-simules/` : `patch-scout.mjs` (le correctif d'essai, variantes « a » et « b »), `scout.mjs` (scénario d'approche et mondes aléatoires), `percell.mjs` (ouverture avec boosts), `othercell.mjs`, `diversity.py`, `f502.py`. Scripts non conservés : `approach.mjs` et `classify.mjs` ; l'aide `world.mjs`, les copies de `dist/` (A, P2, P3) et le fichier intermédiaire `turns.pkl` non plus.

## Fichiers concernés (prévision)

- `src/Classes/Plannification/BookBeam.ts` (`runBeam` ; commentaire d'en-tête du faisceau, lignes 19-27)
- `tests/combat-book-beam.test.mjs` (nouveaux tests)
- `tests/book-beam-equivalence.test.mjs` (compteurs `work` figés des cas 11 et 12)
- `docs/strategies.md`
- `docs/observation-et-faisceau.md`
- `ChangeLog.md`

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `feat(livre): un éclaireur d'approche au tour 1 du faisceau`

## Hors périmètre

- Le « progrès au prorata des dégâts manquants » : nouveau terme heuristique, écarté.
- Retirer l'approche passive : fiche 307.
- La partie « boucliers adverses » du second constat : fiche 118.
- Pour mémoire, ce que la fiche 118 reçoit de la partie (b) : porter dans `SimEnemy` les boucliers de la cible avec leurs tours restants (effets de l'entité : type, valeur, tours) et résoudre la table du tour `k` avec le bouclier restant. Modèle exact du moteur, sans seuil, à faire après les corrections de modèle des tours simulés.
- Élargir le faisceau d'un nœud à tous les niveaux (première proposition) : +8,1 % d'unités de travail sur les tests, +12 % sur les mondes aléatoires, 14 tests cassés. Écarté.
- Admettre aussi les tirs comme éclaireur (étape non létale de plus grand progrès, qui couvrirait « tirer d'ici puis mieux tirer de plus près ») : +7,3 % sur les tests, 177 nœuds de plus au niveau 2, 32 totaux meilleurs et 1 pire sur 1 000 mondes, 12 tests de compteurs cassés dont un test de réserve du chef (`tests/team-plans.test.mjs`, 15e test). Non retenu ici.
- « Un groupe sans tir par case » : en ouverture avec protéine et motivation prêtes, le total passe de 122,41 à 102,63 et les boosts quittent le tour 1. À note égale, `betterStep` garde le moins de PT, donc la variante sans boost ; or 87 tours 1 réels sur 99 sont « sans tir + boost ». Rejeté.
- La valeur de la victoire et le crédit du soin ennemi, causes principales du nul 55082502 : fiches 102 et 113.
- La pénalité de fuite sans tir (`penalizeFleeNoShot`) : la fiche 101 renvoie la décision de la supprimer à « la fiche 115 », mais aucun constat de cette fiche ne la traite. Ne pas y toucher ici.

## Critères de fin

- Coût mesuré : environ 57 000 opérations par tour attendues (un nœud de plus au niveau 2).
- Le coût est re-mesuré sur le code courant (les chiffres de l'étude valent pour le commit `791ed05`), en unités de travail et en nœuds par niveau ; en opérations si l'outil de la fiche 05 est disponible.
- Les compteurs `work` régénérés de `tests/book-beam-equivalence.test.mjs` sont nommés dans le commit ; aucun test de comportement existant ne change.
- Aucun fichier d'un autre couloir n'est touché.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.

## À trancher par l'éleveur

La suppression de la pénalité de fuite sans tir (`penalizeFleeNoShot`), que la fiche 101 renvoie à la fiche 115, n'est portée par aucune fiche. L'éleveur la veut-il, et dans quelle fiche ?

**Recommandation de l'étude.** La décider avec la fiche 307, une fois l'approche portée par le score.

**Décision de l'éleveur (30 novembre 2026).** Recommandation acceptée.

L'agent applique cette décision. Si elle contredit une étape de « Travail demandé », la décision l'emporte et il le dit dans sa réponse.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

LECTURE : BookBeam.ts:1191 (un groupe sans tir par variante), :774-795 (`selectTop` : le meilleur de chaque groupe, puis les suivants par note), :764-767 (`betterStep`).
SCRIPT, refait sur la copie A de dist (approach.mjs de l'auditeur, puis scout.mjs) : ennemi immobile à 12 cases, danger 40 à 10 cases ou moins, 3 PM, portée 6. Largeur 5 : total 1,25, aucun tir en 3 tours. Largeur 60 : 17,31. classify.mjs relancé : 70 mondes sur 600 où un faisceau de largeur 40 fait mieux avec un autre tour 1 ; mais 52 de ces 70 sont des tours AVEC tir. C'est un taux de mondes artificiels (danger en rampe, PV jusqu'à 60), pas un taux de combat.
JOURNAUX (diversity.py, 934 tours récents de Kassbi avec faisceau journalisé) :
- tours sans tir (291) : les cinq enchaînements finissent le tour 1 sur la MÊME case dans 234 cas (80 %) ;
- 54 tours (5,8 %, 19 combats) sont « sans tir, case retenue à danger 0 alors que la zone contient du danger, aucun tir prévu sur tout le meilleur enchaînement » ; séries de 3 tours au plus, l'approche passive prenant le relais (34 plans d'approche passive, 78 « does nothing ») ;
- tours avec tir (643) : plusieurs cases finales dans 41 % des cas ; l'approche n'y est donc pas « jamais explorée » (voir 55082502, tour 7).
PROPOSITION, partie 2 (« un groupe sans tir par case ») : sondée sur la copie P3 (percell.mjs). Ouverture avec protéine et motivation prêtes : le total passe de 122,41 à 102,63 et les boosts quittent le tour 1. Cause : à note égale, `betterStep` garde le moins de PT, donc la variante sans boost. Or 87 tours 1 réels sur 99 sont « sans tir + boost ». À rejeter.

</details>

<details>
<summary>Constat 2</summary>

FAITS du combat 55082502, refaits (f502.py) : nul en 64 tours, 4 143 dégâts infligés, 68 subis, 540 puis 472 PV, étincelle x3 choisie 54 fois, distance 11 au début de 58 tours, aucune approche passive.
(a) CONTREDIT EN PARTIE par le journal du tour 7 de ce combat : « beam 95.4: [132>132 spark+spark+spark ... danger 72] [152>152 ...] [239>239 flash+spark+spark boost:protein dmg 159.7 danger 91.8] ». Le faisceau a gardé la case de tir (pas le repli), a vu un éclair à la case 239 au tour 3, et a joué cette étape. Au tour 8 il recule parce que la carte a changé (danger maximal 200,9) et que l'étincelle ne fait plus que 51,8. Mesure sur 643 tours récents avec tir (diversity.py) : les cinq enchaînements finissent le tour 1 sur plusieurs cases dans 41 % des cas ; « toujours » est faux.
Ce qui reste vrai, par lecture : après un tir, la seule case finale générée en plus est celle de moindre danger (`bestRetreat`, BookBeam.ts:814-861) ; « tirer puis avancer » n'est jamais un candidat. othercell.mjs, sur les 36 mondes aléatoires où un faisceau large garde le même groupe d'actions sur une autre case : la case du large est plus PRÈS de l'ennemi 21 fois.
Cause dominante du nul, déduite : le score crédite chaque tour 94 dégâts que l'ennemi soigne ensuite (4 143 infligés et soignés), à danger 0 ; entrer dans la zone coûte 0,5 x 92 à 201. C'est le défaut « la victoire n'a pas de valeur » d'un autre lot.
(b) LECTURE : `shieldOf` lit `enemy.enemy.absoluteShield` de l'entité réelle pour tout k (BookBeam.ts:1135, 1146). Exact. La géométrie rejouée par l'auditeur (ligne de vue seulement depuis une case à 15 PM) n'a pas été refaite.

</details>
