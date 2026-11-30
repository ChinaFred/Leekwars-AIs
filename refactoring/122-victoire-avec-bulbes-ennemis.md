---
id: "122"
titre: "La victoire est reconnue quand le dernier poireau ennemi meurt, même si ses bulbes vivent"
couloir: FSC
priorite: P1
moteur: opus
reflexion: high
taille: S
depend_de: [102]
parallele_avec_precedente: non
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 122 · La victoire est reconnue quand le dernier poireau ennemi meurt, même si ses bulbes vivent

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (121) | Non : même couloir, une fiche à la fois. À faire après la 109, avant 110. |
| Dépend de | 102 |
| Couloir | FSC — livre et faisceau |
| Priorité | P1 |
| Taille | S |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite par l'orchestrateur le 30 novembre 2026, sans relecture
contre le code par un tiers : relire chaque emplacement cité.

## Mission

Depuis la fiche 102 (déployée avec J1), une étape du tour joué qui gagne le combat (`outcome.won`) passe devant toute autre.
Mais `won` n'est vrai que si **tous** les ennemis vivants de l'état meurent dans l'étape. Or le moteur tue les invocations d'une
entité quand elle meurt. Quand Kassbi tue le dernier poireau ennemi alors qu'un de ses bulbes est une cible vivante de l'état,
le combat est gagné, mais le livre ne le voit pas : l'étape gagnante peut passer derrière un soin, une invocation ou une attente.

**Décision de l'éleveur (30 novembre 2026) :** ouvrir cette fiche. C'est une correction du modèle que le score lit, pas un seuil.

## Ce qui est établi

- **Moteur** (lu par GET le 30 novembre) : `state/Entity.java`, fin de `die()`, bloc « Kill summons » : toute entité de la même
  équipe dont `isSummon()` est vrai et dont l'invocateur est l'entité qui meurt meurt aussi (`state.onPlayerDie(e…)`, `e.die()`).
  Le combat s'arrête dès qu'une seule équipe a des vivants (`State.isFinished`).
- **Code** (`src/Classes/Plannification/BookBeam.ts`, au commit `d1cc2af`) : `stepOf` calcule
  `won = sure && (follow === undefined ? facts.alive === 1 : followSure && facts.alive === 2)` (vers la ligne 561) ; la lecture
  rapide des classes de combos fait de même (`won: facts.alive === 1 && sure`, vers la ligne 1310, et `facts.alive === 2` pour la
  suite « achever puis entamer », vers la ligne 1417). `facts.alive` compte les ennemis vivants de l'état, bulbes ciblés compris.
- **Fréquence : inconnue.** À mesurer (étape 1).

## Travail demandé

1. **Mesurer d'abord.** Dans l'archive (`LWGarden/Data/fights/`), compter les tours de nos poireaux où, au début du tour, le
   dernier poireau ennemi vivant a au moins une invocation vivante, et parmi eux ceux où une mise à mort de ce poireau était à
   portée. Sur le banc de rejeu (`npm run bench`), relever les tours où la correction change le tour 1. Donner les deux chiffres.
2. **Modèle.** Une étape gagne si, après elle, aucun ennemi vivant de l'état ne reste qui ne soit pas une invocation d'un ennemi
   tué. Lire l'invocateur d'une entité par l'API (`entity.summoner`, déjà déclaré et lu en combat par la fiche 301 ; vérifier
   `types/leekwars.d.ts`). Un bulbe dont l'invocateur est vivant compte toujours. Une invocation dont l'invocateur est inconnu
   compte comme vivante (lecture prudente).
3. Appliquer la même règle aux trois endroits qui calculent `won` (étape, lecture rapide des classes, suite « achever puis
   entamer »), et à tout autre endroit qui juge « tous les ennemis morts » (chercher `alive === 1`, `alive === 2`, `finishedOf`).
   Une fonction unique, lue partout, plutôt que trois copies.
4. La part de danger d'un bulbe tué avec son invocateur disparaît aussi de la case finale et des tours simulés, comme celle d'un
   ennemi tué (même mécanique que `withoutPart`).
5. Tests (`tests/combat-book-beam.test.mjs`) :
   - dernier poireau ennemi à 13 PV avec un bulbe vivant de 90 PV, puce qui tue le poireau à coup sûr, soin ou invocation
     disponibles : `best.steps[0].outcome.won` vrai et le tir est retenu (échoue aujourd'hui) ;
   - même monde, bulbe d'un AUTRE invocateur encore vivant : `won` faux (cas de garde) ;
   - invocateur inconnu : `won` faux.
6. Documents : `docs/strategies.md` (section Livre, phrase sur l'étape gagnante) et `docs/observation-et-faisceau.md` si une
   ligne de journal change. Une ligne de `ChangeLog.md`. `// file version` des fichiers modifiés.

## Commits attendus

- `fix(livre): tuer le dernier poireau ennemi gagne, ses bulbes meurent avec`

## Hors périmètre

- Donner une valeur à la mort d'un bulbe ennemi encore utile (fiche 120).
- Changer le rang de victoire lui-même (fiche 102, déployée).

## Critères de fin

- Les deux chiffres de l'étape 1, avec leur étiquette (mesuré, déduit).
- Les trois tests de l'étape 5, dont le premier échoue sans le changement.
- `npm run typecheck` et `npm test` passent.
