---
id: "177"
titre: "Prime de mise à mort : les PV de la cible au poids du tour où elle meurt, sans payer le report des dégâts"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [119, 174, 176, 178, 180, 185, 186, 187, 188, 310, 319]
parallele_avec_precedente: non
autres_couloirs: []
decision_eleveur: prise
etat: fait
---
# 177 · Prime de mise à mort : les PV de la cible au poids du tour où elle meurt, sans payer le report des dégâts

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Non : suit la 182 (découpage des fichiers du faisceau), après la 181 (même score du faisceau, mêmes tours repères). |
| Dépend de | 174 (part tenue `share`), 176, 178 (survie du poireau aux tours simulés), 180 (diversité du faisceau), 181 (deux mondes), 182 (découpage), 310 et 319 (niveaux nommés du profil) |
| Couloir | FSC — faisceau, score et coût de la recherche |
| Priorité | P1 (analyse des combats classés v32 de GrosPoivreau, 6 décembre ; décision de l'éleveur : ouvrir les trois fiches 175, 176, 177 ; celle-ci commence par un rejeu) |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`, les fiches 174, 176, 178, 180, 181, 310 et 319. Pas de déploiement sans l'accord de l'éleveur.

## Ce qui est établi

- **Code** (lu par l'orchestrateur, à relire) : le score ajoute `w.kill × share × (killed ?? damage)` quand l'étape tue (`BookObjective.ts`,
  l. 296-298) ; `killed` est la part des dégâts **du tour** sur les cibles qu'il tue (`BeamStep.ts`, l. 421-424 ; suite `FollowUp` comprise ;
  `docs/strategies.md` l. 52). Dans un enchaînement, deux chaînes qui tuent la même cible au même tour simulé reçoivent des primes différentes
  selon la répartition des dégâts entre les tours : la chaîne qui garde ses dégâts pour le tour qui tue gagne. Au tour joué, le coup qui tue est
  déjà plafonné aux PV de la cible.
- Niveaux `KILL` (`WeightLevels.ts`, l. 52 et suivantes : nul 0, faible 0,2, normal 0,5, fort 1, prioritaire) décrits comme « un coup qui tue vaut
  1,5 fois ses dégâts » ; textes `@simple` lus par HQ. GrosPoivreau est à `kill: fort` depuis la v31.
- **Mesuré par le stratège** (rejeu instrumenté du build fc603c3, tours propres) : 6 tours dans 5 combats où la prime est le terme négatif dominant
  et fait perdre seule le tir : classés 55449841 T6 (520 dégâts → 171 + regeneration ; au tour 2, la chaîne jouée tue avec 722, prime 468 × 0,6,
  celle du tir avec 373, prime 119 × 0,6), 55449885 T16 (321 → 285) ; tests 55449746 T14 (600 → 539), 55449750 T7 (558 → 494), 55449750 T14
  (177 → attente à 0 PT, ennemi à 37 %, aucun danger), 55449763 T7 (371 → 294 + cure). Environ 760 dégâts reportés au tour 1 [déduit].
- Profil : au niveau normal, 4 reports sur 6 disparaissent, mais 55449543 T9 perd une mise à mort immédiate (axe + pebble tue avec 222) ; au niveau
  prioritaire, −291 en test. Le correctif proposé ci-dessous **n'a pas été rejoué**.
- Scripts du stratège (hors dépôt) : `replay.mjs`, `trace.py`, `decomp.py`, `clean.py`, `mkvar3.py`, `vout/p_kill_normal`, `vout/p_kill_nul`, dossier
  `gp32` du scratchpad, copiés dans `refactoring/sondes/grospoivreau-v32/` (build `fc603c3` instrumenté par `instr-BookBeam.js.patch`). Dans un rejeu de variante, la fraction apprise diverge dès le premier tour qui change : ne
  compter que les tours d'avant.
- **Version 33** (stratège, 7 décembre) : tours où la prime kill est le terme négatif dominant : classé seul 2 (55452071 T3, 55452077 T3),
  **classé équipe 14** (55452508 T6 −724, 55452514 T3, 55452507 T5, 55451795 T4), test seul 7, test équipe 5 (55451887 T2 −1 015). Le défaut
  touche surtout le jeu en équipe : l'inclure au rejeu. Scripts : `refactoring/sondes/v33/`.

## Travail demandé

1. **Rejouer d'abord** (prototype hors commit) : prime = `w.kill` × PV de la cible au tour réel (hors soin regagné) × poids du tour où elle meurt
   (`TURN_WEIGHTS`, part `share` de la 174 comprise), indépendante de la répartition des dégâts. Sur les 6 tours repères, 55449543 T8 et T9, et le
   banc des combats classés v32, v29, 20 et 15 et de test v29 à v32 : tours changés, dégâts au tour joué, mises à mort au tour joué gagnées et
   perdues. **Si une mise à mort immédiate est perdue, ou si plus de tours se dégradent qu'il n'en est corrigé, ne code pas** : présente la mesure.
2. **Changement** dans le calcul de `killed` (et de la suite `FollowUp`) ; aucun seuil nouveau. Réécrire le sens des niveaux `KILL` (commentaires
   et `@simple`) sans changer leurs valeurs, choix de l'éleveur.
3. **Tests** qui échouent sans le changement : état de 55449750 T14 (fixture comme `tests/fixtures/fights/55428082/`) : la chaîne 177 + 119 vaut au
   moins la chaîne 0 + 296 ; 55449543 T9 tue toujours au tour joué.
4. **Banc** `--from` l'état de départ : tours changés, dégâts ajoutés au tour joué, coût en opérations.
5. **Docs** : `docs/strategies.md` (poids `kill` l. 52, « Achever puis entamer » l. 38), `WeightLevels.ts`, une ligne au ChangeLog (condenser, ne
   jamais relever un budget). Prévenir dans la réponse que HQ lit les textes `@simple`.

## Commits attendus

- `fix(livre): …` avec `Version:`, `Stratégie:` (prime avant/après, tours changés au banc) et `Tests:` ; sinon rien, et la mesure présentée.

## Hors périmètre

- Les valeurs des niveaux `KILL` et le profil de GrosPoivreau (choix de l'éleveur, par HQ) ; `KILL_MARGIN` ; la vie des tours simulés (176) ;
  `TURN_WEIGHTS` ; le repli gelé.

## Critères de fin

- Rejeu présenté avant tout code ; tests ; `npm run typecheck` et `npm test` passent ; empreintes vérifiées sous Node 24 si elles changent ; banc.
- Indicateurs en combat : tours où la prime est le terme dominant d'un report (6 dans 14 combats v32) → 0 ; tours à 0 PT avec un ennemi sous 40 %
  et sans danger. Garde-fou : mises à mort au tour joué, engagement aux tours simulés 2 et 3.

## Relance sur la version 40 (8 décembre, décision de l'orchestrateur)

- **Ce qui a changé** : la version 40 (fiches 119, 185 à 189) est déployée. Une mise à mort au tour joué est sûre quand le jet minimal tue
  (`sureKill`) ; sinon elle vaut à sa chance P (`killOdds`, bornée par le jet maximal) pour tout ennemi : P × monde gagné + (1 − P) × monde raté.
  Un ennemi mort donne un crédit d'équipe (`BeamTeam.ts`) ; une mise à mort au tour simulé k vaut à c_k × P (`KILL_CERTAINTY` : 1 ; 0,79 ; 0,49).
  La cause relevée par la 177 (une chaîne finie sans marge paie encore le danger de la cible morte) relève de la 119, intégrée.
- **Dernier rejeu du prototype** (agent de la 119, état 119 seul) : 12 mises à mort perdues, dont 9 à 10 sûres, d'ennemis intermédiaires.
- **Banc de référence** : banc combiné de la version 40 (orchestrateur, combats v33 à v39, une sortie par tour joué, outils de
  `sondes/cout-186/` ; chemins dans les précisions du lancement). La v40 y perd 6 mises à mort de bulbes ennemis contre la v39 (lecture prudente 2,
  budget 1, valeur 3) : la relance se mesure **contre la v40**, pas contre la v39.

### Travail de la relance

1. Porter le prototype (variantes K et Kc, `sondes/prime-177/prototype-177.patch`) sur la version 40, hors commit. La prime remplace `killed`
   dans le monde gagné ; la v40 pondère déjà ce monde par P (tour joué) ou c_k × P (tours simulés) : ne pas pondérer deux fois.
2. Rejouer contre la v40 à état égal : banc de référence, tours repères de la 177 (6 tours, 55449543 T8 et T9) et combats d'équipe v33. Compter
   les tours changés, les dégâts au tour joué, les mises à mort au tour joué gagnées et perdues (poireaux et bulbes à part), les tirs des
   bulbes sur les poireaux, les ops modélisées et les lignes COUPURE.
3. **Règle d'arrêt inchangée** : une mise à mort au tour joué perdue contre la v40, ou plus de tours dégradés que corrigés, et tu ne codes pas.
   Pour chaque mise à mort perdue, décompose le score des deux chaînes terme par terme et nomme le terme qui la fait perdre. Propose la
   correction de sa valeur : une valeur mesurée (moindres carrés, validation croisée par version), jamais un seuil. L'orchestrateur en écrit
   la fiche suivante.
4. Sinon : « Travail demandé » 2 à 5 (code, tests, banc, docs), version 41 candidate.

## Mesure sur la version 40 (8 décembre)

**Règle d'arrêt déclenchée : aucun code.** Le prototype perd des mises à mort au tour joué contre la v40 (K : 4 perdues et 10 sûres devenues
P ; Kc : 6 et 6). Il corrige pourtant plus de tours qu'il n'en dégrade. « Travail demandé » 2 à 5 n'est pas fait.

### Ce qui a été rejoué

- **Prototype porté sur la v40** (56e371e), hors commit. **K** : la prime vaut `w.kill` × PV de la cible au tour réel (`killBaseOf`, PV lus sur
  `rootEnemies`) dans l'étape, la notation sans étape, la suite, le monde tué, le raffinement, la fin du combat, le tour simulé de mes bulbes
  (`bulbValue`) et les zones de progrès (`zoneValues`). **Kc** : les mêmes, sans bulbes ni zones. Le monde tué garde la pondération de la v40
  (P au tour joué, c_k × P ensuite) : rien n'est pondéré deux fois. Au tour joué, ma prime ne change pas (PV de l'état = PV réels ; K : sauf le
  tour simulé de mes bulbes) [déduit du code] : seuls les tours simulés bougent.
