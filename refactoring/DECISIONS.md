# Décisions qui reviennent à l'éleveur

> **Document historique (30 novembre, jalons J0 et J1).** L'état courant des décisions et des questions est dans `ORCHESTRATION.md`
> (questions numérotées, tri du 3 décembre). Depuis : `debugPause` est retiré (fiche 08) ; la baisse nette de la 113 est abandonnée
> (30 novembre), la suite passe par les fiches 149 et 150 ; la 117 est caduque (3 décembre).

Les relecteurs ont relevé, fiche par fiche, les points que le code ne tranche pas. Chaque question est aussi écrite dans sa fiche.
Répondre ici, ou en une phrase à l'agent qui lance la fiche. Sans réponse, l'agent suit la lecture écrite dans la fiche et le dit.

**Décision de l'éleveur du 30 novembre 2026 : toutes les recommandations de l'étude ci-dessous sont acceptées.** L'architecture
d'équipe est confirmée : chaque poireau calcule son propre plan. L'éleveur veut en plus, plus tard, une coordination légère du
chef (une intention : attaquer, soigner ou booster) : voir l'ébauche de la fiche 308. Restent ouvertes les quatre questions sans
recommandation (fiches 05, 302, 304 et 305).

## À décider avant de lancer le plan

| Fiche | Question | Recommandation de l'étude |
|---|---|---|
| [06](06-strategies-md-lisible-et-a-jour.md) | 1) Budget : le contenu actuel de `docs/strategies.md` demande environ 357 lignes de 400 caractères pour un budget de 250. Condenser fort, relever le budget, ou découper en plusieurs documents ? À décider avant de lancer la fiche, sinon l'agent s'arrêtera à l'étape 9. 2) La fiche corrige `CLAUDE.md` (ligne 49, « Trois documents seulement », alors qu'un quatrième est décrit ligne 51) : l'éleveur accepte-t-il qu'un agent modifie ce fichier de consignes ? | Découper : `docs/strategies.md` garde le livre, l'équipe et les budgets ; le repli gelé part dans une annexe à budget propre, puisqu'il ne bouge plus. Sans réponse, l'agent s'arrête avant de dépasser le budget. |
| [01](01-archive-et-combats-de-reference.md) | Jouer les 20 combats de référence et le combat d'éleveur dès maintenant sur la version publiée 7ed890c (sans les lignes [Observe] ops et [Bulb] ops), ou attendre le déploiement des fiches 02 et 03 ? Et le combat d'éleveur, qui compte au classement : une fois avant et une fois après les fiches 301 à 303, ou seulement après ? | Partie A tout de suite. Partie B : déployer d'abord 02 et 03 (journal seul, aucun changement de jeu), puis jouer les 20 combats et le combat d'éleveur « avant » ; le rejouer après 301 à 303. |
| [301](301-arret-des-plans-du-chef-pour-les-poireaux.md) | Confirmer l'architecture avant de lancer : aucun plan transmis entre poireaux (recommandé par l'étude), ou plans du chef gardés et corrigés (variante de la fiche). Le combat d'éleveur Kassbi + Poireautecteur de référence doit être joué avant l'intégration. | Aucun plan transmis entre poireaux. |
| [102](102-rang-de-victoire-au-tour-joue.md) | Le rang « étape gagnante d'abord » est posé hors du score, comme le rang « mortel en dernier ». L'étude le justifie : c'est la fin du combat, et les variantes par le score ont été mesurées moins bonnes. Confirmez-vous qu'il est acceptable au regard de votre règle d'or ? | Oui. Ce rang n'est pas un seuil : il dit que le combat est fini. Les variantes par le score ont été mesurées moins bonnes. |

## À décider quand la fiche arrive

