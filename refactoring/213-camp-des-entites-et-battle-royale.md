---
id: "213"
titre: "Le camp de chaque entité lu par le jeu, battle royale comprise"
couloir: ENN
priorite: P2
moteur: opus
reflexion: high
taille: M
depend_de: [208, 212]
parallele_avec_precedente: non
autres_couloirs: [EQP]
decision_eleveur: prise
etat: a-faire
---
# 213 · Le camp de chaque entité lu par le jeu, battle royale comprise

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (212) | Non : même couloir, une fiche à la fois. |
| Dépend de | 208, 212 |
| Couloir | ENN — modèle ennemi et carte de danger |
| Priorité | P2 |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite par l'orchestrateur le 30 novembre 2026, à la demande de
l'éleveur, sans relecture contre le code par un tiers : relire chaque emplacement cité.

## Mission

Plusieurs parties du code supposent deux camps : moi et mes alliés, contre des ennemis tous alliés entre eux. En « battle royale »,
chacun joue pour soi. **Règle de l'éleveur (30 novembre 2026) : en battle royale, tout poireau est un ennemi** (de moi et des autres
poireaux) ; l'éleveur pourra en jouer. Lire le camp de chaque entité par le jeu, pour tout mode de combat, et vérifier qu'il suit
cette règle en battle royale.

## Ce qui est établi

- **Fonctions officielles** (`/api/function/get-all` et `/api/constant/get-all`, lues le 30 novembre 2026) : `getTeamID(entity)`
  (15 opérations), `getFightType()` (10 opérations ; `FIGHT_TYPE_BATTLE_ROYALE` = 3, `FIGHT_TYPE_SOLO` = 0, `FIGHT_TYPE_FARMER` = 1,
  `FIGHT_TYPE_TEAM` = 2), `getFightContext()` (`FIGHT_CONTEXT_BATTLE_ROYALE` = 5), `getSummoner(entity)`, `isAlly`, `isEnemy`.
  `getTeamID` et `getFightType` sont absentes de `types/leekwars.d.ts` : lire leur documentation officielle avant de les ajouter.
- **Écart de la fiche 208** (son agent, question 4) : « l'API ne donne pas l'équipe d'une entité ». C'est faux : `getTeamID` la donne.
  La 208 traite donc les autres ennemis comme alliés du tireur pour les items multipliés par le nombre de cibles (`countedOf`,
  `targetCount`, `CountedEntity` dans `EnemyMemory.ts` et `ThreatMap.ts`).
- **Équipe de Kassbi** : `src/Team/TeamRoles.ts` reconnaît une entité « de notre éleveur » par le même `farmerID` (fiche 301). En
  battle royale, deux poireaux du même éleveur peuvent être ennemis : élection du chef, réserve, plans et messages d'équipe se
  tromperaient de camp.

## Travail demandé

1. **Vérifier le moteur officiel** : en battle royale, chaque poireau a-t-il son propre `getTeamID`, ses invocations le même que lui ?
   Que rendent `getAllies`, `getEnemies` et `isAlly` ? Le dire, avec la source.
2. **Une seule règle de camp** : deux entités sont alliées si elles ont la même équipe (`getTeamID`, lue une fois par entité et par
   combat). En battle royale, contrôler la règle de l'éleveur (alliés d'un poireau : ses seules invocations) ; si le moteur la
   contredit, le dire avant d'agir.
3. **Appliquer cette règle partout où le code suppose deux camps** (inventaire à faire par recherche, au moins) : alliés du tireur pour
   les items multipliés (208) ; cibles des soins et des boosts d'un ennemi (`healModelOf`, fiche 211) ; corps de mon camp (`bodiesOf`,
   fiches 210 et 212) ; entités « de notre éleveur » (`TeamRoles.ts`) : en battle royale, aucun allié hors de mes invocations.
4. Hors battle royale, aucun changement de comportement : le dire et le montrer au banc (0 tour 1 changé attendu sur `f877e74`,
   `37e41a9` et `7ed890c`).
5. Coût : lectures une fois par combat ; mesurer par `bench:ops`.
6. Tests : monde de battle royale à trois poireaux, dont deux du même éleveur : chacun ennemi des deux autres ; un ennemi ne compte pas
   un autre ennemi parmi ses alliés pour un item multiplié ; aucun plan ni message d'équipe entre les deux poireaux du même éleveur
   (échouent aujourd'hui). Garde : combat d'éleveur Kassbi + Poireautecteur inchangé.

## Commits attendus

- `feat(types): équipe d'une entité et type de combat`
- `fix(equipe): le camp de chaque entité est celui du jeu, battle royale comprise`

Documents : `docs/strategies.md` (règle des cibles et de l'équipe), `docs/observation-et-faisceau.md` (observation), une ligne dans
`ChangeLog.md`.

## Hors périmètre

- Les ennemis qui se tirent dessus entre eux en battle royale (la carte reste un majorant du danger sur moi).
- Toute stratégie propre à la battle royale (laisser les autres s'affaiblir, etc.) : à décider par le score, dans une fiche à part.

## Critères de fin

- La réponse de l'étape 1, avec sa source.
- L'inventaire de l'étape 3 et ce qui a changé à chaque endroit.
- Les tests de l'étape 6, chacun échouant sans le changement quand c'est attendu.
- `npm run typecheck` et `npm test` passent.
