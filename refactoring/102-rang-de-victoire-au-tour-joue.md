---
id: "102"
titre: "Une mise à mort certaine du dernier ennemi passe devant toute autre étape"
couloir: FSC
priorite: P1
moteur: fable
reflexion: high
taille: S
depend_de: [101]
parallele_avec_precedente: non
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 102 · Une mise à mort certaine du dernier ennemi passe devant toute autre étape

| | |
|---|---|
| Moteur | **Fable** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (101) | Non : même couloir, une fiche à la fois. |
| Dépend de | 101 |
| Débloque | 103, 106, 108, 113 |
| Couloir | FSC — Livre et faisceau (`src/Classes/Plannification/Book*.ts`, `CombatBook.ts`, `AllySupport.ts`, `StrengthBoost.ts`) |
| Priorité | P1 — à faire d'abord |
| Taille | S (moins d'une demi-journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Le faisceau ne donne aucune valeur à la victoire : une étape qui tue le dernier ennemi cesse d'accumuler, pendant que les étapes qui attendent ajoutent les tours 2 et 3. Poser, au tour joué seulement, le rang « étape gagnante d'abord », à côté du rang « mortel en dernier » qui existe déjà. C'est la fin du combat telle que le moteur la définit, pas un seuil.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

Chemins abrégés : `BookBeam.ts`, `BookPlanner.ts` et `BookObjective.ts` sont sous `src/Classes/Plannification/`. Les combats cités sont dans `LWGarden/Data/fights/<id>/` (`fight.json`, `logs.json`) ; « T12 » veut dire tour 12. « Relecture » désigne un essai fait le 29 novembre 2026 sur une copie de `dist/` modifiée hors du dépôt (non conservée) : les tests de cette fiche le refont.

### Constat 1 — confirmé avec corrections, gravité majeure, effort S

Source : vérification « victoire », verdict 1 ; constats d'audit : faisceau-1, livre-preparation-2, execution-repli-budget-1, combats-equipe-2.

**Ce qui est établi.** Une étape du tour 1 qui tue le dernier ennemi avec la marge est dite gagnante (`outcome.won` : dégâts moyens ≥ 1,1 × ses PV, `KILL_MARGIN`). Elle ne vaut que 1,5 × les PV restants de l'ennemi : l'objectif n'a aucun terme pour `won` (`BookObjective.ts:110`), et `won` ne fait qu'annuler l'exposition (`BookBeam.ts:547` et 614). Son nœud n'a plus d'ennemi vivant : il est reporté tel quel aux niveaux suivants (ligne 1858), pendant que les autres nœuds ajoutent leurs tours 2 et 3, pondérés 0,6 et 0,4 (ligne 1866). Aucun rang ne place une étape gagnante devant les autres (`betterStep` ligne 764, `selectNodes` ligne 1899). Elle est donc classée :

- (a) sous « attendre ou entamer, puis tuer plus tard », dès que le soin ennemi simulé dépasse environ 2/3 des PV restants de l'ennemi, ou que l'ennemi a moins d'environ 2 PV par case de progrès gagnée ;
- (b) sous un soin, une invocation ou un soutien du même tour, dès la profondeur 1.

Le défaut est dans le chemin principal (`runBeam`, `selectNodes`, `stepOf`), pas dans le repli gelé. Côté moteur, le combat s'arrête dès qu'une seule équipe vit (`State.isFinished`, `State.endTurn`) : rien de ce qui suit une victoire n'a de valeur. Le cas (a) est rare parce que l'étape sans tir doit survivre à l'élagage du niveau 1 (5 étapes) : avec 5 groupes d'actions gagnants ou plus, le faisceau ne garde que des victoires.

**Ampleur.** MESURÉ dans l'archive (`scan.py`, `count.py`, `kill_avail.py`, `killfail.py` de `refactoring/sondes/victoire/`) : 2 476 recherches du livre journalisées dans 247 combats, dont 2 172 avec un seul ennemi vivant. Une mise à mort du dernier ennemi était disponible et le tour 1 retenu ne tue pas dans 7 tours de 6 combats :

- mise à mort certaine (`won`, probabilité exacte 100 %) : 2 tours, 2 combats. 55084979 T12 : Kassbi recule sans tirer, 24,5 contre 19,5. 55085314 T12 : Poireautecteur, 34,2 contre 15,0 ;
- les 5 autres sont des mises à mort « en moyenne », sans marge : probabilité recalculée 51,6 % (55085314 T11) et 54,7 % (55085308 T7) ; danger 230 à 369 pour 55005290, 55034025 et 55051393. Le refus y est un arbitrage de risque défendable, pas ce défaut ;
- défaites : 0, les 6 combats sont gagnés. Tours perdus par les 2 refus certains : 0, l'ennemi meurt le même tour (caillou d'un bulbe, repli gelé).

