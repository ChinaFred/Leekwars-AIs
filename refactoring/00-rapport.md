# Rapport d'étude — IA Kassbi

Étude du 29 novembre 2026, code au commit `791ed05`. Lecture seule : aucun fichier de `src/` n'a été modifié.

## 1. En bref

1. **Le code est sain.** Vérification de types propre, 962 tests sur 962, aucune erreur ni dépassement d'opérations en combat
   depuis le livre. Les calculs de base sont exacts : dégâts prévus contre dégâts réels à 2 % près.
2. **Le défaut le plus net : la victoire n'a aucune valeur dans le score.** Une étape qui tue le dernier ennemi peut perdre
   contre « attendre », « se soigner » ou « invoquer ». Deux mises à mort certaines refusées dans l'archive, aucune défaite.
3. **La communication entre poireaux fonctionne, mais ce qu'elle transporte ne sert pas.** Les messages arrivent en combat réel.
   Le plan complet envoyé par le chef est périmé avant d'être lu, et il coûte au chef jusqu'à 0,8 M d'opérations par tour.
4. **Le modèle de l'ennemi est trop prudent en général, et aveugle dans deux cas graves.** Une puce ennemie qui sera prête à son
   prochain tour sort de la carte de danger ; la vulnérabilité posée par un fusil à pompe n'y est pas.
5. **Les opérations ne limitent pas la recherche en solo, mais la limitent en équipe.** En solo Kassbi finit le plus souvent sous
   55 % du plafond. Dans le seul combat d'équipe réel, il finit trois tours entre 95,6 et 96,5 %.
6. **Plusieurs règles à seuil décident encore à côté du score**, contre la règle d'or : pas de boost sous 50 % de PV, approche
   passive jouée avant le livre, cible et soutien imposés aux alliés, sortie vers le repli gelé.
7. **On ne peut rien valider en combat aujourd'hui.** Aucun combat archivé ne porte le code actuel. Le « 95 % de victoires » du
   résumé est celui de Poireautecteur (niveaux 1 à 7) ; sur ses 34 combats récents Kassbi a 15 victoires, 18 défaites, 1 nul.

## 2. Méthode et limites

- **Audit** : dix lecteurs indépendants (observation, carte de danger, faisceau, préparation du livre, équipe, exécution et
  repli, cohérence documents-code, mesures d'opérations, combats d'équipe, objectifs en combat). 137 constats.
- **Vérification contradictoire** : dix vérificateurs par thème, chargés de réfuter. Chaque constat important a été refait par
  script sur le code compilé, recompté dans les journaux, ou confronté à la source du moteur officiel. Résultat sur 82 verdicts :
  1 constat réfuté, 28 confirmés tels quels, 53 confirmés avec une ampleur ou une correction modifiée (voir la section 9),
  et 12 défauts nouveaux trouvés en chemin.
- **Données** : 443 combats archivés, le moteur officiel (lu en ligne), l'API publique, et quatre combats non archivés lus par
  l'API, dont le seul combat d'équipe réel (55086002).
- **Limites.** Aucun combat archivé ne porte le code actuel (dernière version archivée : `2f97ffa`). Les fréquences « en combat »
  décrivent donc des versions antérieures. Les sondes sur mondes aléatoires disent si une décision change, pas si elle est
  meilleure. Un seul combat réel contient deux de nos poireaux.

Étiquettes utilisées : **mesuré** (journaux, tests, moteur), **déduit** (calcul sur une source), **supposé**.

## 3. Santé du code

