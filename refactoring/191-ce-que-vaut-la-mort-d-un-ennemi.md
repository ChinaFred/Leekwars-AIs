---
id: "191"
titre: "Ce que vaut la mort d'un ennemi : les PV qu'il n'ôtera plus à mon équipe, mesurés"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [177, 185]
parallele_avec_precedente: oui
autres_couloirs: []
decision_eleveur: a-prendre
etat: fait
---
# 191 · Ce que vaut la mort d'un ennemi : les PV qu'il n'ôtera plus à mon équipe, mesurés

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Oui : mesure seule, aucun code dans `src/` ; la 190 code en parallèle. |
| Dépend de | 177 (sa mesure sur la version 40), 185 (mesure de ce qu'un ennemi vivant inflige aux alliés, 0,123 par tour × part) |
| Couloir | FSC — faisceau, score et coût de la recherche |
| Priorité | P1 (8 décembre : correction 2 de la mesure de la 177, ouverte par l'orchestrateur ; code seulement après accord de l'éleveur) |
| Taille | M |
| Agents | `developpeur` (mesure) |

Avant de commencer : lire `refactoring/CONTRAT.md`, la fiche 185 et la section « Mesure sur la version 40 » de la 177. **Aucun code dans
`src/`** : la fiche présente une mesure. Changer la base de la prime change le sens des niveaux `KILL` lus par HQ : l'éleveur décide ensuite.

## Ce qui est établi

- **Base de la prime aujourd'hui** (v40) : `w.kill × share × killed`, où `killed` est la part des dégâts du tour qui tue. Le prototype de la 177
  la remplace par les PV de la cible au tour réel. **Aucune des deux n'est mesurée.**
- **Défaut mesuré par la 177** (type 1, 7 tours sur le banc de la v40) : avec les PV du tour réel, une grosse cible frappée maintenant et tuée au
  tour 2 passe devant une petite cible tuée tout de suite (55487848 T6 : 551 × 0,74 × 0,6 ≈ 245 contre 122 [déduit] ; 55451727 T3, 55489073 T2).
- Dans l'horizon, ce qu'un ennemi mort n'inflige plus est déjà compté (défense, `spared`, crédit d'équipe de la 185 pour les alliés). La prime
  ne devrait porter que **l'au-delà de l'horizon** : les PV qu'il aurait encore ôtés à mon équipe.

## Travail demandé

1. **Mesurer** sur l'archive (v15 et plus, combats seuls et en équipe, `LWGarden/Data/hq-fights` et les copies des bancs) : pour chaque ennemi
   qui meurt, et pour des tours voisins où un ennemi comparable vit, les PV perdus par mes poireaux et mes bulbes aux tours qui suivent
   l'horizon (au-delà de 3 tours). Régresser par moindres carrés sur la part du mort dans le danger de nos cases, ses PV, ses dégâts par tour
   mesurés, le nombre d'ennemis restants. Validation croisée par version ; dire la forme la plus simple qu'elle confirme (ou aucune).
2. **Biais à traiter** : ennemis tués parce qu'ils étaient faibles ou proches ; fin de combat (le dernier ennemi mort finit le combat : à part) ;
   invocations (bulbes ennemis) à part des poireaux.
3. **Comparer** la base mesurée aux deux bases actuelles (dégâts du tour qui tue, PV au tour réel) sur les 7 tours de type 1 et sur le banc
   de référence de la v40 si un prototype est simple (hors commit, outils de `sondes/prime-177-v40/`).
4. **Présenter** : forme, coefficients et erreur hors version ; ce que deviendrait le sens des niveaux `KILL` (nul 0, faible 0,2, normal 0,5,
   fort 1) et leurs textes `@simple` ; la question précise à poser à l'éleveur.

## Commits attendus

- Un seul `docs(refactoring): …` : section « Mesure » dans cette fiche (chiffres étiquetés mesuré, déduit, supposé). Aucun code.

## Hors périmètre

