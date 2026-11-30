---
id: "109"
titre: "La protéine d'un bulbe vaut les dégâts que le chef prévoit vraiment"
couloir: FSC
priorite: P1
moteur: fable
reflexion: high
taille: L
depend_de: [108, 301]
parallele_avec_precedente: non
autres_couloirs: [EQP]
decision_eleveur: prise
etat: a-faire
---
# 109 · La protéine d'un bulbe vaut les dégâts que le chef prévoit vraiment

| | |
|---|---|
| Moteur | **Fable** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (108) | Non : même couloir, une fiche à la fois. |
| Dépend de | 108, 301 |
| Débloque | 120 |
| Couloir | FSC — Livre et faisceau (`src/Classes/Plannification/Book*.ts`, `CombatBook.ts`, `AllySupport.ts`, `StrengthBoost.ts`) |
| Priorité | P1 — à faire d'abord |
| Taille | L (plusieurs sessions) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Le boost de force lancé sur un allié est valorisé comme si l'allié frappait de tous ses PT : la protéine du bulbe vaut 72 à 81 points même quand le chef ne peut pas frapper, et passe devant le soin d'un chef mourant (1 protéine sur 9 suivie de dégâts). Tirer sa valeur des dégâts de l'enchaînement retenu par le chef.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

Chemins abrégés : `AllySupport.ts`, `BookBeam.ts`, `BookPlanner.ts`, `BookSummon.ts`, `BookSummonValue.ts` et `TacticalTypes.ts` sont sous `src/Classes/Plannification/` ; `TeamPlans.ts` est sous `src/Team/`. Les combats cités sont sous `LWGarden/Data/fights/<id>/`. « Chef » : le poireau qui invoque, ici Kassbi. Un bulbe exécute le module de son invocateur : il lit les variables de module que le chef a écrites. « T10 » veut dire tour 10. « Sonde » : un script de l'étude sur le code compilé, pas un combat.

### Constat 1 — confirmé, gravité majeure, effort M

Source : vérification « bulbes-compteur », verdict 8 ; constats d'audit : combats-equipe-4.

**Ce qui est établi.** La valeur d'un boost de force lancé sur un allié sort de `allyBoostGain` (`AllySupport.ts`, lignes 84-100) : gain de dégâts d'un tour de l'allié × tours couverts. Le tour de l'allié est estimé par `allyTurnDamage` (lignes 49-66) : son meilleur item répété dans tous ses PT, sans regarder la portée, les boucliers de la cible ni son plan. La protéine d'un bulbe sur Kassbi vaut ainsi 72 à 81 points même quand le chef ne peut pas, ou ne compte pas, frapper. Elle passe devant le soin d'un chef blessé. Et deux bulbes planifiés par le chef sur le même état (`planForAllies`, `TeamPlans.ts`, lignes 207-260) la reçoivent tous les deux : elle part en double.

**Ampleur.** MESURÉ dans les journaux, sur 2 combats (petit échantillon) : 9 protéines de bulbe lancées sur le chef (7 au combat 55084891, 2 au combat 55084979), soit 27 PT de bulbe. Une seule est suivie de dégâts notables du chef à ses deux tours suivants (299 au tour 3 de 55084979). Combat 55084891 : 0 dégât après T7, 0 après T10 (deux protéines), 0 après T14, 16 après T24, 0 après T28 (deux protéines, chef à 210 PV, mort au tour 30). Deux doublons : T10 et T28. DÉDUIT : environ 80 dégâts gagnés au total pour une valeur modélisée d'environ 700 points. MESURÉ par sonde (script non conservé), avec les poids des bulbes, chef à 210/564 PV, ennemi à 27 cases : `ally boost:protein>#0 72.2 … s 110.8` choisi contre `ally heal:bandage>#0 29.6 … s 62.9` ; `allyTurnDamage` y vaut 208,6 (épée large, portée 1). Relu dans le journal de 55084891, T28 : le livre du chef prévoit `dmg 0.0` sur ses trois tours ; le plan qu'il calcule pour le bulbe #7 retient la protéine (s 82,5) contre le bandage (s 30,8), et le bulbe #8 la choisit aussi de lui-même. Le défaut est sur le chemin principal : livre du bulbe, et plan du chef pour le bulbe.

