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
autres_couloirs: []
decision_eleveur: prise
etat: en-cours
---
# 01 · Rattraper l'archive et jouer les combats de référence

| | |
|---|---|
| Moteur | **Sonnet** |
| Niveau de réflexion | **faible (`low`)** |
| Parallèle avec la fiche précédente | Sans objet : première fiche. Partie A (archive) tout de suite ; partie B (combats de référence) après le déploiement de 02 et 03. |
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

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier. Les comptages sur l'archive du dépôt (443 combats) ont été refaits à la relecture de cette fiche, au même commit.

### Constat 1 — confirmé avec corrections, gravité majeure, effort S

Source : vérification « budget-recherche », verdict 5 ; constats d'audit : mesures-ops-10, coherence-docs-code-5.

**Ce qui est établi.** L'archive du dépôt est en retard ; elle n'est pas vide à la source. Son dernier combat est 55085902 (29 novembre, 15:22 UTC, version `2f97ffa`). Les 10 publications suivantes (`c3f338b` à `7ed890c`) n'ont aucun combat archivé. L'historique public du jeu, lu par GET pendant l'étude, contenait 29 combats plus récents : 2 de Poireautecteur (16:53 et 16:54) et 1 de Kassbi (55087642, 17:31) sous la version `b0d7f62`, puis 26 de Poireautecteur (22:46 à 22:48 UTC) sous la version publiée `7ed890c`. Depuis le passage de la recherche à 95 % (`eb34554`), Kassbi n'a que 2 combats archivés.

