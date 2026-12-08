---
id: "192"
titre: "Ce qu'un ennemi donne à son camp au-delà de l'horizon (soins, boucliers, boosts) : la valeur de sa mort complétée, rejouée sur la 190"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [177, 185, 190, 191]
parallele_avec_precedente: non
autres_couloirs: [EQP]
decision_eleveur: a-prendre
etat: fait
---
# 192 · Ce qu'un ennemi donne à son camp au-delà de l'horizon : la valeur de sa mort complétée, rejouée sur la 190

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Non : complète la mesure de la 191, sur l'état qui porte la 190. |
| Dépend de | 177 (mesure sur la v40), 185 (mesure des alliés), 190 (chance de vie, intégrée), 191 (valeur de la mort, mesurée) |
| Couloir | FSC — faisceau, score et coût de la recherche (invocations ennemies de soutien : EQP) |
| Priorité | P1 (8 décembre : la 191 laisse non mesuré ce qu'un ennemi donne à son camp sans frapper ; décision de l'orchestrateur : compléter avant de poser la question à l'éleveur) |
| Taille | M |
| Agents | `developpeur` (mesure) |

Avant de commencer : lire `refactoring/CONTRAT.md`, les sections « Mesure » des fiches 177 et 191, et la fiche 190. **Aucun code dans `src/`** :
la fiche présente une mesure. La base de la prime change le sens des niveaux `KILL` lus par HQ : l'éleveur décide ensuite, sur ces chiffres.

## Ce qui est établi

- **191** (mesuré, archive v15 à v39) : au-delà de l'horizon, la mort d'un poireau ennemi qui n'est pas le dernier épargne ≈ 160 + 0,19 × sa
  part du danger de nos cases (saut des presque morts, 6 versions sur 7) ; une invocation ennemie n'ôte presque rien (13 PV en moyenne).
  **Non mesuré** : ce qu'un ennemi donne à son camp sans frapper (soins, boucliers, boosts, invocations). Or les bulbes de soutien (fiches 326
  et 327) soignent leur invocateur : c'est ce que leur mort retire, et c'est là que le prototype M1 perd le plus (invocations −21 %).
- **Prototype M1 sur la v40** (191, banc de référence) : 19 mises à mort au tour joué perdues (9 invocations, 8 poireaux, 2 derniers), 7 gagnées,
  espérance −17,55. Sans la 190, que la 191 recommandait de corriger d'abord.
- **190 intégrée** : une cible visée au jet incertain ne vit plus qu'à 1 − P ; les 10 tours de type 2 de la 177 rejouent la mise à mort sûre.

## Travail demandé

