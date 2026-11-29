---
id: "02"
titre: "Journaliser le coût de l'observation, du tour de bulbe et des phases non comptées du faisceau"
couloir: PREP
priorite: P1
moteur: opus
reflexion: medium
taille: S
depend_de: []
parallele_avec_precedente: oui
etat: a-faire
---
# 02 · Journaliser le coût de l'observation, du tour de bulbe et des phases non comptées du faisceau

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **moyen (`medium`)** |
| Parallèle avec la fiche précédente (01) | Oui. Les couloirs FSC, ENN et EQP attendent cette fiche (elle touche un peu de chacun de leurs fichiers). |
| Dépend de | aucune |
| Débloque | 101, 201, 301 |
| Couloir | PREP — Préparation : mesure, outillage, documents (fiches toutes parallèles entre elles) |
| Priorité | P1 — à faire d'abord |
| Taille | S (moins d'une demi-journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Ajouter trois mesures au journal de combat, sans changer aucune décision : le coût de l'observation du tour, le compteur d'opérations à l'entrée et à la fin d'un tour de bulbe, et les deux phases du faisceau qui n'ont pas de compteur. Toutes les fiches de performance et de budget lisent ces lignes.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

### Constat 1 — confirmé, gravité mineure, effort S

Source : vérification « accesseurs-ops », verdict 9 ; constats d'audit : mesures-ops-6, observation-14.

**Ce qui est établi.** Aucune ligne de journal n'isole le coût de l'observation, ni celui de la mise en place d'un noeud et du passage au niveau suivant dans le faisceau ; le tour d'un bulbe n'a pas de ligne Operations.

**Ampleur.** Aucun gain direct. Coût de la mesure : trois lectures de System.operations et une ligne (100 ops + 1 par caractère), environ 200 ops par tour. DÉDUIT du moteur.

### Constat 2 — confirmé avec corrections, gravité mineure, effort M

Source : vérification « accesseurs-ops », verdict 6 ; constats d'audit : faisceau-13.

**Ce qui est établi.** Dans la boucle des candidats, une case sans tir est reclassée pour chaque variante de boost alors que sa note n'en dépend pas, et 12 à 15 % du tour à l'intérieur du faisceau n'ont aucun compteur. Le surcoût n'est pas d'un facteur 4.

**Ampleur.** MODÉLISÉ : borne supérieure 13 % du tour en phase d'approche avec deux boosts prêts (si les variantes en plus ne coûtaient rien) ; nul quand aucun boost n'est prêt. Gain réel non mesuré, inférieur à cette borne.

### Constat 3 — confirmé avec corrections, gravité moyenne, effort M

Source : vérification « bulbes-compteur », verdict 1 ; constats d'audit : execution-repli-budget-4, mesures-ops-1, combats-equipe-5.

**Ce qui est établi.** Au tour d'un bulbe, la fonction passée à summon s'exécute sur l'objet IA et le contexte JS de l'INVOCATEUR. System.operations n'y repart pas de zéro : il vaut le cumul des opérations HÔTE (fonctions de combat, accesseurs, builtins facturés) dépensées depuis le début du tour de l'invocateur, bulbes précédents compris, plus les instructions JS du seul tour en cours x 0,6 (elles, remises à zéro à chaque tour de bulbe). System.maxOperations est celui de l'invocateur (3 000 000). Correction du constat : tous les plafonds ne sont pas en cause. Le plafond global (0,95) et la garde d'exécution sont absolus A BON DROIT (la limite du moteur porte sur ce même compteur cumulé) ; les parts du livre, du plan conjoint et du plan B sont déjà relatives à leur entrée. Le seul plafond inadapté est celui de la carte de danger du bulbe (THREAT_MAP 0,60 absolu, observeForBulb sans ceilingFraction), et rien ne mesure le tour d'un bulbe.

**Ampleur.** MESURE : 132 tours de bulbe dans 6 combats, 0 action 1002 pendant un tour de bulbe, 1 seule coupure due au report (55084891 T10, 3e bulbe, sans effet car le plan du chef a été exécuté tel quel) ; lecture la plus haute dans un tour de bulbe 2 082 103 (69 %). Rang de jeu : 75 tours au rang 1, 37 au rang 2, 20 au rang 3 (49 tours pilotés par le livre : 35 / 13 / 1). DEDUIT : report au premier bulbe au plus 35 % (55084979 T2) à 56-65 % (55084891, 7 tours) de la fin de tour du chef, borne basse inconnue (observation et plan conjoint du bulbe non journalisés) ; un bulbe qui cherche ajoute environ 0,44 M au suivant. SUPPOSE : avec le code actuel (plans d'alliés jusqu'à 95 %), dégradation à partir du 2e ou 3e bulbe sans plan exécutable. Le « dépassement des 100 % probable » de mesures-ops-1 est exagéré : le plafond global absolu arrête la recherche avant, et le bulbe chétif (recharge 4, cooldown d'équipe) n'a jamais eu plus de 3 exemplaires vivants. Le titre « tous les plafonds » de execution-repli-budget-4 est trop large.

### Constat 4 — nouveau, trouvé pendant la vérification

Source : vérification « bulbes-compteur », constat nouveau 1.

**Ce qui est établi.** La ligne `Operations:` que trois auditeurs proposent d'écrire au tour du bulbe fausserait les opérations du chef dans FightSummary

**Emplacements.** LWGarden/src/FightSummary.py:206-210, src/Team/BulbTurn.ts:26

**Effet.** L'instrumentation demandée par execution-repli-budget-4, mesures-ops-1 et combats-equipe-5, écrite telle quelle, remplacerait les opérations du chef par celles de son premier bulbe dans le déroulé tour par tour et dans les statistiques tirées de ces tours, donc dans la mesure même qu'elle doit fournir.

## Travail demandé

**Pour le constat 1.** Ajouter la ligne `[Observe] ops: memory, reachable, threat`, les deux champs de BeamMeter et la ligne Operations en fin de tour de bulbe ; mettre à jour docs/observation-et-faisceau.md. Il n'est plus nécessaire d'attendre 20 combats pour optimiser : le monde instrumenté de refactoring/sondes/accesseurs-ops/ donne le coût hors ligne à 1-3 % près.

**Pour le constat 2.** Garder le point 1 (deux champs `setup` et `next` dans BeamMeter) et le point 4 (retirer les deux écritures mortes). Reporter les points 2 et 3 après les corrections plus simples de ce lot : gain borné, équivalence délicate (numérotation seq, entrée dans les 5 meilleurs).

**Pour le constat 3.** Dans l'ordre. 1) Instrumentation (S) : première ligne de playBulbTurn, lire System.operations (c'est exactement le report hôte, les instructions viennent d'être remises à zéro) ; en fin de tour, dans un try/finally hors de guarded, une ligne au contexte OPERATIONS `[Bulb] #id ops: entry E, end F/max (p %), leader ended at X`. Préfixe distinct de `Operations:` (voir le constat nouveau : FightSummary l'attribuerait au chef). 2) Observation à la demande (verdict suivant). 3) Plafond de la carte du bulbe relatif à son entrée, sans nouvelle constante : ceilingFraction = THREAT_MAP + (entrée/max) x (1 - THREAT_MAP/SEARCH_GLOBAL), soit 0,60 à l'entrée 0 (inchangé) et 0,82 à 60 %. NE PAS rendre relatifs le plafond global ni la garde d'exécution : ce serait autoriser le dépassement des 100 %. 4) Pas de réserve « bulbes » chez le chef, ni de bascule « le bulbe planifie seul » (combats-equipe-5, proposition 2) avant d'avoir les mesures du point 1 : la bascule rend au chef 12 à 28 % de ses ops mais chaque bulbe qui cherche reporte environ 0,44 M sur le suivant. Mettre docs/observation-et-faisceau.md à jour dans le même commit.

