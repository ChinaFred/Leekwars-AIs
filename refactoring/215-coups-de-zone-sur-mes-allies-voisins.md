---
id: "215"
titre: "Un coup de zone ennemi qui me vise touche aussi mes alliés voisins : la carte le compte"
couloir: ENN
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [208, 212, 213]
parallele_avec_precedente: non
autres_couloirs: [FSC, EQP]
decision_eleveur: prise
etat: a-faire
---
# 215 · Un coup de zone ennemi qui me vise touche aussi mes alliés voisins : la carte le compte

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente (214) | Non : même couloir, une fiche à la fois. |
| Dépend de | 208, 212, 213 |
| Couloir | ENN — modèle ennemi et carte de danger |
| Priorité | P1 |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite par l'orchestrateur le 30 novembre 2026, à la demande de l'éleveur,
sans relecture contre le code par un tiers : relire chaque emplacement cité.

## Mission

**Demande de l'éleveur (30 novembre 2026)** : un bulbe doit rester à plus d'une case des poireaux et bulbes amis, « éclair
actuellement ». Un item de zone (`flash`, éclair : zone de rayon 1, `area` 3, cibles 31) tiré sur une case touche toutes les
entités de sa zone. Deux entités amies voisines peuvent donc être touchées par un seul tir ennemi, et un tir sur l'une touche
l'autre. Règle d'équipement de l'éleveur : l'écart qui en découle vient de la zone des items en jeu, exacte pour tout item, pas d'une
constante. Cette fiche fait compter à la carte de danger les dégâts qu'un coup de zone ennemi inflige à mes entités amies voisines.

## Ce qui est établi

- **Table des items** (`tests/data/items-55129193.json`, API publique) : `flash` `area` 3 (rayon 1), portée 1 à 10, vue requise,
  dégâts cibles 31 (alliés et ennemis du lanceur) ; `laser` `area` 2 (ligne) ; les autres items de Kassbi `area` 1.
- **Ce qui existe** : la carte de danger par case (`src/Classes/Context/ThreatMap.ts`) et ses options par tireur (`EnemyOptions`,
  `bodyOption`, `withoutBodiesOption`), le compte des entités d'une zone pour un item multiplié par le nombre de cibles (fiche 208,
  `countedOf`, `targetCount`, `countsEntity`), le camp de chaque entité (fiche 213, `sideOf`), les corps de mon camp
  (`bodiesOf`, `ThreatBody`, fiches 210 et 212).
- **Limite connue** (fiche 125, non faite) : les dégâts de zone de mes propres tirs sur mes alliés ne sont pas comptés ; c'est la
  fiche 128.

## Travail demandé

1. **Mesurer d'abord**, hors dépôt, sur l'archive : coups ennemis de zone (area > 1) qui ont touché deux de nos entités ou plus dans
   le même tir ; PV perdus par l'entité non visée ; part de ces tirs selon l'item. Dire si le moteur officiel applique la zone avec
   ou sans ligne de vue depuis la case visée (`Attack.applyOnCell`, relu sur GitHub si accessible).
2. **Collatéral sur mes alliés.** Pour la carte de `me` sur une case c, le meilleur plan de chaque tireur vers c compte aussi les
   dégâts aux entités amies vivantes dans la zone de ses coups (exact par la zone, les cibles des effets et le camp), à leur prix : le
   prix d'un PV d'allié du profil (`allyHeal`, défense) pour un poireau, la valeur du bulbe pour un bulbe. Une seule règle pour tout
   item de zone. Un ennemi qui peut toucher deux de mes entités d'un tir y gagne aussi : son meilleur plan peut changer.
3. **Cases des alliés** : mes alliés sont lus à leur case du tour (un allié qui joue avant le tireur, fiche 212, est lu sans
   corps ; dire comment le collatéral le traite, avec un majorant si besoin).
4. **Ce qui ne change pas** : un ennemi sans item de zone ; Kassbi seul sans bulbe.
5. **Coût** : la zone de chaque coup est déjà calculée pour les items multipliés (fiche 208) ; mesurer par `bench:ops` et le dire.
6. Tests (`tests/threat-map.test.mjs`) :
   - ennemi avec `flash`, mon bulbe sur une case voisine de la mienne : le danger de ma case compte les dégâts du bulbe ; échoue
     aujourd'hui ;
   - même monde, bulbe à deux cases : danger inchangé (garde) ;
   - ennemi sans item de zone : carte inchangée (garde).
7. Banc de rejeu sur `ad5441b`, `8423fa7` et `f877e74`.

## Commits attendus

- `feat(danger): un coup de zone ennemi compte aussi mes alliés voisins`

Documents : `docs/strategies.md` (carte de danger), `docs/observation-et-faisceau.md` (point 4 de l'observation), une ligne dans
`ChangeLog.md`.

## Hors périmètre

- Mes propres tirs de zone sur mes alliés (fiche 128).
- L'objectif des bulbes (fiche 308), qui lit cette carte.
- Toute règle « ne pas se tenir à côté d'un allié » : seuil à côté du score, interdit par la règle d'or.

## Critères de fin

- Les chiffres de l'étape 1, avec leur étiquette (mesuré, déduit, supposé).
- Les tests de l'étape 6, le premier échouant sans le changement.
- Les chiffres du banc et du coût.
- `npm run typecheck` et `npm test` passent.
- Indicateur à suivre en combat : tirs ennemis de zone qui touchent deux de nos entités ou plus.
