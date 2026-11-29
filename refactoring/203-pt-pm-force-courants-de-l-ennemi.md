---
id: "203"
titre: "PT, PM et force de l'ennemi : la valeur courante moins les boosts qui expirent"
couloir: ENN
priorite: P1
moteur: fable
reflexion: high
taille: M
depend_de: [202]
parallele_avec_precedente: non
etat: a-faire
---
# 203 · PT, PM et force de l'ennemi : la valeur courante moins les boosts qui expirent

| | |
|---|---|
| Moteur | **Fable** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (202) | Non : même couloir. |
| Dépend de | 202 |
| Débloque | 204 |
| Couloir | ENN — Modèle de l'ennemi et carte de danger (`src/Classes/Context/`, `src/Brain/TurnObservation.ts`) |
| Priorité | P1 — à faire d'abord |
| Taille | M (une journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Les PT et PM d'un ennemi sont pris au plus grand jamais vu : un boost expiré reste compté à vie et une entrave est ignorée (exactitude 80,8 % sur les PT). La valeur courante moins les boosts qu'il s'est lancés et qui expirent donne 99,3 %.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

### Constat 1 — confirmé avec corrections, gravité moyenne, effort M

Source : vérification « modele-ennemi », verdict 2 ; constats d'audit : observation-4, carte-danger-3.

**Ce qui est établi.** Les PT et PM d'un ennemi sont pris au plus grand `entity.tp` / `entity.mp` jamais vu (`maxTpSeen`, `maxMpSeen`), sur l'hypothèse fausse que ces valeurs peuvent être ses restes. Hors de son tour elles valent ses totaux courants ; le maximum garde donc à vie un boost expiré et ignore toute entrave. La force lue contient de même un buff auto-lancé qui tombera au début de son tour. Sens : danger et zone de tir SURESTIMÉS (prudence excessive), jamais sous-estimés.

**Ampleur.** MESURÉ sur 5 053 tours ennemis (scripts/tpmp.py, action 8) : prédiction exacte des PT du tour suivant : maximum vu 80,8 %, valeur courante 94,6 %, courante moins buffs auto-lancés à `turns` = 1 : 99,3 % ; PM : 93,1 %, 98,4 %, 99,8 %. Le maximum vu dépasse la vérité dans 950 tours pour les PT (84 combats, +2 le plus souvent) et 339 pour les PM (30 combats) : les PT, non mesurés par les auditeurs, pèsent trois fois plus que les PM. Force lue avec un buff qui expire : 530 tours ennemis (10,5 %) dans 149 combats. MESURÉ par rejeu (4 800 tours de Kassbi) : PT/PM corrigés baissent au moins une case dans 1 040 tours (21,7 %, 112 combats), écart relatif médian 27 % ; force corrigée : 508 tours (10,6 %, 156 combats), médiane 29 %. Les trois entrées corrigées ensemble (avec la recharge exacte) : sur la case où Kassbi finit, la carte actuelle est trop haute dans 391 tours (8,1 %, 150 combats, médiane 47 dégâts soit 25 %) et trop basse dans 82. Lien avec les nuls ou la passivité : non prouvé.

### Constat 2 — nouveau, trouvé pendant la vérification

Source : vérification « modele-ennemi », constat nouveau 1.

**Ce qui est établi.** Deux tests figent ou masquent les défauts du lot : l'assertion Venin impose la règle de recharge fausse, et le test d'équivalence ne voit pas l'élagage de dominance

**Emplacements.** tests/threat-map.test.mjs:1049, tests/threat-map-equivalence.test.mjs:199, tests/threat-map.test.mjs:1010, tests/reachable-cells.test.mjs:351

**Effet.** Un développeur qui corrige la recharge ou les PT/PM verra ces tests échouer et pourrait conclure à une régression ; à l'inverse, la suppression ou le maintien du filtre de dominance n'est protégé par aucun test.

## Travail demandé

**Pour le constat 1.** Une seule fonction « état de l'ennemi au début de son prochain tour » dans EnemyMemory : PT = `maxTP` sinon `tp`, PM = `maxMP` sinon `mp`, force = `strength`, chacun diminué des effets de boost portés par l'ennemi dont il est le lanceur et dont `turns` vaut 1 (`enemy.effects`, 25 ops). La lire dans `updateReachable`, `enemyInputs`, `suspect` et `isCompatible` ; supprimer `maxTpSeen` et `maxMpSeen` ; corriger les commentaires (types/leekwars.d.ts:7, EntityProfile.ts:15, EnemyMemory.ts:241 et :305). Le raffinement des buffs expirants n'est pas optionnel : sans lui la valeur courante se trompe encore dans 254 tours de PT et la force dans 530. Correction de modèle, aucun seuil.

**Pour le constat 2.** Dans le commit de la recharge : réécrire l'assertion Venin (82,5, puis absente seulement quand la valeur lue est >= 2). Dans le commit des PT/PM : remplacer les trois tests du maximum vu par des tests « valeur courante moins buffs expirants ». Dans le commit de la dominance : retirer l'élagage de l'oracle et ajouter le cas pistolet, magnum, flamme (155).

## Tests de régression attendus

- **Constat 1.** EnemyMemory : ennemi lu à 12 PT et 5 PM pendant un boost, puis à 10 PT et 3 PM : la carte du second tour compte 3 tirs de pistolet et la zone de 3 PM (aujourd'hui 4 tirs et 5 PM). Second cas : ennemi portant un buff de force auto-lancé à `turns` = 1 : la carte utilise la force de base.

## Risques et points d'attention

- **Constat 1.** Changement de comportement large : le danger baisse sur un tour sur cinq, Kassbi approchera plus. La surestimation servait de marge involontaire contre ce que la carte ne compte pas (critiques x 1,3, jets au-dessus de la moyenne). À valider par combats de test, dans un commit distinct de la recharge. Gain en opérations attendu (zones ennemies plus petites), non chiffré. Tests à réécrire : threat-map.test.mjs:1010 et :1013-1021, reachable-cells.test.mjs:351 et :354.

## Fichiers concernés (prévision)

- src/Classes/Context/EnemyMemory.ts
- src/Classes/Context/EntityProfile.ts
- types/leekwars.d.ts
- tests/
- docs/strategies.md
- docs/observation-et-faisceau.md

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `fix(observation): PT, PM et force de l'ennemi lus à leur valeur courante`

## Hors périmètre

- Rien de particulier.

## Critères de fin

- Changement large : le danger baisse sur un tour sur cinq, Kassbi approchera plus. À valider par au moins 20 combats avant d'empiler d'autres changements tactiques.
- Les trois tests du « maximum vu » sont remplacés par des tests « valeur courante moins boosts expirants ».
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Moteur : state/Entity.java l.774-780 `getMP = getTotalMP() - usedMP`, `getTP = getTotalTP() - usedTP` ; endTurn (l.1039-1042) remet usedMP et usedTP à 0 ; fight/Fight.java l.437-438 : `current.endTurn()` puis `new ActionEndTurn(current)` qui écrit getTP() et getMP(). Preuve indépendante dans les données : l'action [8, entité, PT, PM] de fight.json est donc le total après la fin de tour (55084887 : Kassbi dépense 7 PT au tour 2, action [8, 0, 12, 5] ; le journal dit « TP 5/10 »). Mon suivi « base + effets actifs » retrouve cette valeur dans 10 378 fins de tour sur 10 409. Les PT réels des ennemis sont donc bien dans l'archive, contrairement à ce que disent les deux constats. Expiration : startTurn (l.1016-1032) retire 1 tour aux effets non périodiques que l'entité a lancés et les supprime à 0 : un buff auto-lancé lu avec `turns` = 1 à mon tour n'existe plus pendant le sien. Sonde observation/probe_memory.mjs cas B relancée : zone à 6 PM et 12 PT aux tours 3, 4, 8 après un boost expiré. Combat 55005067 recompté : PM réels de Miroboss 3 pendant 39 tours sur 64 ; la carte en retient 5 puis 6 pendant 40 tours (le constat dit « 5 jusqu'à la fin »). Le faisceau lit déjà `enemy.mp` courant (BookBeam.ts:1678).

</details>

<details>
<summary>Constat 2</summary>

(1) tests/threat-map.test.mjs:1049-1051 : `startCooldown(venom)` (recharge 1) puis danger attendu 45, « Venin en cooldown : arme seule » ; d'après state/Entity.java (decrementOrRemove retire toute valeur <= 1 au début du tour du lanceur), Venin est relançable au tour suivant : la valeur juste est 17,5 x 3 + 2 x 15 = 82,5. Ce test a été écrit avec le correctif du poison pur et grave donc le défaut que le rejeu montre au combat 55084887 tour 8 (0 pour 249,4). (2) Copie de tests/threat-map-equivalence.test.mjs lancée contre un dist où `dominates` rend toujours faux (scripts/tme-nodom.test.mjs) : 24 tests sur 24 passent ; l'oracle applique le même élagage (l.199-206) et aucun monde tiré n'atteint le cas. (3) threat-map.test.mjs:1010 et :1013-1021 et reachable-cells.test.mjs:351-354 posent `enemy.tp = 4` ou 0 comme « PT restants » lus à mon tour, situation que le moteur ne produit pas (Entity.endTurn).

</details>
