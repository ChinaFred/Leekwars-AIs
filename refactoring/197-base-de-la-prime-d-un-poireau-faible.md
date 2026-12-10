---
id: "197"
titre: "Base de la prime d'un poireau ennemi faible : la constante 434 surpaie-t-elle un ennemi qui frappe peu ?"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [191, 192, 193, 196]
parallele_avec_precedente: non
autres_couloirs: []
decision_eleveur: prise
etat: fait
---
# 197 · Base de la prime d'un poireau ennemi faible : la constante 434 surpaie-t-elle un ennemi qui frappe peu ?

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Non : suit la 196 dans le couloir FSC. |
| Dépend de | 191 et 192 (mesure de la base), 193 (base codée, version 41), 196 |
| Couloir | FSC — faisceau, score et coût de la recherche |
| Priorité | P1 (8 décembre : combats réels v41 et v42, stratège de la session parallèle ; ouverte par l'orchestrateur) |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` et les sections « Mesure » des fiches 191 et 192, puis la 193. Pas de déploiement par
l'agent. La base mesurée est la décision de l'éleveur (8 décembre) : ne la change que si une mesure le confirme hors version.

## Ce qui est établi (journaux réels, stratège, non rejoué)

- En trio, après une mise à mort réelle d'un non-dernier, perte réelle / prévue ×2,96 en v41 (12 tours, danger moyen 479), ×1,18 en v42
  (15 tours), contre ×1,43 en v38-v39. La cible avait moins de 434 PV dans 29 cas sur 38.
- **55583951 T6** : le chef, à 1 167 PV, saute tuer un poireau de niveau 20 à 144 PV sous un danger de 1 010. Aussi 55583949 T5 et
  55586427 T3. Combats dans `LWGarden/Data/hq-fights`.
- La 191 n'a pas confirmé les dégâts par tour mesurés de l'ennemi ; la 192 n'a pas confirmé une capacité tirée de l'équipement. Mais leurs
  échantillons avaient peu d'écarts de niveau ; un ennemi de niveau 20 ne peut pas ôter 434 PV au-delà de l'horizon s'il frappe peu.

## Travail demandé

1. **Rejouer et décomposer** les 3 tours (terme par terme, outils de `sondes/prime-177-v40/`) : quelle part du choix vient de la prime, du
   danger, de la perte attendue ; la mise à mort était-elle mauvaise (perte réelle) ?
2. **Mesurer** sur l'archive (v15 à v42, mêmes paires que la 191 et la 192, outils de `sondes/mort-191/` et `sondes/dons-192/`) si la base
   dépend de la force de l'ennemi : dégâts qu'il peut faire par tour (armes et puces de son équipement, niveau), ses dégâts observés. Moindres
   carrés, validation croisée par version. Garder la constante si rien ne la bat hors version.
3. **Si une forme est confirmée** : la coder dans `killBaseOf`, tests (un des 3 tours, un test unitaire), banc contre la version 42. Sinon :
   présenter la mesure (section « Mesure », `etat: fait`, commit `docs(refactoring)`).
4. **Docs** : `docs/strategies.md`, textes `@simple` de `KILL` seulement si le sens change, ChangeLog.

## Commits attendus

- `fix(score): …` avec `Version:`, `Stratégie:` et `Tests:`, ou la mesure seule.

## Hors périmètre

- Les valeurs des niveaux `KILL` et les profils ; la base des invocations et du dernier poireau ; la perte attendue et sa part selon la
  position (session parallèle) ; le repli gelé.

## Critères de fin

- Contre la v42 : aucune mise à mort au tour joué perdue hors celles que la mesure veut (chacune décomposée) ; tirs des bulbes sans baisse ; ops
  et COUPURE sans hausse nette ; `npm run typecheck` et `npm test` passent ; documents au budget.

## Mesure (10 décembre)

**Mesure seule, aucun code : la base 434 + 0,19 × part est gardée.** Un poireau ennemi faible presque mort vaut bien moins en moyenne
(≈ 96 PV contre 439 donnés par la base) [mesuré], mais aucune forme qui dépend de sa force (dégâts possibles par tour, niveau, dégâts observés,
soins et boucliers possibles) ne bat la forme actuelle hors version au-delà du bruit. Sur les 3 tours, la base ne décide qu'un seul (55586427
T3), et cette mise à mort n'a rien coûté ; la mise à mort mauvaise (55583949 T5) vient de la perte attendue, pas de la prime.

### Les 3 tours rejoués sur la base (mesuré)

