---
id: "141"
titre: "Lancer légal et cibles exactes : un seul prédicat dit où un item se lance et quels effets atteignent quelle entité"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: L
depend_de: [140]
parallele_avec_precedente: non
autres_couloirs: [EQP, ENN]
decision_eleveur: prise
etat: a-faire
---
# 141 · Lancer légal et cibles exactes : un seul prédicat dit où un item se lance et quels effets atteignent quelle entité

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente (140) | Non : même couloir, une fiche à la fois. |
| Dépend de | 140 |
| Couloir | FSC — livre et faisceau (lecteurs EQP et ENN branchés sur le même prédicat) |
| Priorité | P1 (audit des effets, question 25) |
| Taille | L |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite par l'orchestrateur le 1er décembre 2026 sur l'audit des effets jusqu'au
niveau 120 (agent d'audit) et l'analyse de GrosPoivreau sur J8 (agent `stratege`), à la demande de l'éleveur (« tous les effets jusqu'au niveau
117 au moins ne sont pas modélisés » ; question 25 : « Oui go »), sans relecture contre le code par un tiers : relire chaque emplacement cité.
Règle de l'éleveur : le code prend en compte EXACTEMENT tout item équipable, sans refactoring à chaque nouvel équipement.

## Ce qui est établi

- **Mesuré (GrosPoivreau, 10 combats en `00680a7`, vérifié par l'orchestrateur)** : 35 lancers refusés par le jeu
  (`[Tactical] execution: chip unavailable: …`) : 22 ferocity, 8 drip, 5 rampart, soit 175 PT. 55183452 T3 : le plan
  `spark+stalactite support:rampart` compte 14 % de bouclier relatif sur moi (rampart additionne ses deux effets) ; la case (danger 840 contre
  747 PV) passe pour non mortelle ; rampart est refusé ; Maignant inflige 747.
- **Table du jeu (cache du banc, `items.json`, vérifiée par l'orchestrateur)** : ferocity BUFF_STRENGTH cibles 22 (invocations alliées seules),
  portée 1-8 ; rampart RELATIVE_SHIELD 9 % cibles 22 et 4 % cibles 14, portée 2-7 ; drip HEAL portée 2-6. Bits de `targets` : 1 ennemis, 2 alliés,
  4 lanceur, 8 non-invocations, 16 invocations ; le moteur exige tous les bits concernés (`Attack.filterTarget`).
- **Lu dans le code par l'agent d'audit (relu en partie par l'orchestrateur)** :
  - les boosts ne filtrent ni `targets`, ni `ON_CASTER`, ni la portée minimale, ni le motif : `boostItemsOf` (`BookCatalog.ts`),
    `strengthBoostOf` (son commentaire : « ciblage non vérifié »), `tpBoostOf`, `agilityBoostOf`, `rawBoostOf` (`ShotPlan.ts`) ; l'exécution
    lance `cast(chip, me)` (`TacticalExecution.ts`) et ne replanifie pas après un refus ;
  - même oubli pour mes soutiens sur moi (`catalogFor`, `featureMean` additionne tous les effets), le boost d'un allié (`allyAidsOf`,
    `BeamVariants.ts` ; `allyBoostValue`, `AllySupport.ts`), les boosts ennemis de la carte de danger (`EnemyMemory.ts`) et le soin ennemi
    (`healModelOf`, `HealModel.ts`) ;
  - mes bulbes sont exclus des alliés soutenus (`Brain/BookTurn.ts` : `!isAllySummon(ally)`, vérifié) : ferocity, faite pour eux, n'a aucun usage
    correct ;
  - `isCellInLaunchPattern` (`LaunchPattern.ts`) refuse la case du lanceur pour les motifs 4 et 6 (vérifié), alors que le moteur l'accepte
    toujours (`Map.java`) ; l'archive montre 18 prismes (motif 4) lancés sur soi ;
  - le filtre exact existe déjà pour les dégâts : `countsEntity`, `reachesTarget` (`ShotPlan.ts`).
- Mesuré sur l'archive (882 combats) : ferocity 58 plans retenus, 40 refus, 18 lancers sur un poireau sans effet (aucun effet de type 3 dans
  l'archive) ; rampart 15 plans, 15 refus ; drip 11 plans, 10 refus. whip (BUFF_TP, cibles 22), jump et grapple (effets « sur le lanceur »
  mélangés à une cible) ont le même défaut (déduit).

## Travail demandé

1. **Mesurer d'abord** : liste exhaustive des items de niveau ≤ 120 (et de tout item porté par nos poireaux) dont un lecteur propose un lancer
   illégal ou compte un effet qui n'atteint pas la cible ; nombre de refus par item dans l'archive.
2. **Un seul prédicat de lancer**, comme le moteur (`Map.java`, `Attack.java` du générateur officiel) : pour un item, un lanceur, une case de
   lanceur et une case visée : portée min et max, case du lanceur toujours permise, motif, ligne de vue ; et pour chaque entité de la zone, les
   effets qui l'atteignent (`targets` avec tous les bits, `ON_CASTER`, facteur de zone). La valeur d'un item sur une entité est la somme des
   effets qui l'atteignent ; un item qui ne m'atteint pas ne m'apporte rien.
3. **Brancher tous les lecteurs** sur ce prédicat : boosts sur moi (`boostItemsOf` et les lecteurs de `ShotPlan.ts`), soutiens sur moi
   (`catalogFor`), soutien d'un allié (`allyAidsOf`, `allyBoostValue`), soutiens des bulbes, boosts ennemis de la carte de danger, soin ennemi
   (`healModelOf`). Un seul code, pour moi, mes alliés, mes bulbes et l'ennemi. Corriger `isCellInLaunchPattern` en (0, 0).
4. **Mes bulbes deviennent des cibles d'aide** pour les aides que le livre sait déjà noter (soin, boost de dégâts : `allyBoostValue` sur les dégâts
   prévus du bulbe, fiches 308 et 311) : ferocity, whip sur mon bulbe. Les boucliers et le gain de vie max sur un allié restent hors de cette
   fiche (question 26 à l'éleveur).
5. **Exécution** : un lancer refusé (code de retour du jeu) ne doit plus laisser le tour vide si le plan peut se rejouer (le dire, chiffres à
   l'appui ; sinon le noter comme question).
6. **Noms** : compléter `types/leekwars.d.ts` avec les constantes d'effet et de modificateur utilisées (vérifiées sur la documentation officielle
   ou `constant/get-all`) ; retirer le commentaire périmé de `ShotPlan.ts` sur les effets 42 et 44.
7. Tests :
   - une puce {BUFF_STRENGTH, cibles 22, portée 1-8} n'est jamais proposée sur moi ; sur mon bulbe, elle vaut le gain de ses dégâts prévus ;
   - rampart sur moi vaut 0 ; drip n'est pas proposé sur ma case ; un prisme (motif 4) se lance sur moi ;
   - 55183452 T3 (état rejoué) : la case de danger 840 est mortelle pour 747 PV, le plan n'est plus `support:rampart` ; échoue aujourd'hui ;
   - garde : Kassbi et Poireautecteur, dont les items sont tous légaux sur eux : banc de rejeu inchangé ou écarts expliqués.
8. Banc de rejeu (`b473dad`, `64ad7bd`, `00680a7` pour GrosPoivreau) ; coût par `bench:ops`.

## Commits attendus

- `fix(livre): un seul prédicat dit où un item se lance et ce qu'il atteint`
- `feat(bulbes): mes bulbes reçoivent les boosts qui leur sont réservés`

Documents : `docs/strategies.md` (règle d'équipement), `docs/observation-et-faisceau.md` si le journal change, une ligne par commit dans `ChangeLog.md`.

## Hors périmètre

- Boucliers et vie max sur un allié ou un bulbe (rampart, loam sur le bulbe) : question 26.
- Formules de soin, soins périodiques, soin du b_laser (fiche 142) ; effets sur la durée (143) ; déplacements (144) ; zone multi-cibles (145).

## Critères de fin

- Chiffres de l'étape 1 ; tests de l'étape 7, ceux qui doivent échouer sans le changement échouant ; banc et coût ; `npm run typecheck` et
  `npm test` passent.
- Indicateurs à suivre en combat : lignes `chip unavailable` (GrosPoivreau : 35 sur 119 tours), part des PT employés (46 %).
