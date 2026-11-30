---
id: "106"
titre: "Quand le meilleur enchaînement commence par attendre, exécuter ce choix au lieu d'appeler le repli gelé"
couloir: FSC
priorite: P1
moteur: fable
reflexion: high
taille: M
depend_de: [102, 04]
parallele_avec_precedente: non
autres_couloirs: [EQP]
decision_eleveur: prise
etat: a-faire
---
# 106 · Quand le meilleur enchaînement commence par attendre, exécuter ce choix au lieu d'appeler le repli gelé

| | |
|---|---|
| Moteur | **Fable** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (105) | Non : même couloir, une fiche à la fois. |
| Dépend de | 102, 04 |
| Débloque | 304, 307 |
| Couloir | FSC — Livre et faisceau (`src/Classes/Plannification/Book*.ts`, `CombatBook.ts`, `AllySupport.ts`, `StrengthBoost.ts`) |
| Priorité | P1 — à faire d'abord |
| Taille | M (une journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Quand le premier tour du meilleur enchaînement est vide, le livre rend la main au repli gelé, qui décide par seuils : le verdict du score est remplacé. Sur les versions récentes ce repli est inutile ou nuisible dans 10 tours sur 12. Rendre le plan vide et l'exécuter ; le repli ne reste que sans faisceau (carte coupée, exception, budget).

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

Chemins abrégés : `BookPlanner.ts` et `BookBeam.ts` sont sous `src/Classes/Plannification/`, `BookTurn.ts` sous `src/Brain/`, `BulbTurn.ts` et `TeamPlans.ts` sous `src/Team/`. Les combats cités sont dans `LWGarden/Data/fights/<id>/` (`fight.json`, `logs.json`) ; « T12 » veut dire tour 12. « Relecture » désigne un essai fait le 29 novembre 2026 sur une copie de `dist/` modifiée hors du dépôt (non conservée) : les tests de cette fiche le refont.

### Constat 1 — confirmé avec corrections, gravité moyenne, effort M

Source : vérification « plan-jete », verdict 2 ; constats d'audit : livre-preparation-4, execution-repli-budget-3.

**Ce qui est établi.** Quand le tour 1 du meilleur enchaînement du faisceau est vide (rester sur place, ne rien dépenser), `planWithBook` écrit « best sequence does nothing this turn: fallback » et rend null (`BookPlanner.ts:378-382`). L'appelant joue alors le repli gelé `planAct` (`BookTurn.ts:103`, `BulbTurn.ts:46`). Le verdict du score, qui était d'attendre, est remplacé par les seuils du repli. Le livre mesure le progrès en distance de Manhattan (`BookBeam.ts:353-357`) ; le repli lit la distance de marche. Le seul test qui fixe cette sortie la justifie par la sortie de stagnation du repli ; or l'approche passive (`passiveApproach`, 3 tours passifs, `BookTurn.ts:84`) joue avant le livre et fait déjà ce travail.

**Ampleur.** Mesuré (`tours.py`, `sorties.py` et `repli_vs_livre.py` de `refactoring/sondes/plan-jete/`) :

- Fréquence : 12 tours de poireau sur 332 (3,6 %) sur les 5 versions récentes, celles à profil par poids (`bfae93f` à `2f97ffa`), sans autre cause de plan nul (12 sur 318 si on retire les tours d'approche passive) ; 223 sur 2 488 (9,0 %) sur toute l'archive, où 228 plans sont nuls : 223 « does nothing », 4 cartes de danger coupées, 1 autre. Le chiffre de 9 % vaut pour l'archive entière, dominée par des versions périmées : 138 de ces 223 tours viennent de versions à faisceau d'un seul tour, 33 de la version `91a3a43`.
- Les 12 tours récents : 5 « attendre puis tirer » (55085117 T4, 55085312 T4, 55085314 T12, 55085902 T5 et T17) et 7 faisceaux entièrement à 0 (55084891 T7, 55085062 T9 et T11, 55085105 T2, T4 et T6, 55085902 T8). Une première estimation comptait 4 « attendre puis tirer » ; le recomptage en donne 5.
- Ce que le repli y a joué : mieux 1 fois, pareil 1 fois, inutile ou pire 10 fois, dont 175 PV subis pour 0 dégât. Dans le détail : 8 reculs de 1 à 4 cases que le livre défait au tour suivant (55085062 T9-T12, 55085105 T2-T6, 55085117 T4-T5, 55085902 T5-T6 et T17-T18) ; 2 avancées dans le danger sans tir (55084891 T7 : danger 102, 98 PV subis ; 55085902 T8 : danger 78,75, 77 PV subis) ; 1 tour identique ; 1 seul tour meilleur, 55085314 T12, où le repli tue un ennemi à 10 PV que le livre laissait vivre faute de valeur donnée à la victoire (défaut corrigé par la fiche 102). Une première lecture disait que le repli « a avancé » à 55085902 T5 et T17 et à 55085105 T2, T4 et T6 : les positions de `fight.json` montrent des reculs (distance 7 → 11 ; 19 → 22, 13 → 16, 7 → 10).
- Toute l'archive : sur les 223 tours, le repli n'a rien fait 96 fois, a lancé un boost seul 82 fois, a marché 26 fois, boost et marche 12 fois, a tiré 7 fois (386 PT employés sur 2 349). Il a infligé 388 dégâts en 6 tours et fini 17 tours sur une case plus dangereuse que celle du livre (581 PV subis ensuite). Les boosts seuls : 82 dans l'archive, 0 sur les 5 versions récentes.
- Tours de bulbe : 12 sorties ; le repli n'a rien fait 9 fois, a marché 3 fois, n'a jamais lancé de puce.
- Coût : environ 150 000 opérations de plus par tour concerné. Opérations du tour hors recherche du livre, médianes par version : 190 000 contre 42 000 (`361a352`), 200 000 contre 42 000 (`c7da0ca`), 217 000 contre 56 000 (`2f97ffa`), sur 1 000 000.

Déduit : un tour de tir retardé à 55085117 T5 et à 55085902 T18 (le livre prévoyait 52,5 et 53 dégâts). Dans les données récentes, cette sortie n'est pas un filet de sécurité utile : elle remplace le score par des seuils, ce que la règle d'or interdit, et elle n'a aidé qu'une fois, en masquant un autre défaut du livre.

## Travail demandé

Un seul commit : `fix(livre): un meilleur enchaînement qui attend est exécuté, sans repli`.

**Préalable.** Les fiches 102 et 105 doivent être intégrées. Sans le rang de victoire de la fiche 102, supprimer la sortie fait perdre la mise à mort de 55085314 T12 : vérifier que ses tests passent avant de commencer.

1. Écrire les deux tests nouveaux de la section suivante et les voir échouer.
2. Dans `planWithBook` (`BookPlanner.ts:378-382`), supprimer la sortie : plus de test « ne fait rien », plus de ligne « best sequence does nothing this turn: fallback », plus de `return null` à cet endroit. Le tour 1 vide du meilleur enchaînement passe par `toPlan` et `laserChecked` comme un autre et il est rendu tel quel. La condition `first.allyAid === null` ajoutée par la fiche 101 disparaît avec la sortie.
3. Ne rien changer aux autres retours nuls : `planWithBook` rend encore null sans faisceau (`planBeam` nul ou sans meilleur enchaînement : données absentes, tronquées ou périmées, budget épuisé d'entrée, aucun ennemi), sur une exception (rattrapée par `guarded`), ou si tous les plans sont écartés par le contrôle du laser. Dans ces cas seulement, `planAct` joue. Ne pas toucher aux appels de `planAct` (`BookTurn.ts:103`, `BulbTurn.ts:46`).
4. Mettre à jour les commentaires devenus faux : `BookPlanner.ts` (ligne 365, « ou null (rien d'utile à faire… » ; lignes 372-373, « Un plan qui ne fait rien arrête la liste (repli) ») et `BookTurn.ts` (lignes 39-41, « aucune action utile… un tour n'est jamais perdu »). Aucun changement de code n'est attendu dans `BookTurn.ts` ni dans `BulbTurn.ts`.
5. Réécrire le test existant décrit plus bas.
6. Rejouer les 12 tours récents cités au constat, avant et après le changement, et donner le résultat tour par tour dans la réponse (ce que le livre exécute, ce que le repli jouait).
7. Documents, dans le même commit : `docs/strategies.md` (chaîne de décision, étape « Repli » : retirer « aucune action utile » ; section « Livre » : les phrases « sans tir promis le plan nul rend la main au repli, dont la sortie de stagnation avance » et « `planAct` seulement si tous sont écartés ou si le suivant ne fait rien ») ; `docs/observation-et-faisceau.md` (« Choix du meilleur plan » : « Si la meilleure suite ne fait rien ce tour-ci… un tour n'est jamais perdu »). `docs/strategies.md` est à 250 lignes pour un budget de 250 : modifier en place, ne pas ajouter de ligne.
8. Incrémenter `// file version: N` de chaque fichier `.ts` modifié, ajouter une ligne à `ChangeLog.md`.

**À ne pas faire.**

- Garder la sortie sous condition (« seulement si les tours simulés ont des dégâts ou un soin ») : c'est une règle de plus à côté du score, et sur les 7 tours à faisceau nul le repli n'a rien apporté.
- Changer le progrès du livre en distance de marche : c'est une amélioration de modèle à part, pas un préalable de cette fiche.
- Ajouter un seuil ou une marche forcée pour compenser un plan vide : le plan vide est le verdict du score.

## Tests de régression attendus

- **Plan vide rendu** — `tests/combat-book-beam.test.mjs` (existe). Monde « attendre puis tirer » : ennemi qui approche, cases proches dangereuses, aucun boost. Attendu : `planWithBook` rend un plan non nul sans action (`tpUsed` 0, `destination` égale à ma case). Échoue aujourd'hui : null.
- **Tour complet sans repli** — dans un fichier qui joue un tour complet avec `makeTurnWorld` et `captureLines` (`tests/helpers/turn-world.mjs`), par exemple `tests/turn-robustness.test.mjs` (existe). Kassbi à 0 PM, ennemi hors de portée, aucune puce : le meilleur enchaînement est vide. Attendu : aucune action, aucune ligne `[Reserve]` ni `SkipShootOrChip`, aucune ligne « best sequence does nothing », une ligne `[Book] chosen`. Échoue aujourd'hui : 4 lignes `[Reserve]` et 1 `SkipShootOrChip` dans ce monde (relecture).
- **Test existant à réécrire** — `tests/combat-book-beam.test.mjs`, « an enemy that did not close in last turn is simulated holding: the beam stops waiting for it (fight 55039476, turns 9-64) » (ligne 576 ; l'assertion de la ligne 586 attend null). Garder son intention, « pas de boost dépensé quand l'ennemi tient sa distance », et la vérifier sur le plan rendu : plan non nul, sans boost, `tpUsed` 0. Mettre à jour son commentaire (lignes 579-580). C'est le seul test existant qui change : mesuré par l'étude sur une copie, et retrouvé à la relecture (1 échec sur 962 avec la seule suppression de la sortie).

## Risques et points d'attention

- **Risque : moyen.** Sans la valeur de la victoire (fiche 102), on perd le cas 55085314 T12.
- **Poireau bloqué derrière un obstacle.** Il attendra l'approche passive (3 tours) au lieu de marcher tout de suite avec le repli. Aujourd'hui le livre annule de toute façon cette marche au tour suivant.
- **Bulbes.** Un bulbe n'a pas d'approche passive : `playBulbTurn` (`BulbTurn.ts`) n'appelle pas `passiveApproach`. Un bulbe dont le meilleur enchaînement est vide ne bougera plus ; dans l'archive, le repli avait marché 3 fois sur 12 sorties de bulbe. Déduit par lecture, effet non mesuré : le dire dans la réponse et donner l'indicateur à suivre (tours de bulbe sans action).
- **Boosts lancés seuls par le repli.** Ils disparaissent (82 fois dans l'archive, 0 fois sur les 5 versions récentes).
- **Plan vide d'un chef pour un allié.** `planForAllies` (`TeamPlans.ts:232-248`) enverra le plan vide, et l'allié l'exécutera tel quel : cela évite la seconde recherche d'un bulbe. Ne pas modifier `TeamPlans.ts` (couloir EQP) ; son message « none (nothing useful found for it, or data cut) » ne sort plus que sans faisceau.
- **Ordre d'équipe.** Avec un plan vide non nul, `issueOrders` (`BookTurn.ts:109`) reçoit la cible du plan vide (l'ennemi le plus proche, `toPlan`) au lieu de null : la source journalisée devient « leader plan » au lieu de « local rule ». Déduit par lecture ; vérifier que la cible désignée reste la même.
- **Rejeu des 12 tours.** Il demande de reconstruire l'état d'un tour archivé : c'est ce que fournit le banc de la fiche 04, qui n'est pas dans les dépendances déclarées. Les scripts de `refactoring/sondes/plan-jete/` lisent les journaux, ils ne rejouent pas une décision. Si le banc n'est pas intégré, le dire avant de commencer.
- **Sondes.** Les scripts de `refactoring/sondes/` sont des points de départ non maintenus : chemins absolus à adapter ; `sorties.py` lit un fichier intermédiaire (`tours.json`) produit par `tours.py`.
- **Publication.** C'est un changement tactique large : ne pas le publier dans le même lot qu'un autre changement tactique large, pour pouvoir lui attribuer ce qu'on verra en combat. Indicateur à suivre : part des tours finis par le repli gelé (3,6 % avant).

## Fichiers concernés (prévision)

- `src/Classes/Plannification/BookPlanner.ts` (suppression de la sortie, commentaires)
- `src/Brain/BookTurn.ts` (commentaire des lignes 39-41 seulement ; couloir EQP)
- `src/Team/BulbTurn.ts` (aucun changement attendu : son commentaire « Sans plan du livre : plan B » reste vrai ; couloir EQP)
- `tests/combat-book-beam.test.mjs` (un test ajouté, un réécrit)
- `tests/turn-robustness.test.mjs` (ou un autre fichier de tour complet : un test ajouté)
- `docs/strategies.md`
- `docs/observation-et-faisceau.md`
- `ChangeLog.md`

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `fix(livre): un meilleur enchaînement qui attend est exécuté, sans repli`

## Hors périmètre

- Ajouter une condition « seulement si les tours simulés ont des dégâts » : règle de plus à côté du score, écartée.
- Le report des puces après une cible morte : écarté (4 lancers récupérables sur 443 combats).
- Mesurer le progrès du livre en distance de marche : amélioration de modèle à part, prévue par la fiche 307.
- Toucher à l'approche passive (la donner aux bulbes, la retirer aux poireaux) : pas ici ; l'approche passive est l'objet de la fiche 307.

## Critères de fin

- Les 12 tours cités sont rejoués (banc de la fiche 04 ou script) et le résultat est donné tour par tour.
- Touche `BookTurn.ts` et `BulbTurn.ts` : ne pas intégrer pendant une fiche EQP en cours.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.
- Relecture : seul un commentaire de `BookTurn.ts` doit changer, et rien dans `BulbTurn.ts`. Si aucun fichier du couloir EQP n'est modifié à la fin, le dire : la contrainte d'intégration ci-dessus tombe.
- Le test existant de la ligne 576 est réécrit, pas supprimé.

## À trancher par l'éleveur

Un bulbe n'a pas d'approche passive. Après cette fiche, un bulbe dont le meilleur enchaînement est vide restera immobile, là où le repli marchait parfois (3 fois sur 12 dans l'archive). Est-ce acceptable en attendant la fiche 307 ?

**Recommandation de l'étude.** Oui : c'est le verdict du score. À surveiller dans les combats avec bulbes jusqu'à la fiche 307.

**Décision de l'éleveur (30 novembre 2026).** Recommandation acceptée.

L'agent applique cette décision. Si elle contredit une étape de « Travail demandé », la décision l'emporte et il le dit dans sa réponse.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Recompte indépendant (tours.py, sorties.py, repli_vs_livre.py dans le dossier refactoring/sondes/plan-jete). Toute l'archive : 2 488 tours avec livre, 228 plans nuls, dont 223 « does nothing » (9,0 %), 4 cartes de danger coupées, 1 autre : chiffres de l'auditeur retrouvés à l'unité (rien 96, boost seul 82, marche 26, boost + marche 12, tir 7 ; 386 PT sur 2 349). Mais 138 de ces 223 tours viennent de versions à faisceau d'un seul tour, 33 de la version 91a3a43. Sur les 5 versions à profil par poids (bfae93f à 2f97ffa) : 12 tours sur 332 (3,6 % ; 12 sur 318 hors approche passive), aucune autre cause de plan nul. Causes : 5 « attendre puis tirer » (55085117 T4, 55085312 T4, 55085314 T12, 55085902 T5 et T17 ; l'auditeur en comptait 4) et 7 faisceaux entièrement à 0 (55084891 T7, 55085062 T9 et T11, 55085105 T2, T4, T6, 55085902 T8). Ce que le repli a joué, positions lues dans fight.json : 8 RECULS de 1 à 4 cases que le livre défait au tour suivant (55085062 T9-T12, 55085105 T2-T6, 55085117 T4-T5, 55085902 T5-T6 et T17-T18) ; l'auditeur écrit à tort que le repli « a avancé » aux tours 5 et 17 de 55085902 (distance 7 -> 11) et aux tours 2, 4, 6 de 55085105 (19 -> 22, 13 -> 16, 7 -> 10). 2 avancées dans le danger sans tir (55084891 T7 : danger 102, 98 PV subis ; 55085902 T8 : danger 78,75, 77 PV subis). 1 tour identique (rien). 1 seul tour meilleur : 55085314 T12, le repli tue un ennemi à 10 PV que le livre laissait vivre, faute de valeur donnée à la victoire. Tours de bulbe : 12 sorties, le repli n'a rien fait 9 fois, a marché 3 fois, n'a jamais lancé de puce. Coût recalculé (opérations du tour hors recherche du livre, médianes par version) : 190 000 contre 42 000 (361a352), 200 000 contre 42 000 (c7da0ca), 217 000 contre 56 000 (2f97ffa), sur 1 000 000. Le progrès du livre est bien une distance de Manhattan (BookBeam.ts:353-357) ; le repli lit la distance de marche. Le seul test qui fixe cette sortie (tests/combat-book-beam.test.mjs:576-586) la justifie par la sortie de stagnation du repli ; or `passiveApproach` (3 tours passifs, BookTurn.ts:84) fait ce travail avant le livre. Suppression de la sortie essayée sur copie (fixB) : le plan vide s'exécute sans erreur ni appel au repli, et ce test est le seul des 956 à changer.

</details>