**Ampleur.** Mesuré (archive recomptée) : 443 combats, 50 publications, 24 publications sans combat dont les 10 dernières ; 264 combats antérieurs à la première publication ; 39 combats depuis `eb34554`, dont 37 de Poireautecteur et 2 de Kassbi ; un seul de nos poireaux dans chacun des 443 combats. Mesuré pendant l'étude et non relu ici (historique public) : 29 combats à archiver, dont 26 sur la version `7ed890c` mais joués par Poireautecteur (1 cœur, 1 M d'opérations). Pour Kassbi (3 M d'opérations, celui dont le budget est en question) : un seul combat après 15:22, et aucun sur `7ed890c`.

### Constat 2 — confirmé avec corrections, gravité moyenne, effort M

Source : vérification « bulbes-compteur », verdict 9 ; constats d'audit : combats-equipe-7, mesures-ops-7.

**Ce qui est établi.** L'invocation sous sa forme actuelle (valeur moyenne du bulbe, commit `f8909fe`) n'a aucun combat archivé : ni son coût en opérations ni le moment où elle est choisie ne sont mesurés. Le seul combat archivé qui porte la sous-phase `summon` dans `[Book] ops` est 55085491, avec l'ancienne simulation : elle y prenait 58 à 74 % des opérations du faisceau (4 lignes). Le terme « protéine » de la valeur d'un bulbe repose sur le même modèle que le boost d'un allié (« je frappe de tous mes PT avec mon meilleur item ») ; l'effet de leurre du bulbe n'est pas compté.

**Ampleur.** Mesuré : 0 combat du code actuel ; dans toute l'archive, 0 ligne `[Tactical] summon`, 0 `[Team] ops reserve`, 0 `RAM:`. Déduit hors jeu (sonde `refactoring/sondes/bulbes-compteur/probe_summon_cost.mjs`, en unités de travail et non en opérations) : la sous-phase `summon` est passée d'environ 60-70 % à moins de 10 % du faisceau (2,7 à 8,4 %). Supposé : la valeur du leurre (7 attaques ennemies sur 7 bulbes dans le combat 55084891, 0 dans 55084887 : deux combats contradictoires).

### Constat 3 — confirmé avec corrections, gravité moyenne, effort S

Source : vérification « equipe-protocole », verdict 12 ; constats d'audit : combats-equipe-3.

**Ce qui est établi.** Aucun combat archivé ne contient deux poireaux de l'éleveur. La réception de messages entre poireaux, l'échange de profils, le plan envoyé à un poireau et la succession du chef n'ont jamais tourné en jeu : tout le code d'équipe pour poireaux n'a tourné que sous Node.

**Ampleur.** Mesuré : 0 combat sur 443 ; 0 ligne `[Team] message from`, `[Team] messages:`, `[Team] profile of`, `[Team] ops reserve`, `[Team] ally plans cost`, `[Team] succession`, `role: follower` ; 166 lignes `role: leader` ; 27 lignes `[Team] plan sent`, toutes vers des bulbes (combats 55084891 et 55084979).

### Constat 4 — audit, gravité majeure (mesure-dans-journaux)

Source : constat d'audit coherence-docs-code-5, non repris par un vérificateur : relire le code avant d'agir.

**Ce qui est établi.** Les dix dernières publications n'ont aucun combat archivé. Rien de ce qu'elles apportent n'est mesuré : réserve du chef (amorce 0,20), valeur moyenne d'invocation, profil de soutien des bulbes, « achever puis entamer », cible désignée, recherche à 95 %. Les mentions « ops réelles non mesurées » et « effet en combat non mesuré » des documents ne peuvent pas être levées. Une régression de ces versions passerait inaperçue.

**Emplacements.** `LWGarden/Data/publications.json`, `LWGarden/Data/resume.md:5`, `ChangeLog.md:7`, `.claude/skills/profil-ops/SKILL.md:39` (« Moins de 20 combats par version : ne conclus pas sur le taux de victoire »).

**Ampleur.** Mesuré : sur les 14 dernières versions archivées, deux seulement atteignent 20 combats (`a627a9e` : 50, `c7da0ca` : 21). Lignes `[Book] ops` avec `summon` : une première estimation donnait 9, le recomptage donne 4, toutes dans le combat 55085491 (ancienne méthode). Cadence du 29 novembre : 41 entrées du ChangeLog et 48 commits `feat`, `fix`, `perf` ou `refactor`.

## Travail demandé

Cette fiche ne modifie aucun code. Deux gestes appartiennent à l'éleveur : lancer le workflow « Archive des combats » et jouer les combats. Toi, tu vérifies, tu lis et tu rends les chiffres. Tu ne lances aucun combat et tu n'envoies aucune IA (contrat, section 7).

### Partie A — rattraper l'archive (constats 1 et 4), tout de suite

1. Demande à l'éleveur de lancer le workflow GitHub « Archive des combats » (`.github/workflows/archive-leek.yml`, lancement manuel). Il exécute `python LWGarden/src/Garden.py archive` et committe `LWGarden/Data` sur la branche par défaut. Fais ensuite `git pull`. N'écris jamais dans `LWGarden/Data/` à la main.
2. Vérifie que l'archive contient des combats postérieurs à 55085902. L'étude en attend 29 (constat 1). Donne le nombre réel. La durée de conservation des journaux côté site n'a pas été vérifiée : si un combat est archivé sans journal (`logs_status` différent de `ok` dans son `meta.json`), dis-le et ne le compte pas dans les mesures.
3. Refais les mesures sur ces combats. `python LWGarden/src/FightSummary.py --fight <id> --turns` déroule un combat ; `--fight <id> --grep <motif>` sort ses lignes de journal. Lis d'abord : `[Team] ally plans cost`, `[Team] ops reserve`, `[Book] ops` (sous-phase `summon`), `SEARCH CUT` et `Operations:`.
4. Range chaque combat par poireau et par version publiée. Les 26 combats de Poireautecteur (1 cœur, 1 M d'opérations, peu de puces) ne disent rien du budget de Kassbi (3 M) : ne mélange jamais leurs chiffres.

### Partie B — combats de référence (constats 2, 3 et 4)

5. Demande à l'éleveur de jouer au moins 20 combats de Kassbi au potager sur la version publiée, dont des combats où la puce d'invocation (`puny_bulb`) est équipée. Pas de combat de test : un combat de test (contexte 0) n'est jamais archivé par le workflow, car l'archive part de l'historique de l'éleveur et ces combats n'y figurent pas.
6. Demande à l'éleveur de jouer un combat d'éleveur du potager : Kassbi (avec `puny_bulb`) et Poireautecteur ensemble, contexte de journal `team_message` actif. C'est le réglage par défaut du profil : il suffit de ne pas appeler `.showTeamMessages(false)`. Ce combat est la référence « avant » des fiches d'équipe (301 à 303) ; il sera rejoué après elles.
7. Attends au moins dix minutes après le dernier combat, puis fais relancer le workflow et refais `git pull`. Avant ce délai le site peut refuser les journaux (`LOGS_NOT_READY_SECONDS = 600` dans `LWGarden/src/FightArchive.py`, hypothèse écrite dans le code). Un combat archivé sans journal est repris au passage suivant du workflow.
8. Invocation (constat 2) : mesure avant tout réglage. Sur au moins 10 combats de Kassbi avec invocation, lis la sous-phase `summon` de `[Book] ops`, les lignes `[Book] summon`, `[Team] ops reserve`, et la ligne `[Bulb] … ops`. Cette dernière n'existe que si la version jouée contient la fiche 02 : sinon écris « ligne absente de cette version » et ne déduis rien à sa place.
9. Équipe (constat 3) : dans le combat d'éleveur, relève les lignes jamais vues en jeu : `[Team] message from`, `[Team] messages:`, `[Team] profile of`, `[Team] ops reserve`, `[Team] ally plans cost`, `[Team] plan sent` vers un poireau, `[Team] succession`, `role: follower`. Relève aussi la ligne `Operations:` du chef, les dégâts par cible et les tours sans action de chaque poireau.
10. Rends le bilan dans ta réponse, pas dans un fichier : victoires, défaites et nuls de Kassbi et de Poireautecteur séparément, par version publiée ; nombre de combats de Kassbi sur la version publiée (20 attendus, sinon le nombre réel et la raison). Si la fiche 03 est déjà intégrée dans ta branche, `python LWGarden/src/FightSummary.py` écrit ce bilan dans `LWGarden/Data/resume.md`. Sinon compte-le toi-même à partir de `fight.json` (`leeks1`, `leeks2`, champ `farmer`) et de `meta.json` (`farmer_id`).

### Ce qu'il ne faut pas faire

- Ne règle rien dans `src/` à partir de ces combats.
- N'ajoute pas de terme « leurre » à la valeur d'un bulbe : deux combats contradictoires, et il faudrait d'abord que la mémoire des ennemis note leurs tirs sur un bulbe.
- Ne mémoïse pas `bestSummon` : sans objet tant que la mesure ne montre pas `summon` au-dessus de 20 % du faisceau.
- Si l'éleveur n'a pas joué les combats de la partie B, arrête-toi après la partie A et dis-le. N'invente aucun chiffre.

Pour une question de recherche (largeur, profondeur ou budget du faisceau), le banc hors ligne de la fiche 04 évite d'attendre ces combats.

## Tests de régression attendus

- Aucun test : cette fiche ne change pas de code. Les constats 1 et 4 portent sur des données, le constat 3 sur une validation en jeu.
- Le test du terme protéine cité par la vérification du constat 2 (`tests/summon-value.test.mjs`) appartient à la fiche 109 : voir « Hors périmètre ».

## Risques et points d'attention

- À VÉRIFIER AVANT D'AGIR : les lignes `[Bulb] … ops` (étape 8) et `[Observe] ops` n'existent pas dans le code au commit `791ed05`. Elles arrivent avec la fiche 02, et le bilan par poireau du résumé avec la fiche 03. Des combats joués sur la version publiée `7ed890c` ne les contiendront pas. Demande à l'éleveur s'il déploie les fiches 02 et 03 avant la partie B.
- **Constat 1.** Aucun risque pour le code. Les 26 combats de Poireautecteur (peu de puces, 1 M d'opérations) ne disent rien du budget de Kassbi.
- **Constat 2.** La mesure ne présente aucun risque. Ces combats serviront aussi à vérifier l'effet de la fiche 109 : baisser le terme protéine retarde l'invocation quand le chef ne frappe pas (effet voulu).
- **Constat 3.** Un combat d'éleveur compte au classement de l'éleveur. La vérification demandait de le jouer après le choix d'architecture des fiches d'équipe, comme combat de validation ; la mission de cette fiche le demande aussi avant, comme référence. Le jouer une fois ou deux est une décision de l'éleveur.
- **Combats de test.** Un combat de test n'est pas archivé par le workflow (constaté sur le combat 55086002). Son déroulé reste lisible par GET (`https://leekwars.com/api/fight/get/<id>`, public) ; ses journaux (`fight/get-logs/<id>`) exigent une clé que l'agent ne voit jamais.

## Fichiers concernés (prévision)

- `LWGarden/Data/fights/<id>/` (`fight.json`, `logs.json`, `meta.json`) : écrits par le workflow « Archive des combats », jamais à la main.
- `LWGarden/Data/resume.md` : régénéré par le workflow, ou par `python LWGarden/src/FightSummary.py`.
- Aucun fichier de `src/`, de `tests/` ou de `docs/`. `LWGarden/Data/exports/` n'est pas suivi par Git.

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- Aucun commit de code. Le workflow « Archive des combats » publie lui-même les données ; `git pull` ensuite.

## Hors périmètre

- Lancer un déploiement : seulement sur demande explicite de l'éleveur (skill `deploie-leek`).
- Régler quoi que ce soit dans `src/` à partir de ces combats : c'est l'objet des autres fiches.
- Corriger le terme protéine de `summonValue` (dégâts prévus du chef, au lieu de `allyTurnDamage` à PT pleins) et son test dans `tests/summon-value.test.mjs` (à dégâts prévus nuls sur les tours couverts, la composante boost vaut 0 et l'invocation ne bat plus un tir de même coût ; à dégâts prévus élevés, valeur inchangée) : fiche 109. Cette fiche-ci ne fait que fournir les combats qui la valideront.
- Écrire une commande LWGarden qui compare l'historique public aux dossiers archivés et affiche le nombre de combats en attente : contrôle utile, mais c'est du code ; non demandé ici.

## Critères de fin

- L'archive contient les combats de l'historique public postérieurs au dernier combat archivé.
- Au moins 20 combats de Kassbi sur la version publiée sont archivés, ou le nombre réel est donné avec la raison.
- Un combat d'éleveur Kassbi + Poireautecteur est joué et ses journaux sont lus (un combat de test n'est pas archivé par le workflow : le lire par l'API).
- `LWGarden/Data/resume.md` est régénéré ; le bilan de Kassbi et celui de Poireautecteur sont donnés séparément dans la réponse.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.
- Aucun fichier d'un autre couloir n'est touché. `LWGarden/Data/resume.md` est aussi régénéré par la fiche 03 : en cas de conflit sur ce fichier, le régénérer (`python LWGarden/src/FightSummary.py`), ne pas le fusionner à la main.

## À trancher par l'éleveur

Jouer les 20 combats de référence et le combat d'éleveur dès maintenant sur la version publiée 7ed890c (sans les lignes [Observe] ops et [Bulb] ops), ou attendre le déploiement des fiches 02 et 03 ? Et le combat d'éleveur, qui compte au classement : une fois avant et une fois après les fiches 301 à 303, ou seulement après ?

**Recommandation de l'étude.** Partie A tout de suite. Partie B : déployer d'abord 02 et 03 (journal seul, aucun changement de jeu), puis jouer les 20 combats et le combat d'éleveur « avant » ; le rejouer après 301 à 303.

**Décision de l'éleveur (30 novembre 2026).** Recommandation acceptée.

L'agent applique cette décision. Si elle contredit une étape de « Travail demandé », la décision l'emporte et il le dit dans sa réponse.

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

## Suivi

- 30 novembre 2026 : partie A faite. Le workflow « Archive des combats » a archivé 77 combats de plus (520 au total), dont 74 sur la version publiée `7ed890c` : 61 victoires, 12 défaites, 1 nul, avec des combats à deux contre deux. Partie B (combats après le déploiement des fiches 02 et 03) : à la main de l'éleveur.
