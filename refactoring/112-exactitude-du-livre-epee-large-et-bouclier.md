---
id: "112"
titre: "Exactitude du livre : bonus de force de l'épée large, et mon bouclier qui n'est plus « consommé »"
couloir: FSC
priorite: P2
moteur: opus
reflexion: high
taille: M
depend_de: [02, 06]
parallele_avec_precedente: non
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 112 · Exactitude du livre : bonus de force de l'épée large, et mon bouclier qui n'est plus « consommé »

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (111) | Non : même couloir, une fiche à la fois. |
| Dépend de | 02, 06 |
| Débloque | aucune |
| Couloir | FSC — Livre et faisceau (`src/Classes/Plannification/Book*.ts`, `CombatBook.ts`, `AllySupport.ts`, `StrengthBoost.ts`) |
| Priorité | P2 — après les premières mesures |
| Taille | M (une journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Deux écarts avec le moteur dans le livre : le bonus de force de l'épée large (+40 par coup sur le lanceur, cumulable, 2 tours), arme actuelle de Kassbi, n'existe pas ; et mon bouclier absolu est traité comme une réserve qui s'use alors que le moteur le retire à chaque coup sans le consommer.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

Chemins abrégés : `CombatBook.ts`, `BookCatalog.ts`, `BookBeam.ts`, `BookSummon.ts`, `TacticalScore.ts` et `ReservePlan.ts` sont sous `src/Classes/Plannification/` ; `ShotPlan.ts` et `ThreatMap.ts` sous `src/Classes/Context/`. Les fichiers du moteur officiel se lisent à l'adresse donnée par le contrat (section 7). Les emplacements cités ont été relus dans le code, et les règles du moteur dans sa source, à la relecture de cette fiche.

### Constat 1 — nouveau, trouvé pendant la vérification

Source : vérification « boucliers-degats », constat nouveau 2.

**Ce qui est établi.** L'épée large (`broadsword`), arme actuelle de Kassbi, a deux effets : des dégâts de 39 à 41, puis un bonus de force brute de 40 sur le lanceur, pour 2 tours, cumulable (données officielles : effet 38, modificateurs 5 = cumulable 1 + sur le lanceur 4). Le moteur applique un effet « sur le lanceur » au lanceur à chaque tir, après les dégâts du même tir (`attack/Attack.java`, `applyOnCell`) ; `effect/EffectRawBuffStrength.java` ajoute la valeur à sa force ; deux tirs du même tour se cumulent en un seul effet (`effect/Effect.java`, `createEffect`).

Le livre ignore ce bonus : `bookItemOf` (`CombatBook.ts:89-112`) ne lit que les effets `DAMAGE` et `POISON` ; `catalogFor` (`BookCatalog.ts:113-161`, boucle de la ligne 119) ne cherche les boosts que dans les puces ; `nextState` (`BookBeam.ts:1742-1743`) ne reporte que les boosts de `step.boosts`. Rien d'autre dans `src/` n'en parle.

Un point est déjà juste : au tour réel, le bonus encore actif est lu dans `me.effects` par `catalogFor` (lignes 140-150, `isStrengthBoostType`), comme un boost de force avec ses tours restants. Ce qui manque est la prévision : le second tir du même tour, et le tour simulé suivant.

**Emplacements.** `CombatBook.ts:89` (`bookItemOf`), `BookCatalog.ts:119` (`catalogFor`), `BookBeam.ts:1742` (`nextState`).

**Ampleur.**

- Déduit (formule de dégâts du contrat, section 8) : un tour à deux coups d'épée est sous-évalué de 16 PV à force 160 (208 prévus, 224 réels). Surtout, le tour simulé suivant ignore +80 de force, soit +31 % de dégâts sur ce tour : l'équivalent d'une protéine gratuite. Le faisceau sous-valorise donc le corps à corps face aux tirs à distance.
- Mesuré (combat 55005601, tour 4) : premier coup 98, effet de force +40 posé sur Kassbi, second coup 112, cumul à +80. L'effet est retiré au début du tour 6 de Kassbi : il est donc actif pendant tout son tour 5.
- Mesuré (archive) : l'arme a posé cet effet 50 fois (50 tours sur 2 187), dans 35 des 210 combats où elle est équipée. Sur 39 tours à deux coups, le second dépasse le premier de 10 à 22 PV dans 23 cas (moyenne 16,7 ; théorie 16) ; les 16 autres sont des mises à mort plafonnées ou des cibles sous bouclier.
- Supposé : l'effet sur les décisions, non mesuré.

### Constat 2 — confirmé avec corrections, gravité moyenne, effort L

Source : vérification « boucliers-degats », verdict 1 ; constats d'audit : faisceau-3, carte-danger-2, coherence-docs-code-9.

**Ce qui est établi.** Le livre traite mes boucliers contre le danger de deux façons fausses.

- (a) Le bouclier absolu est retiré une seule fois du danger total de la case : `credit = min(danger, absolu + danger × relatif / 100)` (`stepOf`, `BookBeam.ts:613` ; même calcul dans la notation des tours simulés, lignes 1400, 1480 et 1537). Le moteur le retire à chaque coup. C'est une borne prudente voulue, la même que `shieldCredit` du repli gelé (`TacticalScore.ts:152-154`) : elle sous-estime la protection, elle ne la surestime jamais.
- (b) Le bouclier est ensuite « consommé » comme une réserve (`stepOf`, lignes 615-635, variable `toAbsorb`), et les boucliers vidés sont retirés de l'état suivant (`nextState`, lignes 1744-1745). Il ne vaut donc presque plus rien aux tours simulés 2 et 3. Le moteur ne consomme rien : un bouclier est une statistique, entière jusqu'à la fin de l'effet (contrat, section 8). Seul (b) contredit le moteur sans réserve.

La carte de danger ne rend qu'un total par ennemi et par case (`EnemyThreat.damage`, `ThreatMap.ts:237-256`) : elle garde le plan retenu (arme, nombre de tirs, puces), pas la liste des coups. Corriger (a) demande donc de changer la carte ; corriger (b) non.

**Ampleur.**

- Mesuré : aucun tour concerné avec l'équipement actuel. Kassbi n'a plus de puce de bouclier depuis le combat 55005721 (environ 200 combats), Poireautecteur n'en a pas, et le Casque du bulbe n'est ni lançable sur un allié par le livre ni valorisé pour lui (poids défense 0). Sous le livre : un seul lancer de Casque par Kassbi (combat 55005601, profondeur 1) et deux par un bulbe sur lui-même (combat 55084891). Le défaut est latent.
- Mesuré (époque du Casque, 35 duels, `refactoring/sondes/boucliers-degats/my_shield_hits.py`) : 119 tours où Kassbi est frappé sous bouclier absolu, dont 94 à 3 coups ou plus ; absorption réelle d'au moins 4 585 PV contre 2 031 créditables par la règle du dépôt (au moins 2,26 fois ; c'est un minorant).
- Mesuré (combat 54941018, Casque 17 lancé au tour 8, plan journalisé « danger 319,5 ») : la mitrailleuse adverse tire 2 fois, coups reçus 5, 5, 5, 4, 4, 4, soit 27 PV pour 129 bruts. La règle du dépôt donne 129 − 17 = 112, quatre fois le réel.
- Mesuré par sonde, pour (b), sur une copie exacte de `dist/` : bouclier actif 40 pour 3 tours, danger 30 par tour : exposé 0 / 20 / 30 et 275 PV simulés ; le moteur donne 0 / 0 / 0 et 300 PV.
- Déduit par sonde, pour (a), sur une copie de `dist/` modifiée : avec Étincelle et Casque contre 6 × 22, le dépôt joue 3 étincelles (score 30,4) ; avec le crédit par coup il joue 2 étincelles + Casque (score 61,3). Contre un magnum 2 × 65, pas de changement.
- Mesuré : un ennemi porte une mitrailleuse dans 135 combats sur 443 (53 des 249 joués avec le livre), un pistolet dans 280 (124).

