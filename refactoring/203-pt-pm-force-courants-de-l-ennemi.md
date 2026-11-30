---
id: "203"
titre: "PT, PM et force de l'ennemi : la valeur courante moins les boosts qui expirent"
couloir: ENN
priorite: P1
moteur: fable
reflexion: high
taille: M
depend_de: [201]
parallele_avec_precedente: non
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 203 · PT, PM et force de l'ennemi : la valeur courante moins les boosts qui expirent

| | |
|---|---|
| Moteur | **Fable** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (202) | Non : même couloir, une fiche à la fois. |
| Dépend de | 201 |
| Débloque | aucune |
| Couloir | ENN — Modèle de l'ennemi et carte de danger (`src/Classes/Context/`, `src/Brain/TurnObservation.ts`) |
| Priorité | P1 — à faire d'abord |
| Taille | M (une journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Les PT et PM d'un ennemi sont pris au plus grand jamais vu : un boost expiré reste compté à vie et une entrave est ignorée (exactitude 80,8 % sur les PT). La valeur courante moins les boosts qu'il s'est lancés et qui expirent donne 99,3 %.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

Chemins abrégés : `EnemyMemory.ts`, `EnemyProfile.ts`, `EntityProfile.ts`, `ShotPlan.ts` et `ThreatMap.ts` sont sous `src/Classes/Context/`, `BookBeam.ts` et `AllySupport.ts` sous `src/Classes/Plannification/`, `TeamPlans.ts` sous `src/Team/`. Les combats cités sont dans `LWGarden/Data/fights/<id>/`.

### Constat 1 — confirmé avec corrections, gravité moyenne, effort M

Source : vérification « modele-ennemi », verdict 2 ; constats d'audit : observation-4, carte-danger-3.

**Ce qui est établi.**

- La mémoire prend les PT et les PM d'un ennemi au plus grand `entity.tp` et `entity.mp` jamais lus : `maxTpSeen` (`EnemyProfile.ts` ligne 72) et `maxMpSeen` (`EntityProfile.ts` ligne 18). L'hypothèse écrite dans les commentaires est que ces valeurs peuvent être ses restes.
- Cette hypothèse est fausse. Dans le moteur, la fin du tour remet à zéro les PT et PM dépensés (`Entity.endTurn`). Hors de son tour, `tp` et `mp` d'une entité valent donc ses totaux courants.
- Le maximum garde donc à vie un boost expiré, et il ignore toute entrave.
- La force lue (`enemy.strength`, `EnemyMemory.ts` ligne 369) contient de même un boost que l'ennemi s'est lancé et qui tombera au début de son tour. Dans le moteur, un effet non périodique perd un tour au début du tour de son lanceur et disparaît à 0 (`Entity.startTurn`) : un boost auto-lancé lu à mon tour avec `turns` = 1 n'existe plus pendant le sien.
- Sens de l'erreur : danger et zone de tir surestimés (prudence excessive), jamais sous-estimés.
- Le faisceau lit déjà le `mp` courant de l'ennemi (`BookBeam.ts` lignes 1678 à 1680).

**Ampleur.**

- Mesuré sur 5 053 tours ennemis de l'archive (`refactoring/sondes/modele-ennemi/scripts/tpmp.py` ; l'action 8 de `fight.json` donne le total après la fin de tour). Prédiction exacte des PT du tour suivant : maximum vu 80,8 % ; valeur courante 94,6 % ; valeur courante moins les boosts auto-lancés à `turns` = 1 : 99,3 %. Pour les PM : 93,1 %, 98,4 %, 99,8 %.
- Mesuré, même source : le maximum vu dépasse la vérité dans 950 tours pour les PT (84 combats, de 2 PT le plus souvent) et 339 pour les PM (30 combats). Les PT pèsent trois fois plus que les PM ; la première étude ne les avait pas mesurés.
- Mesuré, même source : la valeur courante seule se trompe encore dans 254 tours de PT. La force lue contient un boost qui expire dans 530 tours ennemis (10,5 %), dans 149 combats.
- Mesuré par rejeu des 4 800 tours de Kassbi (`refactoring/sondes/modele-ennemi/scripts/replay.mjs`) : les PT et PM corrigés baissent au moins une case dans 1 040 tours (21,7 %, 112 combats), écart relatif médian 27 %. La force corrigée : 508 tours (10,6 %, 156 combats), médiane 29 %.
- Mesuré, même rejeu, les trois entrées corrigées ensemble (avec la recharge exacte de la fiche 201) : sur la case où Kassbi finit, la carte actuelle est trop haute dans 391 tours (8,1 %, 150 combats, médiane 47 dégâts soit 25 %) et trop basse dans 82.
- Mesuré, combat 55005067 : les PM réels de Miroboss valent 3 pendant 39 tours sur 64 ; la carte en retient 5 puis 6 pendant 40 tours.
- Non prouvé : un lien avec les nuls ou la passivité.

