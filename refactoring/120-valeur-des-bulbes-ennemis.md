---
id: "120"
titre: "Donner une valeur à la mort d'un bulbe ennemi au lieu de l'exclure des cibles"
couloir: FSC
priorite: P3
moteur: fable
reflexion: xhigh
taille: L
depend_de: [109, 119, 04]
parallele_avec_precedente: non
autres_couloirs: [ENN]
decision_eleveur: prise
etat: remplacée
---
# 120 · Donner une valeur à la mort d'un bulbe ennemi au lieu de l'exclure des cibles

| | |
|---|---|
| Moteur | **Fable** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente (119) | Non : même couloir, une fiche à la fois. |
| Dépend de | 109, 119, 04 |
| Débloque | aucune |
| Couloir | FSC — Livre et faisceau (`src/Classes/Plannification/Book*.ts`, `CombatBook.ts`, `AllySupport.ts`, `StrengthBoost.ts`) |
| Priorité | P3 — à décider sur mesures |
| Taille | L (plusieurs sessions) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Une invocation ennemie qui n'a pas pu me toucher n'est jamais visée : c'est un filtre posé à côté du score. Or tuer un bulbe de soutien retire d'un coup les boucliers et boosts qu'il a lancés. Remplacer le filtre par une valeur que le score lit.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

Vocabulaire de cette fiche :

- « le livre » : le plan du tour par faisceau (`planBeam` et `planWithBook`, `src/Classes/Plannification/BookPlanner.ts` ; recherche dans `BookBeam.ts`) ;
- « repli gelé » : `planAct`, c'est-à-dire le plan conjoint (`TacticalPlanner.ts`) puis le plan B (`ReservePlan.ts`) ;
- « invocation » : un bulbe (`isSummon`, `src/Classes/Context/Targets.ts:15-17`) ;
- familles de règles posées à côté du score : famille 1, la règle retire des candidats au faisceau ; famille 2, elle joue à la place du faisceau ; famille 3, c'est une garde de budget.

### Constat 1 — nouveau, trouvé pendant la vérification

Source : vérification « heuristiques », constat nouveau 1.

**Ce qui est établi.** La règle des cibles (`targetEnemies`, `src/Classes/Context/Targets.ts:24-27`) écarte toute invocation ennemie à qui aucun dégât sur moi n'a été attribué, tant qu'un ennemi non invoqué vit. Le livre l'applique dans `bookTargets` (`src/Classes/Plannification/BookPlanner.ts:111-115`) : ces invocations n'entrent pas dans l'état du faisceau, et la ligne `[Book] summons not targeted (never hit me)` le dit (`BookPlanner.ts:141-144`). Or, dans le moteur, la mort d'une entité retire de leurs cibles tous les effets qu'elle a lancés (`state/Entity.java`, `die()`, lignes 1074-1083, relu par GET). Tuer un bulbe de soutien retire donc d'un coup ses boucliers et ses boosts, et coûte 6 PT de réinvocation à l'adversaire. Le score ne peut pas le voir : il ne valorise que les dégâts, la mise à mort et la part de danger d'un mort. C'est une règle de la famille 1 : elle retire du faisceau une cible dont la valeur est réelle.

**Ce que le filtre protège.** Avant lui, le livre tirait sur des bulbes inoffensifs : 7 défaites sur 7 contre des invocateurs et 1 776 dégâts sur des bulbes qui n'avaient jamais touché Kassbi (55080661 : 6 bulbes de 91 PV tués), d'après `docs/strategies.md`, point « Invocations ennemies » (non recompté ici). Le repli gelé avait le même défaut : 623 dégâts et 51 PT sur des bulbes inoffensifs (55082497, 55082504, 55082494). Tests de ce garde-fou : `tests/combat-book-beam.test.mjs:160-175` pour le livre, `tests/summon-targets-fallback.test.mjs` pour le repli.

**Ampleur.** Mesuré : le filtre agit dans 104 tours de 5 combats (55082494, 55082497, 55082499, 55082504, 55084979). Mesuré sur un seul combat, 55082504 (défaite, 38 tours) : le casque du bulbe #4 donne 17 des 73 points de bouclier absolu de Guirum pendant 16 des tours 11 à 35 ; à ces 25 tours le bulbe (91 PV, sans bouclier propre) est à 10 cases de la case de tir de Kassbi, portée de l'étincelle sans ligne de vue ; 7 PT restent inutilisés à 19 de ces tours. Déduit : deux étincelles font environ 62 dégâts bruts, le bulbe meurt en deux tours ; sans son casque, le flash passe de 14 à 31 dégâts nets par tour. Supposé : le gain en combat.

