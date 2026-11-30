---
id: "212"
titre: "Carte de danger : un corps qui joue avant le tireur ne lui bouche plus la vue"
couloir: ENN
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [210]
parallele_avec_precedente: non
autres_couloirs: [EQP]
decision_eleveur: prise
etat: a-faire
---
# 212 · Carte de danger : un corps qui joue avant le tireur ne lui bouche plus la vue

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente (211) | Non : même couloir, une fiche à la fois. |
| Dépend de | 210 |
| Couloir | ENN — modèle ennemi et carte de danger |
| Priorité | P1 |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite par l'orchestrateur le 30 novembre 2026 sur le brief du
`stratege` (analyse des combats de J3, faille 1), à la demande de l'éleveur, sans relecture contre le code par un tiers : relire
chaque emplacement cité.

## Mission

La carte de danger compte comme un écran le corps d'une entité qui jouera entre la fin de mon tour et le tour du tireur. Ce corps
aura bougé quand le tireur jouera : sa ligne de vue et ses chemins seront libres. La carte sous-estime alors son danger, et le
score m'envoie sur une case que je crois abritée. **Décision de l'éleveur (30 novembre 2026) :** ouvrir cette fiche, qui corrige la
carte par une option jugée par le score, sans aucun seuil.

## Ce qui est établi

- **Combat 55121536 (J3, combat d'éleveur), tour 2 (mesuré par le stratège, géométrie déduite).** Poireautecteur s'arrête en 127,
  danger annoncé 153,6. Au tour 3 de KrazyKlick, il subit 371 PV (107 + 264), tirés depuis la case 234. Kassbi était en 145, sur
  la ligne de 234 à 127, et il a joué avant KrazyKlick (145 → 197 → 214). Poireautecteur tombe à 40 PV et meurt au tour 4 ; le combat
  est perdu.
- **Le même schéma avec mon bulbe, en J1 et J2 (mesuré par le stratège)** : 55109780 tour 3 (0 annoncé, 248 subis), 55109800 tour 26
  (145, 293), 55102854 tour 28 (105, 182), 55102863 tour 6 (95, 132). En J3, côté Kassbi, ce cas a disparu pour un bulbe que l'ennemi
  peut tuer (fiche 210, `bodyOption`) ; il reste pour tout corps que l'ennemi ne tue pas.
- **Cause (vérifiée par le stratège).** `bodiesOf` (`src/Classes/Context/EnemyMemory.ts`) passe à la carte les corps de mon camp
  (`ThreatMapOptions.bodies`, `ThreatBody`), avec la seule option « tué avant de tirer » (`bodyOption`, `ThreatMap.ts`). La ligne de
  vue du jeu compte tous les corps vivants ; rien ne dit qu'un corps joue entre moi et le tireur. C'est la question 8 de la fiche 210.
- **L'ordre de jeu se lit.** `getEntityTurnOrder(entity)` est dans la liste officielle des fonctions (`/api/function/get-all`, lue le
  30 novembre 2026 : 30 opérations, un argument entité, rend un entier). Elle est absente de `types/leekwars.d.ts` : lire sa
  documentation officielle (sens exact du rang, invocations comprises) avant de l'ajouter et de l'utiliser.
- **Ce qui existe déjà** : la relecture d'une option sans des corps (`withoutBodiesOption`, `Shooter.removed`, zone refaite si un
  corps la borde, `Field.lineOfSight` à tableau d'ids), écrite pour les ennemis que mon plan tue (fiche 210).

## Travail demandé

1. **Mesurer d'abord**, avec un script hors dépôt sur l'archive (`fight.json` : positions, ordre des actions) : pour chaque tour où
   la case finale d'un de nos poireaux a été touchée, un corps qui a joué entre lui et le tireur était-il sur une ligne de tir ou un
   chemin du tireur vers cette case, avant de bouger ? Rendre le nombre de tours, les PV annoncés et subis. Ce chiffre fonde la fiche.
2. **Qui joue avant le tireur.** Pour la carte de `me`, une entité vivante autre que `me` et que le tireur, qui joue après `me` et
   avant le tireur dans la manche en cours ou la suivante (ordre cyclique), est un corps **parti**. Lire l'ordre par la fonction du
   jeu une fois par tour et par entité (pas par case), ou par l'ordre observé si la documentation le contredit. Vérifier dans le
   moteur officiel où joue une invocation posée ce tour. La règle vaut pour toute entité : mon allié, mon bulbe, un autre ennemi, une
   invocation ennemie.
3. **Option « corps parti ».** Pour un tireur donné, ses corps partis sont retirés de sa vue et de ses chemins, comme un ennemi que
   mon plan tue (`withoutBodiesOption`). Majorant : un corps parti peut se poser sur une autre case qui gênerait le tireur ; ce cas
   n'est pas modélisé, la carte garde le meilleur plan du tireur. Un corps qui joue après le tireur reste un écran, avec l'option
   « tué avant de tirer » de la fiche 210.
4. **Carte d'un allié** (calculée par un autre que lui) : appliquer la même règle depuis l'entité de la carte. Si la voie A de la fiche
   304 est intégrée, dire ce qui en reste.
5. **Coût** : mesurer par `bench:ops --played f877e74` ; la relecture ne doit toucher que les paires dont la vue ou le chemin passe
   par un corps parti (`sightMatters`).
6. Tests (`tests/threat-map.test.mjs`, et un test sur le monde du combat dans le style de `tests/passive-approach-fight-55109807.test.mjs`) :
   - monde de 55121536 tour 2 : la part de KrazyKlick sur la case 127 atteint son meilleur plan sans le corps de Kassbi (environ 371 PV
     d'après le combat ; donner la valeur relue) ; échoue aujourd'hui (153,6) ;
   - un corps qui joue après le tireur garde son écran (garde) ;
   - un corps que le tireur peut tuer et qui joue après lui : l'option de la fiche 210 est inchangée (garde).
7. Banc de rejeu sur `f877e74`, `37e41a9` et `7ed890c` : tours 1 changés, et sens du changement (case plus abritée, recul, tir).

## Commits attendus

- `feat(types): ordre de jeu des entités` (si la fonction est ajoutée à `types/leekwars.d.ts` à part)
- `fix(danger): un corps qui joue avant le tireur ne lui bouche plus la vue`

Documents : `docs/strategies.md` (ligne des corps dans la section de la carte de danger), `docs/observation-et-faisceau.md` (point 4
de l'observation), une ligne dans `ChangeLog.md`.

## Hors périmètre

- Simuler où va le corps parti (sa case après son tour).
- Le corps tué par deux items différents (question 8 de la fiche 210, première partie).
- Toute règle « ne pas se cacher derrière un allié » : seuil à côté du score, interdit par la règle d'or.

## Critères de fin

- Le chiffre de l'étape 1, avec son étiquette (mesuré, déduit, supposé).
- Les tests de l'étape 6, le premier échouant sans le changement.
- Les chiffres du banc et du coût.
- `npm run typecheck` et `npm test` passent.
- Indicateur à suivre en combat : tours où les PV perdus dépassent 1,5 fois le danger annoncé (combats d'éleveur surtout).