### Constat 2 — confirmé avec corrections, gravité mineure, effort S

Source : vérification « heuristiques », verdict 8 ; constats d'audit : livre-preparation-7, coherence-docs-code-8.

**Ce qui est établi.** `allyBoostGain` compte durée − 1 tours couverts (`AllySupport.ts`, ligne 94). Le moteur en donne durée : un effet perd un tour au début du tour de son LANCEUR ; lancé par X sur Y, il couvre `durée` tours de Y, quel que soit l'ordre de jeu (contrat, section 8). `bulbWorthOf` (`cover` = durée, `BookSummonValue.ts`, ligne 80) et `bulbsRound` (`BookBeam.ts`, ligne 1716) comptent déjà la durée entière. Réserve : quand une entité meurt, le moteur retire de leurs cibles tous les effets qu'elle a lancés (`Entity.die`, relu dans le moteur officiel). La durée entière est donc un maximum, perdu si le lanceur, un bulbe, meurt avant.

**Ampleur.** MESURÉ (`refactoring/sondes/heuristiques/allyboost.py`) : 9 tours archivés où un boost d'allié était candidat (protéine d'un bulbe sur Kassbi, valeur 81,2), choisi 9 fois sur 9 : aucune décision n'aurait changé avec la bonne durée. Boost de poireau à poireau : aucun combat archivé. DÉDUIT : corrigée seule, la durée double une valeur déjà trop haute (81 devient 162, contre 29,6 pour le soin).

### Constat 3 — confirmé avec corrections, gravité mineure, effort S

Source : vérification « bulbes-compteur », verdict 10 ; constats d'audit : livre-preparation-15.

**Ce qui est établi.** `bulbWorthOf` (`BookSummonValue.ts`, lignes 69-86) prend `cycle = max(1, cooldown)` (ligne 81). Cela donne `NaN` si la recharge est absente, 1 si elle vaut −1 (une fois par combat), et une couverture comptée à chaque tour si la recharge est plus courte que la durée. Deux autres points sont relevés, sans travail demandé ici : une case d'invocation mortelle garde la valeur pleine (`chooseSummonCell`, `BookSummon.ts`, lignes 357-366, classe seulement les cases non mortelles d'abord ; la survie moyenne s'applique partout, hypothèse écrite dans le fichier) ; les taux 0,48 / 0,33 / 0,13 (`BULB_BEHAVIOR`, ligne 45) viennent de bulbes joués avec l'ancienne règle d'invocation.

**Ampleur.** Nulle aujourd'hui, DÉDUIT de l'équipement réel et des données officielles des puces : la protéine a une recharge de 3 et une durée de 2 ; aucune puce de boost de force n'a une recharge de −1 ; les boosts à recharge 1 (`ferocity`, `doping`) sont de niveau 107 et 207 et ne font pas partie du bulbe chétif, seule invocation de Kassbi ; la recharge est toujours définie par le jeu. MESURÉ par sonde (script non conservé) : total de référence 24,36 ; avec un cycle de 1 : 55,95 ; recharge absente : `NaN`. La référence 24,36 est le total de `summonValue` pour les entrées `facts` de `tests/summon-value.test.mjs` (recalculé à la relecture). Défaut latent, pour un futur bulbe au boost à recharge courte.

## Travail demandé

Deux commits, dans cet ordre. Les fiches 101 à 108 sont intégrées : retrouve chaque endroit par son nom. Pour chaque commit : écris d'abord les tests de la section suivante, vois-les échouer.

### Commit 1 — `fix(livre): le boost d'un allié vaut les dégâts qu'il prévoit`

Ce commit traite les constats 1 et 2 ensemble : la valeur et la durée changent dans le même commit, jamais la durée seule.

Dégâts prévus du chef :

