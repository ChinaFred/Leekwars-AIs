---
id: "111"
titre: "Sous 50 % de PV, le livre examine de nouveau les boosts"
couloir: FSC
priorite: P1
moteur: opus
reflexion: medium
taille: S
depend_de: [107]
parallele_avec_precedente: non
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 111 · Sous 50 % de PV, le livre examine de nouveau les boosts

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **moyen (`medium`)** |
| Parallèle avec la fiche précédente (110) | Non : même couloir. N'attend que 107 : peut passer avant 108, 109 et 110. |
| Dépend de | 107 |
| Débloque | aucune |
| Couloir | FSC — Livre et faisceau (`src/Classes/Plannification/Book*.ts`, `CombatBook.ts`, `AllySupport.ts`, `StrengthBoost.ts`) |
| Priorité | P1 — à faire d'abord |
| Taille | S (moins d'une demi-journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Sous 50 % de PV le livre n'examine aucun boost : c'est une règle à seuil posée à côté du score, contraire à la règle d'or. Retirer le test pour le livre ; le danger exposé et le classement des étapes mortelles jugent déjà.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

Chemins abrégés : `BookBeam.ts`, `BookPlanner.ts`, `BookStandoff.ts`, `BookSummon.ts`, `ReservePlan.ts` et `TacticalPlanner.ts` sont sous `src/Classes/Plannification/` ; `StrengthBoost.ts` et `BookTurn.ts` sous `src/Brain/`. « Livre » désigne le chemin principal (faisceau, `planWithBook`) ; « repli gelé » désigne `planAct` (contrat, section 1). Les emplacements cités ont été relus dans le code à la relecture de cette fiche.

### Constat 1 — confirmé avec corrections, gravité moyenne, effort S

Source : vérification « heuristiques », verdict 1 ; constats d'audit : livre-preparation-5, objectifs-en-combat-2.

**Ce qui est établi.** Dans le livre, `bestReadyBoost` (`BookBeam.ts:369-378`) rend `undefined` dès que mes PV simulés passent sous 50 % de mes PV max. C'est la ligne 370 : `if (state.life / env.me.maxLife < MIN_LIFE_RATIO_FOR_BOOST) return undefined`. La constante vaut 0,5 ; elle est définie pour le repli gelé (`StrengthBoost.ts:33`) et importée par `BookBeam.ts` (ligne 3). Sous ce seuil, `boostVariants` (ligne 411) ne propose plus aucune variante de boost de force, de PT, d'agilité ou de PM, et `planBeam` ne demande même pas la zone à PM + gain (`BookPlanner.ts:218`). La règle retire des candidats au faisceau au lieu de laisser le score les juger : c'est une règle à seuil posée à côté du score.

Deux précisions. Les boosts de résistance et de sagesse (`bestSupportBoost`, `BookBeam.ts:386-401`) n'ont pas ce seuil. La même constante sert aussi au duel (`factsOf`, `BookBeam.ts:491`) : c'est une autre règle, que cette fiche ne touche pas.

**Ampleur.**

- Mesuré (archive, versions `51a215f` à `2f97ffa`, Kassbi, hors combat 55084887) : 99 tours commencés sous 50 % de PV. Dans 51 d'entre eux (10 combats sur 33, 430 PT restants), la protéine ou la motivation était prête et payable. Sur toute l'archive : 146 tours, 1 252 PT, 37 combats. Seuls 23 de ces 51 tours (148 PT) sont des tours où Kassbi tire : « 430 PT laissés » surestime donc l'enjeu.
- Déduit (borne basse : tirs inchangés, protéine lancée avant eux avec les PT restants, bouclier de la cible retiré coup par coup, recharge de 3 tours respectée) : +618 dégâts sur ces versions pour 22 lancers, dont 473 dans le seul combat 55082504 (défaite ; l'adversaire finit à 208 PV mais se soigne : bascule non prouvée), 33 à 58 dans trois autres combats, 0 dans quatre ; +954 sur l'archive (67 lancers). Aucune issue de combat renversée n'est démontrée.
- Mesuré par sonde (équipement réel de Kassbi, mêmes PV absolus 110 ; seul `maxLife` change, de 540 à 220) :
  - cible à bouclier absolu 73, reconstitution du combat 55082504 au tour 12 : avec la règle, flash seul, 14,1 de dégâts ; sans la règle, protéine + flash, 44,4, puis 85,3 contre 25,7 au tour simulé suivant (score du faisceau 39,8 → 105,8) ;
  - cible de 150 PV : avec la règle, 149,9 de dégâts sans mise à mort (score 100) ; sans la règle, protéine + étincelle + flash qui tue (score 175).
- Correction d'un exemple : une première sonde utilisait une motivation fictive (2 PT, +4 PT) ; la vraie coûte 4 PT pour +2 PT. Le « boost de PT qui tue dans le tour » n'existe pas avec la vraie puce : c'est la protéine qui le fait.

### Constat 2 — confirmé avec corrections, gravité moyenne, effort S

Source : vérification « budget-recherche », verdict 7 ; constats d'audit : faisceau-10, coherence-docs-code-6.

**Ce qui est établi.** Plusieurs règles à seuil décident à côté du score sur le chemin principal : aucun boost sous 50 % de PV (`bestReadyBoost`), approche passive jouée avant le livre après 3 tours passifs (`BookTurn.ts:84-85`), constantes du duel (`BookStandoff.ts`), case d'invocation « la plus proche d'un ennemi » (`BookSummon.ts`), pénalité de fuite sans tir au tour 1 (`penalizeFleeNoShot`, `BookBeam.ts:1798`). Seul le seuil des boosts pèse de façon mesurable, et c'est le seul que cette fiche retire. Deux éléments d'abord rangés parmi les seuils n'en sont pas : « pas d'invocation sur un tour qui gagne » (`BookBeam.ts:639` : le combat est fini) et `DAMAGE_TAKEN_FRACTION` (paramètre du modèle d'état, pas une règle de décision).

Aucun test de comportement ne protège le seuil : une mutation qui le retire n'est vue que par un test de limite de travail (voir « Tests de régression attendus »).

**Ampleur.**

- Seuil des boosts. Mesuré : Kassbi commence 117 de ses 460 tours sous 50 % de PV (25,4 %). Mesuré par sonde (740 mondes de Kassbi sous 50 % de PV, seuil retiré dans une copie de `dist/`) : tour 1 changé dans 36,2 % des mondes, total à 3 tours meilleur dans 51,5 %, pire dans 3,2 %, jamais de tour 1 devenu mortel. Déduit : environ 9 % des tours de Kassbi changent (25,4 % × 36 %).
- Approche passive. Mesuré : 24 tours sur 631 (3,8 %).
- Crédit du boost sans tir (`BookBeam.ts:1893-1894`). Mesuré : nul aujourd'hui ; il ne joue qu'à la profondeur 1, soit 0 tour sur 443 dans les versions récentes.
- Duel, case d'invocation, pénalité de fuite : non mesurés.

## Travail demandé

Un seul commit : `fix(livre): le score juge les boosts sous 50 % de PV, plus un seuil`. Les deux constats demandent le même geste. On retire une règle ; on n'ajoute aucun terme au score.

1. Écris d'abord les tests de la section suivante et vois-les échouer (contrat, section 5).
2. Dans `bestReadyBoost` (`BookBeam.ts:369-378`), supprime la ligne 370 : `if (state.life / env.me.maxLife < MIN_LIFE_RATIO_FOR_BOOST) return undefined`. Rien d'autre dans la fonction. Les variantes de boost sont déjà notées par le score : dégâts du tour et des tours simulés, danger exposé, limite létale, tours mortels classés en dernier.
3. Ne touche pas au reste :
   - l'import de `MIN_LIFE_RATIO_FOR_BOOST` (`BookBeam.ts:3`) reste : il sert encore au duel ;
   - `factsOf` (`BookBeam.ts:491`) : le duel reste éteint sous 50 % de PV, c'est une autre règle ;
   - `StrengthBoost.ts`, `ReservePlan.ts` et `TacticalPlanner.ts` : repli gelé, la constante et ses usages y restent ;
   - `BookPlanner.ts:218` : aucun changement de code. Cette ligne appelle `bestReadyBoost` pour le boost de PM : sous 50 % de PV, la zone à PM + gain sera de nouveau demandée quand une puce de PM est prête. C'est voulu.
4. Mets à jour les commentaires de `BookBeam.ts` qui décrivent le seuil : en-tête de `bestReadyBoost` (lignes 365-368), en-tête de `boostVariants` (lignes 403-408, « Sous le seuil de PV… : aucune ») et, dans l'en-tête de `bestSupportBoost` (lignes 383-384), la phrase « Pas de seuil de PV minimal : c'est justement sous ce seuil… », qui ne renvoie plus à rien. Laisse les commentaires du duel (lignes 470 et 642).
5. Documents, dans le même commit :
   - `docs/observation-et-faisceau.md`, section « Un niveau de recherche = un tour simulé », point 1 (« chaque variante de boost (aucun boost, force, PT, agilité, PM) ») : dis que ces variantes n'ont pas de seuil de PV dans le livre ;
   - `docs/strategies.md`, section « Livre » : dis-le aussi. La section « Boosts » (« Plan avec tir : pas de boost sous 50 % de PV ») décrit le repli gelé : précise qu'elle ne vaut que pour lui. La phrase du duel (« jamais à 2 × mes PV ni sous 50 % de PV ») reste ;
   - `docs/strategies.md` est à 250 lignes pour un budget de 250 : modifie en place, n'ajoute pas de ligne. La fiche 06 a pu réorganiser ce document : retrouve les phrases par leur contenu.
6. Mesure le coût sur tes mondes de test à PV bas : unités de travail (`run.work`, rendu par `planBeam`) avant et après. Donne aussi les opérations si l'outil de la fiche 05 est disponible ; sinon dis que ce chiffre manque (contrat, section 2 : un coût en opérations ne s'invente pas). Attendu d'après la sonde : 2,5 à 3,5 fois plus d'unités de travail sous 50 % de PV.
7. Incrémente `// file version: N` de `BookBeam.ts` et ajoute une ligne à `ChangeLog.md`. Dans le message de commit, la ligne `Stratégie:` dit l'effet attendu (boosts de nouveau candidats sous 50 % de PV : 0 lancer avant) et la hausse de coût mesurée.

## Tests de régression attendus

Nouveaux tests dans `tests/combat-book-beam.test.mjs` (existe). L'aide `world` du fichier fixe `maxLife` à 300 : `life: 120` donne 40 % de PV ; pour d'autres PV max, pose `w.me.maxLife` après la création du monde (un test du fichier le fait déjà). Les valeurs chiffrées ci-dessous viennent des sondes, avec l'équipement réel de Kassbi (voir « Sondes » dans les risques) : avec les items de test du fichier, garde la situation, affirme la présence du boost et la comparaison, et relève les valeurs.

- **Boost avec tir sous 50 % de PV** (constat 1). Situation : moi à 110 PV sur 540, en (4,7) ; ennemi immobile à 447 PV en (16,7), bouclier absolu 73 ; danger 527 à 9 cases ou moins de lui, 0 au-delà, si bien que seul le flash l'atteint d'une case sûre ; protéine prête. Attendu : le tour 1 du meilleur enchaînement lance la protéine (`steps[0].boosts`) et inflige plus que sans elle (44,4 dans la sonde). Échoue aujourd'hui : flash seul, 14,1.
- **Mise à mort avec la protéine** (constat 1). Situation : moi à 110 PV sur 540, 0 PM, en (7,7) ; ennemi immobile à 150 PV en (16,7), à 9 cases ; danger 100 partout ; protéine prête. Attendu : le tour 1 tue avec protéine + étincelle + flash (score 175 dans la sonde). Échoue aujourd'hui : 149,9 de dégâts, pas de mise à mort (score 100).
- **Boost sans tir sous 50 % de PV** (constat 2). Situation : moi à 40 % de PV, ennemi hors de portée ce tour, protéine prête, profondeur 2 ou 3. Attendu : le tour 1 du meilleur enchaînement lance la protéine, et son total dépasse celui du même monde sans la puce. Échoue aujourd'hui : aucune variante de boost n'est candidate.
- **Témoin à 50 % de PV ou plus.** Mêmes mondes à 50 % de PV : résultat inchangé. Les tests « boost on the horizon… » du fichier le couvrent déjà ; n'en ajoute un que s'il manque.
- **Test existant qui change.** `tests/combat-book-standoff-fight-55005067.test.mjs`, « step 3: in a duel the beam reaches depth 2 within a fixed work limit on at least 80 % of the replayed turns » (ligne 264) : il échoue après le changement (établi par mutation pendant l'étude), car les états à PV bas ont de nouveau des variantes de boost. Sa limite (`LIMIT = 2700` unités de travail) représente environ 650 000 opérations, estimation écrite dans le test. Relève les unités de travail des 12 états (le test les écrit par `t.diagnostic`), dis combien dépassent la limite et de combien, puis recale `LIMIT` en gardant l'intention (profondeur 2 atteinte sans coupure sur au moins 80 % des tours rejoués). Ne baisse pas le seuil de 80 %. Donne l'ancienne et la nouvelle valeur dans le commit (contrat, section 5).

## Risques et points d'attention

- **Coût.** Sous 50 % de PV, le faisceau retrouve les variantes de boost des autres tours : 2,5 à 3,5 fois plus d'unités de travail (mesuré par sonde, `refactoring/sondes/heuristiques/probe_lowlife2.mjs`). Dans les journaux, la planification passerait d'une médiane de 15,3 % à environ 22,4 % du maximum d'opérations, valeur mesurée aujourd'hui au-dessus de 50 % de PV (déduit). La zone à PM + gain sera calculée quand les bottes sont prêtes (`BookPlanner.ts:218-219`). C'est la raison de la dépendance à la fiche 107 (garde du budget par parent).
- **Saturation du faisceau.** Les variantes de boost sans tir ont souvent le même score et occupent les 5 places du faisceau (reproduit par sonde : largeur 5 → total 0,0 ; largeur 10 → 54,0). Ce défaut existe déjà au-dessus de 50 % de PV ; il s'étend aux tours à PV bas. La fiche 115 (éclaireur d'approche) le traite : ne le corrige pas ici.
- **Soin et bouclier.** Pour un profil à soin ou à bouclier (Poireautecteur, bulbes), le boost concurrence désormais le soin sous 50 % de PV : le score tranche. N'ajoute aucune garde à la place du seuil.
- **Comportement.** Environ un tour sur trois change à PV bas (36,2 % des mondes de la sonde), sans mesure en combat : le gain est supposé. À regarder dans les prochains combats : nombre de boosts lancés sous 50 % de PV (0 avant), dégâts de ces tours, part d'opérations de la planification sur ces tours.
- **Valeurs figées.** Pendant l'étude, aucun test de comportement ne changeait. Si un cas de `tests/book-beam-equivalence.test.mjs` change quand même (d'autres fiches sont passées entre-temps), comprends pourquoi avant de régénérer ses valeurs (variable d'environnement `DUMP_BOOK_BEAM`, voir la fin du fichier), et dis lequel dans le commit.
- **Sondes.** Points de départ non maintenus, chemins absolus à adapter : `refactoring/sondes/heuristiques/probe_lowlife.mjs` (situations des deux premiers tests), `probe_lowlife2.mjs` (coût et saturation), `walk.py` et `lowlife2.py` (comptage sur l'archive), `refactoring/sondes/budget-recherche/boost-threshold.mjs` (740 mondes). Leurs aides (`world.mjs`, `kworld.mjs`), la copie modifiée de `dist/` et leurs fichiers intermédiaires n'ont pas été conservés. L'équipement réel de Kassbi n'est pas décrit dans cette fiche : ses identifiants sont dans `LWGarden/Data/fights/55082504/fight.json` (`data.leeks[].equipment`).

## Fichiers concernés (prévision)

- `src/Classes/Plannification/BookBeam.ts` (`bestReadyBoost` ; commentaires de `boostVariants` et de `bestSupportBoost`)
- `tests/combat-book-beam.test.mjs` (nouveaux tests)
- `tests/combat-book-standoff-fight-55005067.test.mjs` (test de limite de travail, ligne 264)
- `docs/strategies.md`
- `docs/observation-et-faisceau.md`
- `ChangeLog.md`

`src/Brain/StrengthBoost.ts` n'est pas modifié : la prévision d'origine le citait par erreur, `bestReadyBoost` est dans `BookBeam.ts`.

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `fix(livre): le score juge les boosts sous 50 % de PV, plus un seuil`

## Hors périmètre

- `MIN_LIFE_RATIO_FOR_BOOST` reste au repli gelé.
- Les autres règles hors score du constat : fiches 115 et 306.
- Détail des autres règles, vérifié à la relecture : l'approche passive devient un choix du score dans la fiche 307, après l'éclaireur de la fiche 115 ; le crédit du boost sans tir ne joue qu'à la profondeur 1 et disparaît avec la fin de la règle des 30 % (fiche 107) ; la pénalité de fuite est corrigée par la fiche 101, aucune fiche ne la supprime ; les constantes du duel et la case d'invocation ne sont pas mesurées et n'ont pas de fiche.
- Le seuil de PV du duel (`factsOf`, `BookBeam.ts:491`) : autre règle, non mesurée. Ne pas y toucher ici.

## Critères de fin

- Le coût en opérations sous 50 % de PV est mesuré : 2,5 à 3,5 fois plus d'unités de travail attendues dans ce cas (sonde).
- Seule la règle 1 du second constat (seuil de PV) est à faire ici ; les autres règles hors score ont leurs fiches (115, 302, 306, 307).
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.
- Le coût est rendu en unités de travail (`run.work`) ; en opérations seulement si l'outil de la fiche 05 est disponible. Sinon la réponse dit que ce chiffre manque.
- Aucun fichier d'un autre couloir n'est touché ; `src/Brain/StrengthBoost.ts` reste inchangé.

## À trancher par l'éleveur

Le test de limite de travail qui casse représente environ 650 000 opérations pour atteindre la profondeur 2 en duel. Si les états à PV bas le dépassent après le retrait du seuil, l'éleveur accepte-t-il de relever cette limite, ou veut-il d'abord voir les chiffres ?

**Recommandation de l'étude.** Voir les chiffres d'abord : la fiche rend le coût en unités de travail avant toute retouche de la limite.

**Décision de l'éleveur (30 novembre 2026).** Recommandation acceptée.

L'agent applique cette décision. Si elle contredit une étape de « Travail demandé », la décision l'emporte et il le dit dans sa réponse.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Code relu : src/Classes/Plannification/BookBeam.ts:370 (seuil), :411 (variantes), :491 (même constante pour le duel, règle distincte) ; src/Brain/StrengthBoost.ts:33. Recompte par mon propre script (walk.py + lowlife2.py, PV et effets reconstruits depuis fight.json, PT depuis les lignes [History]) sur la fenêtre 51a215f..2f97ffa, Kassbi hors 55084887 : 99 tours sous 50 % de PV, 467 PT restants, 51 tours (430 PT, 10 combats) où protéine ou motivation était prête et payable : chiffres de l'auditeur retrouvés à l'unité. Ce que le score choisit sans la règle (probe_lowlife.mjs, équipement RÉEL de Kassbi lu dans l'API, mêmes PV absolus 110, seul maxLife change 540 -> 220 ; maxLife n'entre ailleurs dans le livre que par le soin et le coffre, absents ici) : S1 (reconstitution de 55082504 T12, bouclier absolu adverse 73) flash seul 14,1 avec la règle, protéine + flash 44,4 sans, puis 85,3 contre 25,7 au tour simulé suivant (faisceau 39,8 -> 105,8) ; S4 cible de 150 PV : 149,9 sans mise à mort (score 100) avec la règle, protéine + étincelle + flash qui tue (score 175) sans. Deux corrections : (1) la sonde P11 de livre-preparation-5 utilise une motivation fictive (2 PT, +4 PT ; la vraie coûte 4 PT pour +2 PT) : le « boost de PT qui tue » dans le tour n'existe pas avec la vraie puce, c'est la protéine qui le fait (S4). (2) « 430 PT laissés » surestime l'enjeu : seuls 23 de ces 51 tours (148 PT) sont des tours où Kassbi tire.

</details>

<details>
<summary>Constat 2</summary>

Lecture : BookBeam.ts:370 (retour `undefined` sous MIN_LIFE_RATIO_FOR_BOOST) et :491 (duel éteint sous le même seuil) ; BookTurn.ts:84-85 (`team?.plan ?? approach ?? planWithBook`) et PassiveApproach.ts:15 ; BookStandoff.ts:14-22 ; BookSummon.ts:357 ; BookBeam.ts:1798 et 1861. Journaux recomptés : 43 lignes `passive approach`, dont 24 sur les 60 derniers combats, pour 611 `[Book] chosen`. Mesures ajoutées : Kassbi commence 117 de ses 460 tours sous 50 % de PV (25,4 %, PV suivis dans fight.json avec les codes d'action du moteur officiel) ; sonde boost-threshold.mjs (740 mondes Kassbi sous 50 % de PV, seuil retiré dans une copie de dist/) : tour 1 changé dans 36,2 % des mondes, total à 3 tours meilleur dans 51,5 %, pire dans 3,2 %, jamais de tour 1 devenu mortel. Mutation refaite : le retrait du seuil n'est vu que par un test de limite de travail, aucun test de comportement. À retirer de la liste : BookBeam.ts:639 (pas d'invocation sur un tour qui gagne : le combat est fini, ce n'est pas un seuil) et DAMAGE_TAKEN_FRACTION (paramètre du modèle d'état, pas une règle de décision). Le crédit du boost sans tir (l. 1893-1894) ne joue qu'à profondeur 1 : 0 tour sur 443 dans les versions récentes.

</details>
