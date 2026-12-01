---
id: "146"
titre: "Boucliers et vie max sur un allié ou un bulbe : des options notées par le score, la perte qu'elles évitent"
couloir: EQP
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [141, 142, 145]
parallele_avec_precedente: non
autres_couloirs: [FSC]
decision_eleveur: prise
etat: a-faire
---
# 146 · Boucliers et vie max sur un allié ou un bulbe : des options notées par le score, la perte qu'elles évitent

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente (145) | Non : elle part de l'état où les fiches 141 à 145 sont intégrées. |
| Dépend de | 141, 142, 145 |
| Couloir | EQP — équipe, bulbes et déroulé du tour (fichiers du livre : FSC) |
| Priorité | P1 (question 26) |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite par l'orchestrateur le 1er décembre 2026, à la demande de l'éleveur,
sans relecture contre le code par un tiers : relire chaque emplacement cité.

## Décision de l'éleveur (1er décembre 2026, question 26)

« Oui » : le livre peut lancer des boucliers et des gains de vie max sur un allié ou sur un bulbe, comme des options notées par le score, sans
seuil. Proposition retenue : un bouclier vaut la perte attendue qu'il évite à l'allié, un gain de vie les PV qu'il lui garde face au danger.
Cela lève l'exclusion posée à la fiche 126 (question 4 de son agent), jamais tranchée jusqu'ici.

## Ce qui est établi

- **Code (relu par l'orchestrateur)** : `allyAidsOf` (`BeamVariants.ts`) : « Un bouclier d'allié n'est pas une option » ; `BulbObjectives.ts` :
  « Le bouclier d'un allié n'est pas un objectif : le livre ne lance aucun bouclier sur un allié (fiche 126, question 4) ». Mes bulbes étaient
  exclus des alliés soutenus (`BookTurn.ts`) ; la fiche 141 les y ajoute pour les soins et les boosts.
- **Items (table du jeu, vérifiée)** : rampart (117) bouclier relatif 9 % sur les invocations alliées (cibles 22) et 4 % sur les poireaux alliés
  (cibles 14), portée 2-7, 3 tours ; helmet (10), shield (35), armor (74) boucliers absolus, cibles 30 ; wall (18) bouclier relatif. Vie max
  (effet 12) : loam (111) +43-48 sur les invocations (cibles 22), +13-18 sur les poireaux alliés hors lanceur (cibles 10), portée 1-7 ; armoring (68).
- **Mesuré** : GrosPoivreau (rampart, loam) et Alcoleek (armoring) ne lancent jamais ces puces sur autrui (0 lancer en 53 et 37 combats) ; 30 casques
  de bulbe, toujours sur lui-même (analyse de GrosPoivreau).
- Après les fiches 141 et 142 : un seul prédicat de lancer et de cibles, un seul lecteur de soin, de vie et de protection (formules du moteur).

## Travail demandé

1. **Mesurer d'abord** sur l'archive : tours où un bouclier ou un gain de vie sur un allié ou un bulbe était lançable, le danger que l'allié a
   ensuite subi, et ce que l'option aurait valu.
2. **Options du tour 1** : chaque puce de bouclier (absolu, relatif) et de vie max × chaque allié (poireau ou bulbe) que ses effets atteignent
   (prédicat de la 141), notée par la perte attendue qu'elle évite à cet allié (danger de sa case, fraction apprise, coup par coup pour un bouclier
   absolu comme `reference` du moteur, durée et relance) au poids du soin d'allié (`allyHeal`), et pour un bulbe sa valeur de survie (fiche 132,
   `deathCost`). Une seule règle pour tous les profils ; aucun seuil.
3. **Objectifs du chef** (`BulbObjectives.ts`, fiche 308) : « protéger » devient un objectif possible, de même valeur.
4. **Simulation** : le bouclier ou la vie posés sur un allié entrent dans son état aux tours simulés (perte attendue réduite), comme mes propres
   boucliers ; le faisceau de Kassbi les lit pour ses bulbes simulés.
5. Tests : GrosPoivreau avec rampart, bulbe au contact d'un ennemi dangereux : rampart sur le bulbe proposé et retenu quand il vaut plus qu'un
   tir ; loam sur le bulbe ; Alcoleek : armoring sur Kassbi exposé ; garde : sans allié exposé, aucun bouclier d'allié ; Kassbi seul inchangé.
6. Banc de rejeu et rejeu instrumenté des combats d'éleveur ; coût.

## Commits attendus

- `feat(equipe): boucliers et vie max sur un allié ou un bulbe, notés par le score`

Documents : `docs/strategies.md` (soutien d'allié, objectifs), `docs/observation-et-faisceau.md`, une ligne dans `ChangeLog.md`.

## Critères de fin

- Chiffres de l'étape 1 ; tests ; banc et coût ; `npm run typecheck` et `npm test` passent.
- Indicateurs : lancers de rampart, loam, armoring et casque sur autrui ; PV perdus par les bulbes protégés ; bulbes morts par combat.
