---
id: "121"
titre: "Exactitude pour tout item du jeu : poison, critique, plancher, vol de vie, mes boucliers coup par coup, grands livres"
couloir: FSC
priorite: P2
moteur: opus
reflexion: xhigh
taille: L
depend_de: [112]
parallele_avec_precedente: non
autres_couloirs: [ENN]
decision_eleveur: prise
etat: en-cours
---
# 121 · Exactitude pour tout item du jeu : poison, critique, plancher, vol de vie, mes boucliers coup par coup, grands livres

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente (120) | Non : même couloir, une fiche à la fois. |
| Dépend de | 112 |
| Débloque | aucune |
| Couloir | FSC — Livre et faisceau (`src/Classes/Plannification/Book*.ts`, `CombatBook.ts`, `AllySupport.ts`, `StrengthBoost.ts`) |
| Priorité | P2 — après les premières mesures |
| Taille | L (plusieurs sessions) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

L'éleveur change souvent l'équipement de ses poireaux et ne veut pas de refactoring à chaque changement. Plusieurs écarts avec le moteur ont été laissés de côté parce que l'équipement du moment ne les exerçait pas. Les corriger tous, pour que le livre et la carte de danger soient exacts quel que soit l'item équipé : poison pur, critique, plancher, vol de vie, mes boucliers retirés coup par coup, et les livres de plus de 13 items.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

### Constat 1 — confirmé, gravité mineure, effort S

Source : vérification « boucliers-degats », verdict 3 ; constats d'audit : livre-preparation-12.

**Ce qui est établi.** Un item de poison pur vaut dans le livre son total sur toute la durée (moyenne × tours) et ce total est lu comme des dégâts du tour : mise à mort, victoire et danger exposé nul sont déclarés alors que la cible ne perd rien avant le début de son propre tour.

**Ampleur.** MESURÉ : nul aujourd'hui. Ni Kassbi (magnum, épée large, flamme, flash, étincelle), ni Poireautecteur, ni le bulbe chétif n'ont d'item de poison pur. Le défaut s'active avec une puce Venin ou un bulbe sorcier.

### Constat 2 — confirmé, gravité mineure, effort S

Source : vérification « boucliers-degats », verdict 2 ; constats d'audit : livre-preparation-14.

**Ce qui est établi.** Trois écarts d'exactitude sur mes dégâts : le facteur de critique est appliqué après le bouclier de la cible (le moteur l'applique avant), le plancher à 0 est pris sur la moyenne du jet, et le vol de vie (dégâts × sagesse / 1000) n'est pas crédité.

**Ampleur.** DÉDUIT : critique, au plus 0,3 PV par coup pour Kassbi contre un bouclier de 100. Plancher, au plus 2,6 PV par étincelle (7,8 par tour), seulement quand le bouclier tombe dans la fourchette du jet. Vol de vie : 0 pour Kassbi (sagesse 0), 7 % pour Poireautecteur (sagesse 70), soit environ 3,7 PV par tour de 3 tirs de pistolet.

### Constat 3 — confirmé avec corrections, gravité moyenne, effort L

Source : vérification « boucliers-degats », verdict 1 ; constats d'audit : faisceau-3, carte-danger-2, coherence-docs-code-9.

**Ce qui est établi.** Mes boucliers contre le danger sont faux de deux façons dans le livre. (a) Le bouclier absolu est retiré UNE fois du danger total de la case (BookBeam.ts:613, 1400, 1480, 1537), alors que le moteur le retire à chaque coup. (b) Il est ensuite « consommé » comme une réserve (BookBeam.ts:617-635, puis 1744-1745) et ne vaut presque plus rien aux tours simulés 2 et 3, alors que le moteur le garde entier jusqu'à son expiration. La carte de danger ne rend qu'un total par ennemi et par case.

**Ampleur.** MESURÉ : aucun tour concerné avec l'équipement actuel. Sous le livre, un seul lancer de Casque par Kassbi (55005601, livre à profondeur 1) et deux par un bulbe sur lui-même (55084891).
MESURÉ (époque du Casque, 35 duels, script my_shield_hits.py) : 119 tours où Kassbi est frappé sous bouclier absolu, dont 94 à 3 coups ou plus ; absorption réelle au moins 4 585 PV contre 2 031 créditables par la règle du dépôt (au moins 2,26 fois, minorant).
DÉDUIT (sonde, copie de dist patchée) : avec Étincelle et Casque contre 6 × 22, le dépôt joue 3 étincelles (score 30,4) ; avec le crédit par coup il joue 2 étincelles + Casque (score 61,3). Contre un magnum 2 × 65, pas de changement.
MESURÉ : un ennemi porte une mitrailleuse dans 135 combats sur 443 (53 des 249 joués avec le livre), un pistolet dans 280 (124).