Une première estimation comptait 4 victoires immédiates non jouées et classait le défaut « critique » ; le recomptage donne 2 et « majeure ». Il y a peu de cas parce que le soin ennemi simulé n'existe que depuis la version `17d36bc` (45 combats, 8 avec un ennemi soigneur, condition remplie dans 4), que l'invocation comme action du livre n'a qu'un combat archivé et les poids `selfHeal` 2 de Poireautecteur un seul.

DÉDUIT pour le code actuel : sur 138 mises à mort finales de Kassbi archivées, 14 visaient un ennemi à moins de 30 PV et 5 à moins de 10 PV ; ce sont les tours qu'une invocation prête ferait rater.

MESURÉ par sonde, distribution synthétique (pas une fréquence de combat) : sur 6 000 mondes aléatoires à équipements réels, 577 victoires disponibles sur 1 698 sont refusées : invocation 227, soin ennemi simulé 196, mise à mort sans marge chargée d'un autre crédit 61, soin 61, attente pure 32. Avec l'équipement réel de Kassbi et une invocation prête : 498 refus sur 1 656 états où une étape gagnante existe (le bulbe vaut 43 à 70 points). Avec l'équipement réel de Poireautecteur : 139 refus sur 294 avec ses poids actuels (`selfHeal` 2), 23 sur 294 avec les poids par défaut.

## Travail demandé

Un seul commit : `fix(livre): une étape qui gagne le combat passe devant toutes les autres`. La fiche 101 doit être intégrée avant de commencer.

1. Écrire les quatre tests de la section suivante dans `tests/combat-book-beam.test.mjs`. Voir les trois premiers échouer et le test de prudence passer.
2. Dans `BookBeam.ts`, écrire un comparateur des étapes du tour joué : d'abord l'étape non mortelle (`lethal`), puis l'étape gagnante (`outcome.won`), puis l'ordre actuel de `betterStep` (score, danger, PT, PM).
3. Dans `runBeam`, employer ce comparateur aux deux tris des étapes du tour joué : l'appel `selectTop(sink, width, betterStep)` de la ligne 1862 quand `k === 0`, et celui de la ligne 1878 (tour 1 coupé par le budget).
4. Dans `selectNodes` (lignes 1899-1902), après « tour 1 non mortel d'abord », classer d'abord les nœuds dont `steps[0].outcome.won` est vrai, puis le score, puis le danger.
5. Ne rien changer d'autre au classement : ni `betterStep` (il sert aux tours simulés et au choix du meilleur membre d'un groupe), ni `objectiveOf`, ni `stepOf`.
6. Arrêter la recherche après le niveau 1 quand le meilleur nœud a un tour 1 gagnant. Avec le rang, c'est le cas dès qu'une étape gagnante existe au niveau 1, et les niveaux suivants ne peuvent plus changer le plan retenu. Donner la raison dans `skipped`, comme les autres arrêts de niveau. C'est un gain d'opérations.
7. Journal : dans `describe` (`BookPlanner.ts:83-98`), marquer une étape gagnante (`won`) dans les lignes `[Book] beam` et `[Book] chosen`. Ajouter le marqueur sans changer le reste de la ligne : des tests lisent ces lignes par motif (`tests/book-follow-up.test.mjs`, `tests/team-support.test.mjs`, `tests/team-bulbs.test.mjs`).
8. Réécrire le test existant décrit plus bas (il fige le défaut).
9. Documents, dans le même commit : `docs/strategies.md` (section « Livre » et ligne `survival` du tableau des poids, qui dit « non mortel d'abord » : ajouter le rang de victoire) ; `docs/observation-et-faisceau.md` (« Sélection », « Profondeur et budget » pour l'arrêt, « Choix du meilleur plan », format des lignes `[Book] beam` et `[Book] chosen`). `docs/strategies.md` est à 250 lignes pour un budget de 250 : modifier en place, ne pas ajouter de ligne.
10. Incrémenter `// file version: N` de `BookBeam.ts` et de `BookPlanner.ts`, ajouter une ligne à `ChangeLog.md`.

