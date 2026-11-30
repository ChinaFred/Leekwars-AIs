---
id: "113"
titre: "Le soin simulé de l'ennemi ne rend plus l'attente rentable"
couloir: FSC
priorite: P1
moteur: fable
reflexion: high
taille: M
depend_de: [102, 04]
parallele_avec_precedente: non
autres_couloirs: []
decision_eleveur: non
etat: en-cours
---
# 113 · Le soin simulé de l'ennemi ne rend plus l'attente rentable

| | |
|---|---|
| Moteur | **Fable** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (112) | Non : même couloir, une fiche à la fois. |
| Dépend de | 102, 04 |
| Débloque | aucune |
| Couloir | FSC — Livre et faisceau (`src/Classes/Plannification/Book*.ts`, `CombatBook.ts`, `AllySupport.ts`, `StrengthBoost.ts`) |
| Priorité | P2 — après les premières mesures |
| Taille | M (une journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Les PV que l'ennemi regagne par soin simulé sont crédités de nouveau comme dégâts utiles aux tours suivants : plus l'ennemi se soigne, plus attendre vaut. Ne créditer que les PV que l'ennemi avait au tour réel.


## Ajout du 30 novembre 2026 : ce que les combats de J1 montrent

L'analyse des 19 combats de J1 (agent `stratege`) élargit cette fiche. Contre un soigneur, le score compte les dégâts **bruts** :
le terme attack vaut `w.attack * o.damage` (`BookObjective.ts`), et le soin ennemi simulé ne sert qu'aux PV simulés, donc à la
mise à mort. Une pique de 94 contre un soin de 79 est créditée 94 à chaque tour, alors qu'elle n'avance que de 15 PV.

- **Mesuré.** 55102661 (nul en 64 tours contre Arcasaur) : 5 366 dégâts infligés, 4 941 soignés (92 %) ; du tour 3 au tour 49,
  `[Book] chosen: [460>460 spark+spark+spark dmg 93.9 … danger 100.8 s 68.7]` avec `enemy heal per simulated turn: Arcasaur #1 79.0`,
  312 PM inutilisés sur 320. 55102869 (nul) : 2 056 contre 1 952. 55102865 (défaite) : 1 752 contre 1 060. Même chose sous `7ed890c`
  (55098052 : 2 318 contre 2 202). J1 n'est pas en cause.
- **Correction à faire avec celle de la mission** : le terme attack d'un tour vaut la baisse nette des PV de la cible après sa
  phase de soin simulée (dégâts utiles moins PV regagnés, plafonnés aux PV manquants : `nextState` calcule déjà ce nombre). Une
  correction du modèle lu par le score, sans seuil.
- **Test de régression attendu** : cible de 447 PV, soin simulé de 79, pique sans ligne de vue de 94 depuis une case sûre, salve de
  257 possible au tour suivant après un déplacement. Aujourd'hui la pique ; après, le placement puis la salve.
- **Risque** : un soin attendu surestimé rend tout tir nul et Kassbi attend ; un nul de 64 tours peut devenir une défaite. Mesurer
  sur le banc de rejeu avant de livrer.
- **Indicateurs en combat** : nombre de nuls et de combats de 40 tours ou plus (2 sur 19 avec J1) ; part des dégâts reprise par le
  soin adverse.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

Chemins abrégés : `BookBeam.ts`, `BookPlanner.ts` et `BookObjective.ts` sont sous `src/Classes/Plannification/` ; `BookTurn.ts` sous `src/Brain/`. Les emplacements cités ont été relus dans le code à la relecture de cette fiche.

### Constat 1 — confirmé avec corrections, gravité moyenne, effort M

Source : vérification « victoire », verdict 3 ; constats d'audit : combats-equipe-2.

**Ce qui est établi.** À chaque phase adverse simulée, un ennemi vivant regagne son soin attendu, plafonné à ses PV max (`nextState`, `BookBeam.ts:1747-1756`, ligne 1752 ; le soin vient de `env.enemyHeal`, branché sur `EnemyMemory.expectedHeal` par `BookTurn.ts:87`). Les tours simulés suivants lisent ces PV comme les autres : les dégâts utiles sont plafonnés par les PV de la cible, soin compris, et la prime de mise à mort porte sur ces dégâts. Les PV regagnés sont donc crédités une seconde fois. Plus l'ennemi se soigne, plus attendre vaut : tuer maintenant vaut 1,5 × PV ; attendre puis tuer vaut 0,6 × 1,5 × (PV + soin). Attendre l'emporte dès que le soin dépasse 2/3 des PV restants (exact à deux tours ; 0,75 à trois).

Le calcul des dégâts utiles existe en double : dans `stepOf` (`BookBeam.ts:607-612`) et dans la notation des tours simulés d'`expandTurn` (`readClass`, lignes 1214-1218 ; `followOf`, lignes 1316-1326).

Le rang de victoire (fiche 102, intégrée avant celle-ci) règle le cas du dernier ennemi tuable avec la marge. Il ne règle pas le reste : mise à mort sans marge, ennemi secondaire, attente face à un soigneur.

Demande annexe, exacte : la ligne de journal `[Book] unchosen with more damage: … reason: lower score (19.5 < -15.5)` compare deux scores d'étape du tour 1 (`unchosen`, `BookPlanner.ts:427-442`, ligne 440), alors que le choix se fait sur le total de l'enchaînement. Le plan écarté peut avoir le meilleur score d'étape : la ligne écrit alors une inégalité fausse.

**Ampleur.**

- Mesuré (archive) : 8 des 45 combats joués depuis l'introduction du soin simulé ont un ennemi soigneur ; les 2 refus certains de mise à mort de l'archive viennent de là.
- Mesuré par sonde, sur une copie de `dist/` qui porte déjà le rang de victoire (`refactoring/sondes/victoire/heal_inflation.mjs`) : sur 4 290 états à soin ennemi simulé sans victoire possible au tour 1, 165 (3,8 %) infligent moins de dégâts au tour 1 que le même état sans soin (22,6 de moins en moyenne). Exemples : une mise à mort sans marge remplacée par un boost (ennemi à 60 PV, soin 111 : 93,9 contre 90,0) ; un ennemi secondaire à 5 PV épargné jusqu'à ce qu'il remonte à 33 PV.
- Nul contre un ennemi sans puce de soin.
- Supposé : le gain en combat.

## Travail demandé

Un seul commit : `fix(livre): les PV regagnés par soin ennemi ne valent plus des dégâts`. C'est une correction du modèle que le score lit ; aucun seuil.

Préalables : la fiche 102 (rang de victoire) est intégrée, pas avant ; le banc de la fiche 04 existe. Aucune variante de ce correctif n'a été validée pendant l'étude, et le changement modifie le jeu contre tout soigneur : tu choisis la variante, tu la mesures, tu rends le chiffre.

1. Écris les tests de la section suivante et vois échouer celui du soigneur.
2. Principe à tenir : le crédit de dégâts et la prime de mise à mort d'un tour simulé ne portent que sur les PV que l'ennemi avait au tour réel. Les PV regagnés par le soin simulé restent à retirer pour le tuer, mais ne rapportent rien.
3. Porte l'information dans l'état simulé. `SimEnemy` (`BookBeam.ts:64`) ne garde que la case et les PV : il doit dire quelle part de ses PV vient du soin simulé, ou ce qu'il reste à créditer de ses PV du tour réel. `nextState` (lignes 1736-1756) la met à jour : dégâts retirés, puis soin ajouté. La comptabilité exacte est à choisir (voir « Risques »).
4. Applique le plafond du crédit aux deux calculs de dégâts utiles, avec le même résultat : `stepOf` (lignes 607-612 : `first`, `second`, `damage`, et la prime `killed` de la ligne 650) et la notation des tours simulés d'`expandTurn` (`readClass`, lignes 1214-1218 ; `followOf`, lignes 1316-1326 ; plafond des groupes, lignes 1581-1586). Les deux chemins doivent donner le même faisceau.
5. Ne change pas ce qui décide d'une mise à mort : `sure`, `won`, `finishes`, `finisherOf` et `finishedOf` lisent toujours les PV complets, regagnés compris, avec la marge.
6. Ne confonds pas dégâts crédités et PV retirés : `nextState` retire aujourd'hui `step.outcome.damage` à la cible (ligne 1736), et `summonOf` reçoit les PV restants de la cible (ligne 639). Les PV retirés restent les dégâts réels.
7. Mesure sur le banc de la fiche 04, sur les états à ennemi soigneur, avant et après : part des états où le tour 1 inflige moins qu'avec le même état sans soin (3,8 % dans la sonde de l'étude), part des tours 1 qui changent, et part des tours 1 qui deviennent sans tir. Rends ces chiffres avec leur étiquette. Si la passivité augmente, arrête-toi et dis-le.
8. Journal : dans `unchosen` (`BookPlanner.ts:427-442`), remplace le libellé `lower score (a < b)` de la ligne 440 par un libellé qui donne les totaux d'enchaînement. Le total du plan choisi est le score de son nœud (`node.score`, à passer depuis l'appel de la ligne 385). Le plan écarté n'a un total que s'il ouvre un nœud du faisceau (`result.beam`) ; sinon, écris que c'est un score d'étape et que le plan n'a pas été gardé au faisceau.
9. Documents, dans le même commit : `docs/observation-et-faisceau.md`, section « Passage au tour simulé suivant » (phrase sur `EnemyMemory.expectedHeal`, lignes 206-207 : dire que les PV regagnés ne sont pas crédités) et ligne `[Book] unchosen…` de la liste des lignes de journal (ligne 247) ; `docs/strategies.md`, section « Livre », passage « soin simulé », en place (250 lignes pour un budget de 250).
10. Incrémente `// file version: N` de chaque `.ts` modifié ; une ligne dans `ChangeLog.md`.

