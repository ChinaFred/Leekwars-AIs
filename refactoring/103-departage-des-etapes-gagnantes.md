---
id: "103"
titre: "Entre deux étapes gagnantes, garder celle dont le jet minimal tue"
couloir: FSC
priorite: P1
moteur: opus
reflexion: high
taille: S
depend_de: [102]
parallele_avec_precedente: non
etat: a-faire
---
# 103 · Entre deux étapes gagnantes, garder celle dont le jet minimal tue

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (102) | Non : même couloir. |
| Dépend de | 102 |
| Débloque | 104, 119 |
| Couloir | FSC — Livre et faisceau (`src/Classes/Plannification/Book*.ts`, `CombatBook.ts`, `AllySupport.ts`, `StrengthBoost.ts`) |
| Priorité | P1 — à faire d'abord |
| Taille | S (moins d'une demi-journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Entre étapes gagnantes de même score, le départage retient aujourd'hui celle qui dépense le moins de PT, donc la plus petite marge de jet. Départager par le jet minimal qui tue, puis le moindre danger, puis la marge moyenne.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

### Constat 1 — confirmé avec corrections, gravité mineure, effort S

Source : vérification « victoire », verdict 2 ; constats d'audit : objectifs-en-combat-7.

**Ce qui est établi.** Entre étapes gagnantes, toutes au même score (dégâts plafonnés aux PV), `betterStep` départage par le danger puis par le moins de PT. C'est la variante de boost la moins chère, donc la plus petite marge de jet, qui est retenue, alors que les PT restants ne servent à rien dans un tour qui gagne.

**Ampleur.** MESURÉ dans l'archive (killfail.py) : 105 tours où l'étape retenue était `won` avec un danger non nul ; 4 échecs (3,8 %), dont 1 dû au départage (55082496 T12). L'auditeur comptait 1 sur 11 sur un sous-ensemble.
MESURÉ par sonde : 3 tours gagnants sur 133 d'un balayage (2,3 %) avaient une meilleure étape gagnante au même score ; sur 6 000 mondes aléatoires, 58 tours gagnants retenus sur 1 569 ont moins de 95 % de chances de tuer.
Rare, mais chaque échec laisse le poireau exposé à tout le danger que `won` avait annulé.

## Travail demandé

**Pour le constat 1.** Au tri des étapes de la racine, entre deux étapes gagnantes : d'abord celle dont le jet minimal tue (somme des `minValue` x force, boucliers retirés à chaque coup), puis le moindre danger de la case, puis la plus grande marge moyenne. Le « moins de PT » disparaît de ce cas.
Version immédiate sans donnée nouvelle : la marge moyenne (`net x critical / PV`) avant les PT.
Mesuré sur copies patchées (pstats.mjs), tours gagnants sous 95 % de chances de tuer sur 1 569 : 58 avec le rang seul, 40 avec la marge, 25 avec le jet minimal ; cases mortelles si le jet échoue : 3, 0, 0. Le rejeu de 55082496 T12 donne magnum+magnum.
Le terme de score proposé par l'auditeur (poids kill x marge, au plus 0,5 point) ne suffit pas : le crédit de soin d'une étape « bandage + tir » le dépasse.

## Tests de régression attendus

- **Constat 1.** Rejeu de 55082496 T12 : Kassbi à 327 PV, magnum en main, protéine prête, flash en recharge, ennemi à 100 PV à 6 cases, danger 273,79 : le combo retenu a un jet minimal >= 100 (magnum+magnum). Échoue aujourd'hui (magnum + protéine, jet minimal 88).

## Risques et points d'attention

- **Constat 1.** Faible : ne touche que l'ordre entre étapes déjà gagnantes du tour joué ; 0 changement sur 4 302 états sans étape gagnante. Les PT dépensés en plus sont sans emploi dans un tour qui gagne. Le jet minimal se lit sur les items du combo à la racine, pour quelques étapes par tour : coût négligeable (effort M si on le porte dans la table).

## Fichiers concernés (prévision)

- src/Classes/Plannification/BookBeam.ts
- src/Classes/Plannification/CombatBook.ts (jet minimal par item, si absent)
- tests/combat-book-beam.test.mjs
- docs/strategies.md

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `fix(livre): entre étapes gagnantes, le jet minimal qui tue départage`

## Hors périmètre

- Remplacer la marge de 10 % par une probabilité de tuer : fiche 119.

## Critères de fin

- Le rejeu du combat 55082496 tour 12 retient magnum + magnum.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Lecture : BookBeam.ts:764-767, 608 et 544. Dans une même variante de boost, la table rend déjà le combo de dégâts maximaux pour les PT ; l'égalité ne se joue qu'entre variantes (sans boost, protéine, motivation).
Journal 55082496 T12 relu : « magnum boost:protein » (8 PT) retenu devant « magnum+magnum » (10 PT) à 150,0 et au même danger 273,79 ; historique `magnum:1:90`, l'ennemi survit à 10 PV puis inflige 289 sur 327.
Rejeu sur dist/ avec le kit réel (repro_c2.mjs, flash en recharge) : même choix. Probabilité exacte de tuer (killprob.mjs : formule de EffectDamage, jet uniforme par attaque, critique agilité/1000) : 77,5 % contre 100 % pour magnum+magnum (jet minimal 88 contre 130). L'auditeur annonçait 24 % d'échec : 22,5 % recalculé.
Cause à compléter : `won` est accordé sur la moyenne, d'où aussi des étapes « gagnantes » sans alternative sûre (spark x 3 sur 85 PV : 80,4 %).

</details>
