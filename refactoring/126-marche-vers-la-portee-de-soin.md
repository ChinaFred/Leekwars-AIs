---
id: "126"
titre: "La marche d'un poireau qui soigne vise aussi la portée de ses soins"
couloir: FSC
priorite: P1
moteur: fable
reflexion: high
taille: M
depend_de: [307]
parallele_avec_precedente: non
autres_couloirs: [EQP]
decision_eleveur: prise
etat: a-faire
---
# 126 · La marche d'un poireau qui soigne vise aussi la portée de ses soins

| | |
|---|---|
| Moteur | **Fable** (lancée sur Opus `xhigh` tant que le quota Fable est épuisé) |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente | Non : même couloir, une fiche à la fois. |
| Dépend de | 307 |
| Couloir | FSC — livre et faisceau |
| Priorité | P1 |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite par l'orchestrateur le 30 novembre 2026 sur le brief du
`stratege` (analyse des combats de J3, faille 3), à la demande de l'éleveur, sans relecture contre le code par un tiers : relire
chaque emplacement cité.

## Mission

Depuis la fiche 307, un tour sans tir vaut son progrès en pas de marche vers la zone de tir. Cette zone ne contient que des cases
d'où un item offensif touche un ennemi : un pas vers la portée de soin d'un allié blessé ne rapporte rien. Le suiveur qui soigne
(Poireautecteur) reste loin du chef et ne joue pas ses PT. **Décision de l'éleveur (30 novembre 2026) :** ouvrir cette fiche, qui
corrige la marche dans le score, sans aucun seuil.

## Ce qui est établi

- **PT perdus (mesuré par le stratège).** Poireautecteur perd 79 % de ses PT en J3 (75 % en J2). Combat 55121533 : aucun PT du
  tour 3 au tour 8, aucun soin sur Kassbi, qui perd 657 PV et meurt au tour 10 ; aux tours 3 et 4, Poireautecteur ne bouge pas (pas
  choisi « [407>407 -] », score 0) ; au tour 5, il passe de 407 à 444 et s'éloigne de Kassbi (de 23 à 25 cases). 55121535 : 7 PT sur
  126. En J2 : 55109809 (31 sur 156) et 55109808 (26 sur 110).
- **Cause (vérifiée).** Dans `src/Classes/Plannification/BookBeam.ts`, `walkOf` prend pour cibles la cible désignée ou les ennemis
  vivants de l'état ; `firingCells` n'y garde que les cases d'où un item offensif du livre touche ; `progressOf` compte les pas vers
  ces cases. Les soins et boucliers (`catalog.supports`) n'y entrent pas. Le progrès ne compte que si le tour n'inflige aucun dégât
  (`BookObjective.ts`, `PROGRESS_WEIGHT` = 1,25).
- **Ce qui existe déjà** : les alliés du tour (`BeamEnv.allies`, `AllyTarget` : case et PV manquants), le soin d'allié noté par
  `allyHeal` (Poireautecteur : poids 2), la grille de marche (`BookWalk.ts`, `WalkGrid`, `WalkField`).

## Travail demandé

1. **Mesurer d'abord**, avec un script hors dépôt sur les combats d'éleveur de J2 et J3 : tours de Poireautecteur sans PT dépensé,
   distance au chef, PV manquants du chef, et si un pas de ses PM le mettait à portée de bandage du chef. Rendre ces chiffres.
2. **Zone de soutien.** Ajouter aux sources de la marche, pour un profil qui note le soin d'allié (`allyHeal` > 0), les cases d'où un
   item de `catalog.supports` atteint un allié blessé ou exposé (PV manquants > 0, ou danger sur sa case). Une seule règle pour tout
   item de soin ou de bouclier d'allié, exacte par ses portées, motifs et ligne de vue (règle d'équipement générique).
3. **Une seule mesure du progrès.** Le progrès reste un nombre de pas vers la zone la plus proche (tir ou soutien), au même poids
   `PROGRESS_WEIGHT`. Si la mesure montre que la zone de soutien doit valoir autrement que la zone de tir, le dire avec les chiffres et
   le proposer, sans seuil ; ne rien figer sans mesure.
4. **Ce qui ne change pas** : Kassbi seul (aucun allié) ; un profil sans soin d'allié ; les tours qui infligent des dégâts.
5. **Coût** : la zone de soutien se calcule une fois par état et par alliés (comme la mémoïsation de `walkOf`) ; mesurer par
   `bench:ops --played f877e74`.
6. Tests (`tests/combat-book-beam.test.mjs`, et un test sur le monde du combat dans le style de
   `tests/passive-approach-fight-55109807.test.mjs`) :
   - monde de 55121533 tour 5 : le pas retenu rapproche Poireautecteur de la portée de bandage de Kassbi ; échoue aujourd'hui
     (407 → 444, il s'éloigne) ;
   - Kassbi seul : marche et tour 1 inchangés (garde) ;
   - allié indemne et sans danger : marche inchangée (garde).
7. Banc de rejeu sur `f877e74` et `37e41a9` (combats d'éleveur), et sur `7ed890c` pour vérifier que Kassbi seul ne change pas.

## Commits attendus

- `feat(livre): la marche d'un soigneur vise aussi la portée de ses soins`

Documents : `docs/strategies.md` (ligne du progrès en marche), `docs/observation-et-faisceau.md` (progrès d'un tour sans tir), une
ligne dans `ChangeLog.md`.

## Hors périmètre

- Les boosts d'allié dans la zone de marche (intention d'équipe : fiche 308).
- Toute règle « rester à moins de N cases du chef » : seuil à côté du score, interdit par la règle d'or.
- Le coût en opérations propre à Poireautecteur (fiche à écrire).

## Critères de fin

- Les chiffres de l'étape 1, avec leur étiquette (mesuré, déduit, supposé).
- Les tests de l'étape 6, le premier échouant sans le changement.
- Les chiffres du banc et du coût.
- `npm run typecheck` et `npm test` passent.
- Indicateurs à suivre en combat : part des PT du suiveur employés (21 % en J3), PV soignés sur le chef par combat.