| Fiche | Question | Recommandation de l'étude |
|---|---|---|
| [03](03-fightsummary-bulbes-et-bilan-par-poireau.md) | Le pic d'opérations d'un combat doit-il aussi tenir compte de la fin de tour des bulbes (valeur « end » de la ligne [Bulb] ops) ? C'est le compteur que le moteur limite. La fiche laisse le pic calculé sur les seuls poireaux. | Oui : c'est le compteur que le moteur limite. À ajouter dans cette fiche si la réponse est oui. |
| [05](05-banc-de-cout-en-operations.md) | Après le retrait, `debugPause` et le drapeau `DEBUGS.CONST_DEBUG_PAUSE` n'ont plus d'appelant dans `src/`. La fiche les garde, car le constat ne les nomme pas. L'éleveur s'en sert-il à la main pour mettre un combat en pause, ou peut-on les retirer aussi ? | — |
| [07](07-tests-des-constantes-non-figees.md) | Faut-il aussi figer OPS_BUDGET.NEXT_TURN par un test ? La fiche l'exclut au nom du gel du repli, mais un test ne fait pas évoluer le repli. | Oui : un test ne fait pas évoluer le repli. |
| [106](106-plan-vide-execute-sans-repli.md) | Un bulbe n'a pas d'approche passive. Après cette fiche, un bulbe dont le meilleur enchaînement est vide restera immobile, là où le repli marchait parfois (3 fois sur 12 dans l'archive). Est-ce acceptable en attendant la fiche 307 ? | Oui : c'est le verdict du score. À surveiller dans les combats avec bulbes jusqu'à la fiche 307. |
| [107](107-budget-du-faisceau-garde-par-parent.md) | Le plafond de recherche à 90 % pour un poireau à 1 M s'applique, tel qu'écrit, à toutes les recherches : livre, carte de danger, boost de PM et repli gelé. L'éleveur l'accepte-t-il pour le repli gelé, ou veut-il le limiter au livre ? | Le limiter au livre ; le repli gelé garde son plafond. |
| [109](109-valeur-de-la-proteine-du-bulbe.md) | Le doublon de protéine vient du plan du chef calculé pour deux bulbes sur le même état. Si la fiche 304 fait chercher chaque bulbe à son tour, il disparaît seul (le second bulbe voit l'effet actif). Faut-il le corriger ici, dans `planForAllies`, ou attendre la décision de la fiche 304 ? | Attendre la décision de la fiche 304 : si chaque bulbe cherche à son tour, le doublon disparaît seul. |
| [111](111-seuil-de-pv-des-boosts-retire-du-livre.md) | Le test de limite de travail qui casse représente environ 650 000 opérations pour atteindre la profondeur 2 en duel. Si les états à PV bas le dépassent après le retrait du seuil, l'éleveur accepte-t-il de relever cette limite, ou veut-il d'abord voir les chiffres ? | Voir les chiffres d'abord : la fiche rend le coût en unités de travail avant toute retouche de la limite. |
| [112](112-exactitude-du-livre-epee-large-et-bouclier.md) | Deux points. (1) Le blocage de la protéine par un bonus d'épée actif au tour réel : le traiter ici, dans une fiche à part, ou le laisser ? (2) La mémoire du dépôt (note « reference_moteur_bouclier_par_coup ») dit que l'éleveur a fait de la prise en compte des protections une priorité le 29 novembre ; la fiche reporte le crédit coup par coup de mes boucliers au jour où une puce de bouclier est équipée. Ce report lui convient-il ? | (1) Fiche à part, après mesure. (2) Garder le report tant qu'aucune puce de bouclier n'est équipée : l'étape sûre est faite ici. |
| [114](114-danger-des-tours-simules-qui-suit-l-ennemi.md) | La mesure entre les deux commits : le banc de la fiche 04 (rejeu des tours archivés) suffit-il, ou l'éleveur veut-il jouer des combats avec le commit 1 avant d'autoriser le commit 2 ? Dans le second cas, la fiche se fait en deux sessions. | Le banc suffit pour autoriser le second commit ; les combats jugent ensuite au jalon. |
| [115](115-eclaireur-d-approche.md) | La suppression de la pénalité de fuite sans tir (`penalizeFleeNoShot`), que la fiche 101 renvoie à la fiche 115, n'est portée par aucune fiche. L'éleveur la veut-il, et dans quelle fiche ? | La décider avec la fiche 307, une fois l'approche portée par le score. |
| [116](116-perte-attendue-et-garde-letale.md) | Après le commit 2 (journal), déploie-t-on pour récolter 20 combats puis relance-t-on la fiche pour le calage, ou coupe-t-on la fiche en deux ? Et si l'essai ne départage pas les deux gardes des tours simulés, laquelle veut-on ? | Couper en deux passes : journal, puis calage après 20 combats. |
| [117](117-parents-adaptatifs.md) | Si le banc montre des tours 1 différents sans mesure de gain, accepte-t-on environ 747 000 opérations de plus par tour (déduit) pour un gain en combat non démontré ? | Non sans gain mesuré sur le banc. |
| [119](119-probabilite-de-tuer-exacte.md) | Une mise à mort à moins de 100 % depuis une case mortelle (étincelle × 3 à 80 %) : la joue-t-on ? Aujourd'hui oui (marge de 10 % sur la moyenne). La fiche retient la lecture prudente : non s'il existe un autre plan non mortel. | Garder la lecture prudente de la fiche. |
| [120](120-valeur-des-bulbes-ennemis.md) | Quand un invocateur a 4 bulbes vivants (vu dans le combat 55082497), le livre doit-il les garder tous dans son état, au prix d'opérations en plus, ou rester borné à 4 ennemis et céder ces tours au repli gelé ? J'ai écrit la première lecture ; elle entame le point (c) déclaré hors périmètre. À confirmer aussi : un bulbe ennemi qui n'a encore rien lancé vaut 0, donc n'est pas visé avant son premier effet. | Ne lancer cette fiche (P3) qu'après mesures ; d'ici là la borne reste. |
| [202](202-perf-observation-memo-et-caches-d-items.md) | Faut-il garder dans cette fiche ENN les deux retouches qui touchent des fichiers du livre (BookBeam.ts et BookSummon.ts), pour un gain faible, ou les retirer ? | Les retirer : gain faible pour un fichier d'un autre couloir. |
| [203](203-pt-pm-force-courants-de-l-ennemi.md) | Le danger baisse sur un tour sur cinq et Kassbi approchera plus. L'éleveur accepte-t-il de déployer cette fiche seule (jalon J4) pour la juger sur au moins 20 combats avant tout autre changement tactique ? | Oui : seule dans son jalon. |
| [204](204-degats-ennemis-exacts-dans-la-carte.md) | La correction « côté tirs » retire deux planchers dans TacticalScore.ts, fichier du repli gelé, pour un défaut aujourd'hui sans effet. L'éleveur la tient-il pour une correction de bug permise par le gel, ou préfère-t-il la sortir de cette fiche ? | La sortir de la fiche : défaut sans effet aujourd'hui, et le fichier est gelé. |
| [207](207-perf-carte-coordonnees-et-zones.md) | Deux choix. (1) Accepte-t-on de retirer le test « à dégâts égaux, la case de tir retenue est celle d'indice le plus petit » (tests/threat-map-bound.test.mjs ligne 166) pour l'économie (b) ? Par défaut la fiche la laisse hors périmètre. (2) Veut-on les clés par `cell.id` si elles obligent à modifier des tests existants, pour un gain que l'étude place sous 5 % du tour pour la carte seule ? | (1) Non. (2) Non tant que le gain reste sous 5 % du tour. |
| [302](302-fin-de-la-cible-et-du-soutien-imposes.md) | Jouer le combat d'éleveur de référence avant le commit 2, puis dire après coup si les tirs des deux poireaux se dispersent : c'est ce qui déclencherait le terme de remplacement. | — |
| [304](304-bulbes-plan-du-chef-ou-recherche-propre.md) | Après la passe 1 : garder le plan du chef pour les bulbes (corrigé), ou laisser chaque bulbe chercher seul ? Il faut d'abord au moins 10 combats archivés avec bulbes sur la version courante ; un combat de test n'est pas archivé par le workflow. | — |
| [305](305-nettoyage-du-code-d-equipe.md) | Les combats valident-ils les fiches 301, 302 et 304 ? C'est la condition de départ, car cette fiche retire le retour arrière. L'IA Probe_Team restera sur le site tant qu'un déploiement avec suppression des IA distantes n'a pas eu lieu : geste de l'éleveur. | — |
| [307](307-approche-passive-jugee-par-le-score.md) | Le facteur de passivité (poids du danger plein jusqu'à 2 tours passifs, moitié au 3e, nul au 4e) entre-t-il dans le score du livre comme hypothèse de modèle documentée, ou est-ce un seuil de trop ? La sonde montre que le livre traverse déjà la zone exposée sans lui quand le faisceau est assez large (44,9 à largeur 20). À poids nul, seule la garde létale (danger ≥ mes PV) remplace l'ancienne garde à 0,75 × mes PV. | Commencer sans le facteur de passivité : mesurer sur le banc le livre avec l'éclaireur (fiche 115) et le progrès en distance de marche, et n'ajouter le facteur que si le livre reste passif. |
| [401](401-repli-gele-deux-correctifs.md) | `TacticalStagnation.ts` reste-t-il gelé, comme le dit le contrat, ou sort-il du gel comme le propose le constat 3 (il est appelé par l'approche passive avant le livre) ? | Il reste gelé ; la fiche 307 retire son appel du chemin principal. |

## Jalons atteints sur la branche d'intégration

| Jalon | Commit | Contenu | Validation |
|---|---|---|---|
| J0 | `942bb1b` | Fiches 02, 03, 04, 06, 07 : aucun changement de jeu | Types, suite complète, 141 tests Python |
| J1 | `f0b5f68` | Fiches 101, 102, 103, 201, 306, 401 | Types, suite complète ; banc : tour 1 changé dans 167 états sur 899. **Déployé le 30 novembre (`leek-20261130-0926`)** |

Fusion dans `Master` et déploiement : sur demande de l'éleveur, jalon par jalon.

## Questions nées de l'exécution

- **Fiche 111, coût : répondu.** Accepté : coût modélisé médian ×1,05 sur les tours concernés, pire tour ×2,02 ; limite du test
  de duel relevée de 2 700 à 3 200 unités de travail.

- **Fiche 113, baisse nette : répondu.** Modéliser d'abord que le soin d'un ennemi lui coûte des PT, donc des tirs (fiche 209),
  puis intégrer la baisse nette et la mesurer de nouveau sur le banc.

- **Fiche 109 : répondu.** La formule du contact de l'agent est gardée. La valeur de l'invocation (protéine prévue, rôle de
  leurre, réinvocation) est corrigée par une nouvelle fiche, la 124, ouverte à la remarque de l'éleveur.

- **Fiche 06, budgets : répondu.** Garder les budgets (250, 260 et 400 lignes) ; une passe de condensation unique de
  `docs/observation-et-faisceau.md` (fiche 09) redonne de la marge.

- **Fiche 03, combat à deux poireaux : répondu.** Garder la ligne à part « Kassbi + Poireautecteur » (chaque combat compté une
  fois) et afficher le bilan par poireau même quand une version n'a qu'un poireau.

- **Fiche 04, écarts du banc : répondu.** Garder les deux : le banc rejoue le vrai `turn()` et vérifie aussi la ligne `[History]`.

- **Fiche 301, `farmerID` illisible : répondu.** Garder le choix de l'agent : sans éleveur lisible, nos bulbes restent « à nous »
  (reconnus par `summoner`) et gardent le plan de leur invocateur.

- **Fiche 112 : répondu.** Garder la fiche entière. Principe posé par l'éleveur : le code doit être exact pour tout item du jeu,
  sans refactoring à chaque changement d'équipement. Conséquence : les défauts « latents » sont regroupés dans la fiche 121.

- **Fiche 301 (développée, non intégrée).** Les 21 combats à deux poireaux de la version `7ed890c` nuancent l'étude, qui ne
  disposait que d'un combat : 97 plans du chef sur 167 lus par Poireautecteur ont été exécutés tels quels (58 %), et ces tours ne
  lui coûtent que 13 % de ses opérations en médiane. Quand il cherche seul (1 M d'opérations), sa recherche est coupée dans 64
  tours sur 112. En face, le plan d'un poireau coûte à Kassbi 0,62 M en médiane (24 % de ses opérations) et 69 plans de bulbe
  sont sautés faute de place. La branche `refactoring/301-…` applique la décision du 30 novembre. **Réponse de l'éleveur : l'intégrer après la fiche 107**,
  qui rend une recherche coupée moins coûteuse, puis juger sur un combat d'éleveur.
- **Fiche 05.** `debugPause` et `DEBUGS.CONST_DEBUG_PAUSE` n'ont plus aucun appelant dans `src/` ; ils sont gardés faute de
  réponse. Les retirer, ou vous en servez-vous à la main ?
- **Fiche 102 : répondu.** Une fiche est ouverte (122) : tuer le dernier poireau ennemi gagne le combat, ses bulbes meurent avec
  lui (moteur : `Entity.die()`, bloc « Kill summons »).
- **Fiche 03.** Un combat à deux de nos poireaux est rangé sous « Kassbi + Poireautecteur », sans être crédité à chacun.
- **Fiche 06.** Budgets choisis par l'agent : 260 lignes pour `docs/repli-gele.md`, 400 pour `docs/observation-et-faisceau.md`.

## Sans fiche : à décider aussi

- **Pénalité de fuite sans tir** (`penalizeFleeNoShot`). La fiche 101 corrige son bug ; aucune fiche ne la supprime. C'est une règle posée à côté du score. Recommandation : la décider avec la fiche 307, quand l'approche est portée par le score.
- **Ce dossier.** Garder ou non `sondes/` dans le dépôt ; date de suppression de `refactoring/` et de son exception dans `.claude/hooks/guard-docs.mjs`.
- **Rythme des jalons.** Un déploiement par jalon, ou par fiche P1 pour une attribution plus fine des résultats.