## Travail demandé

Deux commits, dans cet ordre. Les deux corrigent le modèle que le score lit ; aucun n'ajoute de seuil. Le repli gelé n'est pas touché : `shieldCredit` (`TacticalScore.ts:152-154`) reste tel quel.

### Commit 1 — `fix(livre): compte le bonus de force de l'épée large`

1. Lis d'abord, dans les risques, la ligne « À VÉRIFIER AVANT D'AGIR » et le point « Table ».
2. Écris les tests du commit 1 (section suivante) et vois-les échouer.
3. Lecture de l'effet. Dans `bookItemOf` (`CombatBook.ts:89-112`), lis les effets de boost de force « sur le lanceur » d'une arme : effet de force (`isStrengthBoostType`, `ShotPlan.ts:62`, à importer sans modifier ce fichier) dont `feature.modifiers` porte le bit 4. Garde dans `BookItem` (`CombatBook.ts:27-58`) le gain moyen par tir et la durée (`feature.turns`). N'écris pas le nom de l'arme en dur : toute arme qui porte un tel effet est lue.
4. Étape simple : le tour suivant. Dans `nextState` (`BookBeam.ts:1724-1770`), après un tour à n tirs de l'arme, ma force des tours simulés suivants porte gain × n tant que l'effet dure. Pour l'épée large : 40 × tirs, durée 2, tour du tir compris, donc le tour suivant seulement. Compte les tirs de la suite (`step.follow`) comme ceux du combo principal.
5. Étape complète : dans le tour. Dans la table (`CombatBook.buildOption`, lignes 396-453, et `extend`, lignes 455-470), le n-ième tir de l'arme lit la force augmentée par les tirs précédents, et les items joués après elle (seconde arme, puces) lisent la force augmentée par tous ses tirs. Le premier tir ne profite pas de son propre bonus : le moteur applique les dégâts avant le bonus.
6. Sans arme à bonus, rien ne doit changer : mêmes combos, mêmes dégâts, mêmes unités de travail.
7. Documents, dans le même commit : `docs/observation-et-faisceau.md` (ce que la table compte ; section « Passage au tour simulé suivant » : le bonus reporté) et `docs/strategies.md`, section « Livre ». `docs/strategies.md` est à 250 lignes pour un budget de 250 : modifie en place, n'ajoute pas de ligne.
8. Incrémente `// file version: N` de chaque `.ts` modifié ; une ligne dans `ChangeLog.md`.