## Tests de régression attendus

- **Équivalence hors soin, cas figés.** `tests/book-beam-equivalence.test.mjs` (existe) : aucun de ses 13 cas n'utilise `healOf`. Ils doivent rester identiques, sans régénération.
- **Équivalence hors soin, mondes aléatoires.** À prouver une fois, hors de la suite (contrat, section 5) : même faisceau avant et après le changement sur des mondes aléatoires sans soin (`healOf` absent ou nul). Rends le nombre de mondes et le résultat. Aucune aide de mondes aléatoires n'existe pour le livre dans `tests/` (`tests/helpers/random-world.mjs` sert le plan conjoint) ; le banc de la fiche 04 peut servir.
- **Soigneur, mise à mort sans marge.** `tests/combat-book-beam.test.mjs` (existe). Situation de la sonde : ennemi à 60 PV (blessé : ses PV max laissent la place au soin), soin simulé 111 (`healOf: () => 111`), deux étincelles disponibles qui font 62 en moyenne à elles deux (elles tuent sans la marge de 10 %), un boost prêt. Attendu : le tour 1 tire (tentative de mise à mort) au lieu de lancer le boost seul. Échoue aujourd'hui dans la sonde : boost seul noté 93,9, tentative notée 90,0.
- **Tests existants avec soin simulé.** Même fichier : « enemy heals in simulated turns (fight 55080673 turn 3)… » (ligne 263) et « a defensive enemy that did not flee (healer holding its cell) is simulated in place… » (ligne 518), qui lit `second.outcome.damage` avec `healOf: () => 30` (lignes 536-542). Ils doivent garder leur intention. Si une valeur attendue change, dis laquelle et pourquoi.