### Constat 2 — confirmé avec corrections, gravité mineure, effort M

Source : vérification « heuristiques », verdict 10 ; constats d'audit : observation-11, livre-preparation-16, carte-danger-15.

**Ce qui est établi.** Le reste de l'inventaire des règles posées à côté du score se classe ainsi :

- (a) la règle des cibles du constat 1 (`Targets.ts:24-27`) : famille 1 ;
- (b) le tir de piège sur le coffre avant le plan (`src/Brain/ChestTrap.ts:113-128`) et l'arme d'ouverture en fin de tour (`src/Brain/BookTurn.ts:105`) : famille 2 ;
- (c) la borne de 4 ennemis visés (`BookPlanner.ts:150-154`, `TACTICAL_LIMITS.enemies`, `TacticalTypes.ts:158`) et le soutien d'allié au tour 1 seulement (`BookBeam.ts:1336`) : gardes de budget, famille 3 ;
- (d) le danger forfaitaire du coffre (`src/Classes/Context/ChestDanger.ts:17-19`), `FLEE_NO_SHOT_WEIGHT` et `IDLE_BOOST_SHOT_WEIGHT` (`BookBeam.ts:62` et `:55`) : ce sont des termes du score, non calibrés, pas des règles hors score.

**Ampleur.** Mesuré : seule (a) a un enjeu chiffré (constat 1). (b) Tir de piège : 4 tours dans 3 combats ; arme d'ouverture : 248 combats, toujours au tour 1, 1 PT pris sur les restes, enjeu nul avec une seule arme utile. (c) `enemies bound` : 0 occurrence dans l'archive ; la borne écarterait le livre à chaque tour d'un combat à 5 cibles ou plus.

## Travail demandé

Un seul commit : `feat(livre): la mort d'un bulbe ennemi a une valeur`. Seul le point (a) du constat 2 est à faire ; (b), (c) et (d) sont hors périmètre.

Les fiches 109 et 119 sont intégrées avant celle-ci (et avec elles 108 et 118) : relis `BookSummonValue.ts` et la lecture des boucliers de la cible tels qu'ils sont alors, pas tels que cette fiche les cite.

1. Lis d'abord les trois lignes « À VÉRIFIER AVANT D'AGIR » de la section « Risques et points d'attention ». Si l'une t'oblige à sortir du périmètre, arrête-toi et propose la version conforme (contrat, section 1).
2. Relis ce que le filtre protège (constat 1) et écris les tests d'abord (section suivante).
3. Dans le livre seulement, garde les invocations ennemies dans l'état du faisceau au lieu de les écarter : `bookTargets` (`BookPlanner.ts:111-115`) et l'état racine (`root.enemies`, ligne 209).
4. Ne change pas la règle `targetEnemies` / `livingTargets` pour ses autres appelants : le repli gelé (`TacticalPlanner.ts:162`, `ReservePlan.ts:172`), l'approche passive tant qu'elle existe (`PassiveApproach.ts:28`) et les ordres d'équipe (`src/Team/TeamOrders.ts:70`). Le repli n'a pas de valeur pour un bulbe : sans le filtre il tirerait de nouveau sur des bulbes inoffensifs.
5. Donne une valeur à la mort d'une invocation ennemie, lue par le score du faisceau. Elle a deux parts :
   - les effets qu'elle a lancés et qui tombent à sa mort. Ils se lisent dans les `effects` des ennemis par leur `caster` (objet ou identifiant : gère les deux formes, voir `types/leekwars.d.ts`), ou dans les `launchedEffects` de l'invocation ;
   - sa valeur moyenne de soutien restante, par un modèle symétrique de `src/Classes/Plannification/BookSummonValue.ts` (survie `BULB_SURVIVAL`, horizon `SUMMON_HORIZON`, taux `BULB_BEHAVIOR`).