Build de la branche (3ef0501 + fiche 196, identique au côté N du banc de la 196) ; même choix sur 3ef0501 (côté B). Chaîne a : celle jouée ;
chaîne b : celle jouée avec une base nulle. Termes de (a − b) pesés par tour (`decomp.py`) ; seuil : base la plus basse (pente 0,19 gardée)
qui garde la mise à mort (rejeu avec 0, 50, 100, 200, 250, 300, 434).

| Tour | Mise à mort jouée | b (base 0) | a − b et ses termes | Gardée dès | Perte réelle au tour suivant |
|---|---|---|---|---|---|
| 55583951 T6 (v41) | Tenseur (niv. 20, 144 PV, part 0), éboulement en 202, chef à 1 167 PV | abri en 77, Tenseur tenté au tour 2 (P 0,79) | +310,7 : prime +434, attaque +190,6, monde tué de b −205,7, défense −138,4, gardés +73,4, reste −38,1 | base 50 (pas à 0) | 549 PV (1 167 → 618) ; défense de l'étape 311 ; vit jusqu'à la manche 43 |
| 55583949 T5 (v41) | Tenseur (276 PV, part 0), iceberg en 450 (840 dégâts sur 3 ennemis) | flash + iceberg sur #3 | +333,9 : prime +434, attaque +377,3, défense −158,0, gardés −239,9, monde tué −94,4, mort −22,9, reste +35,9 | base 100 (pas à 50) | 933 PV (1 167 → 234), mort à la manche 6 ; défense de l'étape 410 |
| 55586427 T3 (v42) | Tenseur (357 PV, part 328 [déduit]), iceberg + éboulement | éboulement sans tuer | +349,2 : prime +496,3, attaque +184,3, défense −115,6, reste −222,5 | prime 362 (pas à 312) | 0 |

- Dans 2 tours sur 3, toute base d'au moins 100 garde la mise à mort : l'attaque du coup de zone paie le danger de la case. 55583949 T5 perd
  933 PV contre 410 prévus : la mort de Tenseur ôte 113 du danger de la case (1 177 → 1 064, sous les 1 167 PV du chef) [déduit, journal
  v41], et la perte attendue reste sous la moitié de la perte réelle. C'est la perte selon la position (session parallèle), pas la base.

### Données (mesuré)

- Paires de la 191 et de la 192 (v15 à v39, 462 combats) complétées par la même mesure sur les combats v40 à v42 (build de mesure de la 185,
  106 combats lus sur 108 copies, ceux du banc de la 196 ; 168 poireaux, 4 514 paires, 100 tours écartés : rejeu infidèle ; 16 802 débuts de
  tour, 0 désaligné).
- Force de l'ennemi lue sur son équipement comme l'IA peut la lire (`fight.json`, table des items) : dcap, dégâts moyens possibles en un tour
  (armes et puces de dégâts, poison, × force, magie ou science, puces à 1/(recharge + 1), PT remplis par dégâts par PT) ; niveau ; dégâts par
  tour observés sur mon équipe avant la décision (dpt, 191) ; soins et boucliers possibles (gcap, 192).