1. **Mesurer** sur les mêmes paires que la 191 (archive v15 et plus, poireaux et invocations à part, dernier poireau à part) ce que l'ennemi
   donne à son camp à ses tours j ≥ 3 : PV soignés (à lui-même et aux autres), dégâts absorbés par ses boucliers, et si la donnée le permet
   le surcroît de dégâts de ses boosts. Tous en PV que mon équipe doit ôter de nouveau. Moindres carrés, validation croisée par version ; même
   lecture du saut que la 191 (presque morts au bord de l'horizon) ; dire la forme la plus simple confirmée, ou aucune.
2. **Base complétée** : ôtés à mon équipe + donnés à son camp. Comparer aux bases de la v40 et de la 191 sur les mises à mort de l'archive.
3. **Banc** (prototype hors commit sur l'état d'arrivée, 190 comprise) contre l'état d'arrivée : (b) base complétée pour tous, (c) base
   complétée pour les poireaux ennemis seulement, invocations à la base actuelle. Mises à mort au tour joué gagnées et perdues par sorte de
   cible, espérance, tours changés, corrigés et dégradés, dégâts, lancers des bulbes sur les poireaux et les invocations, ops, COUPURE.
4. **Chaque mise à mort perdue** : décomposer les deux chaînes terme par terme (outils de `sondes/prime-177-v40/`) et dire si la perte est
   voulue par la mesure (cible qui vaut moins que l'autre choix) ou un défaut du modèle.
5. **Présenter** : forme et erreur hors version, le tableau du sens des niveaux `KILL` mis à jour (valeurs inchangées), et la question à
   l'éleveur avec ta recommandation, en une seule question.

## Commits attendus

- Un seul `docs(refactoring): …` : section « Mesure » dans cette fiche (chiffres étiquetés mesuré, déduit, supposé). Aucun code.

## Hors périmètre

- Tout changement de `src/`, `tests/`, `docs/` ; les valeurs des niveaux `KILL` et les profils (choix de l'éleveur) ; la chance de vie (190) ;
  P et c_k ; la courbe de mort d'un poireau et `lossFraction` (session parallèle) ; le repli gelé.

## Critères de fin

- Mesure présentée avec validation croisée par version (ou absence de forme dite) ; banc des variantes (b) et (c) contre l'état d'arrivée ;
  question à l'éleveur rédigée ; `controle.py` sans problème nouveau.

## Mesure (8 décembre)

**Mesure seule, aucun code.** Au-delà de l'horizon, un ennemi donne à son camp autant qu'il nous ôte : un poireau presque mort au bord
de l'horizon donne encore ≈ 275 PV (surtout des soins sur lui-même), une invocation ≈ 67 PV (soins à son invocateur, boucliers, boosts)
[mesuré]. Pour ces dons, aucune forme plus fine qu'une constante n'est confirmée. Base complétée (ôtés + donnés) : **≈ 434 + 0,19 × part**
pour un poireau qui n'est pas le dernier, **≈ 74 + 0,53 × part** pour une invocation [mesuré : somme des deux formes]. Au banc de l'état
d'arrivée, elle gagne des mises à mort au tour joué (espérance +4,4 en (b), +5,1 en (c)) ; le prototype M1 de la 191 en perdait (−17,55,
sur la v40).

### Données (mesuré)

- Mêmes paires que la 191 (15 634 paires, 462 combats v15 à v39), mêmes fenêtres (de son début de tour j au suivant, j ≥ 3), mêmes
  débuts de tour (672 rejeux, 0 désaligné). Les PV ôtés recomptés sont ceux de la 191 sur les 15 634 paires.
- Dons lus action par action en rejouant l'état du banc (`replay-state.mjs`) :
  - soins : actions 103 (soin, vol de vie) et 104 (vitalité). Lanceur : l'entité qui joue ; au début du tour de la cible, avant toute
    action propre, les lanceurs des soins périodiques (types 2 et 57) posés sur elle, au prorata ;
  - boucliers : à chaque coup direct de mon équipe (101, 109) sur son camp, dégâts sans les boucliers qu'il a posés (types 5, 6, 29, 37,
    54) moins dégâts reçus, bornés aux PV de la cible. Moteur : `d −= d × relatif/100 + absolu` ; dégâts avant bouclier relus en
    inversant le coup. Coup entièrement retenu (1 067 dans l'archive) : dégâts estimés par la médiane du même tireur et du même item
    (14 % des PV retenus de l'archive ; 0 chez les poireaux presque morts, 0,5 PV par invocation) ;
  - boosts : surcroît d'un coup direct d'un autre de son camp sur mon équipe, dû à la force (3, 38) et à la puissance (52) qu'il lui a posées.
- Moteur (`Entity.die`, copie du moteur officiel relue) : à sa mort, les effets qu'il a lancés tombent et ses invocations meurent. Ses dons
  futurs partent avec lui.
- **Non mesuré** : surcroît des PT, PM et agilité donnés (il faudrait rejouer le tour sans eux) ; boosts de magie et de science (poison).

### Ce qu'il donne à son camp après l'horizon (mesuré ; moyenne par paire, PV)

| Sorte, au bord de l'horizon | Paires, combats, versions | Ôtés (191) | Soins à soi | Soins aux autres | Boucliers | Boosts | Donnés [IC 95 % par combats] | Hors version |
|---|---|---|---|---|---|---|---|---|
| poireau presque mort (PVh < 150), pas le dernier | 140, 45, 7 | 219 | 161 | 72 | 42 | 1 | **275** [117 ; 507], médiane 114 | 181 à 314 |
| invocation (tous PVh) | 494, 78, 13 | 13 | 4 | 34 | 15 | 14 | **67** [53 ; 80], médiane 36 | 64 à 69 |
| dernier poireau presque mort (à part) | 316, 120, 15 | 238 | | | | | 678 [346 ; 992] | |

- Poireau : 90 % des paires donnent quelque chose. Un combat (55408641, v20 : un soigneur qui survit 30 tours) porte 45 % des dons ;
  sans lui, 163 (médiane 91). Ses invocations ôtent et donnent encore 8 PV (non ajoutés à la base). Bornés aux 6 tours après l'horizon : 197.
- Formes des dons du poireau (RMS hors version ; k/n : versions où la forme bat la constante) : constante 534,1 ; c + a·part 541,3 (0/7) ;
  c + b·PVh 536,5 (4/7) ; c + capacité de soin et de bouclier lue sur son équipement 540,8 (4/7) ; c + dons par tour passés 578,8 (4/7).
  **Aucune forme plus fine que la constante.** Bornés à 6 tours : capacité 244,6 contre 248,0 (5/7), écart trop faible pour conclure.
- Dons de l'invocation : constante 78,9 ; c + a·part 78,5 (8/13, pente −0,15) ; c + b·PVh 78,7 (8/13) : gain < 1 %, la constante.

### Base complétée : ôtés + donnés (mesuré)

| Sorte | Constante (RMS hors version) | c + a·part ajusté sur la somme | Somme des formes (ôtés c + a·part, donnés constante) |
|---|---|---|---|
| poireau presque mort, pas le dernier | 493 (743,9) | 435 + 0,185 × part (750,4 ; 5/7) | **434 + 0,19 × part** (743,3 ; 5/7) |
| invocation | 80 [66 ; 96] (91,0) | 76 + 0,38 × part (90,1 ; 6/13) | **74 + 0,53 × part** (91,5 ; 5/13) |

- Poireau : la somme des formes est la meilleure hors version (5/7) ; intervalle à 95 % de l'ajustement sur la somme : c [158 ; 793],
  a [−0,12 ; 0,81]. Invocation : la part n'est pas confirmée sur la somme (les invocations qui soignent menacent peu) ; la constante 80 vaut
  autant hors version. Le prototype prend la somme des formes, qui garde la part confirmée des PV ôtés (9/13 dans la 191).
- **Mises à mort de l'archive** (à mon tour) : poireau qui n'est pas le dernier (198, part médiane 527) : v40 (ses PV) 281 (médiane 240) ;
  191 : 306 (259) ; **192 : 581 (534)**, × 2,07 ; au-dessus de la v40 dans 91 % des mises à mort. Invocation (257, part médiane 26) :
  v40 202 (147) ; 191 : 49 (21) ; **192 : 116 (88)**, × 0,58 ; au-dessus de la v40 dans 16 %.

### Banc de l'état d'arrivée (prototype hors commit ; mesuré, ops modélisées)

- **Prototype** (sur 6127411, 190 comprise) : `killBaseOf` rend la base complétée dans l'étape et son monde tué, les lectures par classe de
  case, la suite et le raffinement (périmètre Kc, comme M1) ; part lue au tour réel sur ma case et celles de mes alliés. Base actuelle
  gardée pour la cible dont la mort gagne le combat (`wins`), pour un bulbe de soutien (fiche 160 : ni prime) et, en (c), pour les invocations.
  Contrôle : le même prototype qui rend toujours la base actuelle ne change que 2 tours de poireau sur 7 100 (coupures au budget), aucune
  mise à mort.
- Banc de référence : F190b (422 poireaux, combats v33 à v39) ; son build est identique à celui de 6127411.

| | arrivée → (b) base complétée pour tous | arrivée → (c) poireaux seulement |
|---|---|---|
| tours de poireau changés ; corrigés / dégradés (`cls.py`) | 75 ; 32 / 22 | 58 ; 26 / 13 |
| mises à mort au tour joué perdues ; gagnées | 7 (5 invocations, 2 poireaux) ; 12 (4 invocations, 8 poireaux) | 3 (1 invocation, 2 poireaux) ; 8 (poireaux) |
| sûres devenues P ; P devenues sûres | 4 ; 7 | 1 ; 5 |
| espérance des mises à mort au tour joué | +4,40 (−8,83 sur 12 tours, +13,23 sur 20) : poireaux +7,1, invocations −2,8, derniers +0,2 | +5,08 (−3,11 sur 5, +8,19 sur 14) : poireaux +6,1, invocations −1,0 |
| dégâts prévus au tour joué | +580 (+0,12 %) | +389 (+0,07 %) |
| tours de bulbe changés ; lancers des bulbes sur poireaux ; sur invocations | 6 ; 143 = 143 ; 104 → 105 | 4 ; 153 = 153 ; 171 = 171 |
| ops par tour de poireau : moyenne ; pic ; médiane des pics | 4,441 → 4,436 M ; 18,38 M ; 6,446 → 6,447 M | 4,437 M ; 18,38 M ; 6,449 M |
| lignes COUPURE | 5 342 → 5 326 | 5 342 → 5 322 |

### Mises à mort perdues : le terme qui les fait perdre (mesuré, `decomp.py`)

Chaîne a : celle de l'état d'arrivée ; chaîne b : celle du prototype ; écart : variation de (a − b) de l'arrivée au prototype.

| Tour (variante) | Perdu → joué | Écart | Lecture |
|---|---|---|---|
| 55487848 T6 Kassbi (b, c) | invocation #4 sûre (122) → #2 (551) frappé, tué au tour 2 (P 0,74) | b : prime −35,8, monde tué −81,1 ; c : monde tué −81,1 | voulue : base de #4 86 (b) ; de #2 ≈ 546 [déduit, part 588] |
| 55489073 T2 GrosPoivreau (b, c) | tentative P 0,01 sur #3 (934) → même cible, tuée au tour 2 (P 0,79) | monde tué −238,1 | voulue : base de #3 ≈ 758 [déduit, part 1 703], PV restants 464 |
| 55452514 T2 GrosPoivreau (b, c) | #5 sûre (520, part 0) → #3 (1 266) frappé, tué au tour 2 | prime de a 434 au lieu de 520 [déduit] | voulue (#5 ne menace pas) ; comparée à 3 tours dans l'arrivée, 2 dans le prototype |
| 55502050 T30 AIcoleek (b) | invocation #8 P 0,83 (123) → étincelle + vaccin, #8 tuée au tour 2 | monde tué +40,2 → +20,2 | voulue (base de l'invocation sous ses PV) ; profondeur 3 → 2 |
| 55451652 T3 GrosPoivreau (b) | invocation #3 sûre (449) → #1 (1 292), #3 tuée au tour 2 | chaînes absentes des vidages | voulue [déduit : base 74 + 0,53 × part au lieu de 449] |
| 55452005 T11 AIcoleek (b) | invocation #8 sûre (393) → #10 (493) tué au tour 2 | prime −148,1 | voulue |
| 55452070 T7 GrosPoivreau (b) | invocation #4 P 0,87 (193) → #1 (785) | monde tué +170,7 → +107,6 | voulue ; profondeur 2 → 3 |

- Sûres devenues P (b) : 55489062 T4 (#5, 520 : la base passe à 461 ; l'arrivée ne voit qu'un tour, le prototype deux), 55528910 T25 et
  55528911 T6 (invocations de 126 et 125 PV, bases 86 et 99 : protéine ou bulbe à la place), 55451518 T10 (invocation #5, 387 → 140 ;
  tentative P 0,15 sur le dernier poireau). En (c) : 55489062 T4 seul.
- **Aucune perte n'est un défaut du modèle** : chacune vient de la base mesurée (invocation qui vaut moins que ses PV, poireau menaçant qui
  vaut plus que ses PV restants). Cinq se comparent à des profondeurs différentes (coupure au budget) : leur écart mêle les deux.

### Sens des niveaux `KILL` avec la base complétée (valeurs inchangées, choix de l'éleveur)

Prime = `w.kill` × part tenue × base, au poids du tour et à la chance de la mise à mort, comme aujourd'hui. Le niveau devient le prix d'un
PV que l'ennemi tué n'ôtera plus à mon équipe ou ne donnera plus à son camp après les 3 tours simulés. Prime de la mise à mort médiane de
l'archive [déduit], entre parenthèses la v40 :

| Niveau | Poireau médian (base 534) | Invocation médiane (b : base 88) | `@simple` proposé (≤ 90 caractères) |
|---|---|---|---|
| groupe | | | À quel point il compte ce qu'un ennemi tué ne fera plus : coups sur nous, soins aux siens. |
| nul 0 | 0 | 0 | Ne compte pas ce qu'un ennemi tué aurait fait après les 3 prochains tours. |
| faible 0,2 | 107 (48) | 18 (29) | Compte un peu ce qu'un ennemi tué ne fera plus ensuite (coups, soins, boucliers). |
| normal 0,5 | 267 (120) | 44 (74) | Compte à moitié ce qu'un ennemi tué ne fera plus ensuite (coups, soins, boucliers). |
| fort 1 | 534 (240) | 88 (147) | Compte en entier ce qu'un ennemi tué ne fera plus ensuite (coups, soins, boucliers). |
| prioritaire 2 | 1 068 (480) | 176 (294) | Compte double ce qu'un ennemi tué ne fera plus ensuite : achever passe avant tout. |

En (c), l'invocation garde la base actuelle (147 au niveau fort) et le sens actuel.

### Question à l'éleveur

La prime de mise à mort doit-elle prendre la base complétée, ce qu'un ennemi tué n'ôtera plus à mon équipe et ne donnera plus à son camp
après les 3 tours simulés (≈ 434 + 0,19 × sa part du danger de nos cases pour un poireau qui n'est pas le dernier ; ≈ 74 + 0,53 × part
pour une invocation ; dernier poireau inchangé), à la place des PV qu'ôte le tour qui tue ? (a) non, base et sens actuels ; (b) oui pour
toute cible ; (c) oui pour les poireaux ennemis, invocations à la base actuelle.

- Chiffres : au niveau fort, la prime du poireau tué médian passe de 240 à 534, celle de l'invocation médiane de 147 à 88 en (b). Banc de
  l'état d'arrivée : (b) 7 mises à mort au tour joué perdues, 12 gagnées, espérance +4,4 ; (c) 3 perdues, 8 gagnées, +5,1. Toutes les
  pertes viennent de la base mesurée ; aucune variante ne respecte « aucune mise à mort immédiate perdue ».
- Recommandation : **(b)**, en version candidate jugée sur des combats (taux de victoire, durée, mises à mort au tour joué). La mesure est
  la plus nette pour les invocations (67 PV donnés, intervalle [53 ; 80]) ; celle des dons d'un poireau est large ([117 ; 507], un combat
  pèse 45 %). Si l'éleveur veut garder les mises à mort d'invocations de la v40, (c) : le meilleur banc, le plus petit changement.

Outils (scratchpad, dossier `f192`, à copier dans `refactoring/sondes/`) : `gift192.mjs` (dons par action), `join192.py` (dons par paire),
`cap192.py` (capacité lue sur l'équipement), `fit192.py`, `boot192.py`, `sum192.py`, `bases192.py`, `proto192.py` (prototypes b, c et
contrôle), `mkbuild192.sh`, `benchside192.sh`, `same192.py`, `pair192.sh`, `dumpturn.mjs` ; sorties `gifts.jsonl`, `pairs4.jsonl`,
`bench-B.jsonl`, `bench-C.jsonl`, `bench-Z.jsonl`, `lostB.txt`, `lostC.txt`.
