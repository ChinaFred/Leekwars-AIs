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
| Débloque | 110, 120 |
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

Source : vérification « heuristiques », verdict 8 ; constats d'audit : livre-preparation-7, coherence-docs-code-8.

**Ce qui est établi.** `allyBoostGain` (AllySupport.ts:94) valorise un boost lancé sur un allié sur durée − 1 tours, alors que le moteur lui en donne durée ; `bulbWorthOf` (`cover` = durée) et `bulbsRound` (BookBeam.ts:1716) comptent déjà la durée entière.

**Ampleur.** MESURÉ (allyboost.py) : 9 tours archivés où un boost d'allié était candidat (protéine d'un bulbe sur Kassbi, valeur 81,2), choisi 9 fois sur 9 : aucune décision n'aurait changé. Boost de poireau à poireau : aucun combat archivé.

### Constat 3 — confirmé avec corrections, gravité mineure, effort S

Source : vérification « bulbes-compteur », verdict 10 ; constats d'audit : livre-preparation-15.

**Ce qui est établi.** bulbWorthOf prend cycle = max(1, cooldown) : NaN si cooldown est absent, 1 si cooldown vaut -1 (une fois par combat), et une couverture comptée à chaque tour si la recharge est plus courte que la durée ; une case d'invocation mortelle garde la valeur pleine ; les taux 0,48 / 0,33 / 0,13 viennent de bulbes joués avec l'ancienne règle.

**Ampleur.** Nulle aujourd'hui (DEDUIT de l'équipement réel et des données officielles des puces). Latent pour un futur bulbe au boost à recharge courte.

## Travail demandé

**Pour le constat 1.** Conforme à la règle d'or (une valeur du score tirée de la simulation, pas un seuil). Pour un bulbe du chef, l'information exacte existe dans le module : valeur du boost = somme, sur les tours du chef couverts, des dégâts de SON enchaînement retenu (tours 2 et 3 du meilleur noeud du faisceau) x gain / (100 + force). Etendre TacticalPlan.later avec ces dégâts, les garder dans le module à la fin du tour du chef, les lire dans allyBoostGain quand la cible est le chef. Pour un autre allié : le modèle de contact déjà écrit pour mes propres boosts sans tir (idleBoostCredit, BookBeam.ts:1646). Doublon : dans planForAllies, marquer « force déjà boostée ce tour » dès qu'un plan d'allié la booste, pour les alliés suivants.

**Pour le constat 2.** `covered = turns` quand la cible n'est pas le lanceur, multiplié par la survie du lanceur si c'est un bulbe (`BULB_SURVIVAL`), et, dans le même commit, le taux d'usage réel du boost : le modèle suppose l'allié tirant de tous ses PT à chaque tour couvert, alors que combats-equipe-4 mesure 0,33. Corrigée seule, la durée double une valeur déjà jugée trop haute. Mettre à jour le commentaire d'en-tête et docs/strategies.md ; deux tests fixent aujourd'hui la valeur erronée.

**Pour le constat 3.** Deux gardes dans bulbWorthOf, sans changer le cas réel : cycle = max(1, cover, cooldown) quand cooldown est fini et positif ; cooldown négatif = une seule protéine sur l'horizon. Rien de plus tant que les combats du code actuel ne sont pas archivés ; le recalibrage des taux se fera sur ces combats.

## Tests de régression attendus

- **Constat 1.** Scénario A de probe_bulb.mjs (chef à 210/564, ennemi à 27 cases, enchaînement du chef à 0 dégât) : le bulbe choisit le bandage. Deux bulbes planifiés au même tour par le chef : une seule protéine. Chef qui prévoit 200 dégâts au tour suivant : la protéine reste choisie.
- **Constat 2.** Boost de durée 2 sur un allié poireau : valeur = 2 × gain par tour ; durée 1 : valeur > 0 ; lanceur bulbe : valeur × survie.
- **Constat 3.** tests/summon-value.test.mjs : bulbWorthOf avec cooldown -1 donne une valeur inférieure ou égale à celle du cycle 3 ; avec recharge 1 et durée 2, cycle vaut 2 ; avec la protéine réelle, total inchangé (24,36 sur les entrées de la sonde).

## Risques et points d'attention

- **Constat 1.** Une protéine posée à l'avance ne sera plus lancée si le chef ne prévoit pas de tir : baisse voulue, à suivre par la part des protéines suivies de dégâts. Si l'enchaînement du chef est coupé (profondeur 1), aucun dégât futur connu : retomber sur le modèle de contact, pas sur zéro.
- **Constat 2.** Survalorisation de la protéine du bulbe face à son soin (81 -> 162 contre 29,6) si la durée est corrigée sans la survie ni le taux d'usage.
- **Constat 3.** Aucun pour le bulbe chétif (cycle 3, cover 2 inchangés).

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
- La durée du boost d'allié (durée − 1 dans le code, durée dans le moteur) se corrige dans le même commit que la valeur : corrigée seule, elle double une valeur déjà trop haute (81 devient 162 contre 29,6 pour le soin).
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

Moteur relu (state/Entity.java, `startTurn`, lignes 1016-1035) : un effet non périodique est décompté au début du tour de son LANCEUR ; lancé par X sur Y, il couvre `durée` tours de Y quel que soit l'ordre de jeu. Vérifié dans fight.json 55082504 : protéine lancée sur soi au tour 1, retirée (`[303, 3]`) au début du tour 3. Sonde P4 relancée (durée 2 : 90 au lieu de 180). Correction à la proposition : `Entity.die()` (lignes 1078-1083) retire de leurs cibles tous les effets LANCÉS par l'entité morte ; la durée entière est donc un maximum, perdu si le lanceur (un bulbe) meurt avant.

</details>

<details>
<summary>Constat 3</summary>

Sonde V5 de probe_ally.mjs relancée : référence 24,36 ; cycle 1 : 55,95 ; cooldown absent : NaN. Mais ces entrées n'existent pas avec l'équipement réel : API publique chip/get-all relue, protéine = recharge 3, durée 2, effet 38 (80 à 100) ; aucune puce de boost de force n'a de recharge -1 ; ferocity et doping (recharge 1, durée 2 et 3) sont de niveau 107 et 207 et ne font pas partie du bulbe chétif (caillou, protéine, bandage, casque), seule invocation de Kassbi avant corn (niveau 63) et rocky_bulb (105). cooldown est toujours défini par le jeu. La case mortelle : chooseSummonCell (BookSummon.ts:356-365) classe les cases non mortelles d'abord ; la survie moyenne S(k) s'applique partout, hypothèse écrite dans le fichier.

</details>
