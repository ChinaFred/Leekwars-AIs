---
id: "01"
titre: "Rattraper l'archive et jouer les combats de référence"
couloir: PREP
priorite: P1
moteur: sonnet
reflexion: low
taille: S
depend_de: []
parallele_avec_precedente: sans-objet
etat: a-faire
---
# 01 · Rattraper l'archive et jouer les combats de référence

| | |
|---|---|
| Moteur | **Sonnet** |
| Niveau de réflexion | **faible (`low`)** |
| Parallèle avec la fiche précédente | Sans objet : première fiche. Parallèle avec toutes les fiches PREP. |
| Dépend de | aucune |
| Débloque | 116, 304 |
| Couloir | PREP — Préparation : mesure, outillage, documents (fiches toutes parallèles entre elles) |
| Priorité | P1 — à faire d'abord |
| Taille | S (moins d'une demi-journée d'agent) |
| Agents | éleveur (lancement des combats et du workflow), puis `stratege` pour la lecture |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Donner au plan une base mesurée : archiver les combats déjà joués et non archivés, puis obtenir au moins 20 combats de Kassbi sur la version publiée (dont des combats avec invocation) et un combat d'éleveur Kassbi + Poireautecteur. Sans cela aucune fiche à effet tactique ne peut être validée en combat.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

### Constat 1 — confirmé avec corrections, gravité majeure, effort S

Source : vérification « budget-recherche », verdict 5 ; constats d'audit : mesures-ops-10, coherence-docs-code-5.

**Ce qui est établi.** Dans l'archive du dépôt, les 10 dernières publications (c3f338b à 7ed890c) n'ont aucun combat et Kassbi n'a que 2 combats depuis le plafond à 95 %. Mais l'archive est en retard, pas vide à la source : 29 combats joués après le dernier archivé figurent dans l'historique public du jeu.

**Ampleur.** MESURÉ : 0 combat archivé pour 10 publications ; 29 combats à archiver, dont 26 sur la version actuelle mais avec Poireautecteur (1 cœur, 1 M ops). Kassbi (3 M ops, celui dont le budget est en question) : 1 seul combat après 15:22 et aucun sur la version actuelle. Aucun combat à plusieurs poireaux.

### Constat 2 — confirmé avec corrections, gravité moyenne, effort M

Source : vérification « bulbes-compteur », verdict 9 ; constats d'audit : combats-equipe-7, mesures-ops-7.

**Ce qui est établi.** L'invocation sous sa forme actuelle (valeur moyenne du bulbe, commit f8909fe) n'a aucun combat archivé : ni son coût en opérations ni son moment ne sont mesurés. Le seul combat avec la sous-phase summon (55085491, ancienne simulation) y passait 58 à 74 % du faisceau. Le terme protéine de la valeur moyenne repose sur le même modèle « je frappe de tous mes PT avec mon meilleur item » que le boost d'allié ; le leurre n'est pas compté.

**Ampleur.** MESURE : 0 combat du code actuel. DEDUIT hors jeu : coût de summon passé d'environ 60-70 % à moins de 10 % du faisceau. SUPPOSE : la valeur du leurre (7 attaques ennemies sur 7 bulbes à 55084891, 0 à 55084887).

### Constat 3 — confirmé avec corrections, gravité moyenne, effort S

Source : vérification « equipe-protocole », verdict 12 ; constats d'audit : combats-equipe-3.

**Ce qui est établi.** Aucun combat archivé ne contient deux poireaux de l'éleveur : la réception de messages entre poireaux, l'échange de profils, le plan envoyé à un poireau et la succession n'ont jamais tourné en jeu.

**Ampleur.** Mesuré : 0 combat sur 443. Tout le code d'équipe pour poireaux n'a tourné que sous Node.

### Constat 4 — audit, gravité majeure (mesure-dans-journaux)

Source : constat d'audit coherence-docs-code-5, non repris par un vérificateur : relire le code avant d'agir.

**Ce qui est établi.** Les dix dernières publications n'ont aucun combat archivé

**Emplacements.** LWGarden/Data/publications.json, LWGarden/Data/resume.md:5, ChangeLog.md:7, .claude/skills/profil-ops/SKILL.md:39

**Effet.** Rien de ce qui suit n'a de mesure : réserve du chef (amorce 0,20), valeur moyenne d'invocation, profil de soutien des bulbes, « achever puis entamer », cible désignée, recherche à 95 %. Les mentions « ops réelles non mesurées » et « effet en combat non mesuré » des documents ne peuvent pas être levées. Une régression de ces versions passerait inaperçue.

