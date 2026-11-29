---
id: "112"
titre: "Exactitude du livre : bonus de force de l'épée large, et mon bouclier qui n'est plus « consommé »"
couloir: FSC
priorite: P2
moteur: opus
reflexion: high
taille: M
depend_de: [111]
parallele_avec_precedente: non
etat: a-faire
---
# 112 · Exactitude du livre : bonus de force de l'épée large, et mon bouclier qui n'est plus « consommé »

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (111) | Non : même couloir. |
| Dépend de | 111 |
| Débloque | 113 |
| Couloir | FSC — Livre et faisceau (`src/Classes/Plannification/Book*.ts`, `CombatBook.ts`, `AllySupport.ts`, `StrengthBoost.ts`) |
| Priorité | P2 — après les premières mesures |
| Taille | M (une journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Deux écarts avec le moteur dans le livre : le bonus de force de l'épée large (+40 par coup sur le lanceur, cumulable, 2 tours), arme actuelle de Kassbi, n'existe pas ; et mon bouclier absolu est traité comme une réserve qui s'use alors que le moteur le retire à chaque coup sans le consommer.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

### Constat 1 — nouveau, trouvé pendant la vérification

Source : vérification « boucliers-degats », constat nouveau 2.

**Ce qui est établi.** Le bonus de force de l'épée large (+40 par coup sur le lanceur, cumulable, 2 tours) n'existe pas dans le livre

**Emplacements.** src/Classes/Plannification/CombatBook.ts:89, src/Classes/Plannification/BookCatalog.ts:119, src/Classes/Plannification/BookBeam.ts:1742

**Effet.** Un tour à deux coups d'épée est sous-évalué de 16 PV (208 prévus, 224 réels à force 160) et, surtout, le tour simulé suivant ignore +80 de force, soit +31 % de dégâts sur ce tour : l'équivalent d'une Protéine gratuite. Le faisceau sous-valorise donc l'option corps à corps face aux tirs à distance. Usage réel : 50 tours sur 2 187. Effet sur les décisions : supposé, non mesuré.

### Constat 2 — confirmé avec corrections, gravité moyenne, effort L

Source : vérification « boucliers-degats », verdict 1 ; constats d'audit : faisceau-3, carte-danger-2, coherence-docs-code-9.

**Ce qui est établi.** Mes boucliers contre le danger sont faux de deux façons dans le livre. (a) Le bouclier absolu est retiré UNE fois du danger total de la case (BookBeam.ts:613, 1400, 1480, 1537), alors que le moteur le retire à chaque coup. (b) Il est ensuite « consommé » comme une réserve (BookBeam.ts:617-635, puis 1744-1745) et ne vaut presque plus rien aux tours simulés 2 et 3, alors que le moteur le garde entier jusqu'à son expiration. La carte de danger ne rend qu'un total par ennemi et par case.

**Ampleur.** MESURÉ : aucun tour concerné avec l'équipement actuel. Sous le livre, un seul lancer de Casque par Kassbi (55005601, livre à profondeur 1) et deux par un bulbe sur lui-même (55084891).
MESURÉ (époque du Casque, 35 duels, script my_shield_hits.py) : 119 tours où Kassbi est frappé sous bouclier absolu, dont 94 à 3 coups ou plus ; absorption réelle au moins 4 585 PV contre 2 031 créditables par la règle du dépôt (au moins 2,26 fois, minorant).
DÉDUIT (sonde, copie de dist patchée) : avec Étincelle et Casque contre 6 × 22, le dépôt joue 3 étincelles (score 30,4) ; avec le crédit par coup il joue 2 étincelles + Casque (score 61,3). Contre un magnum 2 × 65, pas de changement.
MESURÉ : un ennemi porte une mitrailleuse dans 135 combats sur 443 (53 des 249 joués avec le livre), un pistolet dans 280 (124).

## Travail demandé

**Pour le constat 1.** Lire dans `bookItemOf` les effets de boost « sur le lanceur » d'une arme. Étape simple (S) : dans `nextState`, ajouter un boost de force de 40 × tirs pour le tour suivant (durée 2, tour du tir compris). Étape complète (M) : dans la table, le n-ième tir de l'arme et les puces jouées après lisent la force augmentée. Correction de modèle, conforme à la règle d'or. Test : arme 40-40 avec force brute 40 sur le lanceur, force 160, deux tirs : dégâts 224 et non 208, et l'état simulé suivant porte un boost de force 80 pour un tour.

**Pour le constat 2.** Trois étapes, toutes conformes à la règle d'or (on corrige le modèle que le score lit, aucun seuil ajouté).
1. Tout de suite (S, exact, sans risque) : supprimer la consommation. Dans `stepOf`, `shields` = boucliers actifs + boucliers lancés, valeurs intactes ; seule `turns` les fait tomber dans `nextState`. Corriger BookCatalog.ts:15, docs/observation-et-faisceau.md:164 et docs/strategies.md:120.
2. Avant d'équiper une puce de bouclier (M à L) : structure minimale = `EnemyThreat.hits: { amount, count, shielded }[]`, un montant par effet DAMAGE et un nombre de tirs ou de lancers, `shielded` faux pour le poison. Elle se construit une fois par plan mémoïsé (`planFor` / `planShots`) et se partage par référence : aucun coût par paire ni par case. Le faisceau lit l'exposition = Σ count × max(0, amount × (1 − R/100) − A), seulement quand un bouclier est actif ou lancé (au plus 3 ennemis × 4 entrées par case). Tant que la carte n'optimise pas le plan ennemi sous bouclier, la LÉTALITÉ garde la borne actuelle (une déduction), qui est sûre.
3. Si une puce de bouclier entre vraiment dans l'équipement (L, exact) : construire la carte avec des candidats NETS par coup pour chaque état de bouclier comparé (aucun, actif, actif + puce), 2 états de plus au maximum, en partageant le cache de ligne de vue et les zones ennemies ; un état non construit lit la carte de l'état inférieur. Coût supposé : environ 70 % d'une carte par état, soit 9 % des opérations du tour en médiane, à mesurer.
Le repli gelé garde `shieldCredit`.

## Tests de régression attendus

- **Constat 2.** (1) Bouclier absolu actif 40 pour 3 tours, danger 30 par tour, aucun tir : exposé 0 aux trois tours et `shields[0].absolute` reste 40 (aujourd'hui 0 / 20 / 30 et PV simulés 275).
(2) Part de danger 132 avec hits [{22, 6}] et Casque actif 21 : exposé 6 (aujourd'hui 111).
(3) Étincelle + Casque prêts contre 6 × 22 : le tour 1 lance le Casque (aujourd'hui 3 étincelles).
(4) Ennemi mitrailleuse + magnum, bouclier 35 : l'exposition lue pour la létalité ne descend pas sous 60.

## Risques et points d'attention

- **Constat 2.** Étape 1 : aucun changement tant qu'aucun bouclier n'est actif ; 4 cas instantanés de tests/book-beam-equivalence.test.mjs sont à régénérer (83 tests passent sur dist, 79 sur 84 sur la copie patchée). Étape 2 : exposition sous-estimée quand l'ennemi a une alternative à gros coups, d'où la létalité laissée sur la borne sûre. Étape 3 : coût en opérations de la seconde carte, non mesuré.

## Fichiers concernés (prévision)

- src/Classes/Plannification/CombatBook.ts
- src/Classes/Plannification/BookCatalog.ts
- src/Classes/Plannification/BookBeam.ts
- tests/book-beam-equivalence.test.mjs
- docs/strategies.md
- docs/observation-et-faisceau.md

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `fix(livre): compte le bonus de force de l'épée large`
- `fix(livre): mon bouclier n'est plus consommé par le danger`

## Hors périmètre

- Étapes 2 et 3 du constat sur mes boucliers (crédit coup par coup) : seulement avant d'équiper une puce de bouclier.

## Critères de fin

- Pour le bouclier : seule l'étape 1 du constat est demandée.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Données officielles (weapon/get-all) : broadsword, arme actuelle de Kassbi = dégâts 39-41 + force brute 40, 2 tours, modificateurs 5 (cumulable, sur le lanceur). Moteur : Attack.applyOnCell applique un effet « sur le lanceur » au lanceur à chaque tir ; EffectRawBuffStrength ajoute la valeur à sa force.

Code : `bookItemOf` ne lit que DAMAGE et POISON ; `catalogFor` ne cherche les boosts que dans les puces ; `nextState` ne reporte que les boosts de `step.boosts`. Aucune mention ailleurs dans src/.

Combat 55005601, tour 4 : premier coup 98, effet [301, 108, 3, 0, 0, 38, 40, 2, 5] posé sur Kassbi, second coup 112, cumul [14, 3, 40] (force +80), effet retiré au début du tour 6 de Kassbi, donc actif pendant tout son tour 5.

Archive : l'arme a posé cet effet 50 fois dans 35 des 210 combats où elle est équipée. Sur 39 tours à deux coups, le second dépasse le premier de 10 à 22 PV dans 23 cas (moyenne 16,7, théorie 16) ; les 16 autres sont des mises à mort plafonnées ou des cibles sous bouclier.

</details>

<details>
<summary>Constat 2</summary>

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
