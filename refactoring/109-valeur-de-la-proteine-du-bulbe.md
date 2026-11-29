---
id: "109"
titre: "La protéine d'un bulbe vaut les dégâts que le chef prévoit vraiment"
couloir: FSC
priorite: P1
moteur: fable
reflexion: high
taille: M
depend_de: [108]
parallele_avec_precedente: non
etat: a-faire
---
# 109 · La protéine d'un bulbe vaut les dégâts que le chef prévoit vraiment

| | |
|---|---|
| Moteur | **Fable** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (108) | Non : même couloir. |
| Dépend de | 108 |
| Débloque | 110 |
| Couloir | FSC — Livre et faisceau (`src/Classes/Plannification/Book*.ts`, `CombatBook.ts`, `AllySupport.ts`, `StrengthBoost.ts`) |
| Priorité | P1 — à faire d'abord |
| Taille | M (une journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Le boost de force lancé sur un allié est valorisé comme si l'allié frappait de tous ses PT : la protéine du bulbe vaut 72 à 81 points même quand le chef ne peut pas frapper, et passe devant le soin d'un chef mourant (1 protéine sur 9 suivie de dégâts). Tirer sa valeur des dégâts de l'enchaînement retenu par le chef.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

### Constat 1 — confirmé, gravité majeure, effort M

Source : vérification « bulbes-compteur », verdict 8 ; constats d'audit : combats-equipe-4.

**Ce qui est établi.** La valeur d'un boost de force lancé sur un allié suppose que l'allié frappe de tous ses PT avec son meilleur item, sans regarder la portée, les boucliers ni son plan : la protéine d'un bulbe sur Kassbi vaut 72 à 81 points même quand le chef ne peut pas ou ne compte pas frapper. Elle passe devant le soin d'un chef blessé, et deux bulbes planifiés sur le même instantané la lancent en double.

**Ampleur.** MESURE : 1 protéine sur 9 suivie de dégâts notables, 27 PT de bulbe, 2 doublons (T10, T28). DEDUIT : environ 80 dégâts gagnés au total pour une valeur modélisée d'environ 700 points. Touche le chemin principal (livre du bulbe et plan du chef pour le bulbe) avec le profil actuel. Petit échantillon : 2 combats.

### Constat 2 — confirmé avec corrections, gravité mineure, effort S

Source : vérification « bulbes-compteur », verdict 10 ; constats d'audit : livre-preparation-15.

**Ce qui est établi.** bulbWorthOf prend cycle = max(1, cooldown) : NaN si cooldown est absent, 1 si cooldown vaut -1 (une fois par combat), et une couverture comptée à chaque tour si la recharge est plus courte que la durée ; une case d'invocation mortelle garde la valeur pleine ; les taux 0,48 / 0,33 / 0,13 viennent de bulbes joués avec l'ancienne règle.

**Ampleur.** Nulle aujourd'hui (DEDUIT de l'équipement réel et des données officielles des puces). Latent pour un futur bulbe au boost à recharge courte.

### Constat 3 — audit, gravité moyenne (reproduit-par-script)

Source : constat d'audit livre-preparation-7, non repris par un vérificateur : relire le code avant d'agir.

**Ce qui est établi.** Boost lancé sur un allié : valorisé sur durée − 1 tours, le moteur en donne durée

**Emplacements.** src/Classes/Plannification/AllySupport.ts:94, src/Classes/Plannification/AllySupport.ts:11, src/Classes/Plannification/BookBeam.ts:1716, src/Classes/Plannification/BookSummonValue.ts:60

**Effet.** Deux chemins censés donner la même chose divergent : la protéine d'un bulbe sur son invocateur et le boost d'un poireau sur un allié sont sous-évalués de moitié (durée 2) dans le choix réel, et un boost d'un tour vaut 0. Le soin ou le caillou passent devant à tort.

## Travail demandé

**Pour le constat 1.** Conforme à la règle d'or (une valeur du score tirée de la simulation, pas un seuil). Pour un bulbe du chef, l'information exacte existe dans le module : valeur du boost = somme, sur les tours du chef couverts, des dégâts de SON enchaînement retenu (tours 2 et 3 du meilleur noeud du faisceau) x gain / (100 + force). Etendre TacticalPlan.later avec ces dégâts, les garder dans le module à la fin du tour du chef, les lire dans allyBoostGain quand la cible est le chef. Pour un autre allié : le modèle de contact déjà écrit pour mes propres boosts sans tir (idleBoostCredit, BookBeam.ts:1646). Doublon : dans planForAllies, marquer « force déjà boostée ce tour » dès qu'un plan d'allié la booste, pour les alliés suivants.

**Pour le constat 2.** Deux gardes dans bulbWorthOf, sans changer le cas réel : cycle = max(1, cover, cooldown) quand cooldown est fini et positif ; cooldown négatif = une seule protéine sur l'horizon. Rien de plus tant que les combats du code actuel ne sont pas archivés ; le recalibrage des taux se fera sur ces combats.