6. La valeur est nulle pour une invocation qui n'a lancé aucun effet : c'est elle qui tient le garde-fou d'origine. Les dégâts infligés à une invocation qui n'a pas pu me toucher ne valent donc rien par eux-mêmes ; seule sa mort compte.
7. Garde ce qui existe pour les autres cas : une invocation qui a pu me toucher (`hitMe` vrai) reste une cible entière, et sans ennemi non invoqué vivant les invocations sont des cibles (`Targets.ts:25`).
8. Ne casse ni la victoire ni le progrès : tuer le dernier ennemi non invoqué gagne, même avec des invocations vivantes dans l'état (elles meurent avec leur invocateur : moteur, `die()`, et combat 55080670) ; le progrès se mesure vers les cibles, pas vers l'invocation la plus proche.
9. Ne laisse pas les invocations ajoutées à l'état déclencher la borne `enemies bound` (`BookPlanner.ts:150-154`) : elle doit continuer à compter ce qu'elle compte aujourd'hui. Ne retouche pas la borne elle-même.
10. Remplace la ligne de journal `[Book] summons not targeted` par une ligne qui donne la valeur de chaque invocation de l'état.
11. Écris l'hypothèse de modèle dans `docs/strategies.md` (point « Invocations ennemies ») : un bulbe ennemi se comporte comme la moyenne mesurée de mes bulbes. Mets à jour `docs/observation-et-faisceau.md` (point « Cibles » de la préparation, journal).
12. Mesure le coût : plus d'ennemis dans l'état, donc plus de lectures par case. Lis-le sur la ligne `[Book] ops` et rapporte-le.

## Tests de régression attendus