- **Banc de référence de la v40** (combats v33 à v39 et 55427139, 422 poireaux dont 302 en équipe, outils de `sondes/cout-186/`), un côté par
  variante ; le build de base du worktree est celui du banc à un commentaire près. Tours repères v32 de la 177 et 7 tours v33 de la fiche.
- **Chaque mise à mort perdue** : faisceau final et tous les enfants de chaque niveau vidés dans les deux builds au même tour, chaque étape
  décomposée en termes du score (objectif sondé terme par terme), les deux chaînes comparées à leur profondeur commune.

### Chiffres du banc (mesurés ; ops modélisées)

| | v40 → K | v40 → Kc |
|---|---|---|
| tours fidèles de poireau ; changés | 6 177 ; 111 | 6 216 ; 102 |
| corrigés / dégradés (plus ou moins de dégâts prévus au tour joué, ou mise à mort meilleure ou moins bonne) | 54 / 35 | 53 / 29 |
| dégâts prévus au tour joué | +3 860 (+0,82 %) | +4 776 (+0,98 %) |
| mises à mort au tour joué perdues ; sûres devenues P | 4 ; 10 | 6 ; 6 |
| gagnées ; P devenues sûres | 12 ; 1 | 13 ; 1 (1 sûre, 12 tentatives, Σ P ≈ 0,9) |
| espérance des mises à mort au tour joué (sûre 1, tentative P) | 267,05 → 262,72 (−6,58 sur 19 tours, +2,25 sur 17) | 284,51 → 280,63 (−6,02 sur 18, +2,14 sur 15) |
| tours de bulbe changés ; lancers des bulbes sur les poireaux ; leurs mises à mort | 6 ; 141 = 141 ; inchangées | 3 ; 189 = 189 ; inchangées |
| ops par tour de poireau : moyenne ; pic ; médiane des pics | 4,432 → 4,425 M (−0,16 %) ; 18,39 M ; 6,451 → 6,449 M | 4,428 M (−0,09 %) ; 18,39 M ; 6,450 M |
| lignes COUPURE | 5 318 → 5 326 | 5 318 → 5 324 |

