---
id: "322"
titre: "Tourelle ennemie hors du plafond de cibles : en équipe, quatre poireaux et leur tourelle ne renvoient plus le livre au plan B"
couloir: EQP
priorite: P1
moteur: opus
reflexion: xhigh
taille: S
depend_de: [157]
parallele_avec_precedente: oui
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 322 · Tourelle ennemie hors du plafond de cibles : en équipe, quatre poireaux et leur tourelle ne renvoient plus le livre au plan B

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Oui : touche `BookTargetCap.ts` et, si besoin, la reconnaissance d'une entité statique (`types/leekwars.d.ts`, un utilitaire d'entité) ; la 222 touche le modèle de perte, la 166 la carte élargie. |
| Dépend de | 157 (trop d'ennemis : plafond de cibles, invocations écartables) |
| Couloir | EQP — équipe |
| Priorité | P1 (analyse des combats de la version 20, 5 décembre ; décision de l'éleveur : « les trois en parallèle ») |
| Taille | S |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` et la fiche 157. Pas de déploiement sans l'accord de l'éleveur.

## Ce qui est établi

- **Mesuré** (version 20, 5 combats d'équipe de 4, tous gagnés) : dans 55408667, 669, 670 et 671, le livre de GrosPoivreau et d'AIcoleek s'arrête
  (`SEARCH CUT [livre] cause=enemies bound (5 > 4)`, 72 lignes) tant que 4 poireaux ennemis et leur tourelle vivent. La tourelle est lue
  `turret (#9) lvl 29, 1079 HP, 0 weapons, 8 chips` (aucune invocation ennemie en 670 et 671). Le repli (plan conjoint puis plan B) est lui-même
  plafonné (`candidate bound (enemies 6 > 4, chips 15 > 8)`).

  | Poireau | Tours au plan B | PT employés au plan B | PT employés dans ses tours de livre (mêmes combats) |
  |---|---|---|---|
  | GrosPoivreau | 21 | 68 / 294 (23 %) | 183 / 224 (82 %) |
  | AIcoleek | 19 | 121 / 190 (64 %) | 168 / 200 (84 %) |

  Exemple : 55408667 T3 à T7, GrosPoivreau (774/780 PV) emploie 0 PT sur 14 cinq tours de suite. Absent de 55408672 (3 poireaux et la tourelle
  = 4 cibles) : le livre joue chaque tour, 66 PT sur 70.
- **Règle** (encyclopédie officielle de leekwars.com, pages « Tourelles » et « Équipe », lue par le stratège le 5 décembre) : la destruction de la
  tourelle d'un camp met fin au combat, ce camp perd ; tuer tous les poireaux adverses suffit aussi. Confirmé par 55408670 (gagné à la mort de la
  tourelle, T8, Jebediah à 1 047 PV et Pouliouliou à 1 068) et 55408672 (gagné à T5). La tourelle soigne ses alliés (`turret #4 cure 89.2` lu
  chez nous).
- **Code** (lu) : `capTargets` (`BookTargetCap.ts`) n'écarte qu'une invocation dont l'invocateur est un poireau gardé ; la tourelle n'est pas une
  invocation (`isSummon` faux) : elle compte comme cible obligatoire, `kept: null`, puis `bookStateTargets` écrit `enemies bound` et rend null.
  Plafond `TACTICAL_LIMITS.enemies` = 4.

## Travail demandé

1. **Vérifier d'abord** dans la documentation officielle comment reconnaître une tourelle en combat (`isStatic`, `getType` et `ENTITY_TURRET`, ou
   autre) avant de l'utiliser ; `types/leekwars.d.ts` est un sous-ensemble local. Recenser les autres endroits qui traitent la tourelle comme un
   poireau ou une invocation (ordres de cible, objectifs des bulbes, plan conjoint, `BeamFacts.wins`) et le dire.
2. **Changement** : la tourelle ennemie devient écartable du plafond de cibles, après les invocations, et reste une source de danger sur la carte.
   La victoire du faisceau (aucune cible gardée vivante) reste juste : tuer tous les poireaux suffit (règle ci-dessus). Test de régression qui
   échoue sans le changement : `capTargets([4 poireaux, tourelle], 4)` garde les 4 poireaux et écarte la tourelle (aujourd'hui `kept: null`).
3. **Test de rejeu** de 55408667 T3 (GrosPoivreau) : un plan du livre, sans `enemies bound`, avec la ligne `[Book] targets beyond 4` qui cite la
   tourelle.
4. **Mesurer, sans coder** : combien de combats d'équipe archivés se terminent par la mort d'une tourelle, et ce que vaudrait de compter la
   destruction de la tourelle ennemie comme une victoire immédiate dans le score (fiche suivante à proposer, pas dans celle-ci).
5. **Docs** : `docs/strategies.md` (cibles du livre en équipe) ; une ligne au ChangeLog (condenser, ne jamais relever un budget).
6. **Banc de décision** `--from` l'état de départ sur les combats d'équipe des versions 20 et 15 : tours qui passent du plan B au livre, PT
   employés avant et après, cible visée.

## Commits attendus

- `feat(equipe): …` avec `Version:`, `Stratégie:` (tours rendus au livre, PT employés avant et après) et `Tests:`.

## Hors périmètre

- La victoire par la tourelle dans le score (fiche suivante) ; le plafond de cibles lui-même (`TACTICAL_LIMITS`) ; le plan B et son propre
  plafond ; notre tourelle ; le modèle de perte (222) ; la carte élargie (166) ; le repli gelé.

## Critères de fin

- Règle vérifiée et citée ; test unitaire et test de rejeu ; `npm run typecheck` et `npm test` passent ; banc présenté.
- Indicateurs en combat : `enemies bound` en équipe avec au plus 4 poireaux ennemis → 0 ; PT employés par GrosPoivreau en équipe (54 % en version
  20, 317 sur 588) au moins 75 %.
