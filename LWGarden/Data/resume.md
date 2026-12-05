# Résumé des combats archivés

Généré par `Garden.py archive` ou `export`, ou `python LWGarden/src/FightSummary.py` ; ne pas modifier à la main. Détail d'un combat : `--fight <id>`.

## 5dfbcdf — feat(repliques): SPEECH_POIREAUTECTEUR_LIFE, +5 (#95)
Compte Kassbi, publié le 2026-12-05T11:12:15Z.
Stratégie : aucun changement de comportement (répliques seulement).
Combats : 20 — 11 victoires, 9 défaites, 0 nuls (55 % de victoires), 0 sans logs.
Par poireau :
- AIcoleek + GrosPoivreau + Kasbi + anky : 5 combats — 5 victoires, 0 défaites, 0 nuls (100 % de victoires).
- GrosPoivreau : 10 combats — 4 victoires, 6 défaites, 0 nuls (40 % de victoires).
- Kassbi + Poireautecteur : 5 combats — 2 victoires, 3 défaites, 0 nuls (40 % de victoires).
Ops : pic maximal 99 % (combat 55408641), médiane des pics 36 %.
Ressources : 812 tours joués, 221 sans aucune action payante (27 %), 31 % des PM inutilisés, 0 tours interrompus ou en erreur.
PT (ligne [History]) : 36 % inutilisés sur 5394 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55408686 (28/64, défaite), 55408684 (8/19, défaite), 55408685 (40/109, victoire), 55408639 (9/25, victoire), 55408690 (6/17, défaite).

Défaites :
- 55408641 : 34 tours · vs Carlson, Karlson · pic ops 99 %
- 55408642 : 11 tours · vs KrazyKlick, KrazyKeel · pic ops 98 %
- 55408643 : 60 tours · vs Glavio, Molard · pic ops 95 %
- 55408682 : 8 tours · vs pimpim · pic ops 36 %
- 55408684 : 10 tours · vs TigerGreen · pic ops 36 %
- 55408686 : 22 tours · vs Torseur · pic ops 35 %
- 55408688 : 11 tours · vs LeekVenin · pic ops 32 %
- 55408689 : 25 tours · vs LeekVenin · pic ops 33 %
- 55408690 : 10 tours · vs Emotet · pic ops 35 %

