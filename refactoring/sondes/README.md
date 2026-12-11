# Sondes de l'étude

Scripts écrits par les vérificateurs pendant l'étude du 29 novembre 2026, gardés parce que plusieurs fiches partent d'eux
(04 : `modele-ennemi/scripts/replay.mjs` ; 05 : `accesseurs-ops/`).

- **Non maintenus, non testés.** Ils ne font pas partie de `npm test`.
- **La plupart ne tournent pas tels quels.** Ils importent des aides, des données dérivées (`rows.pkl`, `turns.pkl`,
  `danger_rows.json`) ou une copie de `dist/` qui ne sont gardées qu'en partie. Les lire comme la description exacte d'une
  mesure, et les réécrire au besoin. Seul `victoire/killprob.mjs` est autonome.
- Certains écrivent un fichier à côté d'eux : les lancer depuis une copie hors du dépôt.
- **Chemins absolus à adapter.** Ils pointent vers le répertoire de travail de l'étude, qui n'existe plus : remplacer par le
  dépôt (`dist/` compilé, `LWGarden/Data/` pour les combats).
- Beaucoup tournaient sur une **copie modifiée de `dist/`** (variantes d'un correctif) : la copie n'est pas gardée, la fiche
  correspondante décrit le correctif.
- Un script cité dans une fiche et absent ici n'a pas été conservé.
- Les fichiers `.py` lisent l'archive des combats ; les `.mjs` rejouent une décision sur le code compilé.

| Dossier | Sert à |
|---|---|
| `victoire/` | Refus de mise à mort, probabilité de tuer (`killprob.mjs`), comparaison de variantes (`compare.mjs`) |
| `plan-jete/` | Plans jetés comme « ne fait rien », comparaison livre contre repli |
| `boucliers-degats/` | Boucliers par coup, danger prévu contre dégâts subis |
| `modele-ennemi/` | Rejeu de 4 800 tours (`scripts/replay.mjs`), recharges, PT et PM ennemis |
| `tours-simules/` | Prévision des tours 2 et 3, éclaireur d'approche (`patch-scout.mjs`), suite avec le même item |
| `equipe-protocole/` | Plan périmé, collisions, élection, ligne de vue d'un plan d'allié |
| `bulbes-compteur/` | Compteur d'opérations d'un tour de bulbe, protéines suivies de dégâts |
| `budget-recherche/` | Statistiques d'opérations par tour, variantes de largeur du faisceau |
| `accesseurs-ops/` | Modèle de coût en opérations (`instrument.mjs`, `vworld.mjs`, `replay_turn.mjs`) |
| `heuristiques/` | Règles à seuil hors du score : seuil de PV des boosts, approche passive, coffre, salutation |

À supprimer avec le dossier `refactoring/` quand le plan est soldé.
- `grospoivreau-v32/` (6 décembre, stratège, fiches 175 à 177) : rejeu instrumenté des combats de GrosPoivreau (`replay.mjs`, build de
  `fc603c3` patché par `instr-BookBeam.js.patch`), tours propres (`clean.py`), variantes (`mkvar*.py`, `runvar.sh`). Chemins du scratchpad
  de la session d'origine, à adapter.
- `bulbes-ennemis/` (6 décembre, stratège, fiches 323 et 324) : tours inactifs de nos bulbes reconstruits depuis `fight.json` (`recon.py`,
  `enemybulb.py`, `replay_json.mjs`, `batchvar.py`).
- `v33/` (7 décembre, stratège, fiches 325, 176, 177) : combats de la version 33 ; indicateurs des fiches 324 et 175 (`bulbes/ind324.py`,
  `ind175.py`), tours inactifs des bulbes et objectifs exécutés (`bulbes/idle33b.py`, `bulbes/objexec.py`), rejeu de variante des tours de
  bulbe (`rep2.mjs`, `runvar.py`, `cmpvar.py`, `instr.patch`), mesures de GrosPoivreau (`gpmetrics.py`) et de PsyKeDiLeek (`psy.py`).
- `vie-simulee/` (7 décembre, développeur de la fiche 176, reprise par les fiches 177 et 178) : vie prévue au tour 2 contre vie réelle
  (`fit.py`, `dumps.py`, `groups.py`, `variant.py`), régime létal (`lethal.py`), banc avant/après avec plan non retenu par tour validé
  (`bench176.mjs`, `run-fight.mjs`, lu par `analyse.py`, coût `ops.py`), rejeu d'un tour (`turn.mjs`, `rl.mjs`) et enchaînements sondés
  (`chain.py`, sur un dump `BEAM_DUMP`). Chemins du scratchpad de la session d'origine, à adapter. `analyse.py` ne lit pas une ligne
  `[Book] chosen` qui porte un tir sur un allié (`allies …`) : `brief-176/recount.py` la relit.
- `brief-176/` (7 décembre, stratège, fiches 176, 178 et suites) : décomposition d'un enchaînement terme par terme (`dec.py`, `dec_lib.py`,
  `levels.py`, `compare.py`, `short.py`, `table.py`), rejeu d'un tour arrêté et vidage du faisceau (`probe2.mjs`, `fulllines.mjs`), recompte du
  banc (`recount.py`, `split.py`), seuil létal du tour 2 sur deux mondes (`twoworld.py`), lots (`runall.sh`, `runvar.sh`, `turns.txt`).
  Builds instrumentés non conservés (patchs du vidage à refaire). Chemins du scratchpad de la session d'origine, à adapter.