### Constat 4 — confirmé, gravité mineure, effort S

Source : vérification « tours-simules », verdict 9 ; constats d'audit : faisceau-17, livre-preparation-17.

**Ce qui est établi.** La signature d'un combo est une somme de 16^indice dans un nombre flottant : dès 14 items au livre, deux combos différents peuvent recevoir la même signature, donc le même nom de groupe. Les masques d'items sont des entiers de 32 bits. Risque latent, sans effet aujourd'hui. Les deux autres points de faisceau-17 sont exacts : PT de base lus après une dépense (traité avec objectifs-en-combat-5) et paramètre k jamais lu (traité avec le danger figé).

**Ampleur.** MESURÉ : aucun effet avec l'équipement des 179 combats archivés. SUPPOSÉ : atteint avec 4 armes, une dizaine de puces à dégâts et leurs items d'éclaboussure.

### Constat 5 — confirmé avec corrections, gravité mineure, effort S

Source : vérification « accesseurs-ops », verdict 3 ; constats d'audit : carte-danger-10, livre-preparation-9, mesures-ops-9.

**Ce qui est établi.** Quand un boost de PM est prêt, la préparation du livre calcule une seconde carte de danger complète sur la zone à PM + gain, cases de la carte du tour comprises. Défaut réel mais latent : Kassbi ne porte plus de puce de boost de PM.

**Ampleur.** MESURÉ : 4,4 % des tours archivés, médiane 278 k ops sur ces tours. Nul avec l'équipement actuel. DÉDUIT : la reprise des cases connues retirerait environ 55 % des cases et 60 % des paires de la seconde carte.

## Travail demandé

**Pour le constat 1.** Garder le poison dans les dégâts utiles, mais calculer `sure`, `won`, `kills` et le retrait de la part de danger d'une cible tuée sur les dégâts IMMÉDIATS seuls. Dans la table, les items de statistique « magic » sont exactement les items de poison : la part différée se lit dans `Combo.raw.magic`. Même règle dans `finishedOf` et dans le chemin noté. Correction de modèle, conforme à la règle d'or.

**Pour le constat 2.** Rien d'urgent, comme le dit l'auditeur. Si on corrige :
- plancher : espérance fermée d'un jet uniforme dans `itemNet` (bouclier sous le minimum : moyenne − A ; au-dessus du maximum : 0 ; entre les deux : (max − A)² / (2 × (max − min))) ;
- vol de vie : ajouter dégâts × sagesse / 1000 au soin crédité, plafonné aux PV manquants ;
- critique : seulement si l'agilité monte, car il faudrait une table par probabilité de critique.
Ce sont des corrections de modèle, conformes à la règle d'or.

**Pour le constat 3.** Trois étapes, toutes conformes à la règle d'or (on corrige le modèle que le score lit, aucun seuil ajouté).
1. Tout de suite (S, exact, sans risque) : supprimer la consommation. Dans `stepOf`, `shields` = boucliers actifs + boucliers lancés, valeurs intactes ; seule `turns` les fait tomber dans `nextState`. Corriger BookCatalog.ts:15, docs/observation-et-faisceau.md:164 et docs/strategies.md:120.
2. Avant d'équiper une puce de bouclier (M à L) : structure minimale = `EnemyThreat.hits: { amount, count, shielded }[]`, un montant par effet DAMAGE et un nombre de tirs ou de lancers, `shielded` faux pour le poison. Elle se construit une fois par plan mémoïsé (`planFor` / `planShots`) et se partage par référence : aucun coût par paire ni par case. Le faisceau lit l'exposition = Σ count × max(0, amount × (1 − R/100) − A), seulement quand un bouclier est actif ou lancé (au plus 3 ennemis × 4 entrées par case). Tant que la carte n'optimise pas le plan ennemi sous bouclier, la LÉTALITÉ garde la borne actuelle (une déduction), qui est sûre.
3. Si une puce de bouclier entre vraiment dans l'équipement (L, exact) : construire la carte avec des candidats NETS par coup pour chaque état de bouclier comparé (aucun, actif, actif + puce), 2 états de plus au maximum, en partageant le cache de ligne de vue et les zones ennemies ; un état non construit lit la carte de l'état inférieur. Coût supposé : environ 70 % d'une carte par état, soit 9 % des opérations du tour en médiane, à mesurer.
Le repli gelé garde `shieldCredit`.

