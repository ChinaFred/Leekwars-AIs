---
id: "211"
titre: "Le soin attendu d'un ennemi est borné par ses PT"
couloir: ENN
priorite: P2
moteur: opus
reflexion: high
taille: S
depend_de: [209]
parallele_avec_precedente: non
autres_couloirs: []
decision_eleveur: non
etat: a-faire
---
# 211 · Le soin attendu d'un ennemi est borné par ses PT

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (210) | Non : même couloir, une fiche à la fois. |
| Dépend de | 209 |
| Couloir | ENN — modèle de l'ennemi et carte de danger |
| Priorité | P2 |
| Taille | S |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite le 30 novembre 2026 d'après le compte rendu de l'agent de la
fiche 209, sans relecture contre le code par un tiers.

## Mission

`expectedHealOf` (`EnemyMemory.ts`) additionne le soin de toutes les puces de soin d'un ennemi, chacune à sa cadence, sans regarder
s'il a assez de PT pour les lancer toutes. Plusieurs puces plus chères que ses PT sont donc comptées en entier, et depuis la fiche 209,
sa part de danger peut alors tomber à 0 aux tours simulés. Borner le soin attendu par les PT de l'ennemi.

## Ce qui est établi (mesuré par l'agent de la fiche 209, archive de 565 combats)

- 360 combats avec un ennemi qui porte une puce de soin ; ennemi à portée et blessé : quand il se soigne, il dépense 2,97 PT de soin en
  moyenne et inflige 20,9 dégâts, contre 50,9 sans soin.
- Les bulbes ennemis donnent 5,6 % des soins reçus par les ennemis ; boosts de sagesse : 0 tour sur 5 084.

## Travail demandé

1. Dans `healModelOf` / `expectedHealOf`, choisir les lancers de soin attendus d'un tour sous la contrainte des PT de l'ennemi
   (`nextTurnStats`), par ordre de soin par PT ; le soin attendu et les PT qu'il coûte (fiche 209) viennent du même choix.
2. Une part de danger ne tombe à 0 que si le soin prend vraiment tous les PT.
3. Tests : ennemi à 10 PT avec deux puces de soin de 6 PT chacune, cadence 1 : une seule est comptée (échoue aujourd'hui) ; ennemi à 12
   PT : les deux (garde).
4. Banc de rejeu sur `37e41a9` : tours 1 changés.

## Commits attendus

- `fix(observation): le soin attendu d'un ennemi est borné par ses PT`

## Critères de fin

- `npm run typecheck` et `npm test` passent.