- `survie-178/` (7 décembre, développeur de la fiche 178) : variantes de survie aux tours simulés (`variant.mjs` : B référence, M survie
  multipliée, O règle « une fois », MB bulbes), banc et lecture (`bench178.mjs`, `run-fight.mjs`, `ana178.py`), tours repères sur la mémoire
  réelle (`landmarks.sh`, `probe.mjs`, `fulllines.mjs`), test unitaire préparé non lancé (`unit-test-draft.mjs`). Chemins du scratchpad, à adapter.
- `faisceau-180/` (7 décembre, développeur de la fiche 180) : variantes de sélection du faisceau (`variant.mjs`, `patch-variant*.py` : A diversité
  par tour 1, S étapes classées sur ce qu'elles ajoutent au nœud, D jamais unanime, W une copie finie par tour 1, retenue ; vidage du faisceau), banc et lecture (`bench180.mjs`,
  `run-fight.mjs`, `ana180.py`, `band.mjs`), coût (`opsana.py`, `opsleek.py`, `journal-stats.mjs`), tours repères (`landmarks.sh`, `probe.mjs`,
  `lmsum.py`). Chemins du scratchpad, à adapter.
- `bulbes-inactifs/` (7 décembre, orchestrateur et stratège) : taux d'inactivité de nos bulbes par version (`taux.py`), reconstruction
  des tours de bulbe et tir possible ou non (`recon.py`, `classify.py`), rejeux du livre du bulbe et grille de poids (`probe.mjs`,
  `probe_grid.mjs`, `patch_bulb.py`, `patch_grid.py`, `runall*.sh`), causes et questions de la 325 (`bcause.py`, `q1b.py`, `budget.py`,
  `anal_grid2.py`). Chemins du scratchpad, à adapter.
- `decoupage-182/` (7 décembre, développeur de la fiche 182) : rejeu complet avant/après de tous les tours, poireaux et bulbes, combats
  d'équipe compris, journal et actions comparés, hasard à graine fixe (`compare-all.mjs`, `run-fight-all.mjs`) : ce que le banc officiel ne
  compare pas. Chemins du scratchpad, à adapter.
- `bulbes-distance/` (7 décembre, stratège) : pourquoi nos bulbes sont hors de portée : répartition moment, approche, case (`split2.py`),
  moment et contact prévu de l'invocation (`timing.py`, `moment.py`, `moment_cmp.py`, `probe_moment.mjs`), approche du bulbe et variantes
  (`walk*.py`, `hold.py`, `probe_dist.mjs`, `probe_lifec.mjs` : la vie lit le contact, `probe_focus.mjs`), `patch_dist.py`, `run_*.sh`.
  Chemins du scratchpad, à adapter.
- `prime-177/` (7 décembre, développeur de la fiche 177) : prototype de la prime de mise à mort (`prototype-177.patch` : variantes K et Kc),
  banc et lecture (`bench177.mjs`, `run-fight.mjs`, `run-fight-all.mjs`, `compare-all.mjs`, `ana177.py`, `sum177.py`, `kills.py` : mises à
  mort gagnées et perdues), tours repères (`landmarks.sh`, `probe.mjs`, `lmsum.py`), lots (`run.sh`, `run2.sh`, `build.mjs`, `index.mjs`,
  `old.mjs`). Chemins du scratchpad, à adapter.