| Point | Résultat |
|---|---|
| Types et tests | `npm run typecheck` propre ; 962 tests sur 962 (mesuré) |
| Règles du dépôt | En-têtes conformes sur 61 fichiers ; journal par `Logger.ts` seul ; aucun fichier mort |
| Table des combos | Sac à dos exact : 24 100 lectures comparées à l'énumération complète, aucun écart |
| Modèle de dégâts | Dégâts prévus sur dégâts réels : 1,02 (mesuré dans l'archive) |
| Candidats du faisceau | Notés sans être construits : identiques aux candidats construits sur 3 800 mondes |
| Caches | Clés de mémoïsation complètes ; invalidation du cache de ligne de vue correcte |
| En combat | Aucune erreur d'IA ni dépassement d'opérations de nos poireaux depuis le livre |
| Approche | 92 % des PM utilisés avant le contact ; aucun tir possible « oublié » par le faisceau |

Points faibles de structure : `BookBeam.ts` porte 1 902 lignes et presque toutes les décisions ; seize poids ou constantes ne
sont figés par aucun test ; le repli dit « gelé » a reçu cinq commits de comportement.

## 4. Cohérence avec les objectifs

L'objectif déclaré est la règle d'or : une décision tactique se tranche par le score du faisceau, jamais par un seuil posé à côté.

**4.1 Ce qui contredit la règle d'or sur le chemin principal**

| Écart | Ampleur | Fiche |
|---|---|---|
| La victoire n'a pas de valeur terminale | 2 mises à mort certaines refusées, 0 défaite (mesuré) ; 577 victoires refusées sur 1 698 en mondes aléatoires (sonde) | 102, 103 |
| Un plan fait du seul soutien d'un allié est jeté comme « ne fait rien » | 4 actions perdues (2 bandages, 2 protéines), 1 combat (mesuré) | 101 |
| Un meilleur enchaînement qui commence par attendre rend la main au repli gelé | 3,6 % des tours récents ; sur 12 tours, 10 inutiles ou pires, 175 PV subis pour 0 dégât (mesuré) | 106 |
| Aucun boost examiné sous 50 % de PV | 51 tours dans 10 des 33 combats récents de Kassbi (mesuré) ; au moins 618 dégâts manqués, dont 473 dans un seul combat (déduit, borne basse) | 111 |
| Approche passive jouée à la place du livre après 3 tours passifs | 43 tours dans 11 combats, 3,4 % des tours récents ; 208 PT inemployés sur 20 marches ; 54 PT tirés à 0 dégât (mesuré) | 307, 401 |
| Cible et soutien imposés à un allié par filtre dur | 4 tours de bulbe, sans effet (un seul ennemi) ; jamais mesuré pour un poireau | 302 |
| Un bulbe ennemi qui n'a pas pu me toucher n'est jamais visé | Sa mort retirerait les boucliers et boosts qu'il a lancés (moteur relu) ; gain non mesuré | 120 |
| La salutation coûte 1 PT avant le plan du tour 1 | Contraignante dans 1 tour sur 179 (mesuré) | 306 |
| La fuite du coffre déplace le poireau avant le plan | 0 occurrence dans 443 combats : défaut latent | 306 |
| La valeur d'une invocation ignore les PV des ennemis | 55,6 points que l'ennemi ait 5 ou 600 PV (sonde) | 108 |
| La protéine d'un bulbe est valorisée sans regarder si le chef frappe | 1 protéine sur 9 suivie de dégâts (mesuré) | 109 |

**4.2 Ce que les tours simulés lisent de travers**

| Écart | Ampleur | Fiche |
|---|---|---|
| Les tours 2 et 3 partent des PT et PM restants | 99 tours 1 sur 99 planifiés avec 9 PT au lieu de 10 (mesuré) | 105 |
| Le danger de ma case reste celui du tour réel alors que l'ennemi simulé avance | 18 % des cases comparables sous-estimées, de 100 à 440 points (mesuré) | 114 |
| Le soin simulé de l'ennemi rend l'attente rentable | 3,8 % des états à ennemi soigneur (sonde) | 113 |
| Le bouclier de la cible est supposé permanent | Faux une fois sur deux au tour 2, deux fois sur trois au tour 3 (mesuré) | 118 |
| Le danger est un majorant, lu à trois taux différents | Réalisé : 0,38 en moyenne, 0,50 en duel, 0,18 avec invocations (mesuré) | 116 |
| Le bonus de force de l'épée large, arme de Kassbi, n'existe pas dans le livre | Chaque tour à l'épée (lecture du code et des données officielles) | 112 |

**4.3 Documents**

- `docs/strategies.md` tient son budget de 250 lignes avec environ 80 000 caractères ; une ligne en fait 14 904, et 39 lignes
  dépassent 400 caractères. Le livre, stratégie principale, n'y a pas de section. Fiche 06, à faire avant les couloirs.
- Le tableau des poids donne au bulbe son ancien profil : 4 valeurs sur 8 sont fausses.
- Les plafonds d'opérations cités (75, 70, 80 %) valent 95 % dans le code.

## 5. Communication entre poireaux

**Ce qui fonctionne (mesuré, combat 55086002, Kassbi + Poireautecteur).** Le canal marche en jeu : messages reçus (type 13),
profils échangés dans les deux sens, rôles attribués, ordre de cible suivi. La durée de vie des messages est bien comprise, le
décodage refuse les messages mal formés, l'élection du chef est déterministe, le canal coûte environ 2 500 opérations par tour.

**Ce qui ne sert pas.** Le plan complet que le chef calcule pour un poireau allié :

- **n'apporte aucune information** : l'allié voit les mêmes données et possède le même livre ;
- **est périmé à la lecture** : les équipes jouent en alternance, donc un ennemi joue entre le chef et le suiveur. Un ennemi se
  déplace dans 64,9 % de ses tours (mesuré, 5 300 tours). Dans le combat réel, aucun plan n'a été exécuté tel quel par
  Poireautecteur (tours 2 et 3 : « enemies moved ») ;
- **coûte cher** : 0,25 à 0,45 M d'opérations par allié (mesuré), près de 0,8 M dans le combat réel, plus une réserve de 20 %.
  Les tours 1, 3 et 4 de Kassbi y finissent à 96,4, 95,6 et 96,5 % ; le plan du bulbe est sauté faute de place.

**Défauts de code du protocole (tous reproduits par script).**

- Le chef lit la recharge des puces de l'allié avec `chip.currentCooldown`, qui est la sienne.
- La ligne de vue du plan d'un allié est calculée du point de vue du chef.
- Un plan reçu est accepté alors que l'état a changé : 8 PT dépensés pour 0 dégât, 44 étaient possibles.
- Sans Kassbi vivant, un poireau d'un autre éleveur peut être élu chef ; tout allié, même étranger, arme la réserve de 20 %.
- Un suiveur lit sa boîte trois à quatre fois par tour ; la clôture du tour du chef passe après les plans des alliés.

**Recommandation.** Aucun plan transmis entre poireaux : chaque poireau cherche sur l'état réel de son tour (fiches 301 et
302). La concentration des tirs vient déjà du score. Pour les bulbes, qui lisent le plan du chef sans message (26 plans
exécutés tels quels sur 49 tours), la décision attend les mesures (fiche 304).