## Risques et points d'attention

- **Passivité (risque moyen).** Face à un soigneur dont le soin dépasse mes dégâts, plus aucun tour simulé n'a de crédit de dégâts : le poireau peut devenir passif. À mesurer sur des états rejoués avant de publier (étape 7).
- **Comptabilité à choisir.** Le constat fixe le principe, pas le calcul. Deux lectures tiennent le principe : (a) les PV regagnés sont retirés d'abord, sans crédit ; (b) le crédit cumulé d'un ennemi sur l'enchaînement ne dépasse jamais ses PV du tour réel. Sur l'exemple du test (60 PV, soin 111), elles donnent la même décision mais pas la même note ; sur un ennemi déjà entamé, elles peuvent diverger. Choisis sur les mesures du banc et dis laquelle.
- **Deux rôles de `outcome.damage`.** `objectiveOf` (`BookObjective.ts:104-113`, condition de la ligne 111) ne compte le progrès que si `damage` vaut 0. Un tir dont tout le crédit est retiré deviendrait un « tour sans tir » et toucherait la prime de progrès. Décide ce que lit ce test et couvre-le.
- **Bulbes.** `bulbValue` (`BookBeam.ts:675-689`) crédite aussi les dégâts de mes bulbes simulés sur les PV de l'état, soin compris. Le constat ne cite que `stepOf` et la notation d'`expandTurn`. Applique la même règle, ou dis pourquoi non.
- **États construits à la main.** Trois tests fabriquent un `SimState` sans passer par `planBeam` : `tests/book-focus.test.mjs:158-162`, `tests/book-follow-up.test.mjs:215-219`, `tests/combat-book-beam.test.mjs:831-835`. Un champ ajouté à `SimEnemy` doit rester facultatif, ou y être ajouté.
- **Libellé du journal.** `tests/combat-book-standoff-fight-55005067.test.mjs` (lignes 188-197) appelle `unchosen` avec quatre arguments : si sa signature change, ce test suit. `tests/logging.test.mjs:348` efface déjà le détail des lignes `[Book] unchosen`.
- **En combat.** Contre un soigneur, les tours 1 changent. À regarder dans les prochains combats : mises à mort refusées face à un soigneur (2 certaines dans l'archive avant), et tours sans tir face à un soigneur.
- **Sonde.** `refactoring/sondes/victoire/heal_inflation.mjs` est un point de départ non maintenu : ses aides (`world.mjs`, `randworld.mjs`) et la copie de `dist/` qu'il charge n'ont pas été conservées.

## Fichiers concernés (prévision)

- `src/Classes/Plannification/BookBeam.ts` (`SimEnemy`, `stepOf`, `expandTurn` : `readClass`, `followOf`, classement des groupes ; `nextState` ; `bulbValue` si la règle s'y applique)
- `src/Classes/Plannification/BookPlanner.ts` (`unchosen` et son appel ligne 385 ; état racine, lignes 207-211, si `SimEnemy` change)
- `src/Classes/Plannification/BookObjective.ts` (seulement si le sens de `TurnOutcome.damage` change)
- `tests/combat-book-beam.test.mjs` (nouveau test ; tests existants avec `healOf`)
- `tests/combat-book-standoff-fight-55005067.test.mjs` (seulement si la signature de `unchosen` change)
- `tests/book-focus.test.mjs`, `tests/book-follow-up.test.mjs` (seulement si `SimEnemy` reçoit un champ obligatoire)
- `docs/observation-et-faisceau.md`
- `docs/strategies.md`
- `ChangeLog.md`

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `fix(livre): les PV regagnés par soin ennemi ne valent plus des dégâts`

## Hors périmètre

- Rien de particulier.
- Précisions de relecture : le rang de victoire est l'affaire de la fiche 102 ; le soin attendu lui-même (`EnemyMemory.expectedHeal`, couloir ENN) ne change pas ici, seul son crédit dans le score change.

## Critères de fin

- Aucune variante n'a été validée pendant l'étude : mesurer sur le banc de la fiche 04 avant de livrer, et rendre le chiffre.
- Équivalence stricte quand l'ennemi n'a pas de soin.
- Les deux calculs de dégâts utiles (`stepOf` et notation des tours simulés) donnent le même faisceau : les 13 cas figés restent identiques.
- La variante choisie (comptabilité des PV regagnés) est nommée dans la réponse, avec ses chiffres du banc.
- Aucun fichier d'un autre couloir n'est modifié.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Calcul refait : attendre vaut 0,6 x 1,5 x (PV + soin) contre 1,5 x PV, d'où le seuil « soin > 2/3 des PV » de l'auditeur (exact à deux tours ; 0,75 à trois).
Le rang de victoire règle le cas du dernier ennemi tuable avec la marge, pas le reste. Mesuré avec la variante V1 (heal_inflation.mjs) : sur 4 290 états à soin ennemi simulé sans victoire au tour 1, 165 (3,8 %) infligent moins de dégâts au tour 1 qu'avec le même état sans soin (22,6 de moins en moyenne). Exemples : mise à mort sans marge remplacée par un boost (ennemi à 60 PV, soin 111 : 93,9 contre 90,0) ; ennemi secondaire à 5 PV épargné jusqu'à ce qu'il remonte à 33 PV.
La demande annexe du constat est exacte : le libellé « lower score (19.5 < -15.5) » compare deux scores d'étape (BookPlanner.ts:440), pas les totaux d'enchaînement.

</details>