- Tout changement de `src/` ; les valeurs des niveaux `KILL` et les profils (choix de l'éleveur) ; la chance de vie de la 190 ; P et c_k ; la
  courbe de mort d'un poireau (session parallèle).

## Critères de fin

- Mesure présentée avec validation croisée par version, ou absence de forme dite ; question à l'éleveur rédigée ; `controle.py` sans problème
  nouveau.

## Mesure (8 décembre)

**Mesure seule, aucun code.** Au-delà de l'horizon, ce qu'un poireau ennemi ôte encore à mon équipe dépend surtout de ses PV (pente ≈ 1 : la
valeur de tout dégât, que le terme d'attaque paie déjà). Ce que vaut **sa mort elle-même** est le saut quand ses PV tendent vers 0 : environ
**160 PV + 0,19 × sa part du danger de nos cases**, confirmé hors version dans 6 versions sur 7 [mesuré]. Une invocation ennemie ne vaut presque
rien au-delà de l'horizon (13 PV en moyenne) ; le dernier poireau ennemi est à part (sa mort finit le combat). Ni les dégâts par tour mesurés,
ni le nombre d'ennemis restants ne sont confirmés.

### Données (mesuré)

- Mesure de la 185 (scratchpad, `f185/meas.jsonl`) : 462 combats v15 à v39 (`hq-fights`, copies `fights36` et `fights39`), 672 poireaux
  rejoués. Une paire = un tour de décision d'un de nos poireaux × un ennemi vivant : 15 634 paires (106 tours écartés : rejeu infidèle).
- Traits lus comme le faisceau les lit (`env.partsAt`, carte du planificateur) : part de l'ennemi sur ma case, sur celles de nos poireaux alliés
  et de nos bulbes (leur somme : « part ») ; ses PV ; ses dégâts par tour sur mon équipe avant ce tour (« dpt ») ; poireaux ennemis vivants.
- PV de chaque entité au début de chaque tour relus par le rejeu de l'état du banc (54 151 débuts de tour, tous alignés sur la mesure).
- y : PV que l'ennemi ôte à mon équipe (moi, alliés, nos bulbes) à ses tours j ≥ 3 après ma décision (après l'horizon : ses coups, son poison
  jusqu'à son tour suivant), jusqu'à la fin du combat. Validation croisée : chaque version prédite par l'ajustement sur les autres (RMS hors
  version ; « k/n » : versions où la forme bat la constante).

### Régression demandée : traits au tour de ma décision (poireau ennemi qui n'est pas le dernier ; mesuré)

| Échantillon | y moyen | Constante → meilleure forme (RMS hors version) | Forme | k/n |
|---|---|---|---|---|
| vivant à ma décision, non tué à mon tour (6 338 paires, 145 combats, 8 versions) | 809 | 1 209 → 1 127 | 0,27 × part + 0,80 × PV | 7/8 |
| qui passe l'horizon (4 414 paires, 139 combats, 8 versions) | 1 161 | 1 289 → 1 230 | 0,32 × part + 1,00 × PV | 7/8 |

- Les PV pèsent le plus (seuls : 8/8 versions). Ajouter dpt et le nombre d'ennemis dégrade l'erreur hors version (1 127 → 1 147) : dpt va de
  −1,6 à +1,4 selon la version écartée, le nombre d'ennemis de −226 à −32. Seul, dpt ne bat la constante que dans 2 versions sur 8.

### Le saut à la mort : traits au bord de l'horizon (mesuré)

- Poireau ennemi vivant au début de son tour j = 3 (3 695 paires, 110 combats, 8 versions) : y ≈ 257 + 0,30 × part + 0,87 × PVh (PVh : ses PV
  à ce moment) ; RMS 1 255 → 1 168, 7/8. Sans la constante : 1 168,4 (elle n'est pas séparée de 0 hors version). Au même tour de décision
  (écarts à la moyenne des ennemis de la décision, 3 588 paires) : 1,07 × PVh + 0,63 × part, 5/8.
- La courbe n'est pas droite : y moyen par tranche de PVh : sous 50 : 186 (47 paires) ; 50-100 : 193 ; 100-200 : 368 ; 200-300 : 292 ;
  300-500 : 680 ; 500-800 : 1 096 ; 800-1 200 : 1 523 ; au-delà : 1 556. La constante d'un ajustement droit va de −38 (sous 500) à 257 (tout) :
  le saut se lit sur les presque morts seulement.
- **Presque morts** (PVh < 150 : 140 paires, 45 combats, 7 versions) : y moyen 219 ; **159 + 0,19 × part**, RMS 323 → 312, 6/7 ; c de 137 à
  185 et a de 0,16 à 0,25 hors de chaque version ; intervalle à 95 % (combats rééchantillonnés) : c [63 ; 244], a [0,06 ; 0,57]. PVh n'y ajoute
  rien (−0,40 à +0,49), dpt non plus (312,3), le nombre d'ennemis non plus (317).
- Mêmes presque morts, autres lectures : poireaux seuls comme victimes 158 + 0,189 × part ; combats classés seuls 170 + 0,179 × part (5/6) ;
  borné aux 6 tours après l'horizon 117 + 0,21 × part (7/7) ; aux 3 tours 90 + 0,156 × part (6/7) : l'essentiel tombe dans les 6 tours.

### Lecture (déduit)

- La pente sur les PV (0,80 à 1,07 selon la lecture) est ce que vaut tout dégât sur l'ennemi, qu'il meure ou non : chaque PV ôté raccourcit
  sa vie. Le terme d'attaque la paie déjà (1 point par dégât au poids `ATTACK.principal`). Une prime sur les PV (base K de la 177) la compte une
  seconde fois : c'est le type 1 de la 177. La base de la v40 (PV ôtés au tour qui tue) vaut aussi les PV de la cible au tour joué.
- Ce que vaut la mort elle-même est le saut : ce qu'un ennemi presque mort ôte encore, ≈ 160 + 0,19 × part. Il ne dépend ni de ses PV ni du
  tour qui les retire : le but de la 177.
- Les deux bases actuelles ne prédisent pas ce saut [mesuré, presque morts, RMS hors version] : constante 323 ; PV au tour réel (K) 348, 2/7 ;
  PV au bord de l'horizon (ce qu'il faudrait ôter pour tuer, proche de la v40) 335, 3/7 ; forme mesurée 312, 6/7.

### Biais traités

- **Tués parce que faibles ou proches** : les tués n'ont pas de suite observable ; on lit des vivants au bord de l'horizon, à PV donnés.
  Poireaux tués à mon tour (198, pas le dernier) : PV médians 240, part médiane 527 (décile 90 : 1 769). Presque morts de l'échantillon du
  saut : part médiane 36 (décile 90 : 994) ; 52 tués sur 198 sont au-delà : pour eux la pente de la part est extrapolée [supposé : droite].
- **Fin de combat** : le dernier poireau ennemi est à part (6 650 paires au bord de l'horizon : y moyen 1 130, 184 sous 50 PV). Sa mort est la
  victoire, que le faisceau classe à part (`winsFight`, monde gagné).
- **Invocations ennemies** (494 au bord de l'horizon, 78 combats, 13 versions) : y moyen 13, médiane 0 (6 à 15 PV sous 300 PV) ;
  7 + 0,53 × part, RMS 54 → 49, 9/13.
- **Non mesuré** : ce qu'un ennemi donne à son camp sans frapper (soin, boost, bouclier, invocation), le report des autres ennemis sur d'autres
  cibles après sa mort, la fin de combat plus proche quand il manque un ennemi.

### Comparaison des bases

- **Mises à mort de l'archive** (à mon tour ; mesuré) : poireau qui n'est pas le dernier (198) : base v40 et K au tour joué = ses PV, moyenne
  281 (médiane 240) ; base mesurée 306 (médiane 259), × 1,09. Invocation (257) : 202 (médiane 147) → 49 (médiane 21), × 0,24.
- **Prototype M1** (hors commit, sur le prototype Kc de la 177) : `killBaseOf` rend 159 + 0,19 × part (poireau qui n'est pas le dernier),
  7 + 0,53 × part (invocation), les PV de l'état (dernier poireau, comme la v40) ; part lue au tour réel sur ma case et celles de mes alliés.
- **Les 7 tours de type 1** (bases v40 / K / mesurée ; ce que joue M1 au banc, mesuré) :

| Tour | Mise à mort de la v40 | Chaîne b du prototype K | M1 joue |
|---|---|---|---|
| 55487848 T6 Kassbi | #4 **invocation**, sûre (122 / 122 / 19) | #2, part 588, tué au tour 2, P 0,74 (341 / 551 / 271) | comme K : #2 |
| 55452514 T2 GrosPoivreau | #5, part 0, sûre (520 / 520 / 159) | #3, part 1 089, tour 2, P 0,79 (645 / 1 266 / 366) | comme K : #3 |
| 55451727 T3 GrosPoivreau | #3, part 527, P 0,89 (634 / 634 / 259) | #5, même part, tour 2 (441 / 843 / 259) | comme Kc : #5 |
| 55451518 T10 GrosPoivreau | #5 **invocation**, sûre (387 / 387 / 73) | #1 **dernier poireau**, P 0,15 | autre : 624 dégâts sur #1, sans tentative |
| 55489073 T2 GrosPoivreau | #3, part 1 703, P 0,01 (934 / 934 / 483) | #3 au tour 2 (464 / 934 / 483) | comme la v40 |
| 55528838 T5 GrosPoivreau | #1 **dernier poireau**, P 0,00 | #1 au tour 2 | autre : hache + régénération |
| 55452064 T7 GrosPoivreau | #3 **dernier poireau**, P 0,84 | #3 au tour 2 | comme la v40 |

- Deux des 7 « pertes » de type 1 visent une invocation, que la mesure dit presque sans valeur au-delà de l'horizon ; trois visent le dernier
  poireau (à part). Type 2 (10 tours) : M1 perd comme Kc sur 6, garde la v40 sur 3 (pertes propres à K), et sur 55489074 T4 ne tire plus
  sur l'invocation #8 (régénération). Le type 2 (poids du monde raté) touche toute base : il reste à corriger d'abord.
- **Banc de référence de la v40** (422 poireaux, v33 à v39 ; mesuré, ops modélisées) :

| | v40 → Kc (177) | v40 → M1 |
|---|---|---|
| tours de poireau changés ; corrigés / dégradés (`cls.py` de la 177) | 102 ; 53 / 29 | 81 ; 20 / 44 |
| mises à mort au tour joué perdues ; gagnées | 6 ; 13 | 19 (9 invocations, 8 poireaux, 2 derniers) ; 7 |
| sûres devenues P ; P devenues sûres | 6 ; 1 | 11 ; 4 |
| espérance des mises à mort au tour joué (sûre 1, tentative P) | −3,88 | −17,55 : invocations −12,1 (−21 %), poireaux −4,7 (−3,6 %), derniers −0,6 |
| dégâts prévus au tour joué | +0,98 % | −0,06 % |
| tours de bulbe changés ; lancers des bulbes sur les poireaux | 3 ; 189 = 189 | 6 ; 158 = 158 |
| ops par tour de poireau : moyenne ; pic ; médiane des pics | −0,09 % ; 18,39 M ; 6,450 M | 4,432 → 4,420 M (−0,27 %) ; 18,39 M ; 6,451 → 6,452 M |
| lignes COUPURE | 5 318 → 5 324 | 5 318 → 5 310 |

- Aux niveaux actuels, la base mesurée retire l'essentiel de la prime sur les invocations et sur les gros poireaux peu menaçants : moins de
  mises à mort au tour joué (règle d'arrêt de la 177 déclenchée). Le banc ne voit pas qui gagne : seuls des combats le diraient.

### Sens des niveaux `KILL` avec la base mesurée (proposition ; valeurs inchangées, choix de l'éleveur)

Prime = `w.kill` × part tenue × base, au poids du tour et à la chance de la mise à mort, comme aujourd'hui ; base : 160 + 0,19 × part (poireau
qui n'est pas le dernier), 7 + 0,53 × part (invocation), dernier poireau inchangé. Le niveau devient le prix d'un PV que l'ennemi tué n'ôtera
plus à mon équipe après les 3 tours simulés. Ordres de grandeur [déduit] : poireau tué médian (part 527) base 260, aujourd'hui 240 (ses PV) ;
invocation tuée médiane (part 26) base 21, aujourd'hui 147.

| Niveau | Sens | Poireau médian | Invocation médiane | `@simple` proposé (≤ 90 caractères) |
|---|---|---|---|---|
| groupe | | | | À quel point il compte les coups qu'un ennemi tué ne nous donnera plus ensuite. |
| nul 0 | la mort ne vaut que ce que voient les 3 tours simulés (danger ôté, alliés épargnés) | 0 | 0 | Ne compte pas les coups qu'un ennemi tué nous aurait donnés après les 3 prochains tours. |
| faible 0,2 | un PV épargné au-delà vaut 0,2 point | 52 | 4 | Compte un peu les coups qu'un ennemi tué ne nous donnera plus ensuite. |
| normal 0,5 | la moitié | 130 (v40 : 120) | 10 (v40 : 74) | Compte à moitié les coups qu'un ennemi tué ne nous donnera plus ensuite. |
| fort 1 | en entier : un PV épargné vaut un point de dégât à `ATTACK.principal` | 260 (240) | 21 (147) | Compte en entier les coups qu'un ennemi tué ne nous donnera plus ensuite. |
| prioritaire 2 | le double | 520 (480) | 42 (294) | Compte double les coups qu'un ennemi tué ne nous donnera plus : achever passe avant tout. |

### Question à l'éleveur

La prime de mise à mort doit-elle prendre la base mesurée, ce qu'un ennemi tué n'ôtera plus à mon équipe après les 3 tours simulés
(≈ 160 + 0,19 × sa part du danger de nos cases pour un poireau qui n'est pas le dernier ; ≈ 7 + 0,53 × part, presque rien, pour une
invocation ; le dernier poireau à part), à la place des PV qu'ôte le tour qui tue ? Les valeurs des niveaux `KILL` ne changent pas ; leur
sens devient « prix d'un PV d'équipe épargné au-delà des 3 tours simulés » (tableau ci-dessus). Aux niveaux actuels, le banc de la v40 perd
19 mises à mort au tour joué et en gagne 7 (espérance −17,5, dont −12,1 sur les invocations).

- (a) garder la base actuelle et son sens ; (b) base mesurée, nouveau sens, l'éleveur rechoisit au besoin les niveaux de ses poireaux ;
  (c) base mesurée pour les poireaux ennemis seulement, invocations à la base actuelle.
- Recommandation : d'abord la correction du type 2 (poids 1 − P du monde raté, défaut présent en v40 sous toute base). Ensuite (b), en version
  candidate jugée sur des combats (taux de victoire, durée, mises à mort au tour joué) : la mesure est nette pour les invocations (13 PV ôtés
  après l'horizon, contre 147 points de prime actuelle pour l'invocation tuée médiane au niveau fort). Mais (b) enfreint au banc « aucune mise
  à mort immédiate perdue » : si l'éleveur tient à cette règle, (a).

Outils (scratchpad, dossier `f191`, à copier dans `refactoring/sondes/`) : `build191.py` (paires), `list191.py` et `lives191.mjs` (PV au début
de chaque tour), `join191.py`, `desc191.py`, `fit191.py` (traits à la décision), `fe191.py` (même décision), `horizon191.py` (bord de
l'horizon, saut), `boot191.py` (intervalles), `range191.py`, `bases191.py`, `type1.py`, `protoM.py` (prototype M1), `mkbuild.sh`,
`benchside.sh`, `ana191.py`, `turns191.py`, `showturn.py` ; sorties `pairs2.jsonl`, `lives.jsonl`, `bench-M1.jsonl`.