## Travail demandé

**Pour le constat 1.** Lancer maintenant le workflow « Archive des combats » puis `git pull` (durée de conservation des journaux côté site : non vérifiée), relancer les mesures sur ces 29 combats, puis jouer au moins 20 combats de Kassbi sur la version actuelle, dont des combats avec invocation. Pour les questions de recherche, le banc hors ligne (voir « nouveaux ») retire cette dépendance. Rappel tiré de la mémoire du dépôt : un combat de test (contexte 0) n'est jamais archivé par ce workflow.

**Pour le constat 2.** 1) Mesurer avant tout réglage : archiver au moins 10 combats de Kassbi avec la version publiée (workflow « Archive des combats ») et lire `summon` dans `[Book] ops`, les lignes `[Book] summon`, `[Team] ops reserve` et la nouvelle ligne `[Bulb] ops`. 2) Le terme protéine de summonValue suit la correction du boost d'allié (dégâts prévus du chef, pas allyTurnDamage à PT pleins). 3) Ne PAS ajouter de terme leurre maintenant : deux combats contradictoires, et il faudrait d'abord que la mémoire des ennemis note leurs tirs sur un bulbe. 4) La mémoïsation de bestSummon proposée par mesures-ops-7 n'a plus d'objet tant que la mesure ne montre pas plus de 20 %.

**Pour le constat 3.** Jouer le combat d'éleveur du jardin proposé (Kassbi avec puny_bulb + Poireautecteur, contexte `team_message` actif), mais APRÈS avoir choisi l'architecture : c'est le combat B de validation. Si les plans sont gardés, les lignes attendues par l'auditeur sont les bonnes.

**Pour le constat 4.** Avant tout nouveau changement de stratégie : jouer et archiver au moins 20 combats de la version en place (workflow « Archive des combats »), dont des combats d'équipe.

Lire d'abord : `[Team] ally plans cost`, `[Team] ops reserve`, `[Book] ops … summon`, `SEARCH CUT` et `Operations:`.

## Tests de régression attendus

- **Constat 1.** Sans objet (donnée, pas code). Contrôle utile : une commande LWGarden qui compare l'historique public aux dossiers archivés et affiche le nombre de combats en attente.
- **Constat 2.** tests/summon-value.test.mjs : à dégâts prévus nuls sur les tours couverts, la composante boost de summonValue vaut 0 et l'invocation ne bat plus un tir de même coût ; à dégâts prévus élevés, valeur inchangée.
- **Constat 3.** Sans objet (validation en jeu).

## Risques et points d'attention

- **Constat 1.** Aucun pour le code. Les 26 combats de Poireautecteur (peu de puces, 1 M ops) ne disent rien du budget de Kassbi.
- **Constat 2.** Baisser le terme protéine retarde l'invocation quand le chef ne frappe pas : effet voulu, à vérifier sur les combats archivés. Aucun risque pour l'étape 1.
- **Constat 3.** Un combat d'éleveur compte au classement de l'éleveur ; un combat de test n'est pas archivé par le workflow (mémoire du dépôt) mais ses journaux se lisent par l'API.

## Fichiers concernés (prévision)

- LWGarden/Data/ (écrit par le workflow « Archive des combats », jamais à la main)
- LWGarden/Data/resume.md (régénéré)

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- Aucun commit de code. Le workflow « Archive des combats » publie lui-même les données ; `git pull` ensuite.

## Hors périmètre

- Lancer un déploiement : seulement sur demande explicite de l'éleveur (skill `deploie-leek`).
- Régler quoi que ce soit dans `src/` à partir de ces combats : c'est l'objet des autres fiches.

## Critères de fin

- L'archive contient les combats de l'historique public postérieurs au dernier combat archivé.
- Au moins 20 combats de Kassbi sur la version publiée sont archivés, ou le nombre réel est donné avec la raison.
- Un combat d'éleveur Kassbi + Poireautecteur est joué et ses journaux sont lus (un combat de test n'est pas archivé par le workflow : le lire par l'API).
- `LWGarden/Data/resume.md` est régénéré ; le bilan de Kassbi et celui de Poireautecteur sont donnés séparément dans la réponse.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Script sur publications.json et les 443 dossiers : 50 publications, 264 combats avant la première, 24 publications sans combat dont les 10 dernières ; dernier combat archivé 55085902 (15:22 UTC, version 2f97ffa) ; depuis eb34554 : 39 combats, 37 de Poireautecteur et 2 de Kassbi ; un seul poireau à nous dans chacun des 443 combats ; aucun logs.json ne contient `RAM: `, `[Team] ops reserve`, `[Team] ally plans cost` ni `skipped, ops`. Dernier commit d'archive : bb997d7 à 15:34 UTC. GET de l'historique public du fermier (472 combats) : 29 combats postérieurs à 55085902, soit 2 de Poireautecteur à 16:53 et 16:54 et 1 de Kassbi à 17:31 (55087642), tous trois sous la version b0d7f62, puis 26 de Poireautecteur entre 22:46 et 22:48 UTC sous la version actuelle 7ed890c.

