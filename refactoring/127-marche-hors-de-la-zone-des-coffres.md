---
id: "127"
titre: "La marche vers la zone de tir contourne la zone d'un coffre vivant"
couloir: FSC
priorite: P1
moteur: opus
reflexion: high
taille: S
depend_de: [307, 126]
parallele_avec_precedente: non
autres_couloirs: [ENN]
decision_eleveur: prise
etat: a-faire
---
# 127 · La marche vers la zone de tir contourne la zone d'un coffre vivant

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (126) | Non : même couloir, une fiche à la fois. |
| Dépend de | 307, 126 |
| Couloir | FSC — livre et faisceau |
| Priorité | P1 |
| Taille | S |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite par l'orchestrateur le 30 novembre 2026 sur le brief du
`stratege` (analyse des combats de J4, faille 2), à la demande de l'éleveur, sans relecture contre le code par un tiers : relire
chaque emplacement cité.

## Mission

Depuis la fiche 307, un tour sans tir vaut son progrès en pas de marche vers la zone de tir. Les pas se comptent sur une grille où
seuls les obstacles et les corps bloquent : la route la plus courte peut traverser la zone d'un coffre vivant, où chaque case porte un
danger forfaitaire mortel. Chaque pas de cette route est refusé par le score, et chaque pas d'un détour a un progrès nul ou négatif :
Kassbi ne bouge plus. **Décision de l'éleveur (30 novembre 2026) :** ouvrir cette fiche, qui corrige la route du progrès, sans seuil.

## Ce qui est établi

- **Combat 55129193 (J4, nul, mesuré par le stratège).** Kassbi reste sur la case 217 pendant 64 tours, sans infliger ni subir de
  dégât. Nonoch va et vient à 16 à 19 cases et frappe le coffre de fer (4 554 PV), qui se soigne et ne frappe jamais. Kassbi est à
  8 cases du coffre, juste hors de sa zone de 7 cases. Les tours où Nonoch recule, aucun contact n'est possible en 3 tours ; chaque pas
  vers la zone de tir entre dans la zone du coffre (danger forfaitaire 2 082 = 3 × 694 PV) ; les cinq meilleurs enchaînements restent
  sur 217 (scores 5,9 à 11,5). Un détour de 22 pas (environ 5 tours) mène à la case (22, 4), hors de portée du coffre et à moins de
  10 cases de Nonoch (spark n'exige pas la ligne de vue). Les autres tours relèvent du contact fantôme (fiche 214).
- **Fréquence** : des coffres apparaissent dans 33 des 620 combats archivés (5 %).
- **Cause (vérifiée par le stratège).** `walkOf` et `progressOf` (`src/Classes/Plannification/BookBeam.ts`) comptent les pas sur la
  grille de marche (`BookWalk.ts`, `WalkGrid`, `WalkField`) ; les cases sous le danger forfaitaire d'un coffre (`chestDangerOf`,
  `src/Classes/Context/ChestDanger.ts`, `CHEST_REACH` = 7) n'y sont pas exclues.
- **Depuis la fiche 126**, `walkOf` a aussi des sources de soutien (cases d'où un soigneur aide un allié) : la même règle vaut pour
  elles.

## Travail demandé

1. **Mesurer d'abord**, hors dépôt, sur les combats archivés avec coffre : tours où le meilleur enchaînement reste sur place alors
   qu'une route hors de la zone du coffre mène à la zone de tir ; séries de tours sans dégât.
2. **Route de progrès hors de la zone d'un coffre vivant.** Le champ de marche du progrès ne traverse pas les cases que la carte
   juge sous le danger forfaitaire d'un coffre vivant (la même règle que `chestDangerOf`, lue une fois par tour). Si toute route est
   coupée, le progrès vaut 0, comme aujourd'hui. Le score qui juge le tour ne change pas ; seule la mesure du progrès change.
3. **Ce qui ne change pas** : un combat sans coffre (0 tour changé au banc) ; un tour qui tire.
4. **Coût** : une exclusion de cases dans un parcours déjà fait, mémoïsée comme `walkOf` ; mesurer par `bench:ops`.
5. Tests (`tests/combat-book-beam.test.mjs`, et un test sur le monde de 55129193 dans le style de
   `tests/passive-approach-fight-55109807.test.mjs`) :
   - monde inspiré du tour 14 de 55129193 : Kassbi en (13, −1), coffre en (20, −2), ennemi en (28, 0) : le pas choisi a un progrès
     positif sur le détour ; échoue aujourd'hui (Kassbi reste sur 217) ;
   - aucun coffre : marche inchangée (garde) ;
   - zone de tir entièrement sous le coffre : progrès 0, comme aujourd'hui (garde).
6. Banc de rejeu sur `8423fa7`, `f877e74` et `37e41a9`.

## Commits attendus

- `fix(livre): la marche vers la zone de tir contourne la zone d'un coffre`

Documents : `docs/strategies.md` (ligne du progrès en marche, section « Coffres »), `docs/observation-et-faisceau.md` (progrès d'un
tour sans tir), une ligne dans `ChangeLog.md`.

## Hors périmètre

- La portée et la valeur du danger forfaitaire du coffre (`CHEST_REACH`, `CHEST_FLAT_DANGER`).
- Le contact fantôme (fiche 214), qui décide les autres tours de 55129193.

## Critères de fin

- Les chiffres de l'étape 1, avec leur étiquette (mesuré, déduit, supposé).
- Les tests de l'étape 5, le premier échouant sans le changement.
- Les chiffres du banc et du coût.
- `npm run typecheck` et `npm test` passent.
- Indicateur à suivre en combat : combats avec coffre où Kassbi ne frappe jamais.