**Pourquoi un rang et pas un terme de score.** Le rang est la valeur terminale de la victoire : elle vaut au moins le meilleur score de toute suite. Il est posé comme rang parce qu'aucune constante n'est une borne : `LETHAL_PENALTY` = 1 000 est déjà doublé d'un rang pour la même raison. Ce n'est pas une règle à seuil : c'est la fin du combat telle que le moteur la définit.

**Ce qui a été mesuré.** Sur une copie modifiée de `dist/` (variante V1, comparée par `refactoring/sondes/victoire/compare.mjs`) : 0 refus sur 577 ; 0 tour 1 différent sur 4 302 états sans étape gagnante ; tous les scénarios (a) et (b) gagnent. Relecture : avec le rang seul, puis avec l'arrêt après le niveau 1, un seul test existant échoue sur 962, celui qui est à réécrire.

**À ne pas faire.**

- Créditer au nœud gagnant les tours restants (variante V3) : 415 refus sur 577 subsistent et 100 états sans victoire changent. Une « continuation avec la valeur d'un état sans ennemi » vaut 0 et ne corrige rien, puisque le cas (b) se produit à la profondeur 1.
- Donner une valeur finie à `won` dans `objectiveOf` à tous les niveaux (variante V2), ou classer « gagne le plus tôt d'abord » entre tours 1 différents (variante V4) : 153 et 149 états sans victoire changent, 18 sont plus exposés (+50 de danger en moyenne), 65 font moins de dégâts ; des mises à mort sans marge sont reportées pour une victoire seulement simulée.
- Supprimer la sortie « ne fait rien : repli » de `planWithBook` : c'est la fiche 106, qui passe après celle-ci. Cette sortie a sauvé la mise à mort de 55085314 T12 ; sans le rang de victoire, la retirer la ferait perdre.

## Tests de régression attendus

Tous dans `tests/combat-book-beam.test.mjs` (existe). L'aide `world` du fichier suffit : donner à l'ennemi un `maxLife` plus grand que ses PV par son 4e champ (`[x, y, pv, { maxLife }]`), sans quoi le soin simulé ne peut pas le faire remonter au-dessus de ses PV de départ.