- Combats v33 seuls (198 poireaux, 149 en équipe) : K 49 tours changés, 2 perdues, 7 sûres → P, 6 gagnées ; Kc 46, 3, 3, 7. Sur les 17 tours
  perdus (K et Kc réunis), 13 sont des combats d'équipe.
- Tours repères v32 (55449841 T6, 55449885 T16, 55449746 T14, 55449750 T7 et T14, 55449763 T7) : K et Kc jouent comme la v40, sauf
  55449763 T7 (un casque en plus, mêmes 374,9 dégâts). La v40 tire déjà plus qu'à la v32 sur 4 d'entre eux ; 55449841 T6 garde son report
  dans les trois (171,4 + régénération), 55449750 T7 tue deux cibles (482,2).
  55449543 T9 : les trois tentent hache + caillou sur Domingo (P = 0,49). T8 : v40 sans dégât (armure + régénération), K et Kc 87,6 (rockfall
  + régénération), après 3 écarts d'appels (non fidèle).
- Tours v33 de la fiche (55452508 T6, 55452514 T3, 55452507 T5, 55451795 T4, 55451887 T2, 55452071 T3, 55452077 T3) : comme la v40, sauf
  55452071 T3 (421,8 → 409,3 dégâts, K et Kc).

### Mises à mort perdues : le terme qui les fait perdre (mesuré)

