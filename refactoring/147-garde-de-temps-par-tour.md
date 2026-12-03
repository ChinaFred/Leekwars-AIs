---
id: "147"
titre: "Garde de temps par tour : rester loin des 5 s du moteur, quel que soit le plafond d'opérations"
couloir: FSC
priorite: P0
moteur: opus
reflexion: xhigh
taille: M
depend_de: [135, 146]
parallele_avec_precedente: non
autres_couloirs: [EQP, ENN]
decision_eleveur: prise
etat: a-faire
---
# 147 · Garde de temps par tour : rester loin des 5 s du moteur, quel que soit le plafond d'opérations

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente (146) | Non : elle part de l'état déployé de J9 et du profil de Psykedeleek (`307c08c`). |
| Dépend de | 135, 146 |
| Couloir | FSC — livre et faisceau (tours de bulbe : EQP ; carte de danger : ENN) |
| Priorité | **P0** (question 28 : déploiement dès validation) |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite par l'orchestrateur le 3 décembre 2026 sur l'analyse de J9 (agent `stratege`,
faille F2) et la lecture d'une copie du moteur, à la demande de l'éleveur (question 28 : « Oui »). C'est une garde de budget, pas une décision
de jeu : ses bornes doivent être chiffrées et mesurées.

## Ce qui est établi

- **Règle du moteur** (lue par l'orchestrateur dans une copie de `PolyglotEntityAI.java` du 29 novembre,
  `/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/etude/observation/engine/polyglot_PolyglotEntityAI.java`,
  qu'elle soit celle du site est supposé ; c'est elle qui avait expliqué la panne de la fiche 313) :
  - `DEFAULT_TURN_WALL_CLOCK_LIMIT_MS = 5 000` : un tour qui dépasse 5 s de temps réel est coupé (`TOO_MUCH_OPERATIONS`, contexte fermé,
    module rechargé au tour suivant) ;
  - `MAX_WALL_CLOCK_TIMEOUTS = 3` : au 3e dépassement du combat, l'IA est neutralisée jusqu'à la fin ; dès le 1er si le tour coupé contient au
    moins 1 s de calcul natif non payé (`WATCHDOG_UNEXPLAINED_NANOS`) ;
  - budget de temps CPU « inexpliqué » de 15 s par combat : CPU − ops × 250 ns − appels hôte × 5 µs − 250 ms par tour − tolérance de
    chargement (1 s + 2 µs par caractère de l'entrée JS) ; épuisé : neutralisée ;
  - le compteur d'opérations lu par l'IA (`getOperations`) est déterministe (instrument de comptage) : il ne suit pas le temps. L'IA ne peut
    pas lire l'heure (`getTime` rend l'heure du début du combat, documentation officielle, relevé par le stratège).
- **Mesuré par le stratège sur J9 (`de569fe`)** : 14 tours coupés (`too_much_ops`, entrée type 8 code 101 puis type 6 code 113) : 12 de
  GrosPoivreau (plafond 20 M d'opérations) dans 6 combats, 1 de Kassbi (55265644 T1, plafond 7 M), 1 de bulbe (même combat, T48) ; 0 en J7 et
  J8. 5 des 6 combats de GrosPoivreau touchés sont perdus ; 55238171 : tours 1 à 3 coupés, 4e neutralisé. 4 coupures sur 13 au tour 1 (12 %
  des tours). `data.ops` de `fight.json` = somme des lignes `Operations:` à 0,01 % près ; d'où les opérations des tours coupés : environ 4,7 M
  (55223142 T1), 5,1 M (55265644 T1), 6,3 M par tour (55238171). En J8, GrosPoivreau passait 11,86 M sans incident ; en J9, d'autres tours
  passent à 18,4 M. Kassbi s'arrête entre deux lignes consécutives du journal sans calcul entre elles.
- **Déduit** : le code de J9 (fiches 141 à 146 : `ItemReach.ts`, `ItemCare.ts`, `AllyGuard.ts`, `BookZoneSum.ts`, `RareEffects.ts`, sauts…)
  coûte plus de temps réel par opération comptée (travail natif non compté : tableaux créés, `map`/`filter`/fermetures, `Map`/`Set`, copies), et
  le premier tour (code froid, 1 à 16 µs par opération selon le moteur) est le plus exposé.

## Travail demandé

1. **Mesurer d'abord** le temps réel par opération comptée, build J8 (`00680a7`) contre build J9 (`de569fe`) sur les mêmes tours : rejeu du
   banc (`bench:ops` donne les opérations modélisées), chronométré par phase (`prepare`, niveaux, carte de danger, tour de bulbe) et par module
   chaud. Node (V8) n'est pas GraalJS : dire ce que cette mesure vaut. Identifier le code de J9 dont le rapport temps / opération est le plus haut.
2. **Réduire ce coût natif sans changer une décision** (banc de rejeu : 0 tour changé) : tables et valeurs précalculées une fois par recherche,
   pas de tableaux ni de fermetures créés dans les boucles chaudes, `for` indexé, mémoïsation par clé. Donner le gain mesuré.
3. **Garde de temps chiffrée** : un plafond d'opérations par tour indépendant du plafond du poireau, choisi pour que le pire temps par opération
   mesuré (avec la part du 1er tour, code froid, et du rechargement après une coupure) reste loin de 5 s (par exemple sous 2,5 s) ; plus bas au
   premier tour d'un contexte. Il s'ajoute à `bookSearchCap()` (fiche 135) pour le livre, la carte de danger et les tours de bulbe. Chaque
   constante a sa mesure et son commentaire ; aucune décision de jeu n'en dépend autrement que par la profondeur atteinte.
4. **Journal** : une ligne essentielle bon marché avant la recherche et après chaque niveau (opérations atteintes), pour situer une coupure dans
   un prochain combat ; et une ligne en début de tour qui signale qu'un tour précédent a été coupé (contexte rechargé), si on peut le détecter.
5. Tests : la garde calculée pour 3 M, 7 M et 20 M d'opérations (et au 1er tour) ; un tour de GrosPoivreau (état de 55238171 T1 ou d'un combat
   coupé, rejoué) reste sous la garde ; banc de rejeu sur `de569fe` et `00680a7` : décisions inchangées hors tours que la garde raccourcit
   (listés) ; coût par `bench:ops`.

## Commits attendus

- `perf(livre): le code de J9 coûte moins de temps par opération`
- `fix(budget): garde de temps par tour, loin des 5 s du moteur`

Documents : `docs/strategies.md` (budgets), `docs/observation-et-faisceau.md` (journal), une ligne par commit dans `ChangeLog.md`.

## Hors périmètre

- Toute décision de jeu (duel, protections, usages limités : fiches suivantes).

## Critères de fin

- Chiffres de l'étape 1 avec étiquette ; gain de l'étape 2 ; constantes de la garde et leur mesure ; tests ; banc et coût ;
  `npm run typecheck` et `npm test` passent.
- Indicateur en combat : `too_much_ops` par tour joué (J9 : 14), surtout chez GrosPoivreau (12 en 30 combats) ; profondeur atteinte.