- **Test 1, soin ennemi — cas (a).** Dernier ennemi à 13 PV, soin simulé 31,5 (`healOf`), posture `defensive`, immobile ; seule une puce sans ligne de vue de portée 10 (type étincelle) l'atteint, en avançant de 2 cases dans un danger de 108 ; profondeur 3. Attendu : `best.steps[0].outcome.won` vrai et `planWithBook` inflige 13. Échoue aujourd'hui : « avancer sans tirer, puis tuer » l'emporte, 0 dégât et 0 PT (46,9 contre 19,5 avec l'équipement réel de Kassbi, conditions de 55084979 T12 ; 37,3 contre 19,5 dans un monde simple à la relecture).
- **Test 2, invocation — cas (b).** Équipement avec `puny_bulb` prêt (aides `punyBulb` et `bulbKit` du fichier, `me.summon` défini), dernier ennemi à 5 PV à 4 cases, 8 PT, profondeur 1. Attendu : étape gagnante retenue, sans invocation. Échoue aujourd'hui : « invoquer sans tirer » l'emporte (46,9 contre 7,5 avec l'équipement réel ; 30,6 contre 7,5 dans un monde simple à la relecture).
- **Test 3, soin — cas (b).** Profil aux poids `{ attack: 1, kill: 0.5, defense: 0.5, shield: 0, selfHeal: 2, allyHeal: 2, allyBoost: 0.5, progress: 1.25, survival: 1 }`, moi blessé (120 PV sur 218 dans le cas d'origine), puce de soin prête (bandage), ennemi à 10 PV à portée, danger nul, profondeur 3. Attendu : le tour 1 retenu gagne. Échoue aujourd'hui : trois tours de soin passent devant (85,0 contre 57,5 avec l'équipement réel de Poireautecteur ; 91,5 contre 57,5 dans un monde simple à la relecture).
- **Test de prudence.** Ennemi à 61 PV pour 61 de dégâts moyens (mise à mort sans la marge de 10 %, `won` faux) : le plan retenu est le même avant et après le changement. Passe aujourd'hui et doit continuer de passer.
- **Test existant à réécrire.** « objectives: unit scores and different choices on the same state » (ligne 128 ; fonction `pick` et assertions des lignes 136 à 141). Il attend « soin : cure d'abord » face à un dernier ennemi à 30 PV tuable ce tour. C'est le seul test de la suite qui échoue avec la correction. Mettre l'ennemi à 1 000 PV garde son intention (les objectifs choisissent différemment sur un même état).
- **Test à ne pas écrire.** Un rejeu de 55085314 T11 : cette mise à mort n'a que 51,6 % de chances, elle ne relève pas de ce défaut.

## Risques et points d'attention

- **Imprudence : faible.** Le rang ne s'applique qu'aux étapes `won` (moyenne ≥ 1,1 × PV) : une mise à mort sans marge n'est pas promue, comportement identique vérifié. `won` annule déjà l'exposition et le caractère mortel aujourd'hui ; le rang n'ajoute donc aucune imprudence là où le faisceau gagnait déjà.
- **Mesure.** Sur les 527 victoires nouvellement retenues (mondes à un ennemi, `refactoring/sondes/victoire/breakdown.mjs`), la probabilité exacte de tuer est de 100 % pour 491, entre 95 et 100 % pour 25, entre 80 et 95 % pour 11 ; aucune ne laisse sur une case mortelle si le jet échoue.
- **Limite connue.** `won` est jugé sur la moyenne, pas sur le jet minimal : c'est l'objet de la fiche 119. Le départage de la fiche 103 ramène ces 36 cas sous 100 % à 13.
- **Arrêt après le niveau 1.** `result.depth` vaut alors 1, et les autres nœuds du faisceau gardent leur note du niveau 1. Ils ne servent que si le plan retenu est écarté par le contrôle du laser (`planWithBook` passe alors au nœud suivant). Déduit par lecture.
- **Coût en opérations.** Nul pour le rang ; l'arrêt en économise sur les tours gagnants.
- **Sondes.** Les scripts de `refactoring/sondes/victoire/` sont des points de départ non maintenus : chemins absolus à adapter, modules d'aide `world.mjs` et `randworld.mjs` non conservés, copies modifiées de `dist/` (V1 à V4) non conservées. Ils ne tournent pas tels quels ; les tests ci-dessus les remplacent.

## Fichiers concernés (prévision)

- `src/Classes/Plannification/BookBeam.ts` (comparateur du tour joué, `runBeam`, `selectNodes`)
- `src/Classes/Plannification/BookPlanner.ts` (`describe` : marqueur `won` du journal)
- `tests/combat-book-beam.test.mjs` (quatre tests ajoutés, un réécrit)
- `docs/strategies.md`
- `docs/observation-et-faisceau.md`
- `ChangeLog.md`

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `fix(livre): une étape qui gagne le combat passe devant toutes les autres`

## Hors périmètre

- Créditer les tours restants au nœud gagnant ou donner une valeur finie à la victoire : essayé, ne corrige pas (voir le constat).
- Le départage entre étapes gagnantes : fiche 103. Le crédit du soin ennemi : fiche 113.
- Classer « gagne le plus tôt d'abord » entre tours 1 différents (victoire seulement simulée aux tours 2 ou 3) : essayé, 149 états sans victoire changent ; écarté.
- Juger la certitude d'une mise à mort sur le jet plutôt que sur la moyenne × 1,1 : fiche 119.

## Critères de fin

- Les trois tests décrits échouent avant et passent après.
- Le test existant qui fige le défaut est réécrit, pas supprimé.
- Le journal dit qu'une étape est gagnante (`won`).
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.
- Le test de prudence passe avant et après.
- Aucun fichier d'un autre couloir n'est touché.

## À trancher par l'éleveur

Le rang « étape gagnante d'abord » est posé hors du score, comme le rang « mortel en dernier ». L'étude le justifie : c'est la fin du combat, et les variantes par le score ont été mesurées moins bonnes. Confirmez-vous qu'il est acceptable au regard de votre règle d'or ?

**Recommandation de l'étude.** Oui. Ce rang n'est pas un seuil : il dit que le combat est fini. Les variantes par le score ont été mesurées moins bonnes.

**Décision de l'éleveur (30 novembre 2026).** Recommandation acceptée.

L'agent applique cette décision. Si elle contredit une étape de « Travail demandé », la décision l'emporte et il le dit dans sa réponse.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Scripts : refactoring/sondes/victoire/.
Lecture : BookObjective.ts:110 (aucun terme `won`), BookBeam.ts:547 et 614 (`won` n'annule que l'exposition), 639 (pas d'invocation dans une étape gagnante), 1858 (noeud sans ennemi reporté tel quel), 1866 (les autres ajoutent 0,6 et 0,4), 764 et 1899 (aucun rang de victoire). Moteur : State.isFinished et State.endTurn arrêtent le combat dès qu'une seule équipe vit ; rien de ce qui suit une victoire n'a de valeur.
(a) Reproduit sur dist/ avec le kit réel de Kassbi lu dans l'API (magnum, broadsword, flame, flash, spark, protein, motivation ; force 160, 10 PT, 5 PM), repro_a2.mjs : soigneur caché à 13 PV, soin simulé 31,5 : 46,9 pour « avancer sans tirer, puis tuer » contre 19,5 pour gagner ; `planWithBook` rend 0 dégât et 0 PT. Même refus à profondeur 2, en fuite (25,8), à 40 PV (65,6 contre 60), à 47 et 48 PV. Sans soin ennemi, à profondeur 1 ou à 60 PV : victoire. Sans aucun soin, un ennemi à 5 PV est aussi épargné (progrès 5,0 + 0,6 x 7,5 = 9,5 contre 7,5 ; cause5.mjs).
Nuance absente des constats : pour (a), l'étape sans tir doit survivre à l'élagage du niveau 1 (5 étapes). Avec 5 groupes d'actions gagnants ou plus, le faisceau ne garde que des victoires (flash prêt et ennemi visible : 10 groupes, victoire). C'est ce qui rend (a) rare.
(b) Reproduit avec les kits réels. Invocation (repro_b2.mjs, summon_value.mjs) : le bulbe vaut 43 à 70 points ; 498 refus sur 1 656 états où une étape gagnante existe ; dernier ennemi à 5 PV à 4 cases, 8 PT : « invoquer sans tirer » 46,9 contre 7,5 à profondeur 1 ; jusqu'à 80 PV par « flash + invocation » sans marge (175,6 contre 120). L'écart « 15,03 contre 15,00 » de livre-preparation-2 venait d'une arme d'essai faible. Soin (repro_b3.mjs), Poireautecteur réel (pistol, shock, pebble, bandage, sagesse 70) : 139 refus sur 294 avec ses poids actuels (selfHeal 2), 23 sur 294 avec les poids par défaut ; exemple : blessé à 120/218, ennemi à 10 PV, danger nul : trois tours de bandage puis tir, 85,0 contre 57,5.
Sondes des auditeurs relancées telles quelles (win-now3.mjs, win-now2.mjs, probe_win.mjs, probe_objective.mjs ; scripts non conservés) : mêmes sorties.

</details>
