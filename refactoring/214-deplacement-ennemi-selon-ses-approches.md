---
id: "214"
titre: "L'ennemi simulé avance selon ses approches observées, pas selon son seul dernier tour"
couloir: ENN
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [114, 123]
parallele_avec_precedente: non
autres_couloirs: [FSC]
decision_eleveur: prise
etat: a-faire
---
# 214 · L'ennemi simulé avance selon ses approches observées, pas selon son seul dernier tour

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente (213) | Non : même couloir, une fiche à la fois. |
| Dépend de | 114, 123 |
| Couloir | ENN — modèle ennemi et carte de danger |
| Priorité | P1 |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite par l'orchestrateur le 30 novembre 2026 sur le brief du
`stratege` (analyse des combats de J4, faille 1), à la demande de l'éleveur, sans relecture contre le code par un tiers : relire
chaque emplacement cité.

## Mission

Aux tours simulés, l'ennemi avance vers moi s'il s'est rapproché à son dernier tour observé, sinon il reste. Un ennemi qui alterne
avance et recul avance donc un tour sur deux dans la simulation : Kassbi prévoit un contact qui ne vient pas, attend sur place ou
lance des boosts sans effet. **Décision de l'éleveur (30 novembre 2026) :** ouvrir cette fiche, qui corrige l'hypothèse de
déplacement dans le modèle, jugée par le score, sans aucun seuil.

## Ce qui est établi

- **Mesuré par le stratège (J4, `8423fa7`, 27 combats).** 95 tours de Kassbi ne tirent pas au tour 1 mais prévoient un tir au tour
  simulé 2 ou 3 ; dans 43 (45 %), aucun dégât réel ne suit dans les deux tours. J3 : 13 % (8 sur 61) ; J2 : 36 %. Sans le nul
  55129193 : 35 % (28 sur 80), Fisher p = 0,003 contre J3. Posture « mixed » dans 27 des 43 cas. Tours de Kassbi sans action payante
  (hors 55129193 et 55129215) : 20 % contre 10 % en J3 (p = 0,007). Protéine sans effet pendant sa durée : 34 % des lancers contre 3 %.
- **Combats et tours** : 55129193, tours impairs 3 à 29 (ligne du tour 13 : `[217>145 spark+spark+spark+spark dmg 120.3 … danger 0]
  beyond 29.6`) ; 55129105, tours 7 à 27 (boosts sans effet aux tours 9, 11, 15 et 25 ; Klod soigne 291 PV pendant ce temps) ;
  55129219 (6 cas sur 10) ; 55129213 (4 sur 13) ; 55129142 (3 sur 4).
- **Cause (vérifiée par le stratège).** `moverByStance` (`src/Classes/Plannification/BookEnemyModel.ts`) : l'ennemi simulé avance
  (`advanceTowardMe`) si `approaching` est vrai, sinon il reste (`stayStill`). `approaching` ne lit que son dernier tour observé.
  La règle date d'avant J1 (`2b0258b`). Le crédit au-delà de l'horizon (fiche 123, `BeamNode.beyond`) est présent dans 35 des 43
  enchaînements ratés, pour 20 % de leur total en médiane : amplification supposée, non démontrée.
- **Le risque inverse est mesuré aussi** (fiche 114, ligne `[Book] turn-2 forecast`) : quand le modèle garde l'ennemi immobile et
  qu'il s'approche, le danger réel du tour 2 vaut 2,82 fois le prévu (17 cas, médiane +172 PV).
- **Ce qui existe déjà** : la posture (`EnemyStance`), le journal des coups et des cases de chaque ennemi (`EnemyMemory.ts`,
  `EnemyBehavior.ts`), le danger des tours simulés qui suit l'ennemi simulé (fiche 114, `followedDangerOf`, `ThreatMap.reachOf`).

## Travail demandé

1. **Mesurer d'abord**, avec un script hors dépôt sur l'archive (593 combats et plus) : pour chaque ennemi et chaque tour, s'il s'est
   approché, a reculé ou tenu sa distance ; après une approche, la part des tours suivants en approche, par posture ; la part
   d'approches observée sur toute sa série. Dire aussi pourquoi le taux de contact fantôme monte en J4 alors que la règle est
   ancienne : banc `npm run bench -- --played 8423fa7 --from f877e74 --to 8423fa7` sur les états de J4, et lecture des tours cités.
2. **Une hypothèse de déplacement fondée sur ses approches observées.** Remplacer la règle « dernier tour » par une seule règle,
   jugée par le score : de préférence, deux mondes à chaque tour simulé, « il avance » et « il reste », pesés par la part
   d'approches observée de cet ennemi (avec un a priori tiré de la mesure de l'étape 1 tant qu'il a peu de tours observés, et dit
   comme tel) ; à défaut, son avance nette sur ses deux derniers tours. Aucun seuil : un poids, pas un interrupteur.
3. **Cohérence** : le danger des tours simulés (fiche 114) et le crédit au-delà de l'horizon (fiche 123) lisent le même modèle. Un
   tir prévu dans le monde « il avance » ne vaut que sa part.
4. **Coût** : deux mondes ne doivent pas doubler la recherche ; préférer une valeur espérée par étape à deux faisceaux complets.
   Mesurer par `bench:ops --played 8423fa7` (comparer A et B sur les mêmes tours) et le dire.
5. Tests (`tests/combat-book-beam.test.mjs`, et un test sur le monde d'un combat dans le style de
   `tests/passive-approach-fight-55109807.test.mjs`) :
   - ennemi à 16 cases, 3 PM, qui alterne approche et recul, dernier tour en approche : le meilleur enchaînement ne tire pas au
     tour 3 depuis ma case actuelle ; échoue aujourd'hui ;
   - ennemi qui s'approche à chaque tour : il reste anticipé, tir prévu au contact (garde) ;
   - si possible, le monde de 55129105 ou 55129193 à un tour cité : la décision change dans le bon sens.
6. Banc de rejeu sur `8423fa7` (J4), `f877e74` et `37e41a9` : tours 1 changés et sens du changement (tir, approche, attente).

## Commits attendus

- `fix(livre): l'ennemi simulé avance selon ses approches observées`

Documents : `docs/strategies.md` (modèle de l'ennemi aux tours simulés), `docs/observation-et-faisceau.md` (si le journal change),
une ligne dans `ChangeLog.md`.

## Hors périmètre

- Simuler la case exacte où va l'ennemi (modèle de déplacement complet, questions 2 de la fiche 114 et 4 de la fiche 123).
- La marche à travers la zone d'un coffre (fiche 127) et la valeur des bulbes sans contact (fiche 309).
- Toute règle « ne pas booster si l'ennemi est à plus de N cases » : seuil à côté du score, interdit par la règle d'or.

## Critères de fin

- Les chiffres de l'étape 1, avec leur étiquette (mesuré, déduit, supposé).
- Les tests de l'étape 5, le premier échouant sans le changement.
- Les chiffres du banc et du coût.
- `npm run typecheck` et `npm test` passent.
- Indicateurs à suivre en combat : contact fantôme (J4 : 35 % hors 55129193), tours de Kassbi sans action payante (J4 : 20 %),
  protéine sans effet (J4 : 34 %), et le rapport réel / prévu du danger du tour 2 (J4 : 1,61).