</details>

<details>
<summary>Constat 2</summary>

Archive recomptée : dernier combat 55085902 (version 2f97ffa, Poireautecteur) ; 0 ligne `[Tactical] summon`, 0 `ops reserve`, 0 `RAM:` ; 4 lignes `[Book] ops` avec summon, toutes à 55085491 : 1 606 049 sur 2 778 504 (58 %), puis 74, 69 et 67 % ; profondeur 2 aux 4 tours ; 96,7 / 55,4 / 54,4 / 66,9 %. Code : src/Classes/Plannification/BookBeam.ts:998-999 passe damage = allyTurnDamage(moi) à summonValue, soit 208,6 pour Kassbi (épée large de portée 1) : protéine modélisée 0,33 x 2 x 208,6 x 90/260 = 47,7 points par lancer, contre environ 80 dégâts gagnés pour 9 lancers. Bulbes : 16 invoqués, 10 tués, dont 9 d'un seul coup (pas 10 : celui de 55084838 en a reçu 3). CORRECTION sur le coût : ma sonde hors jeu probe_summon_cost.mjs (dist actuel, monde proche de Kassbi) donne une sous-phase summon de 2,7 à 8,4 % des unités de travail du faisceau et un faisceau 7 à 18 % plus gros avec la puce : le risque d'opérations de mesures-ops-7 est très probablement levé (unités de travail, pas des opérations). Même sonde : à 20 cases de l'ennemi, le meilleur tour 1 est l'invocation (352,5 contre 306,3).

</details>

<details>
<summary>Constat 3</summary>

Mon recomptage sur les 443 combats : types 0 (440), 5, 6 et 7 (1 chacun) ; 0 ligne `[Team] message from`, `messages:`, `profile of`, `ops reserve`, `ally plans cost`, `succession`, `role: follower` ; 166 `role: leader` ; 12 `sent (Network)` et 12 `board + message`, tous dans 55084979, vers des bulbes. Trois des points « non vérifiés » de l'auditeur sont tranchés par la source du moteur. (1) `Message.Type.CUSTOM` est le nombre 13 : FightConstants.java l.221 et objects.js l.715 (`MESSAGE_` -> `Message.Type`), test du moteur TestPolyglotObjectApi l.664. (2) `Network.getMessages()` rend un vrai tableau d'objets `Message` dont `author` est une entité avec `id` (objects.js l.461-467 et 545-549) : `parse` de TeamChannel est correct. (3) `params` arrive sous forme de tableau du moteur présenté au script (TypeMarshaller.toGuest) ; le test du moteur l.413 affirme `Array.isArray(me.states)` sur un tableau rendu de la même façon et l.188 utilise `.includes` : les décodeurs devraient donc fonctionner. (4) Ordre de jeu : établi (StartOrder, Order, combat 55005849). Reste réellement non vérifié : le trajet complet en combat.

</details>

<details>
<summary>Constat 4</summary>

Mesuré sur l'archive par un script de lecture :
- le dernier combat archivé est 55085902, version 2f97ffa publiée à 15:15 UTC, avec un seul combat ;
- publications.json liste 10 publications après elle, jusqu'à 7ed890c ;
- sur les 14 dernières versions archivées, deux seulement atteignent 20 combats (a627a9e : 50, c7da0ca : 21) ;
- lignes `[Team] ops reserve` et `[Team] ally plans cost` : 0 dans toute l'archive ;
- lignes `[Book] ops … summon` : 9, toutes de l'ancienne méthode.

Cadence : 41 entrées du ChangeLog datées du 2026-11-29 et 48 commits feat / fix / perf / refactor ce jour-là.

Le skill profil-ops dit : « Sans chiffre, ne change rien » et « Moins de 20 combats par version : ne conclus pas ».

</details>