1. `TacticalPlan.later` (`TacticalTypes.ts`, ligne 146) : ajoute les dégâts prévus de chaque tour simulé après le tour 1, tels que le meilleur enchaînement les donne (`outcome.damage` de chaque étape, suite comprise). `laterOf` (`BookPlanner.ts`, lignes 445-452) les remplit.
2. Garde ces dégâts dans une variable de module, par identifiant d'entité et numéro de tour, quand `planWithBook` rend le plan de cette entité (par exemple dans `AllySupport.ts`, à côté de `tpSeen`). Ajoute la remise à zéro pour les tests, comme `resetAllyTp`.
3. `allyBoostGain` (`AllySupport.ts`, lignes 84-100), boost de force sur une cible dont les dégâts prévus de ce tour sont connus : valeur = somme, sur ses tours couverts, de (dégâts prévus du tour × gain / (100 + force)) ; lis la première ligne des « Risques » pour la force à prendre. Pour une protéine de durée 2 lancée par un bulbe juste après le tour 1 du chef, les tours couverts sont les tours 2 et 3 de l'enchaînement du chef.
4. C'est une valeur du score tirée de la simulation, conforme à la règle d'or. N'ajoute aucune condition du type « pas de protéine si le chef est loin ».

Cible sans dégâts prévus connus :