## 8806e96 — perf(garde): garde du 1er tour d'un contexte à 4 M d'opérations
Compte Kassbinette, publié le 2026-12-05T01:59:59Z.
Stratégie : OPS_BUDGET.TIME_GUARD_COLD 2,3 M -> 4 M (1er tour d'un contexte, ou tour qui recharge le module) ; livre arrêté à 3,67 M, carte à 2,4 M ; garde des autres tours 8 M inchangée. Sous la plus basse coupure du jeu observée au 1er tour en J9 (4,68 M) ; combat de test 55392951 : tour 1 à 3,3 M non coupé. Version 14 (55393313, 55393315) : tours coupés 14 à 21 % contre 80 à 92 % avant, aucune coupure du jeu.
Combats : 15 — 7 victoires, 7 défaites, 1 nuls (47 % de victoires), 0 sans logs.
Par poireau :
- GrosPoivreau : 7 combats — 4 victoires, 3 défaites, 0 nuls (57 % de victoires).
- Kassbi : 6 combats — 3 victoires, 2 défaites, 1 nuls (50 % de victoires).
- Poireautecteur : 1 combats — 0 victoires, 1 défaites, 0 nuls (0 % de victoires).
- PsyKeDiLeek : 1 combats — 0 victoires, 1 défaites, 0 nuls (0 % de victoires).
Ops : pic maximal 94 % (combat 55394426), médiane des pics 36 %.
Ressources : 678 tours joués, 149 sans aucune action payante (22 %), 35 % des PM inutilisés, 0 tours interrompus ou en erreur.
PT (ligne [History]) : 34 % inutilisés sur 3324 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55393647 (11/25, défaite), 55394422 (5/12, défaite), 55393485 (20/53, défaite), 55393481 (12/33, défaite), 55393479 (3/11, victoire).

Défaites :
- 55393481 : 14 tours · vs FitzChevalerieLoinvoyant007 · pic ops 36 %
- 55393485 : 23 tours · vs Carlson · pic ops 84 %
- 55393488 : 51 tours · vs PoyPoyLeek  · pic ops 90 %
- 55393647 : 14 tours · vs BONJOURMANGEMOI · pic ops 34 %
- 55393657 : 6 tours · vs BONJOURMANGEMOI · pic ops 36 %
- 55394422 : 12 tours · vs tagadatartiner · pic ops 11 %
- 55394426 : 37 tours · vs tagadatartiner · pic ops 94 %

## 7f0608b — perf(garde): garde de temps à 8 M d'opérations pour toutes les IA
Compte Kassbinette, publié le 2026-12-05T01:45:14Z.
Stratégie : OPS_BUDGET.TIME_GUARD 4 M -> 8 M ; livre arrêté à 7,33 M (garde - garde/12), carte à 4,8 M (0,6 x garde) ; Kassbi (7 M) borné par son maximum (6,42 M) ; 2,3 M au 1er tour d'un contexte inchangé. Risque : au pire rythme de J9 (0,85 µs/op), 8 M font 6,8 s, au-delà des 5 s du jeu (tour coupé, IA neutralisée au 3e) ; lignes COUPURE [jeu] à surveiller, surtout GrosPoivreau et AIcoleek (20 M).
Combats : 24 — 7 victoires, 12 défaites, 5 nuls (29 % de victoires), 0 sans logs.
Par poireau :
- AIcoleek : 4 combats — 0 victoires, 2 défaites, 2 nuls (0 % de victoires).
- GrosPoivreau : 10 combats — 3 victoires, 7 défaites, 0 nuls (30 % de victoires).
- Kassbi : 10 combats — 4 victoires, 3 défaites, 3 nuls (40 % de victoires).
Ops : pic maximal 92 % (combat 55393313), médiane des pics 37 %.
Ressources : 2125 tours joués, 609 sans aucune action payante (29 %), 33 % des PM inutilisés, 0 tours interrompus ou en erreur.
PT (ligne [History]) : 28 % inutilisés sur 8562 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55393301 (5/8, victoire), 55393320 (32/61, victoire), 55393317 (199/408, nul), 55393299 (41/98, défaite), 55393308 (11/27, défaite).

Défaites :
- 55393299 : 28 tours · vs Torseur · pic ops 36 %
- 55393300 : 14 tours · vs Torseur · pic ops 30 %
- 55393302 : 7 tours · vs PoirUwU · pic ops 37 %
- 55393303 : 8 tours · vs PoirUwU · pic ops 35 %
- 55393306 : 8 tours · vs TigerGreen · pic ops 34 %
- 55393307 : 11 tours · vs pimpim · pic ops 34 %
- 55393308 : 16 tours · vs LeekVenin · pic ops 36 %
- 55393313 : 42 tours · vs Kassbi · pic ops 37 %
- 55393315 : 22 tours · vs Glavio · pic ops 87 %
- 55393318 : 44 tours · vs Humble · pic ops 92 %
- 55393322 : 59 tours · vs Kassbi · pic ops 37 %
- 55393323 : 36 tours · vs PorFavor · pic ops 92 %

## d774c1c — fix(livre): phases d'une aide d'allié au poids de leur tour
Compte Kassbi, publié le 2026-12-05T00:59:52Z.
Stratégie : au faisceau, la phase t d'une protection (guardCredit) et le tour t d'un boost (allyBoostGain) lancés au tour k pèsent TURN_WEIGHTS[min(k+t-1, 2)] / TURN_WEIGHTS[k] (laterWeight, la règle de l'invocation) ; la vie max, au poids de la phase qui l'entame. Objectif d'un suiveur et bulbe simulé inchangés (chaque tour à 1). Aucun seuil. Banc des poireaux 1fd73a7 -> 321 : 30 tours 1 changés en actions sur 7889 (fidèles 7) ; 55283243:1 invoque de nouveau, 55318223:1 n'invoque plus. Bulbes (v9, v3, v2, 2354 tours validés) : protections à 1re phase 0 16 -> 5, protections d'allié 259 -> 205, boosts d'allié 60 -> 48, tours vides avec une protection à T+1 232 -> 268, séries de 2 tours ou plus 21 -> 24 (fidèles 2 -> 1). Coût modélisé (v9) : poireaux -0,01 %, bulbes +0,08 %, maximum inchangé.
Combats : 2 — 0 victoires, 1 défaites, 1 nuls (0 % de victoires), 0 sans logs.
Par poireau :
- Kassbi + Poireautecteur : 2 combats — 0 victoires, 1 défaites, 1 nuls (0 % de victoires).
Ops : pic maximal 95 % (combat 55393188), médiane des pics 95 %.
Ressources : 218 tours joués, 39 sans aucune action payante (18 %), 32 % des PM inutilisés, 0 tours interrompus ou en erreur.
PT (ligne [History]) : 36 % inutilisés sur 1712 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55393188 (9/45, défaite), 55393191 (30/173, nul).

Défaites :
- 55393188 : 25 tours · vs Glavio, Molard · pic ops 95 %

## c2ff850 — chore(merge): version 11, fiches 162 et 163 sur le profil du ticket #92
Compte Kassbi, publié le 2026-12-04T22:54:00Z.
Stratégie : fuite sans tir (162) pénalisée seulement si le meilleur tir non létal vaut au moins la meilleure étape sans tir qui ne recule pas (avant : toujours) ; banc v9 2 tours changés sur 37 (55375825 T3, 55375828 T4 : danger 151 et 104 -> 0), v3 1 sur 326, v2 1 sur 444. Repli à deux candidats (163) : mêmes décisions, lecture des sorties partagée, repli du niveau 1 -24 % (modélisé), 3e tour simulé 62 -> 68 % des tours de Kassbi seul. Profil de Kassbi du ticket #92 (version 10) inchangé.
Combats : 26 — 11 victoires, 13 défaites, 2 nuls (42 % de victoires), 0 sans logs.
Par poireau :
- AIcoleek + GrosPoivreau + PsyKeDiLeek : 4 combats — 0 victoires, 4 défaites, 0 nuls (0 % de victoires).
- GrosPoivreau : 4 combats — 4 victoires, 0 défaites, 0 nuls (100 % de victoires).
- Kassbi : 9 combats — 2 victoires, 6 défaites, 1 nuls (22 % de victoires).
- Kassbi + Poireautecteur : 2 combats — 0 victoires, 1 défaites, 1 nuls (0 % de victoires).
- Poireautecteur : 3 combats — 2 victoires, 1 défaites, 0 nuls (67 % de victoires).
- PsyKeDiLeek : 4 combats — 3 victoires, 1 défaites, 0 nuls (75 % de victoires).
Ops : pic maximal 96 % (combat 55389283), médiane des pics 47 %.
Ressources : 1324 tours joués, 284 sans aucune action payante (21 %), 33 % des PM inutilisés, 0 tours interrompus ou en erreur.
PT (ligne [History]) : 33 % inutilisés sur 8926 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55388248 (30/81, victoire), 55387737 (55/156, défaite), 55388476 (31/104, défaite), 55388453 (29/98, défaite), 55391986 (2/7, défaite).

Défaites :
- 55387737 : 63 tours · vs Carlson · pic ops 53 %
- 55387738 : 53 tours · vs Humble · pic ops 53 %
- 55388242 : 25 tours · vs Glavio · pic ops 52 %
- 55388419 : 29 tours · vs porjon, Liko, BobArt · pic ops 21 %
- 55388440 : 18 tours · vs porjon, Liko, BobArt · pic ops 19 %
- 55388453 : 24 tours · vs porjon, Liko, BobArt · pic ops 19 %
- 55388476 : 28 tours · vs porjon, Liko, BobArt · pic ops 20 %
- 55389283 : 48 tours · vs Glavio, Molard · pic ops 96 %
- 55389774 : 24 tours · vs LeekBaume · pic ops 53 %
- 55390515 : 6 tours · vs 303 · pic ops 51 %
- 55391903 : 8 tours · vs ABitSlow · pic ops 94 %
- 55391986 : 8 tours · vs ABitSlow · pic ops 13 %
- 55392701 : 16 tours · vs LeekBaume · pic ops 53 %

## 0f8a8f1 — feat(profil): Kassbi, attack offensif, kill fort, defense prudent (#92)
Compte Kassbinette, publié le 2026-12-04T17:58:48Z.
Stratégie : poids du profil de Kassbi_Book.ts réglés par l'éleveur : attack principal 1 -> offensif 1,3 ; kill normal 0,5 -> fort 1 ; defense normal 1 -> prudent 1,5.
Combats : 20 — 9 victoires, 11 défaites, 0 nuls (45 % de victoires), 0 sans logs.
Par poireau :
- AIcoleek + GrosPoivreau + PsyKeDiLeek : 10 combats — 1 victoires, 9 défaites, 0 nuls (10 % de victoires).
- GrosPoivreau : 7 combats — 6 victoires, 1 défaites, 0 nuls (86 % de victoires).
- Kassbi + Poireautecteur : 1 combats — 0 victoires, 1 défaites, 0 nuls (0 % de victoires).
- Poireautecteur : 2 combats — 2 victoires, 0 défaites, 0 nuls (100 % de victoires).
Ops : pic maximal 95 % (combat 55384938), médiane des pics 19 %.
Ressources : 901 tours joués, 274 sans aucune action payante (30 %), 33 % des PM inutilisés, 0 tours interrompus ou en erreur.
PT (ligne [History]) : 37 % inutilisés sur 7296 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55387704 (6/13, victoire), 55387717 (104/257, défaite), 55387713 (13/34, défaite), 55387706 (6/17, victoire), 55387715 (42/127, défaite).

Défaites :
- 55384938 : 37 tours · vs Glavio, Molard · pic ops 95 %
- 55386296 : 11 tours · vs SpaceGame · pic ops 18 %
- 55387711 : 8 tours · vs SuperPippin, SuperNuage, SuperSoleil · pic ops 19 %
- 55387713 : 14 tours · vs SuperPippin, SuperNuage, SuperSoleil · pic ops 19 %
- 55387715 : 50 tours · vs Plouar, Fairinor, FLeekEnHerbe · pic ops 21 %
- 55387716 : 21 tours · vs porjon, Liko, BobArt · pic ops 21 %
- 55387717 : 61 tours · vs Transeur, Torseur, Tenseur · pic ops 19 %
- 55387718 : 16 tours · vs Transeur, Torseur, Tenseur · pic ops 19 %
- 55387720 : 23 tours · vs Plouar, Fairinor, FLeekEnHerbe · pic ops 19 %
- 55387721 : 14 tours · vs SuperPippin, SuperNuage, SuperSoleil · pic ops 19 %
- 55387722 : 23 tours · vs Pomdeter, Romarin, Rixenfibre · pic ops 19 %

## 38834d2 — chore(merge): intègre la fiche 318 (aides d'allié aux tours simulés)
Compte Kassbinette, publié le 2026-12-04T17:15:49Z.
Stratégie : aides d'allié notées à chaque tour du faisceau (BeamAllyAids.ts, mémoire de l'enchaînement : PV soignés, boucliers et boosts déjà posés) ; une puce en recharge n'est plus proposée. Banc des bulbes : v3 76 tours changés sur 882, casques sur soi 10,1 % -> 6,8 % ; v2 169 sur 1 305, 12,0 % -> 7,8 % ; casques sur le chef au tour joué v2 136 -> 103 (reportés au tour suivant). Poireaux : v3 0 tour changé sur 286, v2 15 sur 444. Coût : poireaux +0,14 %, bulbes +12,7 % (modélisé), sans garde à part. Nouvelle ligne [Book] later aids.
Combats : 25 — 14 victoires, 9 défaites, 2 nuls (56 % de victoires), 0 sans logs.
Par poireau :
- AIcoleek + GrosPoivreau + PsyKeDiLeek : 20 combats — 13 victoires, 5 défaites, 2 nuls (65 % de victoires).
- Kassbi : 5 combats — 1 victoires, 4 défaites, 0 nuls (20 % de victoires).
Ops : pic maximal 53 % (combat 55375827), médiane des pics 19 %.
Ressources : 1665 tours joués, 461 sans aucune action payante (28 %), 30 % des PM inutilisés, 0 tours interrompus ou en erreur.
PT (ligne [History]) : 40 % inutilisés sur 13327 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55375837 (11/25, défaite), 55375827 (39/107, défaite), 55375835 (18/50, victoire), 55375808 (23/64, défaite), 55375841 (95/275, nul).

Défaites :
- 55375808 : 22 tours · vs Plouar, Fairinor, FLeekEnHerbe · pic ops 21 %
- 55375810 : 14 tours · vs TigerGreen, TigerBrown, TigerPurple · pic ops 19 %
- 55375812 : 14 tours · vs Bilugilu, Uligulib, Libulugi · pic ops 20 %
- 55375825 : 21 tours · vs LeekBaume · pic ops 51 %
- 55375826 : 14 tours · vs KrazyKlick · pic ops 53 %
- 55375827 : 31 tours · vs Stefane · pic ops 53 %
- 55375828 : 31 tours · vs NangaParbat · pic ops 53 %
- 55375837 : 11 tours · vs Plouar, Fairinor, FLeekEnHerbe · pic ops 19 %
- 55375844 : 19 tours · vs Karadoc, Venec · pic ops 19 %

## 1a77a01 — docs(equipe): renvoi d'AllySupport à jour, version 3 (156, 157)
Compte Kassbi, publié le 2026-12-04T10:53:47Z.
Stratégie : depuis la version 2 : le faisceau ne simule plus rien après le tour 64 (toutes les entités jouent la manche 64, puis nul si deux camps vivent) ; mon dernier tour vaut l'issue : victoire × chance de tuer mesurée (240 combats : 0 sur 1 825 sous 1, 12 sur 20 de 1 à 1,1, 156 sur 160 au-delà) moins ma mort (fiche 150) ; sans victoire possible il ne prend plus de risque pour rien (156) ; avec plusieurs ennemis, l'arme tenue d'un ennemi, à portée et compatible avec ma perte, l'explique et les autres ne deviennent pas suspects (J9 à v2 : 46 faux suspects sur 105 de moins, 8 justes sur 35 perdus) ; au-delà de 4 cibles, le livre écarte les invocations les moins dangereuses d'un poireau ciblé au lieu de passer au plan B (157). Banc sur les combats de la version 2 : 156, 2 tours 64 changés sur 440 ; 157, 1 sur 440 ; coupures « enemies bound » au rejeu 4 -> 0 ; coût : tour 64 -50 %, ailleurs +1 500 opérations au plus.
Combats : 41 — 25 victoires, 12 défaites, 4 nuls (61 % de victoires), 0 sans logs.
Par poireau :
- AIcoleek : 8 combats — 5 victoires, 2 défaites, 1 nuls (62 % de victoires).
- Kassbi : 26 combats — 17 victoires, 6 défaites, 3 nuls (65 % de victoires).
- Kassbi + Poireautecteur : 5 combats — 1 victoires, 4 défaites, 0 nuls (20 % de victoires).
- Poireautecteur : 1 combats — 1 victoires, 0 défaites, 0 nuls (100 % de victoires).
- PsyKeDiLeek : 1 combats — 1 victoires, 0 défaites, 0 nuls (100 % de victoires).
Ops : pic maximal 95 % (combat 55360525), médiane des pics 52 %.
Ressources : 2504 tours joués, 706 sans aucune action payante (28 %), 41 % des PM inutilisés, 0 tours interrompus ou en erreur.
PT (ligne [History]) : 28 % inutilisés sur 10434 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55360495 (192/362, nul), 55360509 (116/244, nul), 55360505 (52/126, victoire), 55360507 (12/30, défaite), 55360497 (7/19, victoire).

Défaites :
- 55360487 : 36 tours · vs AIcoleek · pic ops 51 %
- 55360496 : 40 tours · vs PorFavor · pic ops 53 %
- 55360501 : 22 tours · vs PorFavor · pic ops 53 %
- 55360502 : 36 tours · vs Humble · pic ops 53 %
- 55360507 : 12 tours · vs Stefane · pic ops 49 %
- 55360513 : 35 tours · vs Kassbi · pic ops 18 %
- 55360525 : 24 tours · vs PoyPoyLeek , PoyPoyLeekMini · pic ops 95 %
- 55360526 : 13 tours · vs Goutte, Trupion · pic ops 92 %
- 55360527 : 19 tours · vs Glavio, Molard · pic ops 94 %
- 55360529 : 14 tours · vs MeAndYou, YouAndMe · pic ops 95 %
- 55365595 : 27 tours · vs PorFavor · pic ops 53 %
- 55367343 : 35 tours · vs Glavio · pic ops 18 %

## 4dde5ee — docs(livre): renvois au code découpé, version 2 (315, 153, 152)
Compte Kassbinette, publié le 2026-12-04T00:58:17Z.
Stratégie : depuis la version 1 : crédit d'un bouclier ou d'un boost donné à un allié × part servie, apprise par entité pendant le combat (a priori mesuré sur 190 combats : garde 0,386, dégâts 0,587, PT 0,338 ; casques de bulbe surévalués ≥ ×2,2 avant) (153) ; libération candidate au tour joué, lue sur l'item (réduction 40 %) : lancée avant les tirs, boucliers de la cible × 0,6 tant qu'ils durent, boosts ôtés en entraves, mon poison retiré payé ; ses variantes forment un seul groupe de diversité et le tour 1 garde alors 6 places (152) ; préparation du duo linéaire en bulbes, aucun changement de comportement (315). Banc J9.2 depuis la version 1 avec 315 et 153 : 28 tours changés sur 288, 16 d'actions ; 152 sur sa base : 14 sur 288, J9 37 sur 1 011, aucun tour fidèle changé sans libération ; coût modélisé de Kassbi +5 % (152), pic 3,72 M sous la garde de 4 M.
Combats : 40 — 22 victoires, 14 défaites, 4 nuls (55 % de victoires), 0 sans logs.
Par poireau :
- AIcoleek : 2 combats — 1 victoires, 0 défaites, 1 nuls (50 % de victoires).
- AIcoleek + GrosPoivreau + PsyKeDiLeek : 5 combats — 4 victoires, 1 défaites, 0 nuls (80 % de victoires).
- GrosPoivreau : 12 combats — 5 victoires, 7 défaites, 0 nuls (42 % de victoires).
- Kassbi : 11 combats — 4 victoires, 4 défaites, 3 nuls (36 % de victoires).
- Kassbi + Poireautecteur : 5 combats — 3 victoires, 2 défaites, 0 nuls (60 % de victoires).
- Poireautecteur : 2 combats — 2 victoires, 0 défaites, 0 nuls (100 % de victoires).
- PsyKeDiLeek : 3 combats — 3 victoires, 0 défaites, 0 nuls (100 % de victoires).
Ops : pic maximal 95 % (combat 55352251), médiane des pics 19 %.
Ressources : 2858 tours joués, 928 sans aucune action payante (32 %), 35 % des PM inutilisés, 0 tours interrompus ou en erreur.
PT (ligne [History]) : 36 % inutilisés sur 14033 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55352272 (203/367, défaite), 55352276 (178/342, défaite), 55352285 (29/60, victoire), 55352273 (55/124, défaite), 55352224 (50/117, défaite).

Défaites :
- 55352222 : 16 tours · vs LeekBaume · pic ops 53 %
- 55352224 : 30 tours · vs WaffleWrath · pic ops 53 %
- 55352228 : 17 tours · vs Carlson · pic ops 52 %
- 55352229 : 38 tours · vs Radio · pic ops 53 %
- 55352246 : 21 tours · vs Carlson, Karlson · pic ops 82 %
- 55352249 : 24 tours · vs Glavio, Molard · pic ops 93 %
- 55352272 : 60 tours · vs Torseur · pic ops 19 %
- 55352273 : 35 tours · vs Torseur · pic ops 19 %
- 55352274 : 23 tours · vs pimpim · pic ops 18 %
- 55352276 : 60 tours · vs Torseur · pic ops 18 %
- 55352280 : 32 tours · vs Torseur · pic ops 18 %
- 55352336 : 42 tours · vs PIOUUPIOUU, Tomateeee · pic ops 19 %
- 55357445 : 6 tours · vs BONJOURMANGEMOI · pic ops 19 %
- 55357852 : 9 tours · vs BONJOURMANGEMOI · pic ops 18 %

## 2313b85 — docs(livre): renvois de BookObjective à jour, version 1 (150 et 154)
Compte Kassbinette, publié le 2026-12-03T23:12:39Z.
Stratégie : depuis J9.3 : coût d'un tour mortel = survie × chance de mourir × (1 000 + excès) pour un poireau (chance mesurée sur 291 combats selon exposition / PV : 0,37 à 1, 0,5 à 1,6, 0,79 à 5 ; sous 0,9 : 0 mort sur 4 390), bulbe : chance × sa valeur (0,06 à 1, 0,21 à 5 ; ancien risque fixe 0,24) ; duel, KILL_MARGIN et rangs inchangés ; danger d'un soigneur aux tours simulés = part de la carte × sa fraction apprise, sans retrait du soin en plus (réel / prévu au tour 2 : 1,56 -> 1,21 en J9.2, 1,64 -> 1,24 en J9) ; un groupe sans candidat (somme de zone qui ne lance pas l'éclaboussure) ne fait plus planter la recherche (13 tours de J9 à J9.2 joués par le repli gelé). Banc J9.2 : 33 tours changés sur 288 ; J9 : 63 sur 1 000 ; dégâts prévus -2,1 % (J9.2) ; coût modélisé -5,5 %.
Combats : 9 — 4 victoires, 5 défaites, 0 nuls (44 % de victoires), 0 sans logs.
Par poireau :
- AIcoleek + GrosPoivreau + PsyKeDiLeek : 2 combats — 1 victoires, 1 défaites, 0 nuls (50 % de victoires).
- GrosPoivreau : 4 combats — 3 victoires, 1 défaites, 0 nuls (75 % de victoires).
- Kassbi : 3 combats — 0 victoires, 3 défaites, 0 nuls (0 % de victoires).
Ops : pic maximal 53 % (combat 55341974), médiane des pics 19 %.
Ressources : 300 tours joués, 78 sans aucune action payante (26 %), 31 % des PM inutilisés, 0 tours interrompus ou en erreur.
PT (ligne [History]) : 40 % inutilisés sur 2418 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55340887 (40/90, défaite), 55341976 (4/12, défaite), 55340888 (16/61, victoire), 55341974 (3/12, défaite), 55341972 (8/47, défaite).

Défaites :
- 55340887 : 31 tours · vs porjon, Liko, BobArt · pic ops 19 %
- 55341609 : 13 tours · vs Emotet · pic ops 18 %
- 55341972 : 19 tours · vs LeekBaume · pic ops 52 %
- 55341974 : 9 tours · vs LeekBaume · pic ops 53 %
- 55341976 : 11 tours · vs LeekBaume · pic ops 50 %

## 5b353d5 — docs(livre): limite du retrait de soin documentée, version J9.3
Compte Kassbi, publié le 2026-12-03T21:18:12Z.
Stratégie : depuis J9.2 : soin ennemi simulé par paquet à chaque phase : puces de soin prêtes selon leur recharge en cours puis de base, paquet plafonné aux PV manquants, vitalité (armoring) en PV et en vie max, soin de ses bulbes ensuite ; part du paquet apprise par ennemi (a priori 0,604, poids 4 phases, validation croisée J9/J9.2 ; erreur par phase 94,1 -> 90,6 PV sur J9.2, 62,2 -> 53,4 sur J9) ; ligne de journal [Book] scout (éclaireur : case, progrès, exposition, score, tir du tour 2), sans effet sur les décisions. Banc sur J9.2 : 24 tours changés sur 287, tirs au tour 1 330 -> 330, dégâts prévus +0,6 % ; J9 : 61 sur 1 000. Coût modélisé : médiane +0,23 %. Étape 4 (danger d'un soigneur réduit une seule fois) non incluse.
Combats : 9 — 5 victoires, 4 défaites, 0 nuls (56 % de victoires), 0 sans logs.
Par poireau :
- AIcoleek : 4 combats — 4 victoires, 0 défaites, 0 nuls (100 % de victoires).
- Kassbi : 5 combats — 1 victoires, 4 défaites, 0 nuls (20 % de victoires).
Ops : pic maximal 53 % (combat 55337621), médiane des pics 49 %.
Ressources : 218 tours joués, 29 sans aucune action payante (13 %), 30 % des PM inutilisés, 0 tours interrompus ou en erreur.
PT (ligne [History]) : 25 % inutilisés sur 1266 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55337621 (8/31, défaite), 55339764 (3/12, victoire), 55339804 (2/10, victoire), 55337631 (4/23, défaite), 55337709 (2/12, défaite).

Défaites :
- 55337621 : 19 tours · vs LeekBaume · pic ops 53 %
- 55337631 : 13 tours · vs LeekBaume · pic ops 51 %
- 55337645 : 25 tours · vs LeekBaume · pic ops 53 %
- 55337709 : 7 tours · vs LeekBaume · pic ops 50 %

## d4edf84 — fix(budget): garde de temps à 4 M, version J9.2
Compte Kassbinette, publié le 2026-12-03T16:52:06Z.
Stratégie : depuis 8cac5dc : garde de temps OPS_BUDGET.TIME_GUARD 3 M -> 4 M par exécution (premier tour d'un contexte : 2,3 M inchangé) : livre à 3 666 667, carte de danger à 2,4 M ; 3,4 s au pire rythme mesuré en J9 (0,85 µs/op), aucune coupure de J9 sous 4,7 M ; rejeu modélisé de J9 : profondeur 3 GrosPoivreau 24 % -> 35 % des tours, Kassbi 47 % -> 61 %. Journal : toute coupure écrit une ligne rouge en clair « COUPURE [origine] : raison — N opérations utilisées sur M permises[, limitées à G par la garde de temps] ; détail » avant la ligne technique SEARCH CUT ; un tour coupé par le jeu (5 s) : « COUPURE [jeu] : … » au tour suivant.
Combats : 97 — 69 victoires, 18 défaites, 10 nuls (71 % de victoires), 0 sans logs.
Par poireau :
- AIcoleek : 2 combats — 1 victoires, 0 défaites, 1 nuls (50 % de victoires).
- AIcoleek + GrosPoivreau + PsyKeDiLeek : 6 combats — 6 victoires, 0 défaites, 0 nuls (100 % de victoires).
- GrosPoivreau : 28 combats — 21 victoires, 7 défaites, 0 nuls (75 % de victoires).
- Kassbi : 28 combats — 13 victoires, 8 défaites, 7 nuls (46 % de victoires).
- Kassbi + Poireautecteur : 6 combats — 1 victoires, 3 défaites, 2 nuls (17 % de victoires).
- Poireautecteur : 17 combats — 17 victoires, 0 défaites, 0 nuls (100 % de victoires).
- PsyKeDiLeek : 10 combats — 10 victoires, 0 défaites, 0 nuls (100 % de victoires).
Ops : pic maximal 100 % (combat 55324901), médiane des pics 49 %.
Ressources : 5213 tours joués, 1860 sans aucune action payante (36 %), 34 % des PM inutilisés, 0 tours interrompus ou en erreur.
PT (ligne [History]) : 36 % inutilisés sur 23636 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55324862 (70/111, victoire), 55324864 (67/107, défaite), 55333786 (259/438, nul), 55335943 (76/133, défaite), 55324930 (180/321, nul).

Défaites :
- 55324899 : 22 tours · vs Glavio, Molard · pic ops 95 %
- 55324908 : 55 tours · vs Radio · pic ops 53 %
- 55324909 : 11 tours · vs LeekBaume · pic ops 53 %
- 55324915 : 16 tours · vs Radio · pic ops 52 %
- 55324918 : 14 tours · vs LeekBaume · pic ops 53 %
- 55324925 : 15 tours · vs KrazyKlick · pic ops 51 %
- 55325453 : 20 tours · vs Glavio, Molard · pic ops 95 %
- 55335905 : 17 tours · vs LeekBaume · pic ops 53 %
- 55335910 : 10 tours · vs Stefane · pic ops 53 %
- 55335914 : 43 tours · vs Humble · pic ops 53 %
- 55335927 : 27 tours · vs Torseur · pic ops 18 %
- 55335931 : 6 tours · vs VoiciVoila · pic ops 18 %
- 55335932 : 31 tours · vs FitzChevalerieLoinvoyant007 · pic ops 19 %
- 55335941 : 7 tours · vs pimpim · pic ops 17 %
- 55335943 : 33 tours · vs Torseur · pic ops 20 %
- … et 3 plus anciennes.

## 8cac5dc — fix(budget): garde de temps par tour, loin des 5 s du moteur
Compte Kassbinette, publié le 2026-12-03T16:34:50Z.
Stratégie : garde de 3 M d'opérations par exécution (poireau depuis 0, bulbe depuis son entrée), 2,3 M à la première exécution d'un contexte (tour 1 ou module rechargé), quel que soit le maximum : livre à garde - max(100 000, garde / 12), carte de danger à 0,6 x garde, searchGlobalCap() (repli gelé compris, sans changement de son code) à la garde. Pire rythme mesuré en J9 : 0,85 µs par opération hors code froid (55262043 T11, déduit), 1,07 à froid (55223142 T1) : 2,5 s au plus. Effet (rejeu modélisé des tours de J9) : profondeur 3 chez GrosPoivreau 181 -> 55 tours sur 233, chez Kassbi 452 -> 276 sur 593 ; plus gros tour 17,0 M -> 3,05 M (GrosPoivreau), 6,37 M -> 2,81 M (Kassbi) ; 55238171 T1 6,27 M -> 2,13 M. Hors jeu (banc de décisions), aucune décision ne change : J8 0 tour sur 186, J9 0 tour sur 1 011. Journal : lignes [Guard] avant la recherche et après chaque niveau (essentielles au tour d'un poireau), et au début d'un tour qui recharge le module.
Combats : 1 — 1 victoires, 0 défaites, 0 nuls (100 % de victoires), 0 sans logs.
Par poireau :
- AIcoleek : 1 combats — 1 victoires, 0 défaites, 0 nuls (100 % de victoires).
Ops : pic maximal 13 % (combat 55324438), médiane des pics 13 %.
Ressources : 6 tours joués, 1 sans aucune action payante (17 %), 17 % des PM inutilisés, 0 tours interrompus ou en erreur.
PT (ligne [History]) : 35 % inutilisés sur 60 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55324438 (1/6, victoire).

## 307c08c — feat(psykedeleek): armure favorisée, surtout celle du chef
Compte Kassbinette, publié le 2026-12-03T14:36:17Z.
Stratégie : allyHeal accessoire 0,5 -> prioritaire 2 pour Psykedeleek ; facteur leaderGuardFactor 1,5 sur la protection du chef élu ; autres IA : aucun changement de comportement.
Combats : 4 — 4 victoires, 0 défaites, 0 nuls (100 % de victoires), 0 sans logs.
Par poireau :
- AIcoleek + GrosPoivreau + PsyKeDiLeek : 1 combats — 1 victoires, 0 défaites, 0 nuls (100 % de victoires).
- GrosPoivreau : 1 combats — 1 victoires, 0 défaites, 0 nuls (100 % de victoires).
- Kassbi : 1 combats — 1 victoires, 0 défaites, 0 nuls (100 % de victoires).
- Kassbi + Poireautecteur : 1 combats — 1 victoires, 0 défaites, 0 nuls (100 % de victoires).
Ops : pic maximal 94 % (combat 55323140), médiane des pics 52 %.
Ressources : 98 tours joués, 14 sans aucune action payante (14 %), 32 % des PM inutilisés, 0 tours interrompus ou en erreur.
PT (ligne [History]) : 38 % inutilisés sur 776 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55322858 (2/7, victoire), 55319922 (10/43, victoire), 55323140 (2/40, victoire), 55322911 (0/8, victoire).

## de569fe — docs(equipe): armure de Psykedeleek à jour, version J9
Compte Kassbi, publié le 2026-12-02T07:39:47Z.
Stratégie : depuis J8 : lancer légal et cibles exactes (ItemReach.ts, règles du moteur : portée, case du lanceur, motif, bits de cibles) pour tous les lecteurs ; ferocity et whip sur mes bulbes ; lancers sur soi refusés au banc 38 -> 0 (141). Un seul lecteur de soin, vie et protection (ItemCare.ts) : vaccine sur 3 tours, armoring et loam (vie max), mur × résistance, critique espéré ; le soin du b_laser sur sa cible est retranché de ses dégâts ; soin des bulbes ennemis sur leur poireau attendu (142). Effets datés : entraves de l'axe et du destroyer, libération et antidote ennemis (chances mesurées), vulnérabilités sur moi (143). Saut et grappin ennemis dans le danger, mon saut (144). Un lancer de zone compte tous les ennemis de sa zone, case visée jusqu'à portée + rayon (145 ; Kassbi : éclair visé sur une case voisine) ; KILL, invincibilité, NOVA, soin critique lus pour moi. Boucliers et vie max sur un allié ou un bulbe, notés par la perte évitée (146). Banc : Kassbi J7 16 tours changés sur 115 (7 sur 70 à mémoire fidèle) ; autre compte J8 129 sur 186 ; e5a40ce 37 sur 151. Coût modélisé : Kassbi +10,7 % médian, 9e décile +28,7 %, pic 2,81 M -> 2,88 M ; AIcoleek +16 à +20 % ; GrosPoivreau +7 à +15 %, pic 16,6 M sur 20 M ; garde de budget (135) inchangée.
Combats : 153 — 114 victoires, 28 défaites, 11 nuls (75 % de victoires), 0 sans logs.
Par poireau :
- AIcoleek : 18 combats — 14 victoires, 3 défaites, 1 nuls (78 % de victoires).
- AIcoleek + GrosPoivreau + PsyKeDiLeek : 13 combats — 9 victoires, 4 défaites, 0 nuls (69 % de victoires).
- GrosPoivreau : 16 combats — 9 victoires, 7 défaites, 0 nuls (56 % de victoires).
- Kassbi : 23 combats — 10 victoires, 7 défaites, 6 nuls (43 % de victoires).
- Kassbi + Poireautecteur : 17 combats — 12 victoires, 2 défaites, 3 nuls (71 % de victoires).
- Poireautecteur : 28 combats — 25 victoires, 3 défaites, 0 nuls (89 % de victoires).
- PsyKeDiLeek : 38 combats — 35 victoires, 2 défaites, 1 nuls (92 % de victoires).
Ops : pic maximal 96 % (combat 55203248), médiane des pics 56 %.
Ressources : 3851 tours joués, 1069 sans aucune action payante (28 %), 33 % des PM inutilisés, 19 tours interrompus ou en erreur.
PT (ligne [History]) : 37 % inutilisés sur 24909 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55238171 (5/5, défaite), 55283559 (62/64, nul), 55203248 (54/76, nul), 55265434 (51/77, nul), 55283239 (11/19, défaite).

Défaites :
- 55265489 : 12 tours · vs Lolomiche, MicheMiche · pic ops 92 %
- 55265605 : 21 tours · vs Bragon · pic ops 75 %
- 55265626 : 51 tours · vs Radio · pic ops 89 %
- 55265634 : 11 tours · vs Bragon · pic ops 73 %
- 55282877 : 5 tours · vs Leballon · pic ops 8 %
- 55283239 : 7 tours · vs Aleksix, Aleksix2, Aleksix3 · pic ops 53 %
- 55283243 : 13 tours · vs Eiden, Darcia, Valentine · pic ops 51 %
- 55283244 : 7 tours · vs BONJOURMANGEMOI, AGA · pic ops 69 %
- 55283477 : 10 tours · vs Zen1eeK · pic ops 17 %
- 55298284 : 14 tours · vs BobArt · pic ops 93 %
- 55298301 : 11 tours · vs BobArt · pic ops 14 %
- 55298305 : 9 tours · vs BobArt · pic ops 93 %
- 55306556 : 10 tours · vs KrazyKlick · pic ops 85 %
- 55306610 : 10 tours · vs KrazyKlick · pic ops 81 %
- 55316430 : 8 tours · vs ABitSlow · pic ops 87 %
- … et 13 plus anciennes.

## e5a40ce — fix(paroles): AIcoleek et PsyKeDiLeek disent leur propre récit
Compte Kassbinette, publié le 2026-12-01T22:09:31Z.
Stratégie : aucun changement de comportement au combat ; seul le récit dit change (les noms réels du site n'étaient pas reconnus : alcoleek, psykedeleek).
Combats : 46 — 43 victoires, 3 défaites, 0 nuls (93 % de victoires), 0 sans logs.
Par poireau :
- AIcoleek : 7 combats — 6 victoires, 1 défaites, 0 nuls (86 % de victoires).
- GrosPoivreau : 2 combats — 2 victoires, 0 défaites, 0 nuls (100 % de victoires).
- Kassbi : 3 combats — 1 victoires, 2 défaites, 0 nuls (33 % de victoires).
- Poireautecteur : 2 combats — 2 victoires, 0 défaites, 0 nuls (100 % de victoires).
- PsyKeDiLeek : 32 combats — 32 victoires, 0 défaites, 0 nuls (100 % de victoires).
Ops : pic maximal 93 % (combat 55191871), médiane des pics 9 %.
Ressources : 383 tours joués, 74 sans aucune action payante (19 %), 27 % des PM inutilisés, 0 tours interrompus ou en erreur.
PT (ligne [History]) : 39 % inutilisés sur 3624 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55191569 (14/20, victoire), 55185679 (4/7, victoire), 55185665 (3/6, victoire), 55185681 (4/9, victoire), 55185710 (3/7, victoire).

Défaites :
- 55196542 : 14 tours · vs KrazyKlick · pic ops 13 %
- 55196561 : 5 tours · vs KrazyKlick · pic ops 71 %
- 55196571 : 11 tours · vs KrazyKlick · pic ops 91 %

## 00680a7 — docs(profil): commentaires du progrès à jour, version J8
Compte Kassbinette, publié le 2026-12-01T21:11:00Z.
Stratégie : depuis J7 : progrès : sur une étape qui tire, les pas de la case de tir à la case finale comptent (1,25 par pas), un repli après le tir paie les pas qu'il perd (138 ; rejeu J6 à J7 : 41 tours de Kassbi changés sur 771) ; une zone de tir par ennemi visé, pesée par le meilleur tir sur lui, au lieu d'une zone unique (140 ; nul 55176457 : Kassbi reste sur sa case de tir au lieu de revenir sur 378, 27 des 41 allers-retours au rejeu ; 48 tours changés sur 2 028) ; zone « soin reçu » dans la marche de Kassbi blessé, 0,94 × soin du soigneur × 0,5 (314 ; 3 tours changés sur 815). Recherche : le tour joué ne construit que les candidats lus, aucune décision changée à profondeur égale ; 55176457 au modèle : profondeur 1 sur 10 tours -> 2, niveau 1 au 9e décile 960k -> 830k sur J7 (139). IA de GrosPoivreau (poids de Kassbi), Alcoleek (soigneur, poids de Poireautecteur), Psykedeleek (boost d'allié 1,5, attaque 0,4) et leurs récits de fin de tour, choisis par le nom sans casse. Banc sur J7 : 5 des 112 états changés (1 sur 85 à mémoire fidèle). Coût modélisé sur J7 : Kassbi +1,05 % médian, +1,6 % au total ; Poireautecteur +0,9 % médian (+5,7 % sur ses tours à plusieurs ennemis, fiche 140) ; tour le plus cher 2,81 M -> 2,79 M.
Combats : 22 — 17 victoires, 5 défaites, 0 nuls (77 % de victoires), 0 sans logs.
Par poireau :
- AIcoleek : 2 combats — 2 victoires, 0 défaites, 0 nuls (100 % de victoires).
- AIcoleek + GrosPoivreau + PsyKeDiLeek : 3 combats — 3 victoires, 0 défaites, 0 nuls (100 % de victoires).
- GrosPoivreau : 15 combats — 10 victoires, 5 défaites, 0 nuls (67 % de victoires).
- PsyKeDiLeek : 2 combats — 2 victoires, 0 défaites, 0 nuls (100 % de victoires).
Ops : pic maximal 76 % (combat 55185149), médiane des pics 36 %.
Ressources : 615 tours joués, 350 sans aucune action payante (57 %), 41 % des PM inutilisés, 0 tours interrompus ou en erreur.
PT (ligne [History]) : 46 % inutilisés sur 3077 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55183451 (281/380, défaite), 55183452 (4/6, défaite), 55183457 (6/11, victoire), 55183447 (3/6, défaite), 55184309 (3/6, victoire).

Défaites :
- 55183444 : 5 tours · vs VoiciVoila · pic ops 41 %
- 55183447 : 4 tours · vs porjon · pic ops 35 %
- 55183449 : 15 tours · vs Almost · pic ops 49 %
- 55183451 : 62 tours · vs Torseur · pic ops 59 %
- 55183452 : 3 tours · vs Maignant · pic ops 17 %

## b473dad — docs(budget): plafond du livre au commentaire à jour, version J7
Compte Kassbi, publié le 2026-12-01T17:01:14Z.
Stratégie : depuis J6.1 : chargement : livre, carte de danger et mémoire adverse découpés en fichiers de 50 Ko au plus, contre l'échec de transpilation du site qui laisse l'IA inerte tout le combat (134, 216 ; 0 tour changé au banc). Budget : le livre contrôle ses opérations à chaque étape et garde 1/12 du tour pour finir (plafond 0,90 à 1 M, 0,9167 à 3 M) ; rejeu de 773 tours de J6 et J6.1 : écart entre deux contrôles médiane 63 107 -> 24 249, maximum 327 291 -> 74 394, dépassement de la limite 1 -> 0, exécution arrêtée 2 -> 0 (135). Marche : chaque pas compte vers chaque zone (tir, soin ou boost de chaque allié), pesé par ce qu'elle rapporte ; Kassbi seul inchangé, Poireautecteur sans ordre plus près de Kassbi 33 fois, plus loin 8 (137). Ennemi : un ennemi que Kassbi presse recule 38 % du temps (13,7 % sans pression, 655 combats) ; le tour simulé 2 compte aussi le monde où il garde sa distance, pesé par ses reculs observés (a priori 0,381, poids 3) (217). Équipe : le faisceau compte le soin d'un poireau allié soigneur quand ma case finale est à sa portée, 0,94 × son soin (111 sur 118 mesurés) (136). Banc sur J6.1 : 8 des 176 états changés (4 sur 123 à mémoire fidèle). Coût modélisé : Kassbi +0,3 % médian, +0,5 % au total ; Poireautecteur +3,7 % médian ; tour le plus cher 2,98 M -> 2,82 M.
Combats : 25 — 22 victoires, 2 défaites, 1 nuls (88 % de victoires), 0 sans logs.
Par poireau :
- Kassbi : 21 combats — 20 victoires, 0 défaites, 1 nuls (95 % de victoires).
- Kassbi + Poireautecteur : 4 combats — 2 victoires, 2 défaites, 0 nuls (50 % de victoires).
Ops : pic maximal 93 % (combat 55176462), médiane des pics 88 %.
Ressources : 574 tours joués, 126 sans aucune action payante (22 %), 29 % des PM inutilisés, 0 tours interrompus ou en erreur.
PT (ligne [History]) : 29 % inutilisés sur 3571 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55176513 (26/50, victoire), 55176484 (7/16, victoire), 55176473 (3/7, victoire), 55176413 (3/9, victoire), 55176497 (2/7, victoire).

Défaites :
- 55176520 : 30 tours · vs BulbiwanKenobi, YodAil · pic ops 93 %
- 55176524 : 30 tours · vs Humble, MoneyTrees · pic ops 93 %

## 64ad7bd — docs(tour): journal remis entier, panne too_much_ops, version J6.1
Compte Kassbi, publié le 2026-12-01T12:23:34Z.
Stratégie : depuis J6 : budget : plus de lecture de System.usedRAM en fin de tour : le moteur y parcourt tout le tas (0,25 à 0,33 s pour 1 opération) et ce temps non payé use le budget de 15 s par combat dont l'épuisement neutralise l'IA et tous ses bulbes jusqu'à la fin (too_much_ops ; 3 pannes sur 6 combats longs depuis J4) (313) ; journal : quota de 500 000 caractères par éleveur partagé entre ses poireaux, lignes lues par l'analyse gardées jusqu'à la dernière manche (313). Livre : le bulbe suivant vaut le soin que les bulbes vivants laissent à faire et sa protéine sur les tours qu'ils ne couvrent pas, et le caillou de tout bulbe est net du bouclier de sa cible (133 ; banc sur J6 : 21 des 341 tours changés, 11 invocations de moins contre des cibles très protégées, 4 de plus quand Kassbi est blessé). Banc de rejeu de la 313 : 0 tour changé sur 341 (J6) et 287 (J5.2). Coût modélisé : 313 +0,15 %, 133 +0,3 % par tour.
Combats : 29 — 23 victoires, 6 défaites, 0 nuls (79 % de victoires), 0 sans logs.
Par poireau :
- Kassbi : 24 combats — 19 victoires, 5 défaites, 0 nuls (79 % de victoires).
- Kassbi + Poireautecteur : 4 combats — 3 victoires, 1 défaites, 0 nuls (75 % de victoires).
- Poireautecteur : 1 combats — 1 victoires, 0 défaites, 0 nuls (100 % de victoires).
Ops : pic maximal 99 % (combat 55167566), médiane des pics 90 %.
Ressources : 760 tours joués, 244 sans aucune action payante (32 %), 36 % des PM inutilisés, 1 tours interrompus ou en erreur.
PT (ligne [History]) : 39 % inutilisés sur 3588 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55167564 (118/245, victoire), 55167566 (23/55, défaite), 55167556 (8/20, victoire), 55167571 (6/15, victoire), 55167577 (10/27, défaite).

Défaites :
- 55167566 : 18 tours · vs ThePoireauKiller · pic ops 99 %
- 55167577 : 18 tours · vs BulbiwanKenobi, YodAil · pic ops 90 %
- 55167716 : 8 tours · vs SpaceGame · pic ops 92 %
- 55167718 : 11 tours · vs SpaceGame · pic ops 96 %
- 55167722 : 14 tours · vs SpaceGame · pic ops 91 %
- 55170867 : 10 tours · vs KrazyKlick · pic ops 78 %

## fc4719c — docs(equipe): le subalterne reçoit aussi l'objectif, version J6
Compte Kassbi, publié le 2026-12-01T09:17:19Z.
Stratégie : depuis J5.2 : équipe : le chef donne à chaque bulbe et au poireau suiveur l'objectif qui vaut le plus selon ses poids (soin, boost, tir net des boucliers), combiné au profil (ORDER.suivi 1,5 au tour joué, marche vers sa zone ; 308, 312) ; plus de cible imposée au livre d'un allié (302) ; la protéine d'un bulbe vaut les PT qu'elle épargne au chef qui comptait lancer la sienne (311 : protéines sur soi à l'ouverture 6 -> 1 au rejeu). Livre : perte attendue apprise par ennemi pendant le combat, a priori 0,503 seul et 0,252 à deux (116 ; erreur moyenne par ennemi 56,5 -> 50,2 PV sur J3 à J5.1) ; ma perte attendue ne dépasse plus mes PV, la mort étant payée par deathCost (131 : 55154104 T10, double_gun x3 retrouvé) ; la mort d'un bulbe coûte sa valeur restante x 0,24 (risque mesuré), une fois par enchaînement, survie des bulbes SURVIVAL.important (132 : rejeu J5.2, tours vides sur case mortelle 32 -> 12, morts attendues 19,4 -> 14,6, casques sur soi 2 -> 4). Rejeu des nuls de J5.2 : cases de Poireautecteur plus proches de Kassbi blessé 16 -> 23 sur 44. Banc de rejeu sur les états de J5.2 (cumulé depuis bc1df04) : tour 1 de Kassbi changé dans 6 des 280 (2,1 %), 2 sur 198 à mémoire fidèle. Coût modélisé : 116 +2,6 % par tour, 131 +0,8 %, 312 +0,9 % pour Poireautecteur, 302 -159 000 opérations natives par tour de suiveur.
Combats : 24 — 12 victoires, 10 défaites, 2 nuls (50 % de victoires), 0 sans logs.
Par poireau :
- Kassbi : 20 combats — 10 victoires, 9 défaites, 1 nuls (50 % de victoires).
- Kassbi + Poireautecteur : 4 combats — 2 victoires, 1 défaites, 1 nuls (50 % de victoires).
Ops : pic maximal 97 % (combat 55163951), médiane des pics 92 %.
Ressources : 1443 tours joués, 558 sans aucune action payante (39 %), 42 % des PM inutilisés, 4 tours interrompus ou en erreur.
PT (ligne [History]) : 40 % inutilisés sur 5892 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55163961 (6/11, victoire), 55164018 (134/254, victoire), 55164010 (117/242, nul), 55163968 (25/54, victoire), 55163980 (64/140, nul).

Défaites :
- 55163951 : 34 tours · vs Miroboss · pic ops 97 %
- 55163960 : 9 tours · vs SpaceGame · pic ops 90 %
- 55163963 : 6 tours · vs KrazyKlick · pic ops 80 %
- 55163974 : 14 tours · vs ThePoireauKiller · pic ops 95 %
- 55163978 : 8 tours · vs SpaceGame · pic ops 92 %
- 55163986 : 10 tours · vs ILOVEYOU · pic ops 92 %
- 55163991 : 6 tours · vs Klod · pic ops 93 %
- 55163993 : 24 tours · vs BulbiwanKenobi · pic ops 89 %
- 55163997 : 14 tours · vs Radio · pic ops 89 %
- 55164014 : 57 tours · vs Gorion, Tethtoril · pic ops 96 %

## bc1df04 — docs(profil): niveaux de survie selon le coût de mort, version J5.2
Compte Kassbi, publié le 2026-12-01T01:06:52Z.
Stratégie : depuis J5.1 : livre : le risque de mourir est un coût du score pesé par la survie du profil (`deathCost`), sans tri « non mortel d'abord » ; bulbes (survie kamikaze 0) : rejeu de J5.1, casques sur soi 8 -> 0, bandages sur un allié 69 -> 78, protéines 67 -> 70, fins de tour sur case mortelle 30 -> 73 (129) ; mes coups de zone (éclair) comptent les dégâts sur mes alliés et mes bulbes, perte sûre au prix d'un PV ami (128) ; chaque poireau annonce les dégâts prévus de sa chaîne et un boost sur lui vaut ces dégâts, 0 s'il ne tire pas (rejeu : boosts sur Poireautecteur 31 -> 3) ; la zone de soutien ne garde que le soin d'un allié blessé (lignes « exposed » 63 -> 0) ; le soin de soi n'est crédité que sur les PV manquants réels (Poireautecteur à 0 PT dans le danger 20 -> 7) (130). Sans effet de jeu : collatéral des zones ennemies calculé à la demande (215, lu par la fiche 308 de J6) ; poids du profil en niveaux nommés (310, SURVIVAL.kamikaze, ALLY_HEAL.prioritaire...). Banc de rejeu sur les états de J5.1 (cumulé depuis ad5441b) : tour 1 changé dans 33 des 269 états (12,3 %), 4 sur 163 à mémoire fidèle ; Kassbi et Poireautecteur, fiche 129 seule : 17 sur 761 sur J3 à J5.1, tous avec un bulbe vivant. Coût modélisé : 128 +0,6 % en médiane, 129 x0,995, 130 Poireautecteur +1,8 % au total.
Combats : 23 — 18 victoires, 3 défaites, 2 nuls (78 % de victoires), 0 sans logs.
Par poireau :
- Kassbi : 18 combats — 15 victoires, 3 défaites, 0 nuls (83 % de victoires).
- Kassbi + Poireautecteur : 4 combats — 2 victoires, 0 défaites, 2 nuls (50 % de victoires).
- Poireautecteur : 1 combats — 1 victoires, 0 défaites, 0 nuls (100 % de victoires).
Ops : pic maximal 97 % (combat 55154153), médiane des pics 88 %.
Ressources : 559 tours joués, 187 sans aucune action payante (33 %), 35 % des PM inutilisés, 0 tours interrompus ou en erreur.
PT (ligne [History]) : 48 % inutilisés sur 4046 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55154153 (70/99, nul), 55154146 (72/142, nul), 55154151 (9/26, victoire), 55154089 (4/13, victoire), 55154093 (4/13, défaite).

Défaites :
- 55154090 : 9 tours · vs ThePoireauKiller · pic ops 90 %
- 55154093 : 8 tours · vs Emotet · pic ops 93 %
- 55158705 : 7 tours · vs KrazyKlick · pic ops 88 %

## ad5441b — docs(ennemi): posture lue par le journal seul, version J5.1 à déployer
Compte Kassbi, publié le 2026-11-30T22:05:29Z.
Stratégie : depuis J5 : livre : aux tours simulés, l'ennemi avance de son avance nette moyenne sur ses deux derniers tours observés (0 à ses PM ; tous ses PM sans tour observé), au lieu de tous ses PM s'il s'est rapproché à son dernier tour (214 ; erreur sur sa distance 1,58 -> 1,36 case sur l'archive, attentes d'un contact qui ne vient pas 97 -> 83 sur les états de J4) ; la route du progrès en marche contourne la zone d'un coffre vivant (127) ; le caillou d'un bulbe ne compte qu'à partir du tour où un ennemi est à sa portée (309). Journal : un tour de bulbe n'écrit que son choix, ses opérations et sa cible (3 476 -> 251 caractères en médiane). Nettoyage : plans d'alliés et réserve du chef retirés, Probe_Team supprimé (305, aucun changement de décision). Banc de rejeu sur les états de J4, fiche par fiche (non cumulables) : 214 : tour 1 changé dans 36 des 242 ; 127 : 30, tous dans des combats avec coffre (0 sans coffre) ; 309 : 15, presque tous une invocation retirée ; 305 : 0 ; cumulé depuis J5 : 74 sur 242. Coût modélisé : 214 x0,971, 127 +4 % dans les combats avec coffre, 309 +0,3 %, 305 -84 opérations par tour en médiane.
Combats : 45 — 41 victoires, 4 défaites, 0 nuls (91 % de victoires), 0 sans logs.
Par poireau :
- Kassbi : 25 combats — 22 victoires, 3 défaites, 0 nuls (88 % de victoires).
- Kassbi + Poireautecteur : 7 combats — 6 victoires, 1 défaites, 0 nuls (86 % de victoires).
- Poireautecteur : 13 combats — 13 victoires, 0 défaites, 0 nuls (100 % de victoires).
Ops : pic maximal 97 % (combat 55133601), médiane des pics 83 %.
Ressources : 892 tours joués, 294 sans aucune action payante (33 %), 41 % des PM inutilisés, 1 tours interrompus ou en erreur.
PT (ligne [History]) : 45 % inutilisés sur 5307 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55133602 (59/104, victoire), 55133997 (3/6, victoire), 55137417 (14/29, défaite), 55133601 (92/201, victoire), 55133568 (3/7, victoire).

Défaites :
- 55133599 : 15 tours · vs BulbiwanKenobi, YodAil · pic ops 94 %
- 55134440 : 7 tours · vs KrazyKlick · pic ops 88 %
- 55136119 : 20 tours · vs ThePoireauKiller · pic ops 93 %
- 55137417 : 12 tours · vs ILOVEYOU · pic ops 94 %

## ccd531f — docs(equipe): isOurs lu sur les alliés par camp, version J5 à déployer
Compte Kassbi, publié le 2026-11-30T20:52:13Z.
Stratégie : depuis J4 : livre : aux tours simulés, le bouclier de la cible tombe à sa durée et ses puces de bouclier déjà employées sont relancées dès que prêtes, bulbes compris (118 ; prévision juste au tour 2 : 76 % contre 35 % sur l'archive) ; la marche d'un soigneur (allyHeal > 0, Poireautecteur et bulbes) vise aussi les cases d'où il soigne ou protège un allié blessé ou exposé, zone la plus proche au même poids 1,25 (126). Danger : une entité qui joue entre moi et le tireur (allié, bulbe, autre ennemi) ne lui bouche plus la vue ni le chemin, ordre lu par getEntityTurnOrder (212 ; 55121536 tour 2 : 391,5 au lieu de 153,6, 371 subis) ; camps lus par le jeu (side) : en battle royale, un autre ennemi n'est plus l'allié du tireur (213, aucun changement hors battle royale). Banc de rejeu, fiche par fiche (non cumulables) : 118 : tour 1 changé dans 31 des 228 états de J3 et 64 des 433 de J2, surtout des boosts ; 212 : 6 sur 228 et 26 sur 433 ; 126 : 3 sur 228 et 14 sur 433, tous de Poireautecteur ; 213 : 0. Coût modélisé : 118 +2 200 opérations de préparation, planification x1,0025 en médiane ; 212 et 213 neutres ; 126 Poireautecteur -0,28 % (+3 % à décision égale).
Combats : 18 — 17 victoires, 1 défaites, 0 nuls (94 % de victoires), 0 sans logs.
Par poireau :
- Kassbi : 3 combats — 2 victoires, 1 défaites, 0 nuls (67 % de victoires).
- Poireautecteur : 15 combats — 15 victoires, 0 défaites, 0 nuls (100 % de victoires).
Ops : pic maximal 94 % (combat 55132057), médiane des pics 80 %.
Ressources : 158 tours joués, 56 sans aucune action payante (35 %), 22 % des PM inutilisés, 0 tours interrompus ou en erreur.
PT (ligne [History]) : 53 % inutilisés sur 1200 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55132057 (19/29, défaite), 55132402 (5/10, victoire), 55132404 (3/6, victoire), 55132408 (3/6, victoire), 55132398 (2/5, victoire).

Défaites :
- 55132057 : 11 tours · vs Miroboss · pic ops 94 %

## 8423fa7 — docs(budget): réserve des plans d'alliés à 0, version J4 à déployer
Compte Kassbi, publié le 2026-11-30T20:06:47Z.
Stratégie : depuis J3 : bulbes : chaque bulbe cherche son plan à son tour sur l'état réel, le chef ne calcule plus leurs plans ni de réserve (plafond de recherche 95 % au lieu de 95 % moins 16 à 22 %), la cible désignée est lue sur le tableau du module (304, voie A). Livre : aux tours simulés, un ennemi déplacé menace ma case depuis sa case simulée (114) ; un boost encore actif après le dernier tour simulé est crédité sur ses tours restants (123) ; invocation : protéine relue sur mes dégâts prévus, leurre 5,8 % de ma perte attendue, prochaine invocation créditée, caillou net du soin ennemi (124) ; mes tirs exacts : poison du double_gun (2 ticks de 10,5 par tir), puce une fois par combat, effets sur moi, cibles des effets, vulnérabilité posée (125). Danger : LIFE_DAMAGE, MULTIPLIED_BY_TARGETS, laser de portée min 0 (208) ; coordonnées lues une fois par case (207). Banc de rejeu, fiche par fiche (non cumulables) : 114 : tour 1 changé dans 28 des 412 états de J2 ; 125 : 13 sur 228 de J3 (poison, vers double_gun) ; 207, 208, 304 : 0. Coût modélisé : chef -24,7 % d'opérations dans les tours avec bulbe, recherches du chef coupées 5,7 % -> 0,6 % (Kassbi seul) et 31 % -> 12,5 % (combats d'éleveur) ; 114 +2 %, 125 +1,1 %, 207 -3,8 % en médiane par tour.
Combats : 30 — 25 victoires, 4 défaites, 1 nuls (83 % de victoires), 0 sans logs.
Par poireau :
- Kassbi : 26 combats — 22 victoires, 3 défaites, 1 nuls (85 % de victoires).
- Kassbi + Poireautecteur : 4 combats — 3 victoires, 1 défaites, 0 nuls (75 % de victoires).
Ops : pic maximal 96 % (combat 55129209), médiane des pics 76 %.
Ressources : 1039 tours joués, 544 sans aucune action payante (52 %), 49 % des PM inutilisés, 2 tours interrompus ou en erreur.
PT (ligne [History]) : 46 % inutilisés sur 3704 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55129193 (299/390, nul), 55129215 (54/82, victoire), 55129142 (6/12, victoire), 55129105 (43/87, défaite), 55129113 (18/40, défaite).

Défaites :
- 55129105 : 29 tours · vs Klod · pic ops 95 %
- 55129113 : 13 tours · vs Miroboss · pic ops 92 %
- 55129125 : 10 tours · vs Saffist3r · pic ops 91 %
- 55129219 : 19 tours · vs BulbiwanKenobi, YodAil · pic ops 93 %

## f877e74 — docs(cibles): en-tête sans l'approche passive, version J3 à déployer
Compte Kassbi, publié le 2026-11-30T17:25:08Z.
Stratégie : depuis J2 : livre : poison pur à son tick, critique avant bouclier, plancher sur le jet, vol de vie crédité comme soin, mes boucliers retirés coup par coup, signatures exactes au-delà de 13 items, bouclier relancé qui remplace (121, six commits sur sept) ; aux tours simulés, un soigneur ennemi blessé tire avec ses PT moins ceux du soin (209) ; éclaireur d'approche ajouté aux 5 étapes du tour 1 (115) ; approche passive retirée, le livre joue chaque tour, progrès d'un tour sans tir en pas de marche vers la zone de tir, plus de garde à 0,75 × PV, seule reste la garde létale (307) ; une seule fonction de perte attendue, PV du tour simulé suivant : 0,8 × le danger quand l'ennemi tire au lieu de 0,5, ligne [Book] danger by enemy (116, première passe). Danger : puces de PM prêtes de l'ennemi comptées, un allié ou bulbe tuable ne protège plus, un ennemi que mon plan tue ne bouche plus la vue (210) ; soin ennemi borné par ses PT du prochain tour (211). Banc de rejeu sur J2, fiche par fiche (non cumulables) : 42 tours 1 changés sur 412 (209 et 121), 1,9 % (115), 54 approches passives remplacées (307), 1,2 % (116), 54 sur 412 (210), 0 (211). Coût modélisé de la vague 115 à 211 : opérations ×1,20 (Kassbi) et ×1,39 (Poireautecteur), pics inchangés (2,88 M et 0,94 M), recherches coupées plus souvent.
Combats : 25 — 17 victoires, 7 défaites, 1 nuls (68 % de victoires), 0 sans logs.
Par poireau :
- Kassbi : 21 combats — 15 victoires, 5 défaites, 1 nuls (71 % de victoires).
- Kassbi + Poireautecteur : 4 combats — 2 victoires, 2 défaites, 0 nuls (50 % de victoires).
Ops : pic maximal 96 % (combat 55121515), médiane des pics 85 %.
Ressources : 757 tours joués, 226 sans aucune action payante (30 %), 42 % des PM inutilisés, 1 tours interrompus ou en erreur.
PT (ligne [History]) : 33 % inutilisés sur 3256 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55121529 (8/17, victoire), 55121534 (105/245, victoire), 55121535 (17/42, victoire), 55121512 (9/24, victoire), 55121533 (12/32, défaite).

Défaites :
- 55121506 : 23 tours · vs BernardLeSuperPoireau · pic ops 95 %
- 55121515 : 7 tours · vs Rakambda · pic ops 96 %
- 55121516 : 13 tours · vs Bordeaux · pic ops 94 %
- 55121518 : 9 tours · vs KillViper · pic ops 94 %
- 55121520 : 12 tours · vs SoulFly777 · pic ops 94 %
- 55121533 : 17 tours · vs GudrunePrurt, HuguesBertrand · pic ops 93 %
- 55121536 : 9 tours · vs KrazyKlick, KrazyKeel · pic ops 93 %

## 37e41a9 — docs(tour): en-tête du tour remis en forme, version J2 à déployer
Compte Kassbi, publié le 2026-11-30T12:16:29Z.
Stratégie : depuis J1 : livre : plan vide du meilleur enchaînement exécuté sans repli gelé (106) ; garde par parent, niveau partiel gardé, règle des 30 % retirée, marge absolue de 100 000 opérations pour le livre (107) ; tours simulés aux PT et PM pleins (105) ; invocation plafonnée par les PV ennemis (108) ; boost d'allié valorisé sur les dégâts prévus du bénéficiaire (109) ; suite d'une mise à mort avec les items non épuisés (110) ; boosts examinés sous 50 % de PV, le score juge (111) ; bonus de force d'une arme sur son lanceur lu dans ses effets, mon bouclier n'est plus consommé (112) ; PV regagnés par le soin ennemi sans crédit (113) ; victoire quand le dernier poireau ennemi meurt avec ses bulbes (122) ; économies d'opérations exactes (104, 202). Ennemi : PT, PM et force du prochain tour au lieu du maximum vu, Kassbi moins prudent (203) ; vulnérabilité, poison des armes mixtes, puissance, poison compté à son tick (204) ; laser ennemi en ligne, case du tireur (205) ; ennemis vivants, 613 cases, filtre de dominance retiré (206). Équipe : plus de plan du chef pour un poireau allié, réserve, plans et élection limités à notre éleveur (301) ; soutien d'allié non imposé à un bulbe (302) ; observation du bulbe à la demande, plafond de sa carte relatif à son compteur (303). Banc de rejeu : tour 1 changé dans 131 des 346 états de J1 (17 sur 109 à mémoire fidèle).
Combats : 27 — 16 victoires, 9 défaites, 2 nuls (59 % de victoires), 0 sans logs.
Par poireau :
- Kassbi : 22 combats — 12 victoires, 8 défaites, 2 nuls (55 % de victoires).
- Kassbi + Poireautecteur : 3 combats — 2 victoires, 1 défaites, 0 nuls (67 % de victoires).
- Poireautecteur : 2 combats — 2 victoires, 0 défaites, 0 nuls (100 % de victoires).
Ops : pic maximal 97 % (combat 55109805), médiane des pics 70 %.
Ressources : 1657 tours joués, 834 sans aucune action payante (50 %), 39 % des PM inutilisés, 2 tours interrompus ou en erreur.
PT (ligne [History]) : 49 % inutilisés sur 4692 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55109779 (37/52, défaite), 55111564 (17/24, défaite), 55109781 (15/24, défaite), 55109805 (263/437, nul), 55109804 (125/219, nul).

Défaites :
- 55109779 : 17 tours · vs Emotet · pic ops 95 %
- 55109781 : 10 tours · vs Klod · pic ops 70 %
- 55109793 : 43 tours · vs HellScream · pic ops 88 %
- 55109794 : 10 tours · vs ILOVEYOU · pic ops 61 %
- 55109796 : 6 tours · vs RipInPeace · pic ops 66 %
- 55109800 : 27 tours · vs PAX53 · pic ops 78 %
- 55109802 : 10 tours · vs RestInPieces · pic ops 79 %
- 55109807 : 49 tours · vs GudrunePrurt, HuguesBertrand · pic ops 91 %
- 55111564 : 11 tours · vs d2d25 · pic ops 95 %

## f0b5f68 — docs(tour): commentaire de la salutation, version J1 à déployer
Compte Kassbi, publié le 2026-11-30T09:26:35Z.
Stratégie : livre : une étape qui gagne le combat passe devant toute autre (soin, invocation, attente), entre étapes gagnantes le jet minimal qui tue départage (fiches 102, 103) ; un plan fait du seul soutien d'allié n'est plus jeté, la coupure du tour 1 ne lève plus avec un bulbe, la pénalité de fuite juge l'action (101) ; carte de danger : puce ennemie prête si sa recharge lue vaut 1 ou moins, Venin compris (201) ; tour : salutation dite après le plan avec les PT restants (10 PT au tour 1, avant 9), fuite du coffre retirée, passivité et duel comptés sur les cibles seules (306) ; repli gelé : plan B en dégâts nets du bouclier de la cible, parcours de progression arrêté plus tôt (401) ; journal : lignes [Observe] ops et [Bulb] ops, champ rest de [Book] ops (02). Banc de rejeu : tour 1 changé dans 167 des 899 états validés de 7ed890c (sans dire s'il est meilleur).
Combats : 21 — 11 victoires, 8 défaites, 2 nuls (52 % de victoires), 0 sans logs.
Par poireau :
- Kassbi : 21 combats — 11 victoires, 8 défaites, 2 nuls (52 % de victoires).
Ops : pic maximal 96 % (combat 55102856), médiane des pics 87 %.
Ressources : 1318 tours joués, 589 sans aucune action payante (45 %), 51 % des PM inutilisés, 3 tours interrompus ou en erreur.
PT (ligne [History]) : 39 % inutilisés sur 3890 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55102648 (82/114, victoire), 55102860 (231/334, victoire), 55102636 (23/40, victoire), 55102854 (58/122, victoire), 55102869 (75/162, nul).

Défaites :
- 55102641 : 11 tours · vs BernardLeSuperPoireau · pic ops 84 %
- 55102654 : 4 tours · vs Whistleblower · pic ops 74 %
- 55102847 : 4 tours · vs KillViper · pic ops 79 %
- 55102850 : 17 tours · vs Mandarinne2 · pic ops 87 %
- 55102852 : 10 tours · vs HellScream · pic ops 96 %
- 55102856 : 11 tours · vs Lamesort · pic ops 96 %
- 55102865 : 32 tours · vs Bien · pic ops 96 %
- 55102867 : 6 tours · vs Legum · pic ops 78 %

## 7ed890c — feat(bulbes): profil de soutien qui frappe quand il peut
Compte Kassbi, publié le 2026-11-29T17:46:00Z.
Stratégie : poids des bulbes attack 1→0,4, kill 0,5→0,2, allyHeal 1→2, allyBoost 1→1,5 ; profil unique BULB_WEIGHTS.
Combats : 74 — 61 victoires, 12 défaites, 1 nuls (82 % de victoires), 0 sans logs.
Par poireau :
- Kassbi : 20 combats — 14 victoires, 6 défaites, 0 nuls (70 % de victoires).
- Kassbi + Poireautecteur : 21 combats — 15 victoires, 5 défaites, 1 nuls (71 % de victoires).
- Poireautecteur : 33 combats — 32 victoires, 1 défaites, 0 nuls (97 % de victoires).
Ops : pic maximal 99 % (combat 55095575), médiane des pics 68 %.
Ressources : 1905 tours joués, 837 sans aucune action payante (44 %), 31 % des PM inutilisés, 2 tours interrompus ou en erreur.
PT (ligne [History]) : 50 % inutilisés sur 10659 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55095576 (54/80, victoire), 55095579 (38/58, victoire), 55098053 (35/54, défaite), 55098048 (172/266, victoire), 55095572 (20/32, victoire).

Défaites :
- 55094982 : 25 tours · vs EnSahWolf · pic ops 63 %
- 55095561 : 13 tours · vs BernardLeSuperPoireau, PoireauP4 · pic ops 99 %
- 55095575 : 16 tours · vs BernardLeSuperPoireau, PoireauP4 · pic ops 99 %
- 55095586 : 10 tours · vs ZDFNOIEZFV, IFuckedUpTheNameOfMyFirstLeek · pic ops 93 %
- 55095590 : 11 tours · vs Lamesort, TastyWeapon · pic ops 95 %
- 55095591 : 19 tours · vs BernardLeSuperPoireau, PoireauP4 · pic ops 98 %
- 55098042 : 3 tours · vs PelouseMoka · pic ops 62 %
- 55098049 : 14 tours · vs Lamesort · pic ops 95 %
- 55098050 : 26 tours · vs PAX52 · pic ops 93 %
- 55098051 : 11 tours · vs Bien · pic ops 81 %
- 55098052 : 34 tours · vs BabyTangLad · pic ops 96 %
- 55098053 : 18 tours · vs Guirum · pic ops 84 %

## b0d7f62 — fix(livre): la cible désignée ne réduit plus l'état simulé à elle seule
Compte Kassbi, publié le 2026-11-29T16:48:36Z.
Stratégie : l'état simulé contient tous les ennemis éligibles (victoire, danger, déplacement et soin simulés) ; tirs principaux, candidat sans tir et progrès ne visent que la cible désignée tant qu'elle vit dans l'état (BeamEnv.focus), puis ciblage libre (suite « achever puis entamer » comprise) ; borne enemies bound sur les ennemis visés (1 avec cible désignée). Monde de régression (A désignée 81 PV, B 400 PV, mes 300 PV, 1 PM) : avant, A tuée sur X (B y fait 320) comptée victoire, 121,5, pas de tour 2 ; après, X létale (-1058,5), retenu Y sans danger : flame+spark sur A puis magnum sur B, 196,5, tour 2 sur B (profondeur 2 : 286,5). Sans cible désignée : inchangé. Coût (unités) inchangé tant que la cible survit sur l'horizon ; plus de tours et de suites quand elle meurt (109 -> 685, 571 -> 3036) ; déplacements simulés +41 à +72 % ; ops réelles non mesurées. Le plan du chef pour un allié est rejeté (« enemies moved ») dès qu'un ennemi éligible a bougé, comme sans cible désignée.
Combats : 3 — 3 victoires, 0 défaites, 0 nuls (100 % de victoires), 0 sans logs.
Par poireau :
- Kassbi : 1 combats — 1 victoires, 0 défaites, 0 nuls (100 % de victoires).
- Poireautecteur : 2 combats — 2 victoires, 0 défaites, 0 nuls (100 % de victoires).
Ops : pic maximal 97 % (combat 55087642), médiane des pics 61 %.
Ressources : 22 tours joués, 6 sans aucune action payante (27 %), 26 % des PM inutilisés, 0 tours interrompus ou en erreur.
PT (ligne [History]) : 43 % inutilisés sur 221 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55087091 (4/9, victoire), 55087055 (2/7, victoire), 55087642 (0/6, victoire).

## 2f97ffa — Merge origin/Master into claude/kind-bell-vpdmed
Compte Kassbi, publié le 2026-11-29T15:15:39Z.
Stratégie : profil de Poireautecteur selfHeal et allyHeal 0.5 -> 2, autres poids inchangés (sans puce de soin, jeu inchangé) ; chaque poireau envoie ses 9 poids à chaque tour (Network.sendAll, étiquette kassbi-profile-1, 40 ops) et garde le dernier profil reçu par allié (Team/TeamProfiles.ts) ; planForAllies utilise le profil annoncé par un poireau allié (avant : celui du chef), bulbProfile pour un bulbe ; sans annonce reçue (tour 1 si le chef joue avant l'allié) : aucun plan, l'allié cherche avec ses poids ; Kassbi seul : jeu inchangé. Résume 490be4e et 308461f.
Combats : 1 — 0 victoires, 1 défaites, 0 nuls (0 % de victoires), 0 sans logs.
Par poireau :
- Poireautecteur : 1 combats — 0 victoires, 1 défaites, 0 nuls (0 % de victoires).
Ops : pic maximal 62 % (combat 55085902), médiane des pics 62 %.
Ressources : 21 tours joués, 11 sans aucune action payante (52 %), 15 % des PM inutilisés, 0 tours interrompus ou en erreur.
PT (ligne [History]) : 81 % inutilisés sur 209 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55085902 (11/21, défaite).

Défaites :
- 55085902 : 22 tours · vs Paradous · pic ops 62 %

## c7da0ca — chore(merge): fusionne Master (limite Fight.SUMMON_LIMIT, 3e poireau)
Compte Kassbi, publié le 2026-11-29T14:45:20Z.
Combats : 21 — 20 victoires, 1 défaites, 0 nuls (95 % de victoires), 0 sans logs.
Par poireau :
- Kassbi : 1 combats — 0 victoires, 1 défaites, 0 nuls (0 % de victoires).
- Poireautecteur : 20 combats — 20 victoires, 0 défaites, 0 nuls (100 % de victoires).
Ops : pic maximal 97 % (combat 55085491), médiane des pics 35 %.
Ressources : 149 tours joués, 65 sans aucune action payante (44 %), 20 % des PM inutilisés, 0 tours interrompus ou en erreur.
PT (ligne [History]) : 62 % inutilisés sur 1473 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55085315 (6/9, victoire), 55085306 (7/11, victoire), 55085309 (6/10, victoire), 55085303 (5/9, victoire), 55085295 (5/10, victoire).

Défaites :
- 55085491 : 4 tours · vs PelouseMoka · pic ops 97 %

## 361a352 — Merge origin/Master into claude/relaxed-pascal-5y9fpz
Compte Kassbi, publié le 2026-11-29T14:17:22Z.
Stratégie : bulbes invoqués jusqu'à Fight.SUMMON_LIMIT invocations vivantes par équipe (8 selon la doc, repli 8 ; avant : 3) ; ordres et plans du chef envoyés au subalterne par Network.sendAll avec Message.Type.CUSTOM seul (avant : Message.CUSTOM deviné, recherche par nom en repli) ; journal vert foncé des messages reçus, sans effet sur le jeu.
Combats : 16 — 16 victoires, 0 défaites, 0 nuls (100 % de victoires), 0 sans logs.
Par poireau :
- Poireautecteur : 16 combats — 16 victoires, 0 défaites, 0 nuls (100 % de victoires).
Ops : pic maximal 48 % (combat 55085117), médiane des pics 34 %.
Ressources : 120 tours joués, 66 sans aucune action payante (55 %), 24 % des PM inutilisés, 0 tours interrompus ou en erreur.
PT (ligne [History]) : 71 % inutilisés sur 1184 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55085109 (10/13, victoire), 55085101 (9/12, victoire), 55085062 (11/16, victoire), 55085105 (6/9, victoire), 55085064 (3/6, victoire).

## eb34554 — perf(budget): recherche jusqu'à 95 % des opérations du tour
Compte Kassbi, publié le 2026-11-29T14:06:38Z.
Stratégie : OPS_BUDGET.SEARCH_GLOBAL 0,80 -> 0,95 (livre, plan conjoint, plan B, boost de PM, route de stagnation), BOOK_SEARCH_FRACTION 0,75 -> 0,95, BOOK_DUEL_SEARCH_FRACTION 0,70 -> 0,95 ; réserve fixe du garde d'exécution EXECUTION_TAIL 0,03 -> 0,01, la règle « 2 x le plus gros segment observé » reste la protection mesurée. Inchangés : carte de danger du tour (60 %), parts relatives du plan conjoint (60 %) et du plan B (30 %), plans d'alliés (95 %). Risque : un dépassement des 100 % arrête l'IA ; un tour qui pousse la recherche à 95 % joue son plan avec ~4 % moins deux segments.
Combats : 1 — 1 victoires, 0 défaites, 0 nuls (100 % de victoires), 0 sans logs.
Par poireau :
- Kassbi : 1 combats — 1 victoires, 0 défaites, 0 nuls (100 % de victoires).
Ops : pic maximal 63 % (combat 55084979), médiane des pics 63 %.
Ressources : 25 tours joués, 5 sans aucune action payante (20 %), 33 % des PM inutilisés, 0 tours interrompus ou en erreur.
PT (ligne [History]) : 27 % inutilisés sur 123 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55084979 (5/25, victoire).

## bfae93f — Merge origin/Master into claude/bold-euler-7sd3cm
Compte Kassbi, publié le 2026-11-29T13:22:50Z.
Stratégie : résolution des conflits sans changement de comportement de part et d'autre : invocation alliée = Entity.summoned ou instanceof Bulb (isAllySummon) ; summon reçoit l'IA du bulbe avec son profil, échec journalisé avec son code ; hitMe passe par le contexte (livingTargets) pour le livre, les plans du chef et les bulbes, qui reçoivent le même modèle d'ennemis que Kassbi (posture, approche, fuite, soin attendu) ; la relecture du combo du soutien d'allié reprend le masque d'éclaboussure de la case ; les plans envoyés transportent chipAims.
Combats : 1 — 0 victoires, 1 défaites, 0 nuls (0 % de victoires), 0 sans logs.
Par poireau :
- Kassbi : 1 combats — 0 victoires, 1 défaites, 0 nuls (0 % de victoires).
Ops : pic maximal 73 % (combat 55084891), médiane des pics 73 %.
Ressources : 66 tours joués, 28 sans aucune action payante (42 %), 40 % des PM inutilisés, 0 tours interrompus ou en erreur.
PT (ligne [History]) : 68 % inutilisés sur 311 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55084891 (28/66, défaite).

Défaites :
- 55084891 : 30 tours · vs HellScream · pic ops 73 %

## 5b54a62 — fix(equipe): l'invocation passe l'IA du bulbe à summon
Compte Kassbi, publié le 2026-11-29T12:57:14Z.
Stratégie : me.summon(chip, cell, playBulbTurn) : le bulbe joue playBulbTurn à chacun de ses tours (Fight.me = le bulbe) ; un retour <= 0 donne [Team] summon failed avec le nom du code (FightConstants du moteur : -1 INVALID_TARGET, -2 PT, -3 recharge, -4 position, -5 TOO_MANY_SUMMONS) et summonBulbIfSpare rend faux. Bulbes reconnus par Entity.summoned (doc officielle ; avant entity.summon, absent du moteur) : la limite de 3 bulbes vivants et le rôle bulbe (TeamRoles) s'appliquent enfin. Main/Kassbi_Bulb.ts supprimé (le jeu n'associe pas un fichier d'IA à un bulbe) ; la copie sur le site reste sans effet. Effet en combat attendu : jusqu'à 3 bulbes en fin de tour avec les PT restants ; non mesuré.
Combats : 5 — 3 victoires, 2 défaites, 0 nuls (60 % de victoires), 0 sans logs.
Par poireau :
- Kassbi : 5 combats — 3 victoires, 2 défaites, 0 nuls (60 % de victoires).
Ops : pic maximal 42 % (combat 55084855), médiane des pics 36 %.
Ressources : 137 tours joués, 34 sans aucune action payante (25 %), 57 % des PM inutilisés, 0 tours interrompus ou en erreur.
PT (ligne [History]) : 49 % inutilisés sur 563 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55084838 (2/7, victoire), 55084846 (2/7, défaite), 55084887 (26/96, victoire), 55084855 (4/20, victoire), 55084738 (0/7, défaite).

Défaites :
- 55084738 : 8 tours · vs Poireaufesseur · pic ops 31 %
- 55084846 : 5 tours · vs Legum · pic ops 40 %

## 1290bf4 — fix(livre): puce de zone jamais lancée depuis sa propre zone
Compte Kassbi, publié le 2026-11-29T11:18:56Z.
Stratégie : une puce de zone n'est plus lancée d'une case à distance <= son rayon d'auto-touche de la cible (selfHitRadius, déplacé dans ShotPlan.ts, règle unique) : livre (BookItem.selfRadius, la table ne la propose plus à ces distances ; avant : aucune garde), plan B (avant : aucune garde), plan conjoint inchangé (garde déjà là). Exception targets sans bit 4 conservée (confirmée par le moteur). Éclair : refusé à 1 case, permis dès 2. Risque : plus d'éclair au contact (50 à 93 dégâts par lancer).
Combats : 7 — 2 victoires, 4 défaites, 1 nuls (29 % de victoires), 0 sans logs.
Par poireau :
- Kassbi : 7 combats — 2 victoires, 4 défaites, 1 nuls (29 % de victoires).
Ops : pic maximal 44 % (combat 55082497), médiane des pics 39 %.
Ressources : 192 tours joués, 36 sans aucune action payante (19 %), 36 % des PM inutilisés, 0 tours interrompus ou en erreur.
PT (ligne [History]) : 36 % inutilisés sur 1953 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55082499 (9/19, défaite), 55082497 (13/28, défaite), 55082494 (8/24, défaite), 55082722 (1/7, victoire), 55082504 (5/37, défaite).

Défaites :
- 55082494 : 25 tours · vs LeekayHampaslupa · pic ops 43 %
- 55082497 : 29 tours · vs PAX52 · pic ops 44 %
- 55082499 : 20 tours · vs JeSuisUneBonnePoire · pic ops 39 %
- 55082504 : 38 tours · vs Guirum · pic ops 39 %

## 51a215f — perf(book): candidats des tours simulés regroupés par classe
Compte Kassbi, publié le 2026-11-29T10:14:05Z.
Stratégie : aucun changement de comportement. Table lue par (variante, cible, classe de case) au premier besoin, à tous les tours. Tours simulés (k >= 1) : candidats notés en scalaires (même calcul que stepOf sans soin ; sans tir, une note par case, l'objectif ne lisant ni tpSpent ni boostsCast) ; seuls sont construits les 5 meilleurs, le meilleur des 5 meilleurs groupes et celui des 12 groupes raffinés, à leur rang d'arrivée ; le repli part de toutes les cases de tir du groupe. Tour 1 construit en entier. Caches de ligne de vue et de zones à clé numérique. Comptage sous Node (2 ennemis, 7 PM, 10 puces, profondeur 3) : étapes construites 9 405 -> 2 076, lectures de table 8 801 -> 3 102, appels à objective.score 11 787 -> 10 121, lignes de vue 527 -> 527, unités de travail 64 686 inchangées ; gain en ops du jeu pas encore mesuré en combat.
Combats : 19 — 9 victoires, 10 défaites, 0 nuls (47 % de victoires), 0 sans logs.
Par poireau :
- Kassbi : 19 combats — 9 victoires, 10 défaites, 0 nuls (47 % de victoires).
Ops : pic maximal 77 % (combat 55080670), médiane des pics 52 %.
Ressources : 168 tours joués, 25 sans aucune action payante (15 %), 21 % des PM inutilisés, 0 tours interrompus ou en erreur.
PT (ligne [History]) : 27 % inutilisés sur 1735 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55080657 (2/5, défaite), 55080661 (12/31, défaite), 55080653 (3/9, défaite), 55080670 (2/10, victoire), 55080666 (1/6, défaite).

Défaites :
- 55080653 : 9 tours · vs Ballotine · pic ops 54 %
- 55080655 : 17 tours · vs Bien · pic ops 43 %
- 55080657 : 6 tours · vs BigLittlePhi · pic ops 32 %
- 55080658 : 6 tours · vs PelouseMoka · pic ops 30 %
- 55080661 : 31 tours · vs Neuraleek · pic ops 68 %
- 55080663 : 10 tours · vs Kava1 · pic ops 31 %
- 55080666 : 7 tours · vs NainDispensable · pic ops 62 %
- 55080671 : 8 tours · vs LittleBug38 · pic ops 47 %
- 55080673 : 9 tours · vs BabyTangLad · pic ops 58 %
- 55080992 : 7 tours · vs Albertus · pic ops 53 %

## 91a3a43 — feat(book): jouer les puces de poison pur (CHIP_VENOM)
Compte Kassbi, publié le 2026-11-28T21:25:41Z.
Stratégie : une puce sans effet DAMAGE mais avec POISON entre dans le livre, valeur = moyenne × tours × (1 + magie/100), boucliers ignorés ; avant : puce ignorée.
Combats : 4 — 2 victoires, 1 défaites, 1 nuls (50 % de victoires), 0 sans logs.
Par poireau :
- Kassbi : 4 combats — 2 victoires, 1 défaites, 1 nuls (50 % de victoires).
Ops : pic maximal 78 % (combat 55060937), médiane des pics 58 %.
Ressources : 92 tours joués, 23 sans aucune action payante (25 %), 60 % des PM inutilisés, 0 tours interrompus ou en erreur.
PT (ligne [History]) : 41 % inutilisés sur 968 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55060929 (22/64, nul), 55060935 (1/10, défaite), 55060937 (0/5, victoire), 55060939 (0/13, victoire).

Défaites :
- 55060935 : 10 tours · vs Albertus · pic ops 56 %

## a627a9e — perf(budget): relever les plafonds du plan B et de la route de blocage
Compte Kassbi, publié le 2026-11-28T20:53:42Z.
Stratégie : RESERVE_SEARCH 0,03 -> 0,30, STAGNATION_ROUTE 0,04 -> 0,10, STAGNATION_ROUTE_MAX 0,30 -> 0,45 (plafond global 0,80 inchangé). Combat 55051455 : plan B coupé à 447 k ops sur 2 M, PM 0/5 pendant 3 tours.
Combats : 50 — 33 victoires, 17 défaites, 0 nuls (66 % de victoires), 0 sans logs.
Par poireau :
- Kassbi : 50 combats — 33 victoires, 17 défaites, 0 nuls (66 % de victoires).
Ops : pic maximal 82 % (combat 55054690), médiane des pics 67 %.
Ressources : 435 tours joués, 78 sans aucune action payante (18 %), 29 % des PM inutilisés, 0 tours interrompus ou en erreur.
PT (ligne [History]) : 30 % inutilisés sur 4493 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55054680 (7/9, défaite), 55055112 (1/2, victoire), 55055291 (16/34, défaite), 55054690 (6/13, victoire), 55055295 (11/27, défaite).

Défaites :
- 55054711 : 6 tours · vs BigLittlePhi · pic ops 81 %
- 55055180 : 9 tours · vs Emotet · pic ops 68 %
- 55055181 : 5 tours · vs ILOVEYOU · pic ops 81 %
- 55055182 : 10 tours · vs Guirum · pic ops 66 %
- 55055183 : 20 tours · vs JeSuisUneBonnePoire · pic ops 55 %
- 55055184 : 28 tours · vs FLeekEnHerbe · pic ops 63 %
- 55055186 : 8 tours · vs Ryüku · pic ops 52 %
- 55055291 : 35 tours · vs Neuraleek · pic ops 82 %
- 55055292 : 5 tours · vs Kava1 · pic ops 67 %
- 55055293 : 8 tours · vs NainDispensable · pic ops 56 %
- 55055294 : 17 tours · vs LeekayHampaslupa · pic ops 81 %
- 55055295 : 27 tours · vs RE9HqPDdFnP8ZmiFBkrMjA3gFSZj3k · pic ops 56 %
- 55055296 : 7 tours · vs YouAndMe · pic ops 40 %
- 55055298 : 7 tours · vs ZDFNOIEZFV · pic ops 47 %
- 55055301 : 25 tours · vs BabyTangLad · pic ops 72 %
- … et 2 plus anciennes.

## 201cbee — perf(menace): carte de danger plafonnée à 60 % des ops au lieu de 40 %
Compte Kassbi, publié le 2026-11-28T19:16:27Z.
Stratégie : plafond THREAT_MAP 0,40 -> 0,60 des ops (global inchangé à 0,80) ; la carte est moins souvent tronquée.
Combats : 11 — 11 victoires, 0 défaites, 0 nuls (100 % de victoires), 0 sans logs.
Par poireau :
- Kassbi : 11 combats — 11 victoires, 0 défaites, 0 nuls (100 % de victoires).
Ops : pic maximal 82 % (combat 55051393), médiane des pics 71 %.
Ressources : 65 tours joués, 13 sans aucune action payante (20 %), 30 % des PM inutilisés, 0 tours interrompus ou en erreur.
PT (ligne [History]) : 33 % inutilisés sur 669 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55051455 (7/12, victoire), 55051386 (2/6, victoire), 55051436 (2/7, victoire), 55051421 (1/5, victoire), 55051393 (1/7, victoire).

## f0955fd — feat(equipe): entrée du poireau subalterne et sonde de messages
Compte Kassbi, publié le 2026-11-28T18:59:46Z.
Stratégie : aucun changement de comportement pour Kassbi (Kassbi_Book.ts inchangé) ; le subalterne joue playBookTurn au profil 50, sans ordre du chef.
Combats : 1 — 0 victoires, 1 défaites, 0 nuls (0 % de victoires), 0 sans logs.
Par poireau :
- Kassbi : 1 combats — 0 victoires, 1 défaites, 0 nuls (0 % de victoires).
Ops : pic maximal 83 % (combat 55050289), médiane des pics 83 %.
Ressources : 11 tours joués, 2 sans aucune action payante (18 %), 40 % des PM inutilisés, 0 tours interrompus ou en erreur.
PT (ligne [History]) : 29 % inutilisés sur 117 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55050289 (2/11, défaite).

Défaites :
- 55050289 : 12 tours · vs Daymrialll · pic ops 83 %

## 252c0e3 — feat(coffre): s'éloigner d'un coffre que l'ennemi peut réveiller
Compte Kassbi, publié le 2026-11-28T17:28:44Z.
Stratégie : si un coffre intact est à 7 cases au plus de moi, pas plus loin de moi que d'un ennemi, et que cet ennemi peut le frapper ce tour (PM + portée), je m'en éloigne avant le plan au lieu d'être pris pour cible ; avant : aucune réaction.
Combats : 6 — 6 victoires, 0 défaites, 0 nuls (100 % de victoires), 0 sans logs.
Par poireau :
- Kassbi : 6 combats — 6 victoires, 0 défaites, 0 nuls (100 % de victoires).
Ops : pic maximal 81 % (combat 55044567), médiane des pics 66 %.
Ressources : 32 tours joués, 2 sans aucune action payante (6 %), 19 % des PM inutilisés, 0 tours interrompus ou en erreur.
PT (ligne [History]) : 19 % inutilisés sur 338 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55044610 (1/6, victoire), 55044630 (1/12, victoire), 55044567 (0/5, victoire), 55044598 (0/2, victoire), 55044611 (0/4, victoire).

## a9b0178 — fix(budget): plafonner la carte de danger à 40 % des opérations
Compte Kassbi, publié le 2026-11-28T17:12:17Z.
Stratégie : la carte de danger s'arrête à 40 % des ops du tour (avant 80 %, le plafond global). Combat 55041971 tour 6 : 886 lignes de vue sur 1 830 paires ont consommé 1,6 M ops, plus aucune recherche ne pouvait démarrer, l'IA est restée sur place (protein seul) et est morte. Une carte tronquée laisse désormais ~40 % des ops à la recherche tactique et au plan B.
Combats : 3 — 3 victoires, 0 défaites, 0 nuls (100 % de victoires), 0 sans logs.
Par poireau :
- Kassbi : 3 combats — 3 victoires, 0 défaites, 0 nuls (100 % de victoires).
Ops : pic maximal 76 % (combat 55043241), médiane des pics 65 %.
Ressources : 10 tours joués, 0 sans aucune action payante (0 %), 13 % des PM inutilisés, 0 tours interrompus ou en erreur.
PT (ligne [History]) : 13 % inutilisés sur 107 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55043241 (0/3, victoire), 55043280 (0/4, victoire), 55043767 (0/3, victoire).

## 0ca07fe — refactor(main): déplacer le tour dans Brain/BookTurn.ts
Compte Kassbi, publié le 2026-11-28T15:36:08Z.
Stratégie : aucun changement de comportement
Combats : 1 — 0 victoires, 1 défaites, 0 nuls (0 % de victoires), 0 sans logs.
Par poireau :
- Kassbi : 1 combats — 0 victoires, 1 défaites, 0 nuls (0 % de victoires).
Ops : pic maximal 82 % (combat 55041992), médiane des pics 82 %.
Ressources : 3 tours joués, 1 sans aucune action payante (33 %), 32 % des PM inutilisés, 0 tours interrompus ou en erreur.
PT (ligne [History]) : 45 % inutilisés sur 31 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55041992 (1/3, défaite).

Défaites :
- 55041992 : 4 tours · vs TheCésar · pic ops 82 %

## 6b6ad39 — Merge origin/Master into claude/intelligent-turing-dta4h7
Compte Kassbi, publié le 2026-11-28T15:30:17Z.
Combats : 3 — 0 victoires, 3 défaites, 0 nuls (0 % de victoires), 0 sans logs.
Par poireau :
- Kassbi : 3 combats — 0 victoires, 3 défaites, 0 nuls (0 % de victoires).
Ops : pic maximal 82 % (combat 55041971), médiane des pics 80 %.
Ressources : 21 tours joués, 6 sans aucune action payante (29 %), 25 % des PM inutilisés, 0 tours interrompus ou en erreur.
PT (ligne [History]) : 44 % inutilisés sur 217 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55041949 (4/12, défaite), 55041971 (2/6, défaite), 55041950 (0/3, défaite).

Défaites :
- 55041949 : 13 tours · vs TheCésar · pic ops 79 %
- 55041950 : 4 tours · vs TheCésar · pic ops 80 %
- 55041971 : 6 tours · vs TheCésar · pic ops 82 %

## b53e04e — Merge remote-tracking branch 'origin/Master' into claude/tender-newton-wn9w5p
Compte Kassbi, publié le 2026-11-28T15:04:15Z.
Combats : 2 — 2 victoires, 0 défaites, 0 nuls (100 % de victoires), 0 sans logs.
Par poireau :
- Kassbi : 2 combats — 2 victoires, 0 défaites, 0 nuls (100 % de victoires).
Ops : pic maximal 76 % (combat 55041768), médiane des pics 65 %.
Ressources : 12 tours joués, 1 sans aucune action payante (8 %), 32 % des PM inutilisés, 0 tours interrompus ou en erreur.
PT (ligne [History]) : 34 % inutilisés sur 126 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55041768 (1/5, victoire), 55041438 (0/7, victoire).

## 7c8f04b — feat(livre): durée du bouclier, résistance et sagesse des puces
Compte Kassbi, publié le 2026-11-28T14:42:06Z.
Stratégie : le bouclier lancé protège aussi les tours simulés suivants (restes consommés par les coups, Shield 3 tours) ; bouclier x (1 + résistance/100), soin x (1 + sagesse/100) ; Solidification (effet 42) et Connaissance (effet 44) lancées avant bouclier / soin quand une puce amplifiable est prête. Avant : crédit d'un seul tour, valeur de base.
Combats : 2 — 2 victoires, 0 défaites, 0 nuls (100 % de victoires), 0 sans logs.
Par poireau :
- Kassbi : 2 combats — 2 victoires, 0 défaites, 0 nuls (100 % de victoires).
Ops : pic maximal 74 % (combat 55041200), médiane des pics 74 %.
Ressources : 8 tours joués, 0 sans aucune action payante (0 %), 12 % des PM inutilisés, 0 tours interrompus ou en erreur.
PT (ligne [History]) : 26 % inutilisés sur 82 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55041126 (0/4, victoire), 55041200 (0/4, victoire).

## 6a7166a — Merge remote-tracking branch 'origin/Master' into claude/loving-edison-5wek6r
Compte Kassbi, publié le 2026-11-28T14:07:24Z.
Combats : 3 — 2 victoires, 0 défaites, 1 nuls (67 % de victoires), 0 sans logs.
Par poireau :
- Kassbi : 3 combats — 2 victoires, 0 défaites, 1 nuls (67 % de victoires).
Ops : pic maximal 82 % (combat 55039476), médiane des pics 72 %.
Ressources : 73 tours joués, 29 sans aucune action payante (40 %), 67 % des PM inutilisés, 0 tours interrompus ou en erreur.
PT (ligne [History]) : 74 % inutilisés sur 779 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55039476 (29/64, nul), 55040726 (0/5, victoire), 55040746 (0/4, victoire).

## 1e4cfd8 — feat(main): journaliser la version déployée au début du tour
Compte Kassbi, publié le 2026-11-28T13:56:57Z.
Stratégie : aucun changement de comportement ; une ligne `Version : <commit> — <sujet>` est journalisée (contexte system) après le début du tour, lue dans DEPLOYED_VERSION.
Combats : 2 — 2 victoires, 0 défaites, 0 nuls (100 % de victoires), 0 sans logs.
Par poireau :
- Kassbi : 2 combats — 2 victoires, 0 défaites, 0 nuls (100 % de victoires).
Ops : pic maximal 65 % (combat 55033471), médiane des pics 64 %.
Ressources : 12 tours joués, 1 sans aucune action payante (8 %), 34 % des PM inutilisés, 0 tours interrompus ou en erreur.
PT (ligne [History]) : 17 % inutilisés sur 126 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55033471 (1/7, victoire), 55034025 (0/5, victoire).

## 5d07584 — feat(livre): niveau 2 toujours ouvert
Compte Kassbi, publié le 2026-11-28T12:31:36Z.
Stratégie : le livre simule toujours le tour suivant (avant : duel, boost sans tir ou plan non létal infligeant plus). Combat 55029810 tour 2 : danger 249 sur 450 PV accepté à profondeur 1, tour 3 létal partout. Coût en ops du niveau 2 non mesuré, plafonds de budget inchangés.
Combats : 2 — 1 victoires, 1 défaites, 0 nuls (50 % de victoires), 0 sans logs.
Par poireau :
- Kassbi : 2 combats — 1 victoires, 1 défaites, 0 nuls (50 % de victoires).
Ops : pic maximal 83 % (combat 55031486), médiane des pics 82 %.
Ressources : 22 tours joués, 7 sans aucune action payante (32 %), 36 % des PM inutilisés, 0 tours interrompus ou en erreur.
PT (ligne [History]) : 41 % inutilisés sur 230 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55031426 (4/11, défaite), 55031486 (3/11, victoire).

Défaites :
- 55031426 : 11 tours · vs Albertus · pic ops 82 %

## db21aac — feat(book): arme du tour 1 choisie selon les tours 2-3 du meilleur plan
Compte Kassbi, publié le 2026-11-28T11:53:37Z.
Stratégie : l'arme équipée au tour 1 est celle que le meilleur enchaînement du livre utilise en premier aux tours simulés suivants (TacticalPlan.later). Sans arme prévue (pas de plan, profondeur 1, repli planAct) : dégâts moyens/PT × part des distances de tir plausibles du prochain contact, donc une arme à distance passe devant le corps à corps tant que le contact n'est pas plausible (Magnum au lieu de l'Épée large à 20-32 cases ; l'Épée large redevient éligible à 1-2 cases). Aucune constante nouvelle.
Combats : 5 — 3 victoires, 2 défaites, 0 nuls (60 % de victoires), 0 sans logs.
Par poireau :
- Kassbi : 5 combats — 3 victoires, 2 défaites, 0 nuls (60 % de victoires).
Ops : pic maximal 73 % (combat 55029329), médiane des pics 73 %.
Ressources : 26 tours joués, 3 sans aucune action payante (12 %), 26 % des PM inutilisés, 0 tours interrompus ou en erreur.
PT (ligne [History]) : 22 % inutilisés sur 263 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55029752 (2/9, défaite), 55029329 (1/6, victoire), 55029308 (0/5, victoire), 55029810 (0/3, défaite), 55030160 (0/3, victoire).

Défaites :
- 55029752 : 9 tours · vs leghapilu · pic ops 67 %
- 55029810 : 4 tours · vs Poireaufesseur · pic ops 73 %

## cb11183 — chore(merge): fusion de Master (ennemi défensif) dans la fuite sans tir
Compte Kassbi, publié le 2026-11-28T11:36:24Z.
Combats : 3 — 2 victoires, 1 défaites, 0 nuls (67 % de victoires), 0 sans logs.
Par poireau :
- Kassbi : 3 combats — 2 victoires, 1 défaites, 0 nuls (67 % de victoires).
Ops : pic maximal 69 % (combat 55029213), médiane des pics 30 %.
Ressources : 29 tours joués, 2 sans aucune action payante (7 %), 31 % des PM inutilisés, 0 tours interrompus ou en erreur.
PT (ligne [History]) : 34 % inutilisés sur 295 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55028853 (2/13, défaite), 55028837 (0/10, victoire), 55029213 (0/6, victoire).

Défaites :
- 55028853 : 13 tours · vs Albertus · pic ops 30 %

## 4665531 — perf(book): marge de coût des nœuds ramenée de 2 à 1,2
Compte Kassbi, publié le 2026-11-28T10:57:18Z.
Stratégie : au niveau 2 du faisceau, le livre ouvre plus de nœuds quand le budget le permet : 5 sur 5 au lieu de 3 sur 5 aux tours 5 et 6 du combat 55027536 (tours finis à 44 % et 41 % des ops) ; marge NODE_COST_MARGIN 2 → 1,2, plafonds globaux inchangés (0,80 et 0,70).
Combats : 6 — 4 victoires, 2 défaites, 0 nuls (67 % de victoires), 0 sans logs.
Par poireau :
- Kassbi : 6 combats — 4 victoires, 2 défaites, 0 nuls (67 % de victoires).
Ops : pic maximal 65 % (combat 55028293), médiane des pics 44 %.
Ressources : 50 tours joués, 5 sans aucune action payante (10 %), 40 % des PM inutilisés, 0 tours interrompus ou en erreur.
PT (ligne [History]) : 37 % inutilisés sur 506 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55028804 (3/8, défaite), 55028293 (2/8, victoire), 55028410 (0/9, victoire), 55028419 (0/11, victoire), 55028463 (0/9, défaite).

Défaites :
- 55028463 : 9 tours · vs Poireaufesseur · pic ops 30 %
- 55028804 : 9 tours · vs tungtung67 · pic ops 59 %

## e7ef19c — perf(ops): zones d'affichage coupées par défaut dans Kassbi_Book
Compte Kassbi, publié le 2026-11-28T10:37:22Z.
Stratégie : aucun changement de comportement du plan ; la zone visée (290k à 690k ops par tour, jamais transmise au planificateur) n'est plus calculée en combat, ce qui libère du budget pour la recherche du livre.
Combats : 1 — 0 victoires, 1 défaites, 0 nuls (0 % de victoires), 0 sans logs.
Par poireau :
- Kassbi : 1 combats — 0 victoires, 1 défaites, 0 nuls (0 % de victoires).
Ops : pic maximal 58 % (combat 55027536), médiane des pics 58 %.
Ressources : 9 tours joués, 1 sans aucune action payante (11 %), 29 % des PM inutilisés, 0 tours interrompus ou en erreur.
PT (ligne [History]) : 51 % inutilisés sur 93 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55027536 (1/9, défaite).

Défaites :
- 55027536 : 10 tours · vs Vanellope · pic ops 58 %

## 8a79845 — chore(merge): intègre Master dans la branche de l'agressivité
Compte Kassbi, publié le 2026-11-28T10:04:17Z.
Combats : 3 — 0 victoires, 3 défaites, 0 nuls (0 % de victoires), 0 sans logs.
Par poireau :
- Kassbi : 3 combats — 0 victoires, 3 défaites, 0 nuls (0 % de victoires).
Ops : pic maximal 82 % (combat 55025819), médiane des pics 73 %.
Ressources : 24 tours joués, 5 sans aucune action payante (21 %), 28 % des PM inutilisés, 0 tours interrompus ou en erreur.
PT (ligne [History]) : 47 % inutilisés sur 241 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55026416 (2/8, défaite), 55025819 (2/9, défaite), 55025104 (1/7, défaite).

Défaites :
- 55025104 : 7 tours · vs tungtung67 · pic ops 73 %
- 55025819 : 9 tours · vs leghapilu · pic ops 82 %
- 55026416 : 8 tours · vs Billloute · pic ops 54 %

## unknown-version — version inconnue
Combats : 419 — 349 victoires, 46 défaites, 24 nuls (83 % de victoires), 0 sans logs.
Par poireau :
- AIcoleek : 39 combats — 36 victoires, 3 défaites, 0 nuls (92 % de victoires).
- AIcoleek + GrosPoivreau + PsyKeDiLeek : 15 combats — 15 victoires, 0 défaites, 0 nuls (100 % de victoires).
- Altan + EmeraldLeek3 + Grub + Jeez + Kassbi + Mironor + RootOfUnity + Seigen + SweetDude + Zombizou : 1 combats — 1 victoires, 0 défaites, 0 nuls (100 % de victoires).
- GrosPoivreau : 68 combats — 60 victoires, 4 défaites, 4 nuls (88 % de victoires).
- Jeez + Kassbi + Matux + Peuwareau + PoirBio + RootOfUnity + SupDeSup + SweetDude + Zombizou : 1 combats — 0 victoires, 1 défaites, 0 nuls (0 % de victoires).
- Kassbi : 261 combats — 206 victoires, 35 défaites, 20 nuls (79 % de victoires).
- Kassbi + Katarn + Zombizou + hypernavette + thepouaro : 1 combats — 0 victoires, 1 défaites, 0 nuls (0 % de victoires).
- PsyKeDiLeek : 33 combats — 31 victoires, 2 défaites, 0 nuls (94 % de victoires).
Ops : pic maximal 98 % (combat 54942202), médiane des pics 32 %.
Ressources : 4798 tours joués, 1633 sans aucune action payante (34 %), 49 % des PM inutilisés, 43 tours interrompus ou en erreur.
PT (ligne [History]) : 46 % inutilisés sur 28696 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55127678 (24/24, victoire), 55166623 (64/64, nul), 55166630 (64/64, nul), 55166635 (8/8, défaite), 55166638 (12/12, défaite).

Défaites :
- 54981768 : 11 tours · vs Poireaufesseur · pic ops 13 %
- 54990964 : 12 tours · vs TheCésar · pic ops 62 %
- 54995102 : 4 tours · vs AntoineMouchamps · pic ops 77 %
- 55005849 : 7 tours · vs Gorglucks, Destan, Hakuko, dilph, DEVaporator · pic ops 53 %
- 55005881 : 5 tours · vs HatsuNekron · pic ops 48 %
- 55005891 : 2 tours · vs LaZeraclure · pic ops 25 %
- 55166635 : 9 tours · vs PoireauBelleHelene
- 55166638 : 13 tours · vs Geraldine
- 55166643 : 22 tours · vs unikorn
- 55167306 : 11 tours · vs user35k
- 55167309 : 16 tours · vs Petitpeni
- 55171913 : 5 tours · vs Bastou · pic ops 12 %
- 55171924 : 10 tours · vs IkariTelias · pic ops 27 %
- 55172734 : 6 tours · vs SpaceGame
- 55176815 : 5 tours · vs porjon · pic ops 29 %
- … et 31 plus anciennes.