### Commit 2 — `fix(livre): mon bouclier n'est plus consommé par le danger`

Le constat 2 décrit trois étapes. Seule la première est demandée ici : supprimer la consommation. Elle est exacte et ne change rien tant qu'aucun bouclier n'est actif. Les deux autres sont sous « Hors périmètre ».

1. Écris le test « bouclier actif 40 pour 3 tours » (section suivante) et vois-le échouer.
2. Dans `stepOf` (`BookBeam.ts:613-635`), supprime la consommation : plus de `toAbsorb`. Les boucliers de l'étape (`shields`) sont les boucliers actifs de l'état (`state.shields`) suivis des boucliers lancés ce tour (`cast`), valeurs intactes. Sans bouclier lancé, rends `state.shields` tel quel.
3. Ne change pas le crédit : `credit = min(danger, absolu + danger × relatif / 100)` (ligne 613, et lignes 1400, 1480 et 1537) reste une seule déduction sur le total. C'est la borne sûre.
4. Dans `nextState` (lignes 1744-1745), seule `turns` fait tomber un bouclier.
5. Corrige les commentaires qui décrivent la consommation : `ShieldBuff` (`BookCatalog.ts:14-17`, « points restants (consommés par les dégâts) »), `SimState.shields` (`BookBeam.ts:76`), `TurnStep.shields` (`BookBeam.ts:295`, « actifs + lancés − consommés ») et `BookBeam.ts:615-616`.
6. Documents : `docs/observation-et-faisceau.md`, ligne 164 (« durée et consommation simulées ») ; `docs/strategies.md`, section « Livre » (ligne 120), les phrases « `SimState.shields` porte aux tours simulés les restes non consommés… », « chaque phase adverse consomme d'abord le relatif, puis l'absolu… » et « tour gagné : rien consommé ». Modifie en place.
7. Tests existants : réécris le test qui fige la consommation et régénère les 4 cas figés à bouclier (section suivante). Dis-le dans le commit.
8. Incrémente `// file version: N` de chaque `.ts` modifié ; une ligne dans `ChangeLog.md`.

## Tests de régression attendus

Dans les fichiers de tests, `Effect.RAW_BUFF_STRENGTH` n'est pas défini : le code retombe sur l'identifiant 38 (`ShotPlan.ts:38`). Un effet de test « force brute sur le lanceur » s'écrit donc `{ type: 38, minValue: 40, maxValue: 40, turns: 2, targets: 31, modifiers: 5 }`.