- Lecture du saut (191, 192) : poireau ennemi qui n'est pas le dernier, vivant au bord de l'horizon avec moins de 150 PV ; y = PV ôtés à mon
  équipe + PV donnés à son camp à ses tours j ≥ 3. v15 à v42 : 171 paires, 59 combats, 10 versions ; une paire par combat, ennemi et manche
  (les poireaux d'une même manche voient le même avenir) : 106. v15 à v39 : 84.

### Formes de la base hors version (mesuré, une paire par combat, ennemi et manche)

RMS hors version ; k/n : versions où la forme bat l'actuelle ; écart de RMS à l'actuelle, IC95 par combats rééchantillonnés.

| Forme (ôtés \| donnés) | v15 à v39 | v15 à v42 |
|---|---|---|
| actuelle : 159 + 0,19·part \| 275 | 701,4 | 992,1 |
| constante \| constante | 710,5 (1/7) | 1 004,5 (3/10) |
| d·dcap \| c | 706,2 (3/7) | 993,9 (4/10), +1,8 [−59 ; +61] |
| c + a·part + d·dcap \| c | 712,8 (2/7) | 998,6 (5/10), +6,5 [−9 ; +27] |
| c + a·part + o·dpt \| c | 701,9 (1/7) | 1 032,0 (6/10), +39,9 [−5 ; +144] |
| c + a·part + l·niveau \| c | 706,8 (4/7) | 996,1 (7/10), +4,0 [−9 ; +35] |
| c + a·part + b·ln(niveau) \| c | 700,9 (4/7), −0,5 [−7 ; +8] | 987,3 (8/10), −4,8 [−14 ; +4] |
| d·dcap \| h·gcap (sans constante) | 718,5 (4/7) | 984,5 (6/10), −7,6 [−65 ; +61] |
| somme ∝ dcap + gcap | 723,3 (4/7) | 990,4 (6/10) |
| somme ∝ niveau | 720,1 (5/7) | 1 000,7 (8/10) |

- Autres lectures (PVh < 100, < 200, fenêtre de 6 tours ; paires non dédoublonnées comme la 191) : même verdict, gain au plus 2,5 % du RMS,
  intervalle qui contient 0. Non dédoublonnées, v15 à v42 : d·dcap | h·gcap 998,6 contre 1 019,0 (7/10, [−70 ; +44]) ; sur v15 à v39 elle
  perd (753,7 contre 743,3). PVh < 300 : les formes selon la force gagnent sans terme de PV ; avec lui (c + a·part + b·PVh, 191), l'intervalle
  contient 0 (dcap : −94 [−175 ; +30], 7/10) et la valeur en PVh → 0 est négative (−613 + 4,1·dcap).
- Tous les poireaux vivants au bord de l'horizon (5 330 paires, 144 combats, 11 versions ; forme de la 191 c + a·part + b·PVh) : le niveau
  explique ce que l'ennemi fait ensuite (fenêtre de 6 tours : 10/11 versions, 846,8 → 807,0, IC [−63 ; −15] ; v15 à v39 : 7/8). Mais cette
  lecture mêle la valeur des PV, que paie le terme d'attaque (191 : la courbe n'est pas droite, le saut se lit sur les presque morts) ; sans
  fenêtre, sa valeur en PVh → 0 est négative sous le niveau 47.

### Les ennemis faibles (mesuré)

- Presque morts de niveau < 46 (24 paires, 16 combats, 7 ennemis dont Tenseur) : y = 96 [IC95 64 ; 131], dont 40 ôtés, part moyenne 25 ;
  la base leur donne 439 en moyenne. Les autres : 659 [339 ; 1 025], base 497. Dans les 8 versions qui ont les deux groupes, les faibles
  valent moins. Tenseur presque mort en v41 (2 combats) : 30 PV, mort un tour après l'horizon.
- Aucune forme ne le confirme hors version : les forts ont une queue lourde (un ennemi qui survit 21 tours : 5 759 PV ; un soigneur : 2 644).
  Une pente sur la force qui suit les faibles se trompe sur les forts. Une coupure par niveau (diagnostic, coupure choisie sur toutes les
  données) gagne 0,7 à 2,4 % du RMS selon la lecture, et perd jusqu'à 4,5 % avec une coupure à 60 : c'est un seuil, exclu par le contrat.

### Lecture (déduit)

- La base gardée (décision de l'éleveur du 8 décembre) n'est battue hors version par aucune forme selon la force : on la garde.
- Une base selon la force ne corrigerait pas les tours de la fiche : 55583951 T6 et 55583949 T5 gardent la mise à mort avec une base de 100.
  Le chef saute parce que le coup de zone rapporte plus que la perte attendue, qui sous-estime la perte réelle (549 et 933 contre 311 et 410).
- À rouvrir quand l'archive aura plus de poireaux faibles presque morts (16 combats aujourd'hui) : la moyenne les dit surpayés.

Outils (scratchpad, dossier `f197`, à copier dans `refactoring/sondes/`) : `cap197.py` (force lue sur l'équipement), `fit197.py`,
`robust197.py` (formes, lectures, dédoublonnage, IC), `jump197.py` (tous les PV), `bins197.py`, `groups197.py`, `weak197.py` (ennemis faibles),
`levels197.py` (niveaux d'un faisceau vidé), `sweep197.sh` (3 tours selon la base), `mkbuild197.sh`, `deaths.py` ; copies : `drive185.mjs`,
`meas185.mjs`, `build191.py`, `list191.py`, `lives191.mjs`, `join191.py`, `gift192.mjs`, `join192.py`, `cap192.py`, `dumpturn194.mjs`,
`beamdump.py`, `decomp.py`, `showdump.py` ; sorties `meas40.jsonl`, `pairs6.jsonl`, `robust197-dedup.out`, `jump197.out`, `dumps/`.