**Pour le constat 4.** Signature en chaîne : les comptes par indice, triés, mémoïsés par combo comme aujourd'hui (`WeakMap`), donc au même coût. Ne PAS couper le livre au-delà de 13 items comme le propose livre-preparation-17 : cela retirerait le livre aux poireaux mieux équipés. Pour les masques, une garde à la construction du livre : au-delà de 31 items, une ligne « SEARCH CUT » et le repli. Retirer k des interfaces seulement si le danger par tour n'est pas fait.

**Pour le constat 5.** Donner à buildThreatMap l'option `known` : une case présente dans la carte du tour est reprise telle quelle, sans le terme de coffre (somme des parts par ennemi). À ne faire que si une puce de PM revient dans l'équipement. Écarter la variante de mesures-ops-9 « ne calculer la carte boostée que si le niveau 1 sans boost ne donne aucun tir non mortel » : c'est une règle à seuil qui retire une variante au faisceau, contraire à la règle d'or.

## Tests de régression attendus

- **Constat 1.** Venin 30 × 3 tours sur un ennemi de 80 PV, danger 200 : `won` et `kills` faux, exposé 200.
- **Constat 2.** Jet 10-50 contre bouclier absolu 30 : net attendu 5 (aujourd'hui 0, item jamais proposé). Sagesse 70 et 50 PV manquants : un tir de 100 crédite 7 de soin.
- **Constat 3.** (1) Bouclier absolu actif 40 pour 3 tours, danger 30 par tour, aucun tir : exposé 0 aux trois tours et `shields[0].absolute` reste 40 (aujourd'hui 0 / 20 / 30 et PV simulés 275).
(2) Part de danger 132 avec hits [{22, 6}] et Casque actif 21 : exposé 6 (aujourd'hui 111).
(3) Étincelle + Casque prêts contre 6 × 22 : le tour 1 lance le Casque (aujourd'hui 3 étincelles).
(4) Ennemi mitrailleuse + magnum, bouclier 35 : l'exposition lue pour la létalité ne descend pas sous 60.
- **Constat 4.** Livre de 15 items : deux combos qui ne diffèrent que par l'item d'indice 0 (l'un contient aussi l'indice 14) doivent avoir des noms de groupe différents ; ils sont égaux aujourd'hui.
- **Constat 5.** Dans tests/threat-map-equivalence.test.mjs : carte construite avec `known` identique case par case à la carte sans, coffre présent compris, et pairsEvaluated strictement plus petit.

## Risques et points d'attention

- **Constat 1.** Aucun avec l'équipement actuel (aucun item concerné).
- **Constat 2.** Des items aujourd'hui exclus (net 0) deviennent des tirs à 1 ou 2 PV : PT dépensés pour presque rien, sans autre coût. Le test tests/combat-book.test.mjs (« net per hit with a floor at 0 ») est à adapter.
- **Constat 3.** Étape 1 : aucun changement tant qu'aucun bouclier n'est actif ; 4 cas instantanés de tests/book-beam-equivalence.test.mjs sont à régénérer (83 tests passent sur dist, 79 sur 84 sur la copie patchée). Étape 2 : exposition sous-estimée quand l'ennemi a une alternative à gros coups, d'où la létalité laissée sur la borne sûre. Étape 3 : coût en opérations de la seconde carte, non mesuré.
- **Constat 4.** Nul sur le comportement actuel : les noms de groupe changent de forme, pas d'égalité. Les valeurs de référence des tests qui contiennent des noms de groupe sont à régénérer.
- **Constat 5.** Le danger forfaitaire des coffres est dans la carte du tour et pas dans celle de la zone : reprendre la mauvaise valeur fausserait les cases à portée d'un coffre.

## Fichiers concernés (prévision)

- src/Classes/Plannification/CombatBook.ts
- src/Classes/Plannification/BookBeam.ts
- src/Classes/Plannification/BookCatalog.ts
- src/Classes/Context/ShotPlan.ts
- src/Classes/Context/ThreatMap.ts
- src/Classes/Plannification/BookPlanner.ts
- tests/
- docs/strategies.md
- docs/observation-et-faisceau.md

## Suivi du 30 novembre 2026

Six des sept changements sont faits et en cours d'intégration. Reste l'étape 3 du constat sur mes boucliers : des cartes de danger
qui optimisent le plan ennemi sous mon bouclier (au plus deux états de plus, environ 70 % d'une carte chacun, coût à mesurer). Par
la règle « équipement générique », elle n'est pas reportée : elle se fait dans une seconde passe de cette fiche. D'ici là, le score lit
un minorant (coups du plan retenu) et la létalité garde la borne sûre. Coût modélisé des six changements : +3,7 % en médiane,
accepté (sous le seuil de 5 % du contrat).

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `fix(livre): le poison pur ne compte plus comme des dégâts immédiats`
- `fix(livre): critique avant bouclier, plancher exact et vol de vie`
- `feat(livre): mes boucliers retirés coup par coup contre le danger`
- `fix(livre): signatures et masques exacts au-delà de 13 items`
- `perf(danger): la carte du boost de PM reprend les cases connues`

## Hors périmètre

- Toute règle à seuil : chaque correction rend le modèle exact, le score décide.

## Critères de fin

- Décision de l'éleveur (30 novembre 2026) : aucune de ces corrections n'est reportée au motif que l'équipement actuel ne l'exerce pas.
- Fiche générée sans relecture contre le code : relire chaque emplacement cité avant de modifier (les numéros valent pour `791ed05`).
- Pour le constat sur mes boucliers, faire les étapes 2 et 3 (crédit coup par coup) ; l'étape 1 est faite par la fiche 112.
- Pour la seconde carte du boost de PM, la reprise des cases connues est faite sans condition sur l'équipement (la variante « seulement si une puce de PM revient » est écartée).
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Moteur (EffectPoison.java, Entity.startTurn) : le poison ne retire rien au lancer ; il s'applique au début de chaque tour de la CIBLE et perd un tour à chaque application. Aucun bouclier ne le réduit.

Code : CombatBook.ts:96-102 (total = moyenne × tours), BookBeam.ts:542-547 (`sure` et `won` lus sur ce total).

Sonde refaite (probe_poison_crit.mjs) : Venin 30 × 3 tours sur un ennemi de 80 PV, danger 200 partout : le livre rend « dmg 80, kills true, won true, exposé 0, score 120 ». Dans le moteur, l'ennemi joue encore 2 tours pleins et ne meurt qu'au début du troisième.

Le test tests/venom-poison.test.mjs fixe la valeur « moyenne × tours », pas la mise à mort.

</details>

<details>
<summary>Constat 2</summary>

Moteur (EffectDamage.java) : le critique multiplie avant `d −= d × relatif/100 + absolu`, et le lanceur regagne round(valeur × sagesse / 1000). Code : CombatBook.ts:217-225 calcule le net sur la moyenne, BookBeam.ts:542 multiplie ensuite par le facteur de critique.

Sonde refaite (probe_poison_crit.mjs) : tir de 40 sur bouclier absolu 30, agilité 300 : livre 10,90, moteur 13,60. Avec l'agilité de Kassbi (10) : 10,03 contre 10,12. L'écart vaut 0,3 × probabilité de critique × bouclier par coup qui passe.

Plancher sur la moyenne, étincelle réelle 8-16 à force 160 (20,8 à 41,6) : bouclier 21 : livre 10,2, moteur 10,2 ; bouclier 31,2 : livre 0, moteur 2,6 ; bouclier 34 : 0 contre 1,39 ; au-delà de 41,6 : 0 et 0.

Vol de vie vu dans 55085491 : l'ennemi (sagesse 140) regagne 19 PV après un coup de 135.

</details>

<details>
<summary>Constat 3</summary>

MOTEUR relu (effect/EffectDamage.java, Effect.java, state/Entity.java, attack/Attack.java). Ordre exact : d = (v1 + jet × v2) × (1 + max(0, force)/100) × zone × critique (1,3) × (1 + puissance/100) ; puis d −= d × relatif/100 + absolu ; plancher 0 ; arrondi ; plafond aux PV de la cible. Un seul jet par tir, partagé par les effets du tir ; chaque effet DAMAGE est un coup. Le bouclier est une statistique : rien n'est consommé. Durée : un effet non périodique perd un tour au DÉBUT du tour de son LANCEUR et disparaît à 0 (Entity.startTurn) ; vu dans 55085491 : Casque adverse posé à son tour 1, retiré au début de son tour 3.

INVENTAIRE des endroits où un bouclier est appliqué (code relu) :
- cible, par coup (conforme) : CombatBook.ts:217-225 `itemNet` (table de combos), TacticalScore.ts:20-33 `netDamage` (plan conjoint, bilan laser, tour suivant), BookSummon.ts:217 (tirs du bulbe simulé) ;
- cible, aucun bouclier : ReservePlan.ts:304 et 365-368 (plan B) ;
- mes boucliers, une déduction sur le total PUIS réserve consommée : BookBeam.ts:613-635 et 1744-1745 ;
- mes boucliers, une déduction sur le total : BookBeam.ts:1400, 1480, 1537 (chemin noté) et TacticalScore.ts:152-154 `shieldCredit` (repli gelé) ;
- carte de danger : brute, aucun bouclier ; elle garde par ennemi le plan retenu (arme, nombre de tirs, puces), pas les coups.

PREUVE REFAITE. Sonde probe_my_shield.mjs sur une copie exacte de dist : bouclier actif 40 pour 3 tours, danger 30 par tour : exposé 0 / 20 / 30, PV simulés 275 (moteur : 0 / 0 / 0, 300 PV). Mitrailleuse 6 × 22 contre Casque 21 : crédit 21, exposé 111, bouclier noté épuisé dès le tour 2 (exposé 132) ; moteur : 6 par tour. Sonde probe_map_hits.mjs sur la vraie carte, valeurs officielles : pistolet 3 × 17,5 contre Casque 21 : 31,5 exposés dans le dépôt, 0 dans le moteur.

JOURNAUX. Combat 54941018 (Kassbi, Casque 17 lancé au tour 8, plan journalisé « danger 319,5 ») : la mitrailleuse adverse tire 2 fois, coups reçus 5, 5, 5, 4, 4, 4 = 27 PV pour 129 bruts. La règle du dépôt donne 129 − 17 = 112, quatre fois le réel.

CE QUE JE CORRIGE chez les auditeurs :
1. Ampleur : le défaut est latent. Kassbi n'a plus de puce de bouclier depuis le combat 55005721 (environ 200 combats), Poireautecteur n'en a pas, et le Casque du bulbe chétif n'est ni lançable sur un allié par le livre ni valorisé pour lui (poids défense 0).
2. Cause : (a) est une borne prudente voulue (commentaire TacticalScore.ts:151) et reste un majorant sûr de l'exposition ; seule (b) contredit le moteur sans réserve.
3. Proposition : appliquer les coups au plan RETENU par la carte donne un MINORANT, car sous bouclier l'ennemi change de plan. Mitrailleuse + magnum, 12 PT, force 100, bouclier 35 : dépôt 190, coup par coup sur le plan retenu 0, pire cas exact 60 (bouclier 21 : 204 / 36 / 88).

La règle du moteur vient de la mémoire du dépôt ; je l'ai relue dans la source.

</details>

<details>
<summary>Constat 4</summary>

LECTURE : BookBeam.ts:448-457 (`signature += 16 ** index`) ; masques `1 << index` (BookBeam.ts:1248-1282, CombatBook.ts).
ARITHMÉTIQUE refaite sous Node : `16**14 + 1 === 16**14` est vrai ; `2 * 16**13 + 1 === 2 * 16**13` est vrai ; `16**13 + 1` reste exact ; `1 << 32` vaut 1 et `1 << 31` est négatif. La collision commence donc à l'indice 14, ou à l'indice 13 lancé deux fois.
CONDITIONS RÉELLES : le livre de Kassbi compte 5 items de dégâts (épée large, magnum, flamme, éclair, étincelle) plus les items d'éclaboussure. Loin de 14.

</details>

<details>
<summary>Constat 5</summary>

Lu : threatMapFor (src/Classes/Context/EnemyMemory.ts:425-430) appelle buildThreatMap avec les mêmes entrées ennemies et sans option `known`, alors que buildTargetZone la possède ; appel dans BookPlanner.ts:218-219. Recompté dans les journaux : prepare > 100 000 dans 92 tours sur 2 072 (45 combats), médiane 278 193, maximum 926 235 (combat 55055301), 22,8 % du tour en médiane, 50,2 % au pire ; les 92 tours ont les bottes (puce 14) dans l'équipement ; 0 tour sur 573 depuis le combat 55082099. Sonde probe_mpzone.mjs relancée : 56,4 % des cases de la seconde carte sont déjà dans la carte du tour, 0 valeur différente sur 9 719 cases communes.

</details>