### Constat 2 — nouveau, trouvé pendant la vérification

Source : vérification « modele-ennemi », constat nouveau 1.

**Ce qui est établi.** Trois tests figent le « maximum vu ». Ils posent `tp` ou `mp` à une valeur basse (4 ou 0) comme des « restes » lus à mon tour : une situation que le moteur ne produit pas.

**Emplacements.**

- `tests/threat-map.test.mjs`, test « EnemyMemory.updateThreatMap: summary, storage, and a map replaced at each turn » (ligne 991) : les lignes 1005 à 1010 posent `enemy.tp = 4` et attendent encore 45, « PT max observés (10), pas les 4 actuels ».
- `tests/threat-map.test.mjs`, test « enemy TP = max of entity.tp seen; strength is the current one » (lignes 1013 à 1022) : il lit `maxTpSeen` ligne 1020.
- `tests/reachable-cells.test.mjs`, test « my mp is the current mp, another entity's mp is the maximum observed » (lignes 332 à 359) : il lit `maxMpSeen` aux lignes 351 et 354.

**Effet.** Qui corrige les PT et PM voit ces tests échouer et peut conclure à une régression.

Le même constat de l'étude relève deux autres tests, traités ailleurs : l'assertion Venin sur la recharge (fiche 201) et l'oracle du test d'équivalence de la carte, qui applique l'élagage de dominance (fiche 206).

## Travail demandé

Un seul commit, distinct de celui de la recharge (fiche 201). La fiche 202 doit être intégrée avant de commencer.

1. Écrire d'abord les tests de la section suivante. Les voir échouer.
2. Dans `EnemyMemory.ts`, écrire une seule fonction « état de l'ennemi au début de son prochain tour ». Elle rend :
   - PT : `maxTP` si c'est un nombre fini, sinon `tp` ;
   - PM : `maxMP` si c'est un nombre fini, sinon `mp` ;
   - force : `strength` ;
   - chacun diminué de la valeur des effets de boost de la même caractéristique que l'ennemi porte (`enemy.effects`, une seule lecture, 25 opérations), dont il est lui-même le lanceur, et dont `turns` vaut 1.
   Aides déjà présentes : `isTpBoostType`, `isMpBoostType` et `isStrengthBoostType` (`ShotPlan.ts`) pour le type d'un effet ; `idOf` (`EnemyMemory.ts` ligne 697) pour comparer `effect.caster`, qui peut être un objet ou un identifiant.
