---
id: "04"
titre: "Banc d'essai hors ligne : rejouer les décisions des combats archivés"
couloir: PREP
priorite: P1
moteur: fable
reflexion: high
taille: M
depend_de: []
parallele_avec_precedente: oui
etat: a-faire
---
# 04 · Banc d'essai hors ligne : rejouer les décisions des combats archivés

| | |
|---|---|
| Moteur | **Fable** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (03) | Oui. |
| Dépend de | aucune |
| Débloque | 113, 117 |
| Couloir | PREP — Préparation : mesure, outillage, documents (fiches toutes parallèles entre elles) |
| Priorité | P1 — à faire d'abord |
| Taille | M (une journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Construire un banc qui reconstruit l'état de chaque début de tour d'un de nos poireaux à partir de `fight.json`, rejoue la décision avec le code compilé courant, et compare deux versions du code sur les mêmes états. Il sert à juger un réglage du faisceau sans attendre vingt combats par variante.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

### Constat 1 — nouveau, trouvé pendant la vérification

Source : vérification « budget-recherche », constat nouveau 1.

**Ce qui est établi.** Aucun banc d'essai hors ligne : chaque réglage du faisceau attend des combats réels, alors que les états archivés et le moteur officiel permettent de s'en passer

**Emplacements.** tests/book-beam-equivalence.test.mjs, tests/combat-book-standoff-fight-55005067.test.mjs, LWGarden/src/FightSummary.py, LWGarden/Data/fights/55085491/fight.json, src/Classes/Plannification/BookPlanner.ts:36

**Effet.** Largeur, profondeur, seuils, poids : aucune de ces questions ne peut être tranchée avant d'avoir joué et archivé au moins 20 combats par variante, et les dix dernières publications n'en ont aucun dans l'archive. Les sondes sur mondes aléatoires disent si une décision change, pas si elle est meilleure en combat.

## Travail demandé

**Pour le constat 1.** Banc A, rejeu des décisions (effort M, environ 400 lignes de .mjs, sans dépendance) : 1. reconstruire l'état au début de chaque tour de notre poireau à partir de fight.json (grille et ligne de vue déjà écrites dans tests/, positions par l'action 10, PV par 101, 103 et 108 à 111, morts 5, invocations 9, arme 13, délais des puces par l'action 12 et une table des puces mise en cache, effets par 301 à 304) ; 2. simulacre de `Fight` et `Field`, puis les vrais `observeTurn` et `planBeam` ; 3. auto-validation : avec le build du commit qui a joué, le rejeu doit redonner `[Reachable]`, `[Threat]`, le nombre d'unités de travail et `[Book] chosen` du journal ; les tours non reproduits sont exclus et comptés ; 4. sortie par variante : part des tours où le tour 1 change (clé, actions), écart de total à horizon égal, unités de travail, liste des tours changés pour le stratège. Banc B, combats en boucle fermée sur le moteur officiel (effort L, dans un job CI avec Docker) : scénarios tirés des combats archivés, IA A contre IA B sur N graines et les deux côtés ; il donne le taux de victoire et les opérations réelles, donc aussi la mesure d'ops qui manque aux versions récentes. A d'abord : il suffit pour le nombre de parents, l'arrêt sur unanimité et le seuil des boosts ; B avant de déployer un changement de largeur ou de profondeur.

## Tests de régression attendus

- À définir par l'agent : un test qui échoue sans le changement (règle du dépôt), ou dire pourquoi aucun test ne s'applique.

## Risques et points d'attention

- Aucun risque particulier relevé par l'étude.

## Fichiers concernés (prévision)

- scripts/bench/ (nouveau, .mjs sans dépendance)
- tests/ (un test court du banc)
- package.json (script `bench`)
- .claude/skills/profil-ops/SKILL.md

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `build(banc): rejeu hors ligne des décisions des combats archivés`

## Hors périmètre

- Jouer des combats entiers contre une IA adverse (moteur officiel en local) : seulement si le rejeu des décisions ne suffit pas.
- Écrire des sorties dans le dépôt : le banc affiche, il n'écrit aucun fichier suivi.

## Critères de fin

- `npm run bench -- --from <commit A> --to <commit B>` (ou équivalent documenté) donne : nombre d'états rejoués, part des tours 1 différents, exemples d'identifiants de combat et de tour.
- Point de départ disponible : `refactoring/sondes/modele-ennemi/scripts/replay.mjs` (rejeu de 4 800 tours, chemins à adapter).
- Les limites du banc sont écrites en tête du script (ce que `fight.json` ne donne pas).
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Recherche dans le dépôt : aucun outil de rejeu générique. scripts/ contient 4 scripts de dépôt, LWGarden archive et résume, ExternalTooling/loadout choisit un équipement. Les tests contiennent 9 rejeux écrits à la main (carte, positions et danger recopiés d'un combat) et 13 mondes figés ; sur ces 13 mondes aucune variante de largeur (8, 12, 40) ni de raffinement ne change le tour 1 (cases13.mjs : 0 sur 13), alors que sur 2 000 mondes tirés au hasard 8 parents le changent dans 7,4 % des cas. Ce qui existe déjà pour un banc : fight.json donne la carte, les obstacles, les statistiques, l'équipement (`leeks[].equipment`) et toutes les actions ; logs.json donne par tour `[Reachable] me:N`, `[Threat] … danger max/min`, le nombre d'unités de travail, les lignes `[Book] beam` et `[Book] chosen` ; `BookOptions` (BookPlanner.ts:36-81) expose déjà `width`, `depth`, `workLimit` et `budget`. Moteur officiel, lu par GET (README, Dockerfile, test/scenario/scenario1.json, PolyglotEntityAI.java:627-629, action/Action.java) : il joue en local un scénario JSON (entités avec IA, statistiques, armes, puces, case de départ ; carte ; graine ; `max_operations_per_entity`) et transpile le TypeScript à plusieurs fichiers. Non vérifié : je n'ai ni construit ni lancé le générateur (il demande Java 25 et une image native de 127 Mo ; cette session a Java 21 et pas de démon Docker).

</details>