## 6. Observation et modèle de l'ennemi

**Exactitude.** Le modèle pèche surtout par excès de prudence (case finale notée trop dangereuse dans 8,1 % des tours) et
rarement par défaut (1,7 %), mais ses faux zéros sont graves.

| Écart | Ampleur | Fiche |
|---|---|---|
| Recharge d'une puce ennemie en retard d'un tour | Venin relancé au combat 55084887 tour 8 : danger annoncé 0, 249 PV subis ; 577 relances au tour exact dans 123 combats (mesuré) | 201 |
| PT et PM de l'ennemi pris au maximum jamais vu | Exact dans 80,8 % des tours ; 99,3 % avec la valeur courante moins les boosts qui expirent (mesuré, 5 053 tours) | 203 |
| Vulnérabilité du fusil à pompe adverse absente | Combat 55085491 tour 3 : 386 PV subis pour 379,6 annoncés (mesuré) | 204 |
| Laser ennemi traité comme un tir ordinaire | 12 tours dans 6 combats (mesuré par rejeu) | 205 |
| Arme « dominée » écartée, corps du tireur, plafond de 500 cases | 0, 7 et 0 tours sur 4 800 : vrais, rares | 206 |

**Coût.** L'observation pèse 9 à 12 % d'un tour, pas davantage. Le vrai poste est ailleurs : les accesseurs de l'API
(`cell.x`, `chip.features`…) sont facturés à chaque accès et pèsent 20 à 25 % d'un tour, surtout dans le faisceau. Gain
atteignable par des changements exacts : environ 17,5 % du tour (modélisé ; le modèle de coût s'écartait de 1 à 3 % d'un tour
réel d'une version antérieure, validation à refaire sur le code actuel avec la fiche 05).

| Économie exacte | Gain modélisé | Fiche |
|---|---|---|
| Danger d'une case lu par `cell.id` | 4,3 à 6,5 % du tour | 104 |
| Soin attendu de l'ennemi mémorisé | 3,9 à 7,2 % | 202 |
| Caractéristiques d'items lues une fois | 7,8 à 9,9 % avec la précédente | 202 |
| Un livre gardé par entité | 5,2 % du tour du chef dès qu'un bulbe vit | 104 |
| Recherche de repli sans recalcul du danger | 2,3 à 3,3 % | 104 |

## 7. Recherche

- **Budget.** En solo les opérations ne sont pas le facteur limitant : médiane de 26,9 % du maximum sur 459 tours d'anciennes
  versions, 54,9 % sur les 16 tours les plus récents, 43 à 61 % avec des bulbes vivants (mesuré). La version actuelle n'est
  pas mesurée.
- **Deux gardes de budget coûtent de la profondeur.** La règle « 30 % dépensés » cause 19 des 20 arrêts à la profondeur 2. Un
  niveau coupé en cours est jeté en entier : 1,64 M d'opérations perdues dans le seul cas récent. Fiche 107.
- **Où réinvestir.** Seul levier mesurable : la largeur du faisceau. Une largeur de 8 (parents et enfants) donne un meilleur
  total à trois tours dans 6,8 % des mondes pour 1,46 fois le travail ; une largeur de 12, 9,9 % pour 2,07 fois (sonde). Le
  cas « 12 parents à 5 enfants » que vise la fiche 117 est déduit, pas mesuré. Gain en combat non démontré.
- **Candidats.** Quand aucun tir n'existe, une seule case sans tir est gardée : une approche en deux tours à travers le danger
  n'est jamais explorée (5,8 % des tours sont une attente en lisière). Fiche 115.
- **Aucun banc d'essai hors ligne.** Chaque réglage attend vingt combats. Les états archivés permettent de rejouer les
  décisions : fiche 04.

## 8. Bulbes

- **Le compteur d'opérations d'un bulbe ne repart pas de zéro** (moteur relu, journaux recomptés) : il garde les opérations
  hôte du chef et des bulbes précédents, soit 1 à 1,6 M sur 3 M à l'entrée. Aucun tour de bulbe arrêté par le moteur sur 132,
  une seule coupure. Fiche 303.
- Le bulbe calcule toute son observation avant de savoir s'il exécute le plan du chef : 26 tours sur 49 pour rien.
- La forme actuelle de l'invocation (valeur moyenne du bulbe) n'a aucun combat archivé.

## 9. Ce que la vérification a corrigé

Pour mémoire, afin de ne pas agir sur une première estimation.

| Première estimation | Après vérification |
|---|---|
| « Défaut critique : 4 victoires non jouées » | 2 mises à mort certaines refusées, 0 défaite, 0 tour perdu |
| « 9 % des tours partent au repli gelé » | 9,0 % sur toute l'archive, 3,6 % sur les cinq versions récentes |
| « 6 soins ou protéines perdus » | 4 actions, dans un seul combat |
| « L'observation pèse 22 % du tour, levier de 30 % » | 9 à 12 % ; gain atteignable 17,5 %, et il est dans le faisceau |
| « 63 % du budget est inutilisé » | Vrai pour d'anciennes versions ; les 16 tours les plus récents emploient 54,9 % du maximum en médiane |
| « 430 PT laissés sous 50 % de PV » | Recompte exact, mais 148 PT seulement sont sur des tours de tir |
| « La salutation gêne 39 tours » | 1 tour sur 179 |
| « La fuite du coffre coûte 44 dégâts » | 0 occurrence archivée ; même monde, règle neutralisée : 0 dégât des deux côtés |
| « Faire de l'approche passive un candidat du faisceau » | Sa case est déjà candidate : c'est le score et la largeur 5 qui l'écartent |
| « Chaque bulbe repart avec un compteur neuf » | Réfuté : report des opérations hôte de l'invocateur |
| « Le danger se réalise à 34 % » | 0,38 en moyenne ; 0,50 en duel, cohérent avec le poids 0,5 ; le défaut est la dispersion |
| « L'arme dominée écartée fausse la carte » | Vrai dans le code, 0 tour sur 4 800 |
| « Un plan reçu d'un autre tour est un cas courant » | Impossible avec les fréquences actuelles (Kassbi 110, Poireautecteur 100) |
| « 63 PT perdus quand la cible meurt trop tôt » | 12 PT récupérables en 443 combats |

## 10. Ce qui manque pour décider

1. Des combats de la version actuelle : au moins 20 de Kassbi, dont avec invocation. 29 combats déjà joués attendent dans
   l'historique public (26 de Poireautecteur, 1 de Kassbi). Fiche 01.
2. Un combat d'éleveur Kassbi + Poireautecteur avant et après les fiches 301 et 302.
3. Les mesures d'opérations par phase et par bulbe : fiche 02.

## 11. Ce que la relecture des fiches a ajouté

Les 42 fiches ont été relues contre le code par dix relecteurs : 380 références corrigées, 41 fiches prêtes à être
transmises, 1 à confirmer (120, trois lectures du code que personne n'a encore validées). Trois faits utiles au plan :

- `docs/strategies.md` est à 250 lignes sur 250 et presque toutes les fiches le modifient : la fiche 06 passe avant les couloirs.
- Les numéros de ligne des fiches valent pour `791ed05` ; après quelques fiches d'un couloir, se fier aux noms de fonction.
- 27 questions ne se tranchent pas par le code : elles sont dans `DECISIONS.md`, avec une recommandation pour 23 d'entre elles.

Le plan de bataille est dans `README.md`.