- `prime-177-v40/` (8 décembre, développeur de la fiche 177 relancée) : prototype de la prime porté sur la version 40 (`protoK.py`, `--core`
  pour Kc ; `prototype-K-v40.patch`, `prototype-Kc-v40.patch`), construction et banc d'un côté (`mkbuild.sh`, `benchside.sh`), vidage des
  faisceaux et décomposition terme par terme d'une chaîne (`beamdump.py`, `dumpturn.mjs`, `showdump.py`, `decomp.py`, `pair.sh`, `lost.sh`),
  comptages (`cls.py` corrigés/dégradés, `expkills.py` et `killsplit.py` espérance des mises à mort, `lmturns.py` tours repères, `merge.py`),
  liste des 17 tours perdus (`lost.txt`). Chemins du scratchpad, à adapter.
- `vie-190/` (8 décembre, développeur de la fiche 190) : chance de vie d'une cible ratée ; banc et lecture (`pair190.sh`, `mkbuild2.sh`,
  `type2.py` : les 10 tours de type 2 de la 177, `samecalls.py` : tours aux appels identiques relus, `cutsplit.py`), prototype Kc avec la 190
  (`protoKc190.py`), coût (`opsdiff.py`, `opsdist.py`, `prof190.py`, `proffight.mjs`, `profturns.py`), empreinte de la 165 (`mkprobe165.py`,
  `probe165.mjs`, `cmp165.py`), rejeu sans compteur d'ops (`unl.mjs`, `unlall.sh`, `unldump.mjs`, `unlfilter.py`), un tour (`showturn.py`).
  Autres outils : copies de `cout-186/` et `prime-177-v40/`. Chemins du scratchpad, à adapter.
