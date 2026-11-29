---
id: "106"
titre: "Quand le meilleur enchaînement commence par attendre, exécuter ce choix au lieu d'appeler le repli gelé"
couloir: FSC
priorite: P1
moteur: fable
reflexion: high
taille: M
depend_de: [102, 105]
parallele_avec_precedente: non
etat: a-faire
---
# 106 · Quand le meilleur enchaînement commence par attendre, exécuter ce choix au lieu d'appeler le repli gelé

| | |
|---|---|
| Moteur | **Fable** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (105) | Non : même couloir. |
| Dépend de | 102, 105 |
| Débloque | 107 |
| Couloir | FSC — Livre et faisceau (`src/Classes/Plannification/Book*.ts`, `CombatBook.ts`, `AllySupport.ts`, `StrengthBoost.ts`) |
| Priorité | P1 — à faire d'abord |
| Taille | M (une journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Quand le premier tour du meilleur enchaînement est vide, le livre rend la main au repli gelé, qui décide par seuils : le verdict du score est remplacé. Sur les versions récentes ce repli est inutile ou nuisible dans 10 tours sur 12. Rendre le plan vide et l'exécuter ; le repli ne reste que sans faisceau (carte coupée, exception, budget).

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

### Constat 1 — confirmé avec corrections, gravité moyenne, effort M

Source : vérification « plan-jete », verdict 2 ; constats d'audit : livre-preparation-4, execution-repli-budget-3.

**Ce qui est établi.** Quand le premier tour du meilleur enchaînement du faisceau est vide (rester, ne rien dépenser), `planWithBook` rend null (BookPlanner.ts:378-382) et le repli gelé `planAct` joue à la place (BookTurn.ts:103, BulbTurn.ts:46). Le verdict du score est donc remplacé par les seuils du repli. Le chiffre de 9 % des tours vaut pour toute l'archive ; sur les versions récentes c'est 3,6 %.

**Ampleur.** Mesuré : 3,6 % des tours de poireau sur les 5 versions récentes (12 sur 332), 9,0 % sur toute l'archive (223 sur 2 488, dominé par des versions périmées). Sur ces 12 tours : mieux 1, pareil 1, inutile ou pire 10, dont 175 PV subis pour 0 dégât. Sur toute l'archive : 388 dégâts infligés par le repli en 6 tours, 17 fins de tour sur une case plus dangereuse que celle du livre (581 PV subis ensuite). Déduit : un tour de tir retardé à 55085117 T5 et 55085902 T18 (le livre prévoyait 52,5 et 53 dégâts). Mesuré : environ 150 000 opérations de plus par tour concerné. Ce n'est pas un filet de sécurité utile dans les données récentes : c'est une violation de la règle d'or, masquée une fois par un autre défaut du livre.

## Travail demandé

**Pour le constat 1.** Dans l'ordre : (1) corriger d'abord la valeur de la victoire dans le faisceau (constats hors de ce lot), sinon on perd la mise à mort de 55085314 T12 ; (2) supprimer la sortie de BookPlanner.ts:378-382 : le plan vide du meilleur enchaînement est rendu et exécuté tel quel, `planAct` ne reste que sans faisceau (carte de danger coupée, exception, budget). Ne pas ajouter la condition proposée par livre-preparation-4 (« seulement si les tours simulés ont des dégâts ou un soin ») : c'est une règle de plus à côté du score, et sur les 7 tours à faisceau nul le repli n'a rien apporté. (3) Le progrès en distance de marche dans le livre (proposition d'execution-repli-budget-3) est une amélioration de modèle à part, pas un préalable.

## Tests de régression attendus

- **Constat 1.** tests/combat-book-beam.test.mjs : monde « attendre puis tirer » (ennemi qui approche, cases proches dangereuses, aucun boost) : `planWithBook` rend un plan non nul sans action (tpUsed 0, destination = ma case) et le tour complet n'écrit ni `[Reserve]` ni `SkipShootOrChip`. Échoue aujourd'hui. Le test existant lignes 576-586 (qui attend null) est à réécrire : même intention (« pas de boost dépensé quand l'ennemi tient sa distance »), vérifiée sur le plan rendu.

## Risques et points d'attention

- **Constat 1.** Moyen. Sans la valeur de la victoire, on perd le cas 55085314 T12. Un poireau bloqué derrière un obstacle attendra l'approche passive (3 tours) au lieu de marcher tout de suite avec le repli, mais aujourd'hui le livre annule cette marche au tour suivant. Les boosts lancés seuls par le repli (82 fois dans l'archive, 0 fois sur les 5 versions récentes) disparaissent. Le plan vide d'un chef pour un bulbe sera envoyé et exécuté tel quel, ce qui évite la seconde recherche du bulbe. À rejouer sur les 12 tours récents avant publication ; docs/strategies.md et docs/observation-et-faisceau.md à mettre à jour.

## Fichiers concernés (prévision)

- src/Classes/Plannification/BookPlanner.ts
- src/Brain/BookTurn.ts
- src/Team/BulbTurn.ts
- tests/combat-book-beam.test.mjs
- docs/strategies.md
- docs/observation-et-faisceau.md

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `fix(livre): un meilleur enchaînement qui attend est exécuté, sans repli`

## Hors périmètre

- Ajouter une condition « seulement si les tours simulés ont des dégâts » : règle de plus à côté du score, écartée.
- Le report des puces après une cible morte : écarté (4 lancers récupérables sur 443 combats).

## Critères de fin

- Les 12 tours cités sont rejoués (banc de la fiche 04 ou script) et le résultat est donné tour par tour.
- Touche `BookTurn.ts` et `BulbTurn.ts` : ne pas intégrer pendant une fiche EQP en cours.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Recompte indépendant (tours.py, sorties.py, repli_vs_livre.py dans le dossier verif-plan-jete). Toute l'archive : 2 488 tours avec livre, 228 plans nuls, dont 223 « does nothing » (9,0 %), 4 cartes de danger coupées, 1 autre : chiffres de l'auditeur retrouvés à l'unité (rien 96, boost seul 82, marche 26, boost + marche 12, tir 7 ; 386 PT sur 2 349). Mais 138 de ces 223 tours viennent de versions à faisceau d'un seul tour, 33 de la version 91a3a43. Sur les 5 versions à profil par poids (bfae93f à 2f97ffa) : 12 tours sur 332 (3,6 % ; 12 sur 318 hors approche passive), aucune autre cause de plan nul. Causes : 5 « attendre puis tirer » (55085117 T4, 55085312 T4, 55085314 T12, 55085902 T5 et T17 ; l'auditeur en comptait 4) et 7 faisceaux entièrement à 0 (55084891 T7, 55085062 T9 et T11, 55085105 T2, T4, T6, 55085902 T8). Ce que le repli a joué, positions lues dans fight.json : 8 RECULS de 1 à 4 cases que le livre défait au tour suivant (55085062 T9-T12, 55085105 T2-T6, 55085117 T4-T5, 55085902 T5-T6 et T17-T18) ; l'auditeur écrit à tort que le repli « a avancé » aux tours 5 et 17 de 55085902 (distance 7 -> 11) et aux tours 2, 4, 6 de 55085105 (19 -> 22, 13 -> 16, 7 -> 10). 2 avancées dans le danger sans tir (55084891 T7 : danger 102, 98 PV subis ; 55085902 T8 : danger 78,75, 77 PV subis). 1 tour identique (rien). 1 seul tour meilleur : 55085314 T12, le repli tue un ennemi à 10 PV que le livre laissait vivre, faute de valeur donnée à la victoire. Tours de bulbe : 12 sorties, le repli n'a rien fait 9 fois, a marché 3 fois, n'a jamais lancé de puce. Coût recalculé (opérations du tour hors recherche du livre, médianes par version) : 190 000 contre 42 000 (361a352), 200 000 contre 42 000 (c7da0ca), 217 000 contre 56 000 (2f97ffa), sur 1 000 000. Le progrès du livre est bien une distance de Manhattan (BookBeam.ts:353-357) ; le repli lit la distance de marche. Le seul test qui fixe cette sortie (tests/combat-book-beam.test.mjs:576-586) la justifie par la sortie de stagnation du repli ; or `passiveApproach` (3 tours passifs, BookTurn.ts:84) fait ce travail avant le livre. Suppression de la sortie essayée sur copie (fixB) : le plan vide s'exécute sans erreur ni appel au repli, et ce test est le seul des 956 à changer.

</details>