**Pour le constat 4.** Ecrire la ligne du bulbe sous un préfixe distinct (`[Bulb] #id ops: entry ..., end .../max`) et la faire lire par FightSummary comme opérations du tour du bulbe ; dans le même commit, borner la fenêtre d'un tour à `index <= end` et ne déclarer « interrompu » qu'un tour de poireau non invoqué. Test Python : combat avec bulbe et ligne `[Bulb] ops`, les ops du tour du chef restent celles de sa ligne `Operations:`.

## Tests de régression attendus

- **Constat 1.** Test de journal : la ligne `[Observe] ops` est émise une fois par tour sous le contexte operations et rien sans ce contexte.
- **Constat 2.** tests/book-beam-equivalence.test.mjs sur mondes aléatoires avec 0, 1 et 2 boosts prêts ; compteur d'itérations sans tir par noeud.
- **Constat 3.** tests/team-plans.test.mjs : playBulbTurn avec System.operations partant de 0,62 x max (horloge croissante) rend le même plan qu'à l'entrée 0 ; aujourd'hui : SEARCH CUT cases=0/23 puis marche de 3 PM sans protéine (sonde probe_bulb_entry.mjs). Second test : la ligne `[Bulb] ... ops` est écrite, y compris quand le tour lève.

## Risques et points d'attention