3. Lire cette fonction dans `updateReachable` (PM de l'ennemi, ligne 277), `enemyInputs` (force ligne 369, PT ligne 370, PM ligne 377), `suspect` (ligne 616) et `isCompatible` (appels des lignes 656 et 660). Pour `suspect` et `isCompatible`, lire d'abord la ligne « À VÉRIFIER AVANT D'AGIR » des risques.
4. Supprimer `maxTpSeen` (`EnemyProfile.ts` lignes 71-72, alimenté ligne 141 de `EnemyMemory.update`) et `maxMpSeen` avec `observeMp` (`EntityProfile.ts` lignes 14 à 18 et 39 à 43 ; appels dans `EnemyMemory.ts` aux lignes 257, 266, 276, 397 et 401).
5. `maxMpSeen` servait aussi à la zone d'un allié (`updateReachable`, ligne 267), lue seulement par l'affichage et la ligne `[Reachable]` du journal. Lui donner la même lecture : la règle du moteur est la même pour toute entité hors de son tour.
6. Le retrait des boosts qui expirent n'est pas optionnel : sans lui la valeur courante se trompe encore dans 254 tours de PT, et la force dans 530 tours.
7. Corriger les commentaires qui portent l'hypothèse fausse : `types/leekwars.d.ts` ligne 7 (« Hors de son tour, `tp`/`mp` sont ses restes ») ; `EntityProfile.ts` lignes 14 à 17 ; `EnemyProfile.ts` ligne 71 ; `EnemyMemory.ts` lignes 241-242, 304 à 306 et 309 ; `ThreatMap.ts` lignes 196 à 198 (champs `strength` et `tp` de `ThreatEnemy`).
8. Réécrire les trois tests du constat 2 en tests « valeur courante moins les boosts qui expirent ». Ne pas les supprimer.
9. Ne pas compenser la baisse du danger par une marge, un plancher ou un seuil : ce serait une règle posée à côté du score (contrat, section 1). C'est une correction de modèle.
10. Documents, dans le même commit :
    - `docs/strategies.md` : section « Mémoire de l'adversaire » (« PT et PM maximaux vus », ligne 191), section « Cases atteignables » (« le maximum observé », lignes 203-204), section « Carte de danger », ligne « Portée » (« PM maximaux vus », ligne 216) ;
    - `docs/observation-et-faisceau.md`, section 1, étapes 3 « Cases atteignables » et 4 « Carte de danger ».
    `docs/strategies.md` est à 250 lignes pour un budget de 250 : modifier en place, sans ajouter de ligne.
11. Incrémenter `// file version: N` de chaque fichier `.ts` modifié, y compris ceux dont seul un commentaire change. Ajouter une ligne à `ChangeLog.md` (200 caractères au plus).

## Tests de régression attendus

Les objets factices des tests n'ont ni `maxTP` ni `maxMP` : la fonction y lit `tp` et `mp`. Dans `tests/threat-map.test.mjs`, seul `Effect.BUFF_STRENGTH` (6) est nommé ; pour un boost de PT ou de PM, employer les types bruts 32 et 31, que `isTpBoostType` et `isMpBoostType` reconnaissent sans nom.

- **PT après un boost expiré.** `tests/threat-map.test.mjs` (existe). Ennemi au pistolet (3 PT par tir) lu à 12 PT pendant un boost, puis à 10 PT au tour suivant. Attendu : la carte du second tour compte 3 tirs. Échoue aujourd'hui : 4 tirs.
- **PM après un boost expiré.** `tests/reachable-cells.test.mjs` (existe). Même ennemi lu à 5 PM, puis à 3 PM. Attendu : sa zone du second tour est calculée avec 3 PM. Échoue aujourd'hui : 5 PM.
- **Boost de force qui expire.** `tests/threat-map.test.mjs`. Ennemi qui porte un boost de force lancé par lui-même, `turns` = 1. Attendu : la carte utilise sa force sans ce boost. Échoue aujourd'hui : force lue telle quelle.
- **Boosts de PT et de PM qui expirent.** Mêmes fichiers. Effet auto-lancé, `turns` = 1 : sa valeur est retirée des PT, ou des PM. Échoue aujourd'hui.
- **Ce qui ne doit pas être retiré.** `tests/threat-map.test.mjs`. Un boost lancé par une autre entité, ou un boost auto-lancé à `turns` = 2, reste compté. Passe aujourd'hui et doit continuer de passer.
- **`maxTP` et `maxMP` lus d'abord.** `tests/threat-map.test.mjs`. Ennemi factice avec `maxTP` = 10 et `tp` = 0 dès le premier tour : la carte compte 10 PT. Échoue aujourd'hui (déduit par lecture du code : `maxTP` n'est pas lu, l'ennemi a 0 PT et sort de la carte).
- **Tests existants à réécrire.** Les trois tests du constat 2, en gardant leur intention : la carte suit la valeur lue au tour courant. Dans le premier, après `enemy.tp = 4`, le danger attendu devient 15 (un tir), et non 45.

## Risques et points d'attention

- **À VÉRIFIER AVANT D'AGIR : `suspect` et `isCompatible` jugent le tour que l'ennemi vient de jouer, pas son prochain tour.** Relevé à la relecture du code : `suspect` (lignes 598 à 621) demande s'il pouvait m'atteindre depuis la fin de mon tour précédent ; `isCompatible` (lignes 756 à 767, appelé par `attributeDamage`) borne les dégâts qu'il a pu faire. Un boost lu à `turns` = 1 était actif pendant ce tour passé. Y retirer les boosts qui expirent sous-estime donc ce qu'il avait, et peut faire manquer un suspect (la règle de `suspect` se veut prudente). Vérifier avant d'écrire. Si c'est confirmé, lire dans ces deux fonctions la valeur courante sans rien retirer, et le dire dans la réponse finale.
- **Changement de comportement large.** Le danger baisse sur un tour sur cinq : Kassbi approchera plus. La surestimation servait de marge involontaire contre ce que la carte ne compte pas (critiques × 1,3, jets au-dessus de la moyenne).
- **Validation en combat.** Elle se fait dans un jalon à part, cette fiche seule, sur au moins 20 combats. Le déploiement appartient à l'éleveur (contrat, section 3). Dire dans la réponse finale ce qu'il faut regarder : dégâts subis par tour, cases finales, bilan.
- **Opérations.** Gain attendu, non chiffré (supposé) : des zones ennemies plus petites.
- **Journal.** La ligne `[Reachable]` affiche les PM lus par la fonction : sa valeur change pour un ennemi dont le boost a expiré.
- **Autres tests.** Un test de combat rejoué qui poserait `tp` ou `mp` d'un ennemi comme des restes peut changer de résultat. S'il échoue, le réécrire en gardant son intention et le signaler (contrat, section 5).
- **Sondes.** `tpmp.py` et `replay.mjs` (`refactoring/sondes/modele-ennemi/scripts/`) sont des points de départ non maintenus : chemins absolus à adapter, module d'aide `lib.py` non conservé. Ils ne tournent pas tels quels ; les tests ci-dessus les remplacent.

## Fichiers concernés (prévision)

- `src/Classes/Context/EnemyMemory.ts` (la fonction, ses quatre lecteurs, `update`, `updateAllyContext`, commentaires)
- `src/Classes/Context/EnemyProfile.ts` (retrait de `maxTpSeen`)
- `src/Classes/Context/EntityProfile.ts` (retrait de `maxMpSeen` et de `observeMp`)
- `src/Classes/Context/ThreatMap.ts` (commentaires de `ThreatEnemy` seulement)
- `types/leekwars.d.ts` (commentaire de la ligne 7)
- `tests/threat-map.test.mjs`, `tests/reachable-cells.test.mjs`
- `docs/strategies.md`
- `docs/observation-et-faisceau.md`
- `ChangeLog.md`

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `fix(observation): PT, PM et force de l'ennemi lus à leur valeur courante`

## Hors périmètre

- Rien de particulier.

Précisions ajoutées à la relecture :

- Une marge ou un seuil pour compenser la baisse du danger : interdit par la règle d'or (contrat, section 1).
- Les PT et PM des alliés lus par l'équipe (`allyTp` et `allyMp` de `AllySupport.ts`, `TeamPlans.ts`) : autres couloirs, non touchés.

## Critères de fin

- Changement large : le danger baisse sur un tour sur cinq, Kassbi approchera plus. À valider par au moins 20 combats avant d'empiler d'autres changements tactiques.
- Les trois tests du « maximum vu » sont remplacés par des tests « valeur courante moins boosts expirants ».
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.
- Aucun fichier d'un autre couloir n'est touché.

## À trancher par l'éleveur

Le danger baisse sur un tour sur cinq et Kassbi approchera plus. L'éleveur accepte-t-il de déployer cette fiche seule (jalon J4) pour la juger sur au moins 20 combats avant tout autre changement tactique ?

**Recommandation de l'étude.** Oui : seule dans son jalon.

**Décision de l'éleveur (30 novembre 2026).** Recommandation acceptée.

L'agent applique cette décision. Si elle contredit une étape de « Travail demandé », la décision l'emporte et il le dit dans sa réponse.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Moteur : state/Entity.java l.774-780 `getMP = getTotalMP() - usedMP`, `getTP = getTotalTP() - usedTP` ; endTurn (l.1039-1042) remet usedMP et usedTP à 0 ; fight/Fight.java l.437-438 : `current.endTurn()` puis `new ActionEndTurn(current)` qui écrit getTP() et getMP(). Preuve indépendante dans les données : l'action [8, entité, PT, PM] de fight.json est donc le total après la fin de tour (55084887 : Kassbi dépense 7 PT au tour 2, action [8, 0, 12, 5] ; le journal dit « TP 5/10 »). Mon suivi « base + effets actifs » retrouve cette valeur dans 10 378 fins de tour sur 10 409. Les PT réels des ennemis sont donc bien dans l'archive, contrairement à ce que disent les deux constats. Expiration : startTurn (l.1016-1032) retire 1 tour aux effets non périodiques que l'entité a lancés et les supprime à 0 : un buff auto-lancé lu avec `turns` = 1 à mon tour n'existe plus pendant le sien. Sonde observation/probe_memory.mjs cas B (script non conservé) relancée : zone à 6 PM et 12 PT aux tours 3, 4, 8 après un boost expiré. Combat 55005067 recompté : PM réels de Miroboss 3 pendant 39 tours sur 64 ; la carte en retient 5 puis 6 pendant 40 tours (le constat dit « 5 jusqu'à la fin »). Le faisceau lit déjà `enemy.mp` courant (BookBeam.ts:1678).

</details>

<details>
<summary>Constat 2</summary>

(1) tests/threat-map.test.mjs:1052-1054 : `startCooldown(venom)` (recharge 1) puis danger attendu 45, « Venin en cooldown : arme seule » ; d'après state/Entity.java (decrementOrRemove retire toute valeur <= 1 au début du tour du lanceur), Venin est relançable au tour suivant : la valeur juste est 17,5 x 3 + 2 x 15 = 82,5. Ce test a été écrit avec le correctif du poison pur et grave donc le défaut que le rejeu montre au combat 55084887 tour 8 (0 pour 249,4). (2) Copie de tests/threat-map-equivalence.test.mjs lancée contre un dist où `dominates` rend toujours faux (scripts/tme-nodom.test.mjs, script non conservé) : 24 tests sur 24 passent ; l'oracle applique le même élagage (l.199-206) et aucun monde tiré n'atteint le cas. (3) threat-map.test.mjs:1010 et :1013-1021 et reachable-cells.test.mjs:351-354 posent `enemy.tp = 4` ou 0 comme « PT restants » lus à mon tour, situation que le moteur ne produit pas (Entity.endTurn).

</details>