Chaîne a : celle de la v40 ; chaîne b : celle du prototype. « a − b » : écart de leurs scores dans chaque build. « Monde tué » : P × (monde
tué − monde raté) d'une étape de tour simulé. Le terme nommé est celui dont l'écart change de la v40 au prototype. Les 17 tours relèvent de
deux mécanismes, tous deux sur la prime d'un tour simulé.

**Type 1 — une grosse cible frappée maintenant et tuée au tour 2 vaut tous ses PV (7 tours).** La prime de sa mort au tour 2 passe des PV
retirés ce tour-là aux PV du tour réel ; elle dépasse celle d'une petite cible tuée maintenant (55487848 T6 : 551 × 0,74 × 0,6 ≈ 245 contre
122 [déduit]), ou rend la prime indépendante des dégâts du tour joué.

| Combat, tour, poireau (variante) | Mise à mort v40 → prototype | Chaîne b du prototype | a − b, v40 → prototype | Terme |
|---|---|---|---|---|
| 55487848 T6 Kassbi (K, Kc) | #4 sûre (122 PV) → rien | laser+flash sur #2 (551), #2 tué au tour 2 (P 0,74) | +28,1 → −54,5 | monde tué −82,6 |
| 55452514 T2 GrosPoivreau (K, Kc) | #5 sûre (520) → rien | stalactite+rockfall sur #3 (1 266), tué au tour 2 (P 0,79) | +156,0 (3 tours) → −160,1 Kc, −446,2 K (2 tours) | Kc : monde tué −200,6 et mondes gardés −335,5 (prime de #3 sur 1 266) |
| 55451727 T3 GrosPoivreau (Kc) | #3 P 0,89 (634) → rien | destroyer+rockfall sur #5 (843), tué au tour 2 (P 0,79) | +273,4 → −7,4 | monde tué −280,8 |
| 55451518 T10 GrosPoivreau (K, Kc) | #5 sûre (387) → P 0,15 sur #1 (703) | hache × 2 sur #1, puis #5 et #1 au tour 2 (P 0,79) | +50,8 (3 tours) → −50,3 (2 tours) | Kc : monde tué −259,6 (prime de #1 sur 703) |
| 55489073 T2 GrosPoivreau (Kc) | #3 P 0,01 (934 ; 800 dégâts) → rien (520) | b_laser+rockfall, #3 tué au tour 2 (P 0,79) ; a ne le tue pas dans l'horizon | +142,1 → −177,9 | monde tué −320,0 |
| 55528838 T5 GrosPoivreau (K, Kc) | #1 P 0,00 (753 ; 526 dégâts) → rien (439) | destroyer+stalactite, #1 tué au tour 2 (P 0,79) | +68,0 → −76,4 | a et b tuent #1 au tour 2 sur 753 : mondes gardés −173,2 décident |
| 55452064 T7 GrosPoivreau (K, Kc) | #3 P 0,84 (439, dernier poireau) → rien (242,6 + régénération) | destroyer + régénération, #3 tué au tour 2 (P 0,79) | +93,3 (3 tours) → −3,9 (2 tours) | Kc : soin −294,5 (déjà en v40) contre monde tué +223,5 ; prime de b au tour 2 : 336 → 439, de a (monde raté, 161 PV) : 161 → 439 [déduit] |