- **Constat 1.** Nul en combat ; les tests de politique du journal sont à compléter.
- **Constat 2.** Élevé pour le point 2 : une erreur d'ordre change le faisceau sans erreur visible.
- **Constat 3.** Point 3 : à entrée haute la carte peut prendre presque toute la place restante, le livre est alors coupé d'entrée (borné par le plafond global, pas de dépassement). Point 1 : environ 200 ops par tour de bulbe. Aucun changement de comportement quand l'entrée est sous 60 %.

## Fichiers concernés (prévision)

- src/Brain/TurnObservation.ts
- src/Brain/BookTurn.ts
- src/Team/BulbTurn.ts
- src/Classes/Plannification/BookBeam.ts (BeamMeter seulement)
- docs/observation-et-faisceau.md
- tests/ (politique du journal)

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `feat(journal): coût de l'observation, du tour de bulbe et des phases du faisceau` (Stratégie : aucun changement de comportement)

## Hors périmètre

- Toute optimisation : cette fiche mesure, elle ne réduit rien.
- Le plafond relatif de la carte du bulbe et l'observation à la demande : fiche 303.
- Les points 2 et 3 du constat « boucle des candidats » (équivalence délicate) : différés.

## Critères de fin

- Format exact de la ligne du bulbe : `[Bulb] #<id> ops: entry <E>, end <F>/<max> (<p> %)`, sous un préfixe autre que `Operations:` (la fiche 03 la lit).
- Une ligne `[Observe] ops: memory <a>, reachable <b>, threat <c>` par tour de poireau.
- Aucune décision ne change : la suite complète passe sans modifier une valeur attendue de plan.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Lu : BookTurn.ts:82 (`before = operations()` pris après observeTurn), BookBeam.ts:1375 (repère posé après les variantes et la zone), ThreatMap.ts:1626 (`operations` rempli seulement par buildTargetZone), BulbTurn.ts (pas d'appel à logTurnOperations). Dans mes rejeux, l'observation vaut 9 à 12 % du tour (maximum 49 %) et la part non attribuée du faisceau 12,4 %.

</details>

<details>
<summary>Constat 2</summary>

Lu : BookBeam.ts:1424-1511 ; la note sans tir est calculée une fois (idleScore), mais le groupe, la sonde, betterStep et rankOrder sont refaits par variante. tpSpent et boostsCast ne sont lus par aucun objectif (BookObjective.ts:34-36). Mesure sur 39 états réels sans tir au tour 1, profondeur 3 des deux côtés : cand avec 4 variantes vaut 1,33 fois cand avec une seule, pas 4 (les tirs des tours simulés et les recharges des boosts lancés diluent l'effet). Parts modélisées : cand 33 à 43 % du tour, non attribué 12,4 % : cohérent avec les 41 % et 14,6 % des journaux.

</details>

<details>
<summary>Constat 3</summary>

MOTEUR relu par GET (copies dans (sources du moteur non conservées : les relire par GET)). fight/Fight.java l.415-427 : le tour d'un bulbe appelle runTurn sur son BulbAI ; EntityAI.runTurn l.524 fait resetCounter() sur CET objet (le BulbAI, compteur inutilisé) ; BulbAI.runIA l.44-62 exécute mAIFunction.run(mOwnerAI) et ne remet le compteur de l'invocateur à zéro que pour un réveil de plante. polyglot/TypeMarshaller.wrapGuestFunction l.108-127 route vers PolyglotEntityAI.runGuestCallback l.1984-1999, qui appelle beginCounterTurn l.2087-2095 : statementCounter.execute("turn", getMaxOperations(), opsFactor, super.getOperations()). StatementCounter.java l.126-131 : cell[0]=0 (instructions à zéro), host = compteur hôte de l'invocateur, limite = (budget - host)/facteur ; total() l.111 = host + compte x facteur ; opsFactor js = 0,6 (PolyglotEntityAI l.273-278). resources/polyglot/objects.js l.592-593 : operations lu côté invité, maxOperations = F.getMaxOperations() de l'IA propriétaire. Dépassement : mapException l.2388-2391 rend TOO_MUCH_OPERATIONS sans fermer le contexte ; l'erreur est attribuée au bulbe, seul son tour est perdu.
JOURNAUX recomptés (timeline.py, bulbscan.py du même dossier). 55084891 T9 : chef `Operations: 1831801` ; bulbe #3 (rang 1) lit current 1 641 620 après 490 893 ops de travail journalisé (livre 319 524 + plan B 171 369) ; bulbe #2 (rang 2) lit 2 082 103 après le même travail (320 316 + 172 093) : +440 483 d'un bulbe au suivant. T10 : chef 2 151 310 ; #4 joue son livre (406 847), #3 exécute le plan du chef, puis #2 est coupé DANS sa carte : `SEARCH CUT [carte de danger] ops=1813824/3000000 paires=230 cases=20/22`. Sur 193 tours solo à 3 M avec 150 à 400 paires, tout le hors-planification (observation + exécution + fin) vaut 189 142 en médiane et 442 191 au plus : 230 paires ne coûtent pas 1,8 M, donc l'entrée de #2 était entre 1,37 M et 1,8 M : ni zéro, ni la fin du chef (2,15 M). 55084979 T2 : chef 1 878 691, bulbe à 1 203 951 dont 547 247 journalisés : entrée au plus 656 704 (35 %).
SONDE probe_bulb_entry.mjs (dist actuel, playBulbTurn avec un compteur d'entrée) : entrée 0, 1,0 M, 1,7 M : même plan (protéine sur le chef) ; entrée 1,81 M : `SEARCH CUT [carte de danger] ... cases=0/23`, livre refusé (truncated data), plan B géométrique : le bulbe marche 3 PM vers l'ennemi sans rien lancer ; entrée 2,86 M : aucune action.

</details>

<details>
<summary>Constat 4</summary>

FightSummary prend pour chaque tour les lignes d'index start à end + 1 et garde la DERNIERE ligne `Operations: n/m (`. Or les lignes du premier bulbe tombent souvent sur l'index end + 1 du chef (55084891 T10 : fin du chef à l'action 194, lignes du bulbe #4 à l'index 195). Preuve par injection, sur une copie du combat dans le dossier temporaire refactoring/sondes/bulbes-compteur/ (script fs_inject non conservé) : une ligne `Operations: 111111/3000000 (3.7%)` ajoutée à l'index 195, puis `FightSummary.py --data <copie> --fight 55084891 --turns` : le tour 10 du chef passe de « ops 72 % » à « ops 4 % ». Le dépôt n'a pas été modifié.

</details>
