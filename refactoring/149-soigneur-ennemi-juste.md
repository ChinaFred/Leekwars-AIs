---
id: "149"
titre: "Soigneur ennemi juste : son soin appris, sa recharge et sa vitalité lues, son danger réduit une seule fois"
couloir: ENN
priorite: P1
moteur: opus
reflexion: xhigh
taille: L
depend_de: [113, 116, 142, 147]
parallele_avec_precedente: non
autres_couloirs: [FSC]
decision_eleveur: prise
etat: en-cours
---
# 149 · Soigneur ennemi juste : son soin appris, sa recharge et sa vitalité lues, son danger réduit une seule fois

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente (148) | Non : elle remplace la 148 (voies a et b arrêtées au banc). |
| Dépend de | 113, 116, 142, 147 |
| Couloir | ENN — ennemi : carte de danger, mémoire adverse (lecteurs du faisceau : FSC) |
| Priorité | P1 (question 32 : « oui ») |
| Taille | L |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite par l'orchestrateur le 3 décembre 2026 sur l'analyse de l'approche des
soigneurs (agent `stratege`, voie c, failles F1 à F3) et la piste de l'agent de la fiche 148, à la demande de l'éleveur (question 32 : « oui » ;
déploiement autorisé dès validation). Sans relecture contre le code par un tiers : relire chaque emplacement cité.

## Ce qui est établi

- **La fiche 148 est remplacée** : la règle « seul le soin causé par mes dégâts » (a) fait perdre la mise à mort de la fiche 113 (a) ; la voie
  (b) (chaque enchaînement paie le soin des survivants) fait tirer moins au banc (J9.2 : tirs au tour 1 83 → 60 ; J9 : 299 → 189) et laisse
  55324908 T21 attendre. Patchs gardés : scratchpad `f148/`, `f148b/voie-b-148.patch` (tests réutilisables).
- **Mesuré par le stratège (approche, J9 et J9.2)** : ne pas approcher un soigneur est presque toujours juste (perte au tour 1 réelle / prévue
  1,07) ; le tir que l'approche ouvre au tour 2 dépasse le soin simulé dans 15 tours sur 47. Deux erreurs du modèle, de sens opposés :
  - **F1, soin attendu faux** : sur 1 532 phases où l'ennemi est blessé d'au moins R, soin réel / attendu = 0,80 (0,85 avec la vitalité) ; par
    ennemi : L33kmouth 0,16, MeAndYou 0,30, Mangeur 0,43, BulbiwanKenobi 0,55, Gorion 0,89, Radio 0,85, FitzChevalerie 1,37, Humble 1,48,
    WaffleWrath 2,05. Radio : 0,94 quand sa cure est prête à sa phase, 0,43 quand elle recharge. Exemples : 55324901 T18 `[Book] enemy heal per
    simulated turn: MeAndYou #2 230.1 for 9.0 TP` (réel 0,30 × R) ; 55324906 T14 `Radio #1 176.9 for 4.0 TP` alors que sa cure vient d'être
    lancée (73 regagnés). Code : `src/Classes/Context/HealModel.ts`, `healModelOf` (probabilité `1 / max(1, cooldown de base)`, sans recharge
    en cours ni correction apprise ; `healAt` sans vitalité) ; puis `EnemyMemory.expectedHeal`, `BeamNext.nextState`, `BeamFacts.eatenOf`.
  - **F2, danger d'un soigneur réduit deux fois aux tours simulés 2 et 3** : danger réel / prévu au tour 2 = 1,40 avec un soigneur (1 048
    prévisions) contre 1,01 sans (190) ; Radio 1,51, Mangeur 1,61 en duels sans bulbe. Exemple : 55324906 T22 `[Book] turn-2 forecast of turn
    22 at cell 256: predicted 263.2, actual 526.3`. Code (déduit) : `BeamFacts.ts`, `healCut` pour k > 0 dans `stateDanger`, `shieldedExposure`
    (`paid = k > 0 && …`) et `withoutPart`, puis × `EnemyProfile.lossFraction`, apprise sur l'exposition annoncée à pleins PT
    (`EnemyMemory.endMyTurn`), qui contient déjà ses tours de soin.
  - **F3, journal** : l'éclaireur (fiche 115) et son enchaînement n'apparaissent pas ; seule `unchosen with more damage` existe.