5. Les cas : un autre poireau allié ; un chef dont l'enchaînement s'arrête à la profondeur 1 ; un tour couvert au-delà des tours simulés ; un boost évalué pendant la recherche du chef lui-même, avant que son plan soit choisi (`SummonEnv.leaderBoost`, `BookPlanner.ts`, lignes 283-287) ; un plan du chef qui ne vient pas du livre.
6. Dans ces cas, reprends le modèle de contact déjà écrit pour mes propres boosts sans tir, `idleBoostCredit` (`BookBeam.ts`, lignes 1646-1665) : premier tir possible au tour s = max(1, ⌈(distance − PM − portée max) / (PM + PM de l'ennemi)⌉) ; un boost de durée d ne sert que les tours où un tir est possible. Ne retombe ni sur zéro, ni sur « tous ses PT à chaque tour ».
7. Dans ce modèle de repli, applique le taux d'usage mesuré du boost, 0,33 : la part des tours boostés où le boost a servi. C'est la valeur de `BULB_BEHAVIOR.boost` (`BookSummonValue.ts`, ligne 45).

Durée :

8. Tours couverts = durée quand la cible n'est pas le lanceur (ligne 94 : durée − 1 aujourd'hui).
9. Si le lanceur est un bulbe, pondère chaque tour couvert par la survie du bulbe (`BULB_SURVIVAL`, `BookSummonValue.ts`, ligne 32) : le moteur retire les effets d'un lanceur mort.
10. `allyBoostGain` et `allyBoostValue` ne reçoivent pas le lanceur aujourd'hui : ajoute ce paramètre. Appelants : `BookPlanner.ts`, lignes 285 et 291 (le lanceur est un bulbe simulé) ; `BookBeam.ts`, ligne 1355 (le lanceur est `env.me`, poireau ou bulbe).

Doublon :

11. `planForAllies` (`TeamPlans.ts`, lignes 207-260) : dès qu'un plan d'allié calculé dans ce tour booste la force d'un allié (`plan.allySupports`, `kind` « boost »), marque cette force « déjà boostée ce tour » pour les alliés suivants de la boucle. Aujourd'hui `allyBoostValue` ne regarde que les effets actifs de la cible (`boosted`, `AllySupport.ts`, lignes 68-78), pas les plans déjà posés.
12. Passe l'information au livre de l'allié suivant par une option de `planWithBook` (`BookOptions`, `BookPlanner.ts`), lue là où les soutiens d'allié sont listés (`allyOptions`, `BookBeam.ts`, lignes 1335-1359). Le boost n'y est plus candidat pour cette cible ; le soin reste candidat.

Documents et tests existants :

13. Commentaire d'en-tête de `AllySupport.ts` (lignes 6-15) ; `docs/observation-et-faisceau.md`, lignes 147-148 (« × (durée − 1) ») ; `docs/strategies.md`, ligne 171 (poids `allyBoost`) et ligne 32 si elle décrit cette valeur. `docs/strategies.md` est à 250 lignes pour un budget de 250 : modifie en place.
14. Deux tests figent aujourd'hui la valeur erronée, dans `tests/team-support.test.mjs` : « ally boost value: the ally's extra damage per turn (best item, its PT) times the turns covered after this one » (ligne 139 : 160 pour une durée de 3, 0 pour une durée de 1) et « leek: the plan boosts an allied leek… » (ligne 164 : `ally boost:protein>#4 160\.0`). Réécris-les en gardant leur intention, et signale-le.
15. Incrémente `// file version: N` de chaque fichier `.ts` modifié ; une ligne dans `ChangeLog.md`. La ligne `Stratégie:` du commit donne la valeur de la protéine avant et après sur le test A.

### Commit 2 — `fix(livre): gardes de la valeur moyenne du bulbe`

1. `bulbWorthOf` (`BookSummonValue.ts`, lignes 69-86), ligne 81 : quand la recharge est finie et positive, `cycle = max(1, cover, cooldown)`.
2. Recharge négative (une fois par combat) : une seule protéine sur l'horizon.
3. Recharge absente ou non finie : la valeur doit rester finie, jamais `NaN`. L'étude ne fixe pas la lecture. La lecture prudente est celle de la recharge négative, comme `chipUsesOf` (`src/Classes/Context/ShotPlan.ts`, ligne 302) le fait pour une recharge inconnue. Dis ton choix dans le commit.
4. Le cas réel ne change pas : protéine du bulbe chétif (recharge 3, durée 2), `cycle` 3, `cover` 2, mêmes valeurs.
5. Rien de plus : ne recalibre pas `BULB_BEHAVIOR`, ne change pas la valeur d'une case d'invocation mortelle.
6. `docs/observation-et-faisceau.md`, ligne 185 (formule de V̄) : une précision seulement si la description devient fausse. `// file version`, `ChangeLog.md`.

## Tests de régression attendus

- **Commit 1, test A — `tests/team-support.test.mjs` (existe ; aide `bulbWorld`, ligne 40).** Un bulbe avec ses poids (`BULB_WEIGHTS`, `BookObjective.ts`), protéine et bandage prêts, chef à portée des deux, chef à 210 PV sur 564, ennemi à 27 cases, enchaînement du chef à 0 dégât sur ses tours suivants. Attendu : le bulbe choisit le bandage. Échoue aujourd'hui : il choisit la protéine (72,2 contre 29,6 dans la sonde).
- **Commit 1, test B — même fichier.** Même monde, mais le chef prévoit 200 dégâts au tour suivant : la protéine reste choisie. Garde-fou : il passe aujourd'hui.
- **Commit 1, test C — `tests/team-plans.test.mjs` (existe ; aide `teamWorld`, ligne 30, qui pose un bulbe).** Deux bulbes planifiés au même tour par le chef, protéine prête pour les deux. Attendu : une seule protéine dans les deux plans envoyés. Échoue aujourd'hui : deux (doublons mesurés en combat à T10 et T28 ; non rejoué en test).
- **Commit 1, test D — `tests/team-support.test.mjs`, sur `allyBoostGain` directement (modèle de repli, allié au contact).** Boost de durée 2 lancé par un poireau sur un poireau allié : la valeur vaut deux fois celle d'un tour couvert (une fois aujourd'hui). Durée 1 : valeur positive (0 aujourd'hui). Lanceur bulbe : la même valeur pondérée par la survie. Échoue aujourd'hui pour les trois.
- **Commit 2 — `tests/summon-value.test.mjs` (existe).** `bulbWorthOf` avec une recharge de −1 : valeur finie, inférieure ou égale à celle du cycle 3. Recharge 1 et durée 2 : `cycle` vaut 2. Recharge absente : valeur finie. Protéine réelle : `cycle` 3, `cover` 2, total inchangé (24,36 avec les entrées `facts` du fichier). Échoue aujourd'hui : `cycle` 1 pour une recharge de −1 ou de 1 (total 55,95), `NaN` pour une recharge absente.

## Risques et points d'attention

- **À VÉRIFIER AVANT D'AGIR : les dégâts prévus du chef peuvent déjà contenir la protéine.** L'étude donne la valeur comme dégâts prévus × gain / (100 + force). Vu à la relecture, non mesuré : quand un bulbe est sur le terrain, le faisceau du chef simule déjà son tour, et sa protéine entre dans l'état des tours suivants (`bulbsRound`, `BookBeam.ts`, lignes 1711-1717). Les dégâts des tours 2 et 3 du chef sont alors déjà boostés, et la formule surestime le gain : le bon calcul est dégâts × gain / (100 + force + gain). Avec une force de 160 et un gain de 90, l'écart est de 35 %. Garde avec chaque tour la force qui a servi à ses dégâts, ou dis dans le commit comment tu traites ce cas. Le but principal n'en dépend pas : un chef qui prévoit 0 dégât donne 0 dans les deux calculs.
- **Baisse voulue.** Une protéine posée à l'avance ne sera plus lancée si le chef ne prévoit pas de tir. À suivre par la part des protéines suivies de dégâts du chef (1 sur 9 avant).
- **Enchaînement court.** Si l'enchaînement du chef est coupé à la profondeur 1, aucun dégât futur n'est connu : modèle de contact, pas zéro. Depuis la fiche 107, un faisceau dont tous les nœuds partagent le tour 1 s'arrête à la profondeur 2 : il ne donne alors qu'un tour futur sur les deux que couvre la protéine.
- **Durée sans la valeur.** Corriger la durée sans la survie ni le taux d'usage survalorise la protéine face au soin du bulbe (81 devient 162, contre 29,6).
- **`planForAllies` change dans le couloir EQP.** Les fiches 301, 302 et 304 modifient cette fonction : après la fiche 301, le chef ne planifie plus que pour ses bulbes. Relis-la telle qu'elle est sur la branche d'intégration. Si le chef ne calcule plus de plan pour les bulbes (une des issues de la fiche 304), l'étape du doublon n'a plus d'objet : chaque bulbe cherche alors à son tour et voit l'effet actif. Dis-le au lieu de l'écrire.
- **Constat 3.** Aucun effet pour le bulbe chétif (`cycle` 3, `cover` 2 inchangés).
- **Sondes.** `refactoring/sondes/bulbes-compteur/proteins.py` (protéines suivies de dégâts) et `refactoring/sondes/heuristiques/allyboost.py` (boosts d'allié candidats ; son module `loadlogs` n'est pas conservé) sont des points de départ non maintenus, aux chemins absolus à adapter. Les sondes `probe_bulb.mjs` (scénario du test A) et `probe_ally.mjs` (référence 24,36) ne sont pas conservées : les tests de cette fiche les remplacent.

## Fichiers concernés (prévision)

- `src/Classes/Plannification/AllySupport.ts` (commit 1 : `allyBoostGain`, `allyBoostValue`, dégâts prévus gardés, commentaire d'en-tête)
- `src/Classes/Plannification/TacticalTypes.ts` (commit 1 : `TacticalPlan.later` seulement)
- `src/Classes/Plannification/BookPlanner.ts` (commit 1 : `laterOf`, enregistrement des dégâts prévus, appelants des lignes 285 et 291, option de `BookOptions`)
- `src/Classes/Plannification/BookBeam.ts` (commit 1 : `allyOptions`, appel de la ligne 1355 ; `idleBoostCredit` si son calcul du contact est partagé)
- `src/Team/TeamPlans.ts` (commit 1 : `planForAllies` ; couloir EQP)
- `src/Classes/Plannification/BookSummonValue.ts` (commit 2 : `bulbWorthOf`)
- `tests/team-support.test.mjs` (commit 1 : tests A, B, D et deux tests réécrits)
- `tests/team-plans.test.mjs` (commit 1 : test C)
- `tests/summon-value.test.mjs` (commit 2)
- `docs/strategies.md`, `docs/observation-et-faisceau.md`
- `ChangeLog.md`

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `fix(livre): le boost d'un allié vaut les dégâts qu'il prévoit`
- `fix(livre): gardes de la valeur moyenne du bulbe`

## Hors périmètre

- Ajouter un seuil du type « pas de protéine si le chef est loin » : interdit par la règle d'or.
- Le terme leurre.
- Recalibrer les taux 0,48 / 0,33 / 0,13 de `BULB_BEHAVIOR` : à faire sur les combats du code actuel, quand ils seront archivés (fiche 01).

## Critères de fin

- Indicateur à suivre en combat : part des protéines de bulbe suivies de dégâts du chef (1 sur 9 avant).
- La durée du boost d'allié (durée − 1 dans le code, durée dans le moteur) se corrige dans le même commit que la valeur : corrigée seule, elle double une valeur déjà trop haute (81 devient 162 contre 29,6 pour le soin).
- Touche `TeamPlans.ts` : ne pas intégrer pendant une fiche EQP en cours.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.
- `TacticalTypes.ts` porte aussi le budget de la recherche du repli gelé : seul le type `TacticalPlan.later` y change.

## À trancher par l'éleveur

Le doublon de protéine vient du plan du chef calculé pour deux bulbes sur le même état. Si la fiche 304 fait chercher chaque bulbe à son tour, il disparaît seul (le second bulbe voit l'effet actif). Faut-il le corriger ici, dans `planForAllies`, ou attendre la décision de la fiche 304 ?

**Recommandation de l'étude.** Attendre la décision de la fiche 304 : si chaque bulbe cherche à son tour, le doublon disparaît seul.

**Décision de l'éleveur (30 novembre 2026).** Recommandation acceptée.

L'agent applique cette décision. Si elle contredit une étape de « Travail demandé », la décision l'emporte et il le dit dans sa réponse.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Code : src/Classes/Plannification/AllySupport.ts:49-66 (allyTurnDamage : meilleur item répété dans les PT, ni portée ni cible), :84-99 (gain x (durée - 1)). Sonde probe_bulb.mjs (script non conservé) relancée sur dist avec BULB_WEIGHTS : chef à 210/564, ennemi à 27 cases : `ally boost:protein>#0 72.2 ... s 110.8` choisi contre `ally heal:bandage>#0 29.6 ... s 62.9` ; allyTurnDamage = 208,6 (épée large, portée 1). Journaux recomptés (refactoring/sondes/bulbes-compteur/proteins.py, actions 302 et 101) : 9 protéines de bulbe sur le chef (7 à 55084891, 2 à 55084979). Dégâts du chef aux deux tours suivants : 0 (T7), 0 (T10, deux protéines), 0 (T14), 16 (T24), 0 (T28, deux protéines, chef à 210 PV, mort au tour 30) ; 299 au tour 3 de 55084979 ; combat fini pour la dernière. 55084891 T28 relu : le livre du chef prévoit `dmg 0.0` sur ses trois tours, et le plan qu'il calcule pour #7 retient la protéine (s 82,5) contre le bandage (s 30,8) ; #8 la choisit aussi de lui-même.

</details>

<details>
<summary>Constat 2</summary>

Moteur relu (state/Entity.java, `startTurn`, lignes 1016-1035) : un effet non périodique est décompté au début du tour de son LANCEUR ; lancé par X sur Y, il couvre `durée` tours de Y quel que soit l'ordre de jeu. Vérifié dans fight.json 55082504 : protéine lancée sur soi au tour 1, retirée (`[303, 3]`) au début du tour 3. Sonde P4 relancée (durée 2 : 90 au lieu de 180). Correction à la proposition : `Entity.die()` (lignes 1078-1083) retire de leurs cibles tous les effets LANCÉS par l'entité morte ; la durée entière est donc un maximum, perdu si le lanceur (un bulbe) meurt avant.

</details>

<details>
<summary>Constat 3</summary>

Sonde V5 de probe_ally.mjs (script non conservé) relancée : référence 24,36 ; cycle 1 : 55,95 ; cooldown absent : NaN. Mais ces entrées n'existent pas avec l'équipement réel : API publique chip/get-all relue, protéine = recharge 3, durée 2, effet 38 (80 à 100) ; aucune puce de boost de force n'a de recharge -1 ; ferocity et doping (recharge 1, durée 2 et 3) sont de niveau 107 et 207 et ne font pas partie du bulbe chétif (caillou, protéine, bandage, casque), seule invocation de Kassbi avant corn (niveau 63) et rocky_bulb (105). cooldown est toujours défini par le jeu. La case mortelle : chooseSummonCell (BookSummon.ts:357-366) classe les cases non mortelles d'abord ; la survie moyenne S(k) s'applique partout, hypothèse écrite dans le fichier.

</details>