Commit 1 (épée large) :

- **Table, deux tirs.** `tests/combat-book.test.mjs` (existe). Situation : arme de dégâts 40-40 avec une force brute de 40 sur le lanceur, force 160, PT pour deux tirs. Attendu : 224 de dégâts (104 puis 120). Échoue aujourd'hui : 208 (déduit par lecture de `itemRaw`, `CombatBook.ts:210-214`).
- **État suivant.** `tests/combat-book-beam.test.mjs` (existe). Situation : même arme, deux tirs au tour 1, profondeur 3. Attendu : l'état de départ du tour 2 simulé (`best.steps[1].plan.state`) porte +80 de force pour un tour ; l'état de départ du tour 3 ne le porte plus, sauf nouveaux tirs au tour 2. Échoue aujourd'hui : aucun bonus reporté.
- **Témoin sans bonus.** Les tests existants de `tests/combat-book.test.mjs` (dont « table is the exact optimum of an exhaustive enumeration, on random item sets », ligne 174, et « cost: work units… », ligne 235) et les 13 cas figés de `tests/book-beam-equivalence.test.mjs` restent identiques, sans régénération : aucun de leurs items ne porte cet effet.

Commit 2 (bouclier) :

- **Bouclier actif 40 pour 3 tours.** `tests/shield-resistance-wisdom.test.mjs` (existe). Situation : bouclier absolu déjà actif (`effects: [{ type: 6, value: 40, turns: 3 }]`), 300 PV, danger 30 par tour, ennemi hors de portée (aucun tir possible), profondeur 3. Attendu : exposé 0 aux trois tours, `shields[0].absolute` reste 40, 300 PV simulés. Échoue aujourd'hui : exposé 0 / 20 / 30 et 275 PV simulés (sonde).
- **Test existant à réécrire.** Même fichier, « shield duration: the absolute shield is consumed by the hits, not credited twice » (ligne 69) : bouclier 30 de 3 tours sous un danger de 400, crédits attendus aujourd'hui `[30, 0]`. Ce test fige la consommation, que le moteur n'a pas. Réécris-le avec la règle du moteur : le bouclier est crédité à chaque tour simulé tant qu'il dure (`[30, 30]`, déduit par lecture : à confirmer à l'exécution). Signale-le dans le commit (contrat, section 5).
- **Valeurs figées.** `tests/book-beam-equivalence.test.mjs` : 4 cas sont à régénérer, ceux où un bouclier est actif ou lancé (déduit de la liste des cas : « support, shield, resistance and wisdom boosts », « active shield and boost carried over », « duel (accept 2, risk 0.5) », « hard: two enemies, 6 MP, wounded with shields and heal, duel »). Les valeurs se régénèrent avec la variable d'environnement `DUMP_BOOK_BEAM` (fin du fichier), après un build. Nomme dans le commit les cas changés et dis pourquoi (contrat, section 3). Si un autre cas change, arrête-toi et comprends pourquoi.

Pour mémoire, tests des étapes hors périmètre (ne pas les écrire dans cette fiche) :