**Type 2 — le monde raté compte à poids plein (10 tours).** Après une mise à mort incertaine (chance P), l'enchaînement continue dans le monde
raté (lecture prudente) avec un poids 1. Le prototype y retue la même cible (mon étape du tour 2, ou le tour simulé de mes bulbes en K) et
recompte sa prime sur tous ses PV réels, alors qu'elle n'y survit qu'à la chance 1 − P. Il préfère alors un combo moins sûr au tour joué.

| Combat, tour, poireau (variante) | Mise à mort v40 → prototype | Chaîne b du prototype | a − b, v40 → prototype | Terme |
|---|---|---|---|---|
| 55487850 T9 Kassbi (K, Kc) | #3 sûre (192) → P 0,97 | laser + protéine ; stalactite sur #3 au tour 2 (89 PV restants, prime 192) | +63,7 → −81,4 | monde tué −129,6 |
| 55489074 T4 GrosPoivreau (Kc) | #8 sûre (350) → P 0,87 | iceberg + vaccin ; rockfall sur #8 au tour 2 (3 PV, prime 350) | +100,6 → −23,7 | monde tué −166,1 |
| 55528911 T17 Kassbi (K, Kc) | #4 sûre (125) → P 0,51 | flash ; flash sur #4 au tour 2 (4 PV, prime 125) | +53,5 → −4,0 | monde tué −57,5 |
| 55451887 T3 AIcoleek (K, Kc) | #3 sûre (373) → P 0,90 | laser+flash ; rockfall sur #3 au tour 2 (142 PV, prime 373) | +55,5 (3 tours) → −26,9 (2 tours) | monde tué −451,6 |
| 55452107 T4 Kassbi (K, Kc) | #3 sûre (211) → P 0,78 | épée + protéine ; flash sur #3 au tour 2 (41 PV, prime 211) | +76,8 → −20,5 | monde tué −97,3 |
| 55451909 T4 GrosPoivreau (K) | #5 sûre (544) → P 0,55 | destroyer+rockfall ; rockfall sur #5 au tour 2 (140 PV, prime 544), suite sur #3 | +195,0 → −33,9 | prime −310,5 |
| 55528910 T25 Kassbi (K) | #8 sûre (126) → P 0,42 | flash + protéine ; mes bulbes tuent #8 dans le monde raté (prime 126) | +10,8 → −110,8 | tour de mes bulbes −121,6 |
| 55451801 T3 GrosPoivreau (K) | #5 sûre (645) → P 0,98 | destroyer+stalactite ; mes bulbes tuent #5 (prime 645) | +208,3 → −795,5 | tour de mes bulbes −1 136,1 |
| 55452509 T3 GrosPoivreau (K) | #4 sûre (255) → P 0,99 | hache + vaccin ; mes bulbes tuent #4 (prime 255) | +22,5 → −231,4 | tour de mes bulbes −253,9 |
| 55452512 T5 GrosPoivreau (K) | #4 sûre (479) → P 0,44 | destroyer+rockfall ; mes bulbes tuent #4 (prime 479) | +238,3 → −212,6 | tour de mes bulbes −450,9 |