- **Valeur d'un bulbe de soutien.** `tests/combat-book-beam.test.mjs`, ou un nouveau fichier `tests/enemy-bulb-value.test.mjs` (même monde, classe `Bulb` posée comme aux lignes 160-175). Situation : poireau ennemi sous bouclier absolu 73 dont 17 points viennent d'un effet lancé par un bulbe ennemi qui ne m'a jamais touché ; le bulbe est à portée d'étincelle et tuable ce tour avec mes PT. Attendu : le plan tue le bulbe (cible de l'étape, ou bulbe achevé puis poireau entamé). Échoue aujourd'hui : le bulbe n'entre pas dans l'état du faisceau.
- **Garde-fou du livre.** `tests/combat-book-beam.test.mjs:160-175` (existe). Situation : bulbe de 30 PV sans effet lancé, tuable sans danger, et poireau de 1 000 PV. Attendu, inchangé : la cible est le poireau ; un bulbe qui m'a touché reste une cible ; sans poireau vivant le bulbe est une cible. Passe aujourd'hui, doit passer encore. Si tu dois le réécrire, garde son intention et dis-le.
- **Repli inchangé.** `tests/summon-targets-fallback.test.mjs` (existe) passe sans modification.
- **Victoire.** Dans le fichier du premier test. Situation : dernier poireau ennemi tuable ce tour, un bulbe ennemi vivant dans l'état. Attendu : l'étape qui tue le poireau est une victoire (`outcome.won`). Passe aujourd'hui parce que le bulbe est écarté ; doit passer encore.
- **Borne.** Même fichier. Situation : un poireau ennemi et quatre bulbes qui ne m'ont jamais touché. Attendu : `planBeam` rend un faisceau, sans ligne `enemies bound`. Passe aujourd'hui parce que les bulbes sont écartés ; doit passer encore.

## Risques et points d'attention

- **À VÉRIFIER AVANT D'AGIR : où retirer le filtre.** La fiche cite `Targets.ts:24` comme emplacement. Vu dans le code : `targetEnemies` et `livingTargets` servent aussi au repli gelé (`TacticalPlanner.ts:162`, `ReservePlan.ts:172`), à `PassiveApproach.ts:28` et à `TeamOrders.ts:70`. Les modifier ferait évoluer le repli gelé, ce que le contrat interdit. Le travail se limite donc au livre (`bookTargets`, `BookPlanner.ts`).
- **À VÉRIFIER AVANT D'AGIR : la borne de 4 ennemis.** La fiche range le point (c) hors périmètre parce qu'« un combat à 5 ennemis n'existe pas ». Vu dans le code et l'archive : dès que les invocations entrent dans l'état, la borne les compte (`BookPlanner.ts:150`). Mesuré : 5 lignes `summons not targeted` de l'archive listent 4 bulbes à la fois (combat 55082497), soit 5 ennemis avec le poireau ; le livre serait écarté à ces tours et le repli gelé jouerait. D'où l'étape 9.
- **À VÉRIFIER AVANT D'AGIR : la valeur d'un bulbe sans effet.** La fiche dit à la fois « valeur nulle pour un bulbe sans effet lancé » et « plus sa valeur moyenne de soutien restante ». Les deux ne tiennent ensemble que si le soutien restant n'est crédité qu'à une invocation qui a déjà lancé un effet. C'est la lecture retenue à l'étape 6 ; si tu en retiens une autre, montre que le test du garde-fou passe toujours.
- **Tuer en un tour.** Dans le combat de référence, le bulbe (91 PV) demande deux tours d'étincelles. Une valeur donnée à la seule mort n'apparaît alors qu'au tour simulé suivant : les PV entamés du bulbe doivent rester dans l'état simulé. Le faisceau ne tire sur deux cibles dans le même tour que si la première meurt (`FollowUp`, « achever puis entamer », `BookBeam.ts:1259-1330`) : les « 7 PT restants » du combat ne deviennent pas un tir sur le bulbe après un tir sur le poireau. N'étends pas le générateur ici ; dis ce que cette limite coûte.
- **Victoire et progrès.** Aujourd'hui `won` exige que tous les vivants de l'état meurent (`factsOf`, `BookBeam.ts:476-493` ; `stepOf`, ligne 547) et le progrès vise le vivant le plus proche (`nearestAlive`, lignes 342-350). Avec des invocations dans l'état, les deux se trompent si tu ne les distingues pas (étape 8). Même piège pour la cible d'un plan sans tir (`toPlan`, `BookPlanner.ts:475`, l'ennemi le plus proche) : elle devient l'ordre d'équipe du chef (`src/Brain/BookTurn.ts:109`), qui ne doit pas désigner un bulbe.
- **Tours simulés.** Le modèle de déplacement des ennemis (`mover`, `BookPlanner.ts:296-297` : vers moi par défaut, sinon selon la posture observée) s'appliquera aussi aux invocations de l'état. Un bulbe de soutien n'approche pas forcément : dis l'hypothèse retenue.
- **Constantes.** `BULB_SURVIVAL` et `BULB_BEHAVIOR` sont mesurées sur MES bulbes (17 bulbes dans 7 combats pour la survie, 10 bulbes de soutien dans 3 combats pour les taux, tous posés par l'ancienne règle d'invocation) : petits effectifs. `SUMMON_HORIZON` est un choix de politique, pas une mesure. Les appliquer à un bulbe ennemi est l'hypothèse de modèle de cette fiche.
- **Constat 2.** Faible ; (a) dépend d'un modèle de valeur des bulbes ennemis.
- **Mesure.** Un seul combat archivé (55082504) porte le cas chiffré, et aucun combat archivé ne porte le code actuel (contrat, section 2). Le gain reste supposé tant que ce combat n'est pas rejoué.
- **Documents.** `docs/strategies.md` est à 250 lignes pour un budget de 250 : toute ligne ajoutée se compense en condensant.
- **Sondes.** `refactoring/sondes/heuristiques/bulb_shield.py` (part du bulbe dans le bouclier de la cible, par tour) est un point de départ non maintenu : chemins absolus à adapter, et il lit un fichier `rows.pkl` produit par `counts.py` à partir d'un module `loadlogs` qui n'a pas été conservé. Il ne tourne pas tel quel.

## Fichiers concernés (prévision)

Vérifiés au commit `791ed05`.

- src/Classes/Plannification/BookPlanner.ts — `bookTargets`, état racine, borne, journal (couloir FSC)
- src/Classes/Plannification/BookBeam.ts — état du faisceau, victoire, progrès, valeur de la mort (FSC)
- src/Classes/Plannification/BookSummonValue.ts — modèle symétrique, ou un nouveau fichier voisin s'il clarifie (FSC)
- src/Classes/Plannification/BookObjective.ts — seulement si un terme entre dans `TurnOutcome` (FSC)
- src/Classes/Context/Targets.ts — seulement pour exposer les invocations au livre ; la règle `targetEnemies` ne change pas (couloir ENN)
- tests/combat-book-beam.test.mjs — garde-fou gardé, tests ajoutés
- tests/enemy-bulb-value.test.mjs — nouveau, si les tests ne vont pas dans le fichier ci-dessus
- tests/book-beam-equivalence.test.mjs — valeurs figées, seulement si des scores changent
- docs/strategies.md — point « Invocations ennemies », hypothèse de modèle
- docs/observation-et-faisceau.md — point « Cibles », journal
- ChangeLog.md — une ligne (contrat, sections 3 et 6)

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `feat(livre): la mort d'un bulbe ennemi a une valeur`

## Hors périmètre

- Les points (b), (c) et (d) du second constat : enjeu nul ou combat à 5 ennemis inexistant.
- Précision sur (c) : la borne de 4 ennemis n'est pas retouchée ; le travail veille seulement à ce que les invocations ajoutées à l'état ne la déclenchent pas (étape 9). La tronquer aux 4 cibles les plus proches reste à faire le jour où un combat à 5 poireaux ennemis existera.
- Changer la règle des cibles du repli gelé (`TacticalPlanner.ts`, `ReservePlan.ts`) : il ne reçoit que des corrections de bug.
- Étendre le générateur à un tir sur deux cibles sans mise à mort de la première.

## Critères de fin

- Le garde-fou d'origine du filtre est relu avant de l'ôter : dire ce qu'il protégeait et montrer que le score le couvre.
- Hypothèse de modèle écrite dans `docs/strategies.md` : un bulbe ennemi se comporte comme la moyenne mesurée de mes bulbes.
- Touche `src/Classes/Context/Targets.ts` (couloir ENN).
- La règle des cibles reste inchangée pour le repli gelé : `tests/summon-targets-fallback.test.mjs` passe sans modification.
- La borne `enemies bound` n'écarte pas le livre à cause des invocations ajoutées à l'état.
- Le coût en opérations est mesuré sur la ligne `[Book] ops` et rapporté.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.

## À trancher par l'éleveur

Quand un invocateur a 4 bulbes vivants (vu dans le combat 55082497), le livre doit-il les garder tous dans son état, au prix d'opérations en plus, ou rester borné à 4 ennemis et céder ces tours au repli gelé ? J'ai écrit la première lecture ; elle entame le point (c) déclaré hors périmètre. À confirmer aussi : un bulbe ennemi qui n'a encore rien lancé vaut 0, donc n'est pas visé avant son premier effet.

**Recommandation de l'étude.** Ne lancer cette fiche (P3) qu'après mesures ; d'ici là la borne reste.

**Décision de l'éleveur (30 novembre 2026).** Recommandation acceptée.

L'agent applique cette décision. Si elle contredit une étape de « Travail demandé », la décision l'emporte et il le dit dans sa réponse.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

Chemin : le script nommé ci-dessous (`bulb_shield.py`) est dans `refactoring/sondes/heuristiques/`.

<details>
<summary>Constat 1</summary>

Moteur (state/Entity.java, `die()`, lignes 1078-1083, lu par GET) : à la mort d'une entité, tous les effets qu'elle a LANCÉS sont retirés de leurs cibles. Combat 55082504 (défaite, 38 tours), journal `[Book] summons not targeted (never hit me): puny_bulb #4` ; fight.json (bulb_shield.py) : le casque du bulbe #4 donne 17 des 73 points de bouclier absolu de Guirum pendant 16 des tours 11 à 35. Aux 25 tours 11 à 35, depuis la case de tir de Kassbi, ce bulbe (91 PV, sans bouclier propre) est à 10 cases, portée de l'étincelle sans ligne de vue ; 7 PT restent inutilisés à 19 de ces tours (deux étincelles, environ 62 dégâts bruts : bulbe mort en deux tours). Sans son casque, le flash passe de 14 à 31 nets par tour.

</details>

<details>
<summary>Constat 2</summary>

Inventaire exact à la lecture ; le classement des auditeurs mélange des règles hors score et des termes du score. Recomptes : (a) 104 tours dans 5 combats avec `summons not targeted` ; (b) tir de piège : 4 tours dans 3 combats ; arme d'ouverture : 248 combats, toujours au tour 1, 1 PT pris sur les restes, source « plan » 22 fois et règle de repli 143 fois ; (c) `enemies bound` : 0 occurrence. Non vérifié : le détail « dernière tique d'un poison expiré rend suspects tous les ennemis à portée » d'observation-11.

</details>