**Pour le constat 3.** `covered = turns` pour une cible alliée dans `allyBoostGain` ; garder durée − 1 pour un boost sur soi après le tour du lancer. Mettre à jour le commentaire d'en-tête et docs/strategies.md.

## Tests de régression attendus

- **Constat 1.** Scénario A de probe_bulb.mjs (chef à 210/564, ennemi à 27 cases, enchaînement du chef à 0 dégât) : le bulbe choisit le bandage. Deux bulbes planifiés au même tour par le chef : une seule protéine. Chef qui prévoit 200 dégâts au tour suivant : la protéine reste choisie.
- **Constat 2.** tests/summon-value.test.mjs : bulbWorthOf avec cooldown -1 donne une valeur inférieure ou égale à celle du cycle 3 ; avec recharge 1 et durée 2, cycle vaut 2 ; avec la protéine réelle, total inchangé (24,36 sur les entrées de la sonde).

## Risques et points d'attention

- **Constat 1.** Une protéine posée à l'avance ne sera plus lancée si le chef ne prévoit pas de tir : baisse voulue, à suivre par la part des protéines suivies de dégâts. Si l'enchaînement du chef est coupé (profondeur 1), aucun dégât futur connu : retomber sur le modèle de contact, pas sur zéro.
- **Constat 2.** Aucun pour le bulbe chétif (cycle 3, cover 2 inchangés).

## Fichiers concernés (prévision)

- src/Classes/Plannification/AllySupport.ts
- src/Classes/Plannification/TacticalTypes.ts (`TacticalPlan.later`)
- src/Classes/Plannification/BookPlanner.ts
- src/Classes/Plannification/BookSummonValue.ts
- src/Team/TeamPlans.ts
- tests/
- docs/strategies.md

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `fix(livre): le boost d'un allié vaut les dégâts qu'il prévoit, pas ses PT pleins`
- `fix(livre): gardes de la valeur moyenne du bulbe (recharge absente ou courte)`

## Hors périmètre

- Ajouter un seuil du type « pas de protéine si le chef est loin » : interdit par la règle d'or.
- Le terme leurre.

## Critères de fin

- Indicateur à suivre en combat : part des protéines de bulbe suivies de dégâts du chef (1 sur 9 avant).
- Le constat d'audit « durée − 1 » (livre-preparation-7) est tranché dans la même fiche : dire ce que le moteur donne et aligner le calcul.
- Touche `TeamPlans.ts` : ne pas intégrer pendant une fiche EQP en cours.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Code : src/Classes/Plannification/AllySupport.ts:49-66 (allyTurnDamage : meilleur item répété dans les PT, ni portée ni cible), :84-99 (gain x (durée - 1)). Sonde probe_bulb.mjs relancée sur dist avec BULB_WEIGHTS : chef à 210/564, ennemi à 27 cases : `ally boost:protein>#0 72.2 ... s 110.8` choisi contre `ally heal:bandage>#0 29.6 ... s 62.9` ; allyTurnDamage = 208,6 (épée large, portée 1). Journaux recomptés (proteins.py, actions 302 et 101) : 9 protéines de bulbe sur le chef (7 à 55084891, 2 à 55084979). Dégâts du chef aux deux tours suivants : 0 (T7), 0 (T10, deux protéines), 0 (T14), 16 (T24), 0 (T28, deux protéines, chef à 210 PV, mort au tour 30) ; 299 au tour 3 de 55084979 ; combat fini pour la dernière. 55084891 T28 relu : le livre du chef prévoit `dmg 0.0` sur ses trois tours, et le plan qu'il calcule pour #7 retient la protéine (s 82,5) contre le bandage (s 30,8) ; #8 la choisit aussi de lui-même.

</details>

<details>
<summary>Constat 2</summary>

Sonde V5 de probe_ally.mjs relancée : référence 24,36 ; cycle 1 : 55,95 ; cooldown absent : NaN. Mais ces entrées n'existent pas avec l'équipement réel : API publique chip/get-all relue, protéine = recharge 3, durée 2, effet 38 (80 à 100) ; aucune puce de boost de force n'a de recharge -1 ; ferocity et doping (recharge 1, durée 2 et 3) sont de niveau 107 et 207 et ne font pas partie du bulbe chétif (caillou, protéine, bandage, casque), seule invocation de Kassbi avant corn (niveau 63) et rocky_bulb (105). cooldown est toujours défini par le jeu. La case mortelle : chooseSummonCell (BookSummon.ts:356-365) classe les cases non mortelles d'abord ; la survie moyenne S(k) s'applique partout, hypothèse écrite dans le fichier.

</details>

<details>
<summary>Constat 3</summary>

Moteur `Entity.startTurn` : un effet non périodique perd un tour au début du tour de son LANCEUR et tombe à 0 ; la cible alliée joue donc `durée` fois sous l'effet, quel que soit l'ordre de jeu. `allyBoostGain` compte `turns − 1`, alors que `bulbsRound` et `bulbWorthOf` comptent déjà la durée entière (correctif « c = 2 » de la doc). Script probe_misc.mjs (P4) : gain de 90 par tour, durée 2 → valeur 90 (moteur : 180) ; durée 1 → 0 (moteur : 90).

</details>
