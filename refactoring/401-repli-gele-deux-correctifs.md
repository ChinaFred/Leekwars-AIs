---
id: "401"
titre: "Repli gelé : ne plus tirer des salves absorbées, et arrêter plus tôt le parcours de progression"
couloir: REP
priorite: P1
moteur: sonnet
reflexion: high
taille: S
depend_de: []
parallele_avec_precedente: oui
etat: a-faire
---
# 401 · Repli gelé : ne plus tirer des salves absorbées, et arrêter plus tôt le parcours de progression

| | |
|---|---|
| Moteur | **Sonnet** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (305) | Oui : couloir REP, indépendant de tous les autres. |
| Dépend de | aucune |
| Débloque | aucune |
| Couloir | REP — Repli gelé (`ReservePlan.ts`, `TacticalPlanner.ts`) : corrections de bug seulement |
| Priorité | P1 — à faire d'abord |
| Taille | S (moins d'une demi-journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Deux corrections permises par le gel du repli (bug et coût, aucune évolution) : le plan B dimensionne ses tirs sur les dégâts bruts et tire des salves entièrement absorbées par le bouclier de la cible (87 PT sans effet sur 11 tours) ; son parcours de progression explore jusqu'à 500 cases alors que seules ma case et ma zone sont lues.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

### Constat 1 — confirmé avec corrections, gravité mineure, effort S

Source : vérification « boucliers-degats », verdict 5 ; constats d'audit : execution-repli-budget-11.

**Ce qui est établi.** Le plan B (repli gelé, ReservePlan.ts) choisit et dimensionne ses tirs sur les dégâts moyens BRUTS, sans le bouclier de la cible : il tire des salves entièrement absorbées.

**Ampleur.** MESURÉ : 87 PT sans effet sur 11 tours de 4 combats (sur 443). Le gain en dégâts de la correction est faible : dans ces tours les autres items étaient presque tous absorbés aussi (55055291 tour 6 : flash net environ 10, magnum environ 8). Le vrai bénéfice est de ne plus entretenir la boucle « marche passive, salve à 0, tour encore passif » (55055291 tours 6 à 9, 55084891 tours 11 à 13).

### Constat 2 — confirmé avec corrections, gravité mineure, effort S

Source : vérification « accesseurs-ops », verdict 7 ; constats d'audit : execution-repli-budget-9.

**Ce qui est établi.** Le parcours inverse de progression du plan B (repli gelé) explore jusqu'à 500 cases alors que seules ma case et ma zone atteignable sont lues.

**Ampleur.** MESURÉ : 150 à 172 k ops par plan B qui marche sans tirer. DÉDUIT : la sortie anticipée en reprend 15 % (ennemi à 10 cases) à 55 % (à 6 cases), presque tout quand la cible touche ma zone ; « jusqu'à 150 000 » est le cas extrême.

### Constat 3 — audit, gravité mineure (prouve-par-lecture)

Source : constat d'audit coherence-docs-code-12, non repris par un vérificateur : relire le code avant d'agir.

**Ce qui est établi.** Le repli « gelé » a reçu cinq commits de comportement, et sa route de stagnation sert le chemin principal

**Emplacements.** src/Classes/Plannification/TacticalStagnation.ts:60, src/Classes/Plannification/ReservePlan.ts:178, src/Classes/Plannification/TacticalTypes.ts:32, src/Classes/Plannification/PassiveApproach.ts:47, docs/strategies.md:13

**Effet.** Le mot « gelé » ne décrit pas la réalité. Le repli absorbe encore de l'effort (environ 100 lignes en 24 heures), et une partie de son code n'est pas un repli.

## Travail demandé

**Pour le constat 1.** Correction de bogue du repli gelé, sans règle nouvelle : `const impact = netDamage(candidate, target)` ; ignorer le candidat si `impact <= 0` ; utiliser `impact` dans `damage` (lignes 304 et 368) et dans le nombre de lancers (ligne 366, ce qui évite aussi une division par 0).

**Pour le constat 2.** Sortie anticipée quand ma case et toutes les cases de reachable ont une distance (compteur des manquantes). Résultat identique : une distance de parcours en largeur est définitive dès qu'elle est posée. C'est une réduction de coût, compatible avec le gel.

**Pour le constat 3.** Dire dans le document que TacticalStagnation et PassiveApproach font partie du chemin principal. Réserver « gelé » à TacticalPlanner, TacticalScore, TacticalNextTurn et ReservePlan, avec la règle « bugs et plafonds seulement ».

## Tests de régression attendus

- **Constat 1.** Cible à bouclier absolu 90, Étincelle seule à portée : le plan B ne lance rien (aujourd'hui 3 étincelles). Cible à bouclier 70 avec Étincelle et Flash : il choisit Flash.
- **Constat 2.** Mêmes distances pour ma case et ma zone avec et sans sortie anticipée sur mondes aléatoires, et nombre de cases développées strictement plus petit quand la cible est proche.

## Risques et points d'attention

- **Constat 1.** Le comportement du plan B ne change que contre une cible sous bouclier. Quand tout est absorbé, il ne tire plus et passe à sa phase de progrès ou de soutien, à vérifier par le test.
- **Constat 2.** Faible. Si une case de ma zone est injoignable depuis les graines, le compteur n'atteint jamais zéro et le parcours reste complet, comme aujourd'hui.

## Fichiers concernés (prévision)

- src/Classes/Plannification/ReservePlan.ts
- tests/
- docs/strategies.md

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `fix(repli): le plan B tire sur les dégâts nets du bouclier de la cible`
- `perf(repli): sortie anticipée du parcours de progression`

## Hors périmètre

- Toute évolution du repli gelé : il ne reçoit que des corrections de bug.

## Critères de fin

- Le second commit rend un résultat identique (une distance de parcours en largeur est définitive dès qu'elle est posée).
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Code relu : ReservePlan.ts:304-305 (arme) et 365-368 (puce) lisent `candidate.damage` ; `netDamage` n'y sert qu'au bilan du laser (ligne 313). `consider` (lignes 285-295) départage d'abord par coût de déplacement, donc un tir à 0 dégât peut gagner.

Le plan B reste dans la chaîne principale : BookTurn.ts:98-100 l'appelle après la marche passive, et BookTurn.ts:103 quand le livre n'a pas de plan.

Journaux recomptés (reserve_zero.py) : 53 tours où le plan B tire, dans 34 combats (l'auditeur écrit 44 + 23). Sur les 28 tours qui ont une ligne d'historique : 84 tirs, dont 29 à 0 dégât (35 %) ; 11 tours avec au moins un tir à 0, dont 8 entièrement à 0, dans 4 combats (54981768, 55055291, 55055295, 55084891).

Cas cité revérifié : 55055291 tours 6, 7, 8 : « spark:1:0 » neuf fois, 27 PT, bouclier adverse 70 / 40 / 70 absolu plus 8 à 10 % relatif. 55084891 tours 11 à 13 : même scène contre 99 / 99 / 57 (l'autre auditeur écrit 90 à 142, qui sont les valeurs des tours 15 à 17). Les 29 tirs à 0 visaient tous une cible sous bouclier.

Le combat de test « Rex perd 0 PV » de la mémoire du dépôt n'est pas archivé : non revérifié.

</details>

<details>
<summary>Constat 2</summary>

Lu : ReservePlan.ts:106-128 (arrêt à 500 cases ou au budget) et :380-396 (seuls distances.get(origin) et les cases de reachable sont lus). Recompté dans les journaux : 33 plans B des combats récents, coût relatif avant exécution médian 167 439, groupe à 150-172 k et groupe à 33-50 k. Décompte du parcours : environ 200 à 230 ops natives et 110 de JS par case développée, soit 160 k pour 500 cases : le groupe haut est bien un parcours complet. Sonde de l'auditeur relancée : 1 360 appels à cellFromXY, 340 cases sur 341 ; son second cas (bulbe sans item à portée) ne lance aucun parcours.

</details>

<details>
<summary>Constat 3</summary>

git log, en lecture, depuis la déclaration « repli gelé » (présente dès la fusion 2b0258b du 28-11) :
- a627a9e : plafonds du plan B 3 → 30 % et de la route 4 → 10 % ;
- 1290bf4 : puce de zone, dans TacticalPlanner et ReservePlan ;
- b4a0c6f : règle des cibles, dans TacticalPlanner, ReservePlan et TacticalTypes ;
- cb144b8 : deux niveaux de destination, +49 / −27 lignes dans TacticalStagnation ;
- 0555ff1 : le plan B lit la carte du début de tour (`startThreat`), +26 lignes.

Tous sont étiquetés fix ou perf et motivés par un combat. Les deux derniers ajoutent pourtant une logique nouvelle.

Par ailleurs `stagnationEscape` (TacticalStagnation.ts) est appelé par `passiveApproach` avant le livre : ce fichier « gelé » décide 3,8 % des tours récents.

</details>
