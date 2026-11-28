# Résumé des combats archivés

Généré par Garden (options 7 et 8) ou `python LWGarden/src/FightSummary.py` ; ne pas modifier à la main. Détail d'un combat : `--fight <id>`.

## 6a7166a — Merge remote-tracking branch 'origin/Master' into claude/loving-edison-5wek6r
Compte Kassbi, publié le 2026-11-28T14:07:24Z.
Combats : 2 — 1 victoires, 0 défaites, 1 nuls (50 % de victoires), 0 sans logs.
Ops : pic maximal 82 % (combat 55039476), médiane des pics 77 %.
Ressources : 69 tours joués, 29 sans aucune action payante (42 %), 71 % des PM inutilisés, 0 tours interrompus ou en erreur.
PT (ligne [History]) : 78 % inutilisés sur 736 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55039476 (29/64, nul), 55040726 (0/5, victoire).

## 1e4cfd8 — feat(main): journaliser la version déployée au début du tour
Compte Kassbi, publié le 2026-11-28T13:56:57Z.
Stratégie : aucun changement de comportement ; une ligne `Version : <commit> — <sujet>` est journalisée (contexte system) après le début du tour, lue dans DEPLOYED_VERSION.
Combats : 2 — 2 victoires, 0 défaites, 0 nuls (100 % de victoires), 0 sans logs.
Ops : pic maximal 65 % (combat 55033471), médiane des pics 64 %.
Ressources : 12 tours joués, 1 sans aucune action payante (8 %), 34 % des PM inutilisés, 0 tours interrompus ou en erreur.
PT (ligne [History]) : 17 % inutilisés sur 126 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55033471 (1/7, victoire), 55034025 (0/5, victoire).

## 5d07584 — feat(livre): niveau 2 toujours ouvert
Compte Kassbi, publié le 2026-11-28T12:31:36Z.
Stratégie : le livre simule toujours le tour suivant (avant : duel, boost sans tir ou plan non létal infligeant plus). Combat 55029810 tour 2 : danger 249 sur 450 PV accepté à profondeur 1, tour 3 létal partout. Coût en ops du niveau 2 non mesuré, plafonds de budget inchangés.
Combats : 2 — 1 victoires, 1 défaites, 0 nuls (50 % de victoires), 0 sans logs.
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
Ops : pic maximal 58 % (combat 55027536), médiane des pics 58 %.
Ressources : 9 tours joués, 1 sans aucune action payante (11 %), 29 % des PM inutilisés, 0 tours interrompus ou en erreur.
PT (ligne [History]) : 51 % inutilisés sur 93 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55027536 (1/9, défaite).

Défaites :
- 55027536 : 10 tours · vs Vanellope · pic ops 58 %

## 8a79845 — chore(merge): intègre Master dans la branche de l'agressivité
Compte Kassbi, publié le 2026-11-28T10:04:17Z.
Combats : 3 — 0 victoires, 3 défaites, 0 nuls (0 % de victoires), 0 sans logs.
Ops : pic maximal 82 % (combat 55025819), médiane des pics 73 %.
Ressources : 24 tours joués, 5 sans aucune action payante (21 %), 28 % des PM inutilisés, 0 tours interrompus ou en erreur.
PT (ligne [History]) : 47 % inutilisés sur 241 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 55026416 (2/8, défaite), 55025819 (2/9, défaite), 55025104 (1/7, défaite).

Défaites :
- 55025104 : 7 tours · vs tungtung67 · pic ops 73 %
- 55025819 : 9 tours · vs leghapilu · pic ops 82 %
- 55026416 : 8 tours · vs Billloute · pic ops 54 %

## unknown-version — version inconnue
Combats : 93 — 83 victoires, 5 défaites, 5 nuls (89 % de victoires), 0 sans logs.
Ops : pic maximal 82 % (combat 55005747), médiane des pics 48 %.
Ressources : 1042 tours joués, 259 sans aucune action payante (25 %), 51 % des PM inutilisés, 0 tours interrompus ou en erreur.
PT (ligne [History]) : 46 % inutilisés sur 10597 disponibles.
Combats les plus gaspilleurs (tours sans action payante) : 54994953 (63/64, nul), 55009037 (35/64, nul), 55006373 (33/64, nul), 54990964 (6/12, défaite), 55005881 (2/4, défaite).

Défaites :
- 54990964 : 12 tours · vs TheCésar · pic ops 62 %
- 54995102 : 4 tours · vs AntoineMouchamps · pic ops 77 %
- 55005849 : 7 tours · vs Gorglucks, Destan, Hakuko, dilph, DEVaporator · pic ops 53 %
- 55005881 : 5 tours · vs HatsuNekron · pic ops 48 %
- 55005891 : 2 tours · vs LaZeraclure · pic ops 25 %