- Part de danger 132 faite de 6 coups de 22, Casque actif 21 : exposé 6 (aujourd'hui 111).
- Étincelle + Casque prêts contre 6 × 22 : le tour 1 lance le Casque (aujourd'hui 3 étincelles).
- Ennemi à mitrailleuse + magnum, bouclier 35 : l'exposition lue pour la létalité ne descend pas sous 60.

## Risques et points d'attention

- **À VÉRIFIER AVANT D'AGIR (commit 1) : le bonus de l'épée ne doit pas retirer la protéine des candidats.** Vu dans le code : `bestReadyBoost` (`BookBeam.ts:371`) refuse tout boost d'une statistique dont un effet est déjà actif dans `state.buffs`. Si le bonus de l'épée entre dans `state.buffs` comme un boost de force ordinaire, la protéine n'est plus candidate au tour simulé suivant. `boostedStats` (`BookBeam.ts:695-700`) et `summonOf` (`BookBeam.ts:994`) le liraient aussi comme « force déjà boostée » : boost d'un bulbe sur moi refusé, part « protéine » d'un bulbe invoqué à 0. Or le moteur cumule les deux : un effet non cumulable ne remplace que l'effet du même objet (`effect/Effect.java`, `createEffect`). Porte donc le bonus de l'arme de façon que ces trois lecteurs ne le prennent pas pour une puce de boost déjà lancée, et couvre-le par un test (épée au tour 1, protéine encore candidate au tour 2).
- **Défaut voisin, hors constat.** Au tour réel, le bonus actif de l'épée est déjà lu comme un boost de force (`catalogFor`, `BookCatalog.ts:140-150`) et bloque déjà la variante protéine ce tour-là. Ce défaut existe aujourd'hui ; aucun constat ne le mesure. Signale-le dans ta réponse. Ne le corrige pas dans ce commit sans le dire.
- **Table (commit 1).** Trois points relevés à la relecture du code.
  - `CombatBook.keyOf` (`CombatBook.ts:292-298`) est la clé d'invalidation du livre : le nouveau champ de `BookItem` doit y entrer.
  - `resolveBoost` et `rankingMayChange` (`CombatBook.ts:358-386`) : quand un boost de force est actif, ils lisent la table de base et multiplient le total par un facteur. Ce raccourci suppose des dégâts proportionnels à (1 + force / 100). Avec un bonus par tir ce n'est plus vrai : dans ce cas, la table de l'état boosté doit être lue.
  - L'ordre des items compte désormais. La table joue les tirs de la première arme, ceux de la seconde, puis les puces (`Combo.items`, `CombatBook.ts:130-131`), l'arme en main d'abord. Le test d'optimum exhaustif (`tests/combat-book.test.mjs`, ligne 174) doit rester vrai sans arme à bonus ; pour une arme à bonus, dis dans ta réponse pour quel ordre la table est exacte.
- **Coût (commit 1).** Non mesuré. Rends les unités de travail de construction de la table (`book.work`) avant et après sur un jeu d'items avec l'épée.
- **Commit 2.** Aucun changement tant qu'aucun bouclier n'est actif. Pendant l'étude : 83 tests passaient sur `dist/`, et 79 sur 84 sur une copie de `dist/` ainsi modifiée. Déduit à la relecture : les 5 échecs sont les 4 cas figés et le test de consommation de la ligne 69, et le 84e test est le nouveau.
- **Même puce relancée (commit 2).** Vu dans le moteur : relancer une puce non cumulable remplace son effet précédent. Sans consommation, le livre additionnerait le bouclier actif et le même bouclier relancé. Cela ne concerne qu'une puce dont la recharge est plus courte que la durée ; non mesuré. Dis ce que tu constates.
- **Étapes hors périmètre.** Crédit coup par coup sur le plan retenu : exposition sous-estimée quand l'ennemi a une alternative à gros coups, d'où la létalité laissée sur la borne sûre. Carte par état de bouclier : coût en opérations de la seconde carte, non mesuré.
- **Sondes.** Points de départ non maintenus, chemins absolus à adapter : `refactoring/sondes/boucliers-degats/my_shield_hits.py` (lit l'archive), `probe_my_shield.mjs` et `probe_map_hits.mjs`. L'aide `world.mjs` et les copies de `dist/` que `probe_my_shield.mjs` importe n'ont pas été conservées.

## Fichiers concernés (prévision)

- `src/Classes/Plannification/CombatBook.ts` (commit 1 : `BookItem`, `bookItemOf`, `keyOf`, `buildOption`, `extend`, `resolveBoost`, `rankingMayChange`)
- `src/Classes/Plannification/BookBeam.ts` (commit 1 : `nextState`, et les lecteurs de `state.buffs` cités dans les risques ; commit 2 : `stepOf`, `nextState`, commentaires des lignes 76, 295 et 615-616)
- `src/Classes/Plannification/BookCatalog.ts` (commit 2 : commentaire de `ShieldBuff` ; commit 1 seulement si le type `Buff` change)
- `tests/combat-book.test.mjs` (commit 1)
- `tests/combat-book-beam.test.mjs` (commit 1)
- `tests/shield-resistance-wisdom.test.mjs` (commit 2 : un test nouveau, un test réécrit)
- `tests/book-beam-equivalence.test.mjs` (commit 2 : 4 cas figés)
- `docs/strategies.md`
- `docs/observation-et-faisceau.md`
- `ChangeLog.md`

Lus sans être modifiés : `src/Classes/Context/ShotPlan.ts` (`isStrengthBoostType`, couloir ENN), `src/Classes/Plannification/TacticalScore.ts` (repli gelé), `types/leekwars.d.ts` (`Feature.modifiers` y est déjà).

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `fix(livre): compte le bonus de force de l'épée large`
- `fix(livre): mon bouclier n'est plus consommé par le danger`

## Hors périmètre

- Étapes 2 et 3 du constat sur mes boucliers (crédit coup par coup) : fiche 121, juste après celle-ci (décision de l'éleveur : pas de report lié à l'équipement).
- Étape 2, pour mémoire (effort M à L, avant d'équiper une puce de bouclier). Structure minimale : `EnemyThreat.hits: { amount, count, shielded }[]`, un montant par effet `DAMAGE` et un nombre de tirs ou de lancers, `shielded` faux pour le poison. Elle se construit une fois par plan mémoïsé (`planFor` / `planShots`) et se partage par référence : aucun coût par paire ni par case. Le faisceau lit l'exposition = Σ count × max(0, amount × (1 − R/100) − A), seulement quand un bouclier est actif ou lancé (au plus 3 ennemis × 4 entrées par case). Tant que la carte n'optimise pas le plan ennemi sous bouclier, la létalité garde la borne actuelle (une déduction), qui est sûre. Raison : appliquer les coups au plan retenu par la carte donne un minorant, car sous bouclier l'ennemi change de plan (mitrailleuse + magnum, 12 PT, force 100, bouclier 35 : dépôt 190, coup par coup sur le plan retenu 0, pire cas exact 60).
- Étape 3, pour mémoire (effort L, exact, si une puce de bouclier entre vraiment dans l'équipement). Construire la carte avec des candidats nets par coup pour chaque état de bouclier comparé (aucun, actif, actif + puce), 2 états de plus au maximum, en partageant le cache de ligne de vue et les zones ennemies ; un état non construit lit la carte de l'état inférieur. Coût supposé : environ 70 % d'une carte par état, soit 9 % des opérations du tour en médiane, à mesurer. Ces deux étapes touchent `ThreatMap.ts` (couloir ENN).
- Le crédit du repli gelé (`shieldCredit`, `TacticalScore.ts:152-154`) : il reste.
- Le blocage de la protéine par un bonus d'épée déjà actif au tour réel (`catalogFor`) : défaut voisin, non mesuré, signalé dans les risques.

## Critères de fin

- Pour le bouclier : seule l'étape 1 du constat est demandée.
- Commit 1 : sans arme à bonus sur le lanceur, la table et le faisceau sont identiques (cas figés inchangés, sans régénération). Après des tirs d'épée, la protéine reste candidate au tour simulé suivant.
- Commit 2 : le test de consommation de `tests/shield-resistance-wisdom.test.mjs` (ligne 69) est réécrit et signalé ; les 4 cas figés régénérés sont nommés dans le commit.
- Aucun fichier d'un autre couloir n'est modifié : `ShotPlan.ts` (ENN) est seulement lu.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.

## À trancher par l'éleveur

Deux points. (1) Le blocage de la protéine par un bonus d'épée actif au tour réel : le traiter ici, dans une fiche à part, ou le laisser ? (2) La mémoire du dépôt (note « reference_moteur_bouclier_par_coup ») dit que l'éleveur a fait de la prise en compte des protections une priorité le 29 novembre ; la fiche reporte le crédit coup par coup de mes boucliers au jour où une puce de bouclier est équipée. Ce report lui convient-il ?

**Recommandation de l'étude.** (1) Fiche à part, après mesure. (2) Garder le report tant qu'aucune puce de bouclier n'est équipée : l'étape sûre est faite ici.

**Décision de l'éleveur (30 novembre 2026).** Recommandation acceptée.

L'agent applique cette décision. Si elle contredit une étape de « Travail demandé », la décision l'emporte et il le dit dans sa réponse.

**Décision de l'éleveur (30 novembre 2026).** Garder la fiche entière, épée large comprise : « si j'équipe une épée, je veux qu'elle soit bien prise en compte. L'équipement d'un poireau évolue rapidement d'une partie à l'autre, le code doit refléter cela et il ne faut pas faire un refactoring à chaque changement d'équipement. » Le bonus de force doit donc être lu dans les caractéristiques de l'arme (effet sur le lanceur, valeur, durée, cumul), pas codé pour l'épée large seule : toute arme qui pose un effet sur son lanceur est concernée.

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