« Tour de mes bulbes » : écart hors des étapes sur la même chaîne (55452512 T5 : 99,2 → 550,1), absent de Kc [déduit : seul `bulbValue` y
change]. Le défaut du type 2 existe déjà en v40 ; il y est petit, car la prime y porte sur les PV que le monde raté laisse [déduit].

### Correction de valeur proposée (pour la fiche suivante)

1. **Type 2, poids du monde raté.** Terme : prime et dégâts, aux tours suivants, d'une cible qu'une étape tue au jet incertain. Valeur
   actuelle : 1 (l'état suivant est le monde raté, compté en entier). Valeur proposée : 1 − P de l'étape qui la vise (P au tour joué, c_k × P
   ensuite), la chance que la cible vive encore [déduit : calcul de probabilité, aucune constante nouvelle]. Donnée qui la vérifie : archive
   v15 à v39, tours joués avec 0 < P < 1 et la même ligne au combat : cible vivante au début de notre tour suivant, contre 1 − P, par tranche de
   P ; moindres carrés, validation croisée par version (P calibrée au tour joué, c_k mesuré par la 188). Lieux : état suivant d'une étape à
   chance (`BeamNext.nextState`), tour simulé de mes bulbes.
2. **Type 1, base de la prime.** Terme : monde tué d'un tour simulé sur une cible frappée avant. Ni la base de la v40 (dégâts du tour qui tue)
   ni celle du prototype (PV au tour réel) n'est mesurée. Valeur à mesurer : ce que vaut la mort d'un ennemi, c'est-à-dire les PV qu'il n'ôtera
   plus à mon équipe après sa mort, au-delà de l'horizon (dans l'horizon, la défense et `spared` les comptent déjà). Donnée : archive v15 à v39,
   tours où un ennemi meurt et tours voisins où il vit : PV perdus par mes poireaux et bulbes aux tours suivants, régressés par moindres carrés
   sur la part du mort dans le danger de nos cases et sur ses PV ; validation croisée par version (comme le 0,123 × part de la 185 pour les
   alliés). Attendu [supposé] : un coefficient des PV proche de 0. La prime prendrait cette base, indépendante des PV et du tour qui les retire
   (le but de la 177) ; les niveaux `KILL` gardent leurs valeurs.
3. **Ordre** : type 2 d'abord (défaut présent en v40), puis la base mesurée, puis rejouer la 177 en Kc (K ajoute 4 pertes par le tour simulé
   de mes bulbes).

Outils et sorties (scratchpad, dossier `f177v40`, à copier dans `refactoring/sondes/`) : `protoK.py` (prototype K ; `--core` : Kc),
`prototype-K-v40.patch`, `prototype-Kc-v40.patch`, `mkbuild.sh`, `benchside.sh`, `beamdump.py` et `dumpturn.mjs` (vidage des faisceaux),
`showdump.py`, `decomp.py`, `pair.sh`, `lost.sh`, `cls.py`, `expkills.py`, `killsplit.py`, `lmturns.py`, `merge.py` ; `bench-K.jsonl`,
`bench-Kc.jsonl`, `lm.jsonl`, `lost.txt`.