- **Piste de l'agent 148** : le soin arrive par paquets (une phase sur N) : E[min(paquet, PV manquants)] est plus petit que min(R, PV manquants).

## Travail demandé

1. **Mesurer d'abord**, sur J9 et J9.2 (`de569fe`, `d4edf84`), pour chaque soigneur : soin réel par phase contre attendu, selon que sa puce de
   soin est prête ou en recharge, et selon ses PV manquants ; la part de la vitalité ; le rapport danger réel / prévu au tour 2 avec et sans
   `healCut`.
2. **Soin attendu exact par phase** : à chaque phase simulée, pour chaque puce de soin de l'ennemi, prête ou non selon sa recharge en cours
   (`currentCooldownOf`, déjà lue par la carte) puis sa recharge de base aux phases suivantes ; soin par paquet, plafonné aux PV manquants
   **par paquet** (espérance de min(paquet, manquants), pas min de l'espérance) ; sa vitalité (effet BOOST_MAX_LIFE, armoring) comptée comme un
   gain de PV et de vie max ; avec le soin de ses bulbes (fiche 142).
3. **Fraction de soin apprise par ennemi** : rapport soin réel / soin attendu sur ses phases observées, avec un a priori mesuré (0,80 au global)
   et un poids validé en validation croisée, comme `lossFraction` (fiche 116) ; elle multiplie le soin attendu de l'étape 2. Journal : la ligne
   `[Book] enemy heal per simulated turn` montre la fraction apprise.
4. **Danger d'un soigneur réduit une seule fois** : aux tours simulés, sa part de danger = part de la carte × sa fraction de perte apprise, sans
   `healCut` en plus ; ou, variante, apprendre la fraction sur l'exposition réduite. Garder celle des deux qui calibre le mieux le rapport
   réel / prévu (cible ≈ 1,0), chiffres à l'appui. Relire les tests de la fiche 211.
5. **Journal de l'éclaireur** : une ligne `[Book] scout` (contexte PLANNING) : case, progrès, exposition et score de l'éclaireur, meilleur total
   de son enchaînement ou niveau où il est écarté, meilleur tir du tour 2 depuis sa case (dégâts, part effacée par le soin, exposition). Aucune
   décision ne change.
6. **Ne pas régresser** : mise à mort de la fiche 113 (a), fiche 131 (55154104), fiche 130 (55133604 T10), fiche 140 (55176457 T25). Banc commun
   des étapes 2 à 4 (elles jouent en sens opposés) sur `d4edf84` et `de569fe` : tirs au tour 1 contre les soigneurs, tours changés, danger
   final ; coût par `bench:ops`.
7. Tests : Radio avec une cure en recharge lue à 2 : première phase ≈ bandage seul (≈ 97 contre 176,9 aujourd'hui) ; 5 phases observées à 0,3 × R :
   le soin de la phase adverse baisse ; paquet de 300 contre 50 PV manquants, chance 0,6 : 30 et non 50 ; vitalité d'armoring comptée ;
   soigneur blessé au tour simulé 2 : exposition égale à la part de la carte × fraction (échoue aujourd'hui) ; ligne `[Book] scout` présente ;
   gardes : ennemi sans soin inchangé.

## Commits attendus

- `fix(ennemi): soin ennemi exact par paquet, recharge en cours et vitalité`
- `feat(ennemi): fraction de soin apprise par ennemi`
- `fix(livre): le danger d'un soigneur n'est réduit qu'une fois`
- `feat(journal): ligne de l'éclaireur`

Documents : `docs/strategies.md` (soin ennemi, danger des tours simulés), `docs/observation-et-faisceau.md` (lignes `enemy heal`, `scout`), une
ligne par commit dans `ChangeLog.md`.

## Hors périmètre

- Toute incitation à l'approche (poids `progress`, danger réduit en tour passif) : déconseillée par la mesure.
- La comptabilité « chaque enchaînement paie le soin » (voie b) : à réévaluer seulement après cette fiche, si besoin.

## Critères de fin

- Chiffres de l'étape 1 ; tests ; banc commun et coût ; `npm run typecheck` et `npm test` passent.
- Indicateurs en combat : soin réel / attendu par ennemi (cible ≈ 1) ; danger réel / prévu au tour 2 avec soigneur (1,40 → ≈ 1,0) ; tours sans
  dégât contre un soigneur blessé (J9.2 : 122 sur 291) ; nuls contre les soigneurs.