- `mort-191/` (8 décembre, développeur de la fiche 191) : valeur de la mort d'un ennemi au-delà de l'horizon ; paires décision × ennemi
  (`build191.py`, sur la mesure de `equipe-185/`), PV au début de chaque tour (`list191.py`, `lives191.mjs`), ajustements et validation croisée
  par version (`join191.py`, `desc191.py`, `fit191.py`, `fe191.py`, `horizon191.py` : saut au bord de l'horizon, `boot191.py`, `range191.py`),
  bases comparées (`bases191.py`, `type1.py`), prototype M1 et banc (`protoM.py`, `mkbuild.sh`, `benchside.sh`, `ana191.py`, `turns191.py`),
  lecture d'un faisceau (`peek.py`, `peekdump.py`). Chemins du scratchpad, à adapter.
- `dons-192/` (8 décembre, développeur de la fiche 192) : ce qu'un ennemi donne à son camp au-delà de l'horizon (`gift192.mjs` : soins, vitalité,
  absorption des boucliers, surplus des boosts, action par action ; `join192.py`, `cap192.py`), ajustements et validation croisée par version
  (`fit192.py`, `boot192.py`, `sum192.py`, `bases192.py`), prototype de la base complétée et bancs (b) et (c) sur la 190 (`proto192.py`,
  `mkbuild192.sh`, `benchside192.sh`, `same192.py`, `pair192.sh`, `dumpturn.mjs` modifié). Chemins du scratchpad, à adapter.
- `base-193/` (8 décembre, développeur de la fiche 193) : banc de la base mesurée de la prime (`mkbuild193.sh`, `benchside193.sh`,
  `pair193.sh`, `opsdiff.py`), empreinte de la 165 graine par graine (`seeds165.py`), fixture et rejeu de 55487843 T4 (`make_fixture.py`,
  `replay843.mjs`, `turnlines.mjs`, `lives.py`, `showdiff.py`), édition des textes `KILL` et des docs (`killtexts.py`, `killrow.py`,
  `obsdoc.py`, `changelog193.py`). Autres outils : `dons-192/`, `cout-186/`. Chemins du scratchpad, à adapter.
- `cout-194/` (8 décembre, développeur de la fiche 194) : profil par fonction et par niveau (`run194.mjs`, `prof194.py`, `prof194t.py`,
  `ana194.py`), comparaisons (`cmp194.py` : ops, pics, niveaux sautés, profondeur, COUPURE par poireau ; `nodes194.py`, `firstdiff.py`,
  `skips.py`), garde par parent estimée contre réelle (`run194g.mjs`, `mkrun194g.py`, `guard40.sh`, `guardbench.sh`, `guard194.py`,
  `guardalt.py`), un test sur un build (`eqrun.sh`). Chemins du scratchpad, à adapter.
- `victoire-195/` (8 décembre, développeur de la fiche 195) : prototype W du monde gagné (`w195.patch`, tests et fixture non commités dans
  `keep/`), victoires tentées par tranche de P (`wins195.py`), corrigés et dégradés (`fixbad195.py`), tentatives écartées des journaux réels
  (`winscan.py`), empreinte 165 graine par graine (`subsets165.mjs`, `subsets165d.mjs`), banc (`mkbuild.sh`, `benchside.sh`, `pair.sh`).
- `convoitise-198/` (10 décembre, développeur de la fiche 198) : build instrumenté (`mkbuild198.sh`), banc d'équipe sur des combats
  copiés (`benchside198.sh`, variables `SCRATCH`, `WORKTREE`, `FIGHTS`), comparaison tour par tour et plans portant une puce (`cmp198.py`).
- `poison-196/` (10 décembre, fiche 196) : build instrumenté et les deux bancs (`mkbuild196.sh`, `runall196.sh`), tours létaux, chances et
  dernier tour avant une mort (`lethal196.py`), étapes choisies de deux côtés (`turns196.py`), rejeu d'un tour avec les effets sur moi
  (`replay196.mjs`), fixture d'un combat (`make_fixture.py`).
- `base-197/` (10 décembre, fiche 197) : force d'un ennemi lue sur son équipement (`cap197.py`), ajustements hors version et rééchantillonnage
  par combats (`fit197.py`, `robust197.py`, `jump197.py`, `bins197.py`, `groups197.py`, `weak197.py`, `levels197.py`), balayage de la base
  sur un tour (`sweep197.sh`), décomposition d'une chaîne (`decomp.py`), morts (`deaths.py`), build (`mkbuild197.sh`).
- `carte-199/` (10 décembre, fiche 199) : profil par fonction et par niveau (`run194.mjs`, `profsum.py`, `proftop.py`, `heavy.py`), coût de la
  zone de saut (`leapcost.mjs`), comparaison de deux bancs (`cmp199.py`, `tot199.py`, `budget199.py`, `show199.py`, `linediff199.py`),
  journaux réels (`turns199.py`), banc filtré (`bench186.mjs` : LEEKS, TEAM, MAXOPS), builds (`mkbuild199.sh`, `benchside199.sh`).
- `vise-200/` (10 décembre, fiche 200) : banc et phases du faisceau (`benchside200.sh`, `phases200.py`, `turn200.py`, `casts200.py`,
  `peek200.py`, `dbg1.mjs`) ; `prototype/` : le lancer visé non livré (`wip-200.patch`, `BeamAimedBoost.ts.proto`, son test), repris par la 202.
- `antidote-201/` (10 décembre, fiche 201) : rejeu d'un tour avec l'antidote (`replay201.mjs`), bancs (`runall201.sh`, `runv43.sh` : échantillon
  v43 riche en poison), antidotes et morts (`ana201.py`, `deaths201.py`), ops du poison (`opspois201.py`), mises à mort changées (`killdiff201.py`).
- `vise-202/` (10 décembre, fiche 202) : forme moins chère du lancer visé, non livrée (`wip-202.patch`, `prototype/`), profondeur et phases
  (`depth202.py`, `split202.py`, `cutturns202.py`, `work202.mjs`), tours du banc v33-v39 changés (`diff3339.py`, `cutlines3339.py`), `proof202.sh`.
- `budget-203/` (10 décembre, fiche 203) : tours perdus à 1 M dans les journaux (`turns203.py`, `sum203.py`, `units203.py`, `overshoot203.py`,
  `interrupted203.py`), part de la carte par moindres carrés et validation croisée (`split203.py`, `variant203.py`, `runsplit203.sh`),
  bancs (`mkbuild203.sh`, `benchside203.sh`, `runall203.sh`, `diff203.py`, `show203.py`), fixture (`make_fixture203.py`).
- `poison-204/` (10 décembre, fiche 204) : bancs et fusion des côtés (`mkbuild204.sh`, `runside.sh`, `merge204.py`, `merge204b.py`), écarts de
  poison, létaux, coupures et ops (`poisdiff204.py`, `lethdiff204.py`, `cutdiff204.py`, `opsdiff204.py`, `opsdist204.py`, `opspois204.py`,
  `phases204.py`), note sans étape contre étape construite (`chkfast.py`, `chkrun.mjs`), sondes d'un tour (`probe339.mjs`, `pf204.py`, `pfrun.mjs`).
- `tickets-101-103/` (11 décembre, orchestrateur) : `reach.mjs <combat> <tours> <PM>` (cases atteignables avec et sans nos alliés, voisins,
  entités) et `sweep.mjs <depuis ISO> <v=ISO,…>` (par version : tours à 0 PT, tours bouchés par les alliés, motifs « lethal » du journal) ;
  lisent `KASSBI_FIGHTS` (défaut `LWGarden/Data/hq-fights`).
- `route-328/` (11 décembre, développeur de la fiche 328, plus `kills.mjs` de l'orchestrateur) : rejeu des tours du chef et de ses bulbes
  sur plusieurs builds (`runner.mjs`, `seq.mjs` : `WORKTREE` = dépôt du build), analyses A contre D (`analyse2.mjs`, `t1.mjs` : tours 1
  changés, `costs.mjs`, `cuts.mjs` : ops et coupures, `kills.mjs` : mises à mort et victoires perdues ou gagnées).
- `cibles-326/` (7 décembre, développeur de la fiche 326) : banc des tours de bulbe avant/après (`bulb-bench.mjs`, `bulb-jobs.mjs`, `jobs.sh`,
  `versions.mjs`, `analyse.py` : tirs sur invocations et sur poireaux, inactifs devenus tirs), cibles comptées (`counted.py`, `inspect_items.py`),
  rejeu d'un tour (`turn.mjs`), coût (`instrument.mjs`, `run-all-ops.mjs`), fixture (`make_fixture.py`). Chemins du scratchpad, à adapter.
- `ordre-327/` (7 décembre, développeur de la fiche 327 et orchestrateur) : banc des tours de bulbe A (fb8cd00) / B (3561f0d) / C (327) avec
  les outils de `cibles-326/` (`build.mjs` : builds instrumentés), lecture des ordres (`calls.py`, `diag.py`, `objflip.py` : objectifs
  changés, `pair.py`, `probe.py`, `show.py`), mises à mort prévues par build (`kills.py`), variante C2 non gardée (`variante-c2.diff` : part du
  danger lue sur toute la zone). Chemins du scratchpad, à adapter.
- `contact-183/` (7 décembre, développeur de la fiche 183) : mesure du contact d'un bulbe par version, moindres carrés et validation croisée
  (`contact_data.py`, `fit*.py`, `groups.py`, `table.py`, `scan.py`), rejeu complet v33 à v35 avant/après et lecture (`run183.mjs`,
  `run183l.mjs`, `cmp183.mjs`, `instr.mjs`, `ana183.py`, `ana183b.py`), tours repères (`probe.mjs`, `trial.mjs`, `make_items.py`), empreinte de
  la 165 et combats d'équipe (`fp/`). Chemins du scratchpad, à adapter.
- `fraction-179/` (7 décembre, développeur de la fiche 179) : fraction de perte de nos bulbes mesurée sur l'archive (`extract.mjs`, `fit.py`),
  deux mondes du bulbe (`worlds.py`), `BULB_DEATH` remesurée (`deathfit.py`), banc complet avant/après (`bench.sh`, `run179.mjs`,
  `cmp179.mjs`, `instrument.mjs`), lecture (`ana179.py`, `before179.py`, `extra179.py`, `leeks179.py`, `kills179.py` : mises à mort perdues ou
  gagnées avec les lignes choisies), repère (`probe.mjs`, `make_fixture.py`). Chemins du scratchpad, à adapter.
- `coup-de-grace-184/` (7 décembre, développeur de la fiche 184) : décomposition d'un tour de bulbe terme par terme avec les parts du danger
  par ennemi (`instr184.py` : build instrumenté, journal complet du bulbe et quota levé ; `dec184.py`), ce que fait ensuite un ennemi épargné
  (`after.py`), lancers sur poireaux et invocations (`casts184.py`). Outils de base : `fraction-179/`, `brief-176/`. Chemins du scratchpad, à adapter.
- `signaux-39/` (7 décembre, orchestrateur) : signaux rouges en combat réel par version et par équipe (`signaux.py` : tirs des bulbes
  sur poireaux et invocations, mises à mort, pics d'ops, COUPURE, erreurs de chargement ; `versions39.py`), et au rejeu à état égal de deux
  versions avec le banc de `cibles-326/` (`kills_ab.py` : mises à mort prévues et lancers sur poireaux changés). Chemins du scratchpad, à adapter.
- `chance-119/` (8 décembre, développeur de la fiche 119) : banc à plusieurs côtés sur la copie de celui de la 180 (`bench119.mjs`,
  `run-fight119.mjs`, crochet `__chosen119` posé par `hook.py`, lancements `run1.sh`, `run-177.sh`), mises à mort au tour joué, chances P
  et étapes won à P < 1 (`ana119.py`, `ana2.py` côtés nommés, `won.py`), coût modélisé (`instr.mjs`, `run-cost.sh`, `cost.py`, `opscmp.py`),
  sonde d'un tour (`probe.mjs`). Chemins du scratchpad et du worktree de la fiche, à adapter.
- `equipe-185/` (8 décembre, développeur de la fiche 185) : mesure de ce qu'un ennemi vivant inflige à nos autres entités contre sa part du
  danger (`meas185.mjs`, `drive185.mjs`, `fit185.py` moindres carrés et validation par version, `perv185.py`) ; banc de tous les tours à
  plusieurs côtés (`bench185.mjs`, `run185.mjs`, `build.mjs`, `hook.py`, `instr.mjs`, `benchfinal.sh`), mises à mort, lancers des bulbes,
  coût et COUPURE (`ana185.py`, `opsdiff185.py`), chance de mort (`death185.py`), rejeu d'un tour (`dumpturn.mjs`, `rep3.py`). Chemins du
  scratchpad, à adapter.
- `cout-186/` (8 décembre, développeur de la fiche 186) : banc d'un côté et profils par fonction (`benchside.sh`, `benchprof.sh`, `mkbuild.sh`,
  `bench186.mjs`, `run186.mjs`, `one186.mjs`, `prof186.py`, `profana.py`, `profcmp.py`, `turnops.py`, `budgetdiff.py` : tours changés par le
  budget), calibration de P contre les morts réelles (`calib.py`, `chainhook.py`, `realturns.mjs`), lectures de P par rapport dégâts / PV
  (`diag186.py`, `diagana.py`), lancers des bulbes (`bulbcast.py`), décomposition (`dec186.py`, `instr186.py`). Chemins du scratchpad, à adapter.
- `garde-187/` (8 décembre, développeur de la fiche 187) : lignes COUPURE par côté et par motif (`cuts.py`, `cutdiff.py`), ops par tour entre
  bancs (`cmpturns.py`, `turns2.py`), profil par ligne de code (`instrument-lines.mjs`, `instr-lines.mjs`, `lineana.py`, `linecmp.py`,
  `fncmp.py`), lectures de la chance de tuer et de sa borne (`diagk.py`, `kana.py`), rejeu (`run187.mjs`). Chemins du scratchpad, à adapter.
- `certitude-188/` (8 décembre, développeur de la fiche 188) : calibration des mises à mort prévues aux tours simulés contre les morts réelles
  (`calib.py`, `realturns.mjs`), validation croisée par version du facteur c_k (`cv188.py`), banc et écarts (`ana188.py`, `beamdiff.py`),
  rejeu d'un tour (`one188.mjs`, `replay810.mjs`), profil (`profk.py`). Chemins du scratchpad, à adapter.
- `garde-189/` (8 décembre, développeur de la fiche 189) : coût d'un parent du faisceau en log, moindres carrés et validation par version
  (`fit189.py`, `fitpair.py`, `pred189.py`), événements de la garde (`diag189.py`, `run189.mjs`), niveaux, motifs de COUPURE, pics, ops jetées
  et profondeur (`ana189.py`, `levels.py`, `motifs.py`, `peaks.py`, `waste.py`, `depth.py`), empreintes (`samefp.py`). Chemins à adapter.
