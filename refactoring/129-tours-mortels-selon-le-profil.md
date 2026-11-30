---
id: "129"
titre: "Le risque de mourir est un coût du score, pesé par la survie du profil, et non un tri avant le score"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [128, 310]
parallele_avec_precedente: non
autres_couloirs: [EQP]
decision_eleveur: prise
etat: a-faire
---
# 129 · Le risque de mourir est un coût du score, pesé par la survie du profil, et non un tri avant le score

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente (128) | Non : même couloir, une fiche à la fois. |
| Dépend de | 128, 310 |
| Couloir | FSC — livre et faisceau |
| Priorité | P1 |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite par l'orchestrateur le 30 novembre 2026 sur le brief du
`stratege` (analyse de J5.1, faille 2, constat A de l'éleveur), à la demande de l'éleveur, sans relecture contre le code par un tiers.

## Mission

Le livre écarte tout tour 1 mortel s'il existe un plan qui ne l'est pas, AVANT le score (`betterStep`, `betterPlayedStep`,
`selectNodes`, `src/Classes/Plannification/BookBeam.ts`). Le poids `survival` du profil ne règle que la pénalité entre plans tous
mortels (`survivalOf`). Un bulbe (`survival` 0, « kamikaze ») reste donc prudent : avec environ 100 PV, toute case d'où il atteint
Kassbi au contact lui semble mortelle. **Décision de l'éleveur (30 novembre 2026)** : le profil doit décider ; le risque de mourir
devient un coût dans le score, pesé par `survival`.

## Ce qui est établi (mesuré par le stratège, J5.1 `ad5441b`)

- 13 tours de bulbe dans 7 combats : un bandage (11) ou une protéine (2) sur Kassbi valant 61 à 121 points écarté, contre 1,3 au plus
  pour le choix retenu ; environ 330 PV de soin et 2 protéines perdus (déduit).
- Les 10 lancers d'un bulbe sur lui-même (8 casques, 2 protéines, 30 PT sur 1 156) : 5 viennent de ce rang (le casque est le seul tour
  1 non mortel : 55133590 T7, 55133600 T3), 5 du crédit des tours simulés (écarts de 0,3 à 5,6 points).
- Exemple : 55133582 T2, bulbe #2 (100 PV, danger 104,4) : protéine sur Kassbi (gain 66,2, s 100,6) écartée pour un casque sur soi.
- Incohérence : le faisceau de Kassbi simule ses bulbes immortels (`bulbsRound`, `playSimBulb`), le vrai bulbe refuse les cases
  mortelles.
- Coups ennemis visant nos bulbes : 17 sur 168 en J5.1 (10 %), 64 sur 218 en J4 (29 %). Bulbes morts : 11 sur 41 en J5.1, 35 sur 60
  en J4.
- `docs/strategies.md` dit « casque sur lui seul, à poids nul : jamais lancé » : c'est faux en combat.

## Travail demandé

1. **Mesurer d'abord** sur J5.1 et J4 : pour chaque tour de bulbe, le meilleur plan non mortel et le meilleur plan tout court, leurs
   scores, et ce qu'il est advenu du bulbe au tour ennemi suivant.
2. **Un coût, pas un tri.** Le rang « non mortel d'abord » disparaît des comparaisons ; le score d'un tour mortel porte un coût de mort
   pesé par `survival` : à `survival` 1 (Kassbi, Poireautecteur), le coût doit garder leur comportement actuel ou s'en approcher
   (le montrer au banc : tours changés de Kassbi attendus proches de 0) ; à 0 (bulbe), la mort ne coûte rien. Proposer, chiffres à
   l'appui, le coût exact d'un bulbe : probabilité d'être visé (mesurée) × valeur restante du bulbe (ce qu'il apporterait aux tours
   suivants), et le niveau nommé de `survival` qui convient au bulbe (fiche 310). Aucun seuil.
3. **Cohérence** : la simulation des bulbes par Kassbi et le vrai tour du bulbe lisent la même règle.
4. **Départage** : à score égal, « ne rien faire » l'emporte sur un lancer sans valeur (casque sur soi à score nul).
5. **Documents** : `docs/strategies.md` (règle de survie, phrase « jamais lancé » corrigée), `docs/observation-et-faisceau.md`, une
   ligne dans `ChangeLog.md`.
6. Tests (`tests/combat-book-beam.test.mjs`, `tests/team-bulbs.test.mjs`) :
   - 55133582 T2, bulbe #2 : protéine sur Kassbi, pas de casque ; échoue aujourd'hui ;
   - Kassbi, plan mortel contre plan sûr un peu moins bon : comportement d'aujourd'hui (garde) ;
   - bulbe sans rien d'utile : il ne lance rien (garde).
7. Banc de rejeu sur `ad5441b`, `8423fa7`, `f877e74` ; coût par `bench:ops`.

## Commits attendus

- `fix(livre): le risque de mourir est un coût pesé par la survie du profil`

## Hors périmètre

- Les ordres du chef (fiche 308) ; Poireautecteur (fiche 130).

## Critères de fin

- Chiffres des étapes 1 et 2, avec étiquette ; tests de l'étape 6 ; banc et coût ; `npm run typecheck` et `npm test` passent.
- Indicateurs à suivre : lancers d'un bulbe sur lui-même (J5.1 : 10), PT utiles des bulbes (24,4 %), bandages des bulbes sur Kassbi,
  bulbes morts par combat.
