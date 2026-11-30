---
id: "209"
titre: "Le soin simulé d'un ennemi lui coûte des PT, donc des tirs"
couloir: ENN
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [204, 113]
parallele_avec_precedente: non
autres_couloirs: [FSC]
decision_eleveur: prise
etat: a-faire
---
# 209 · Le soin simulé d'un ennemi lui coûte des PT, donc des tirs

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente (208) | Non : même couloir, une fiche à la fois. Passe avant 207 et 208 (priorité P1). |
| Dépend de | 204, 113 (lecture a) |
| Couloir | ENN — modèle de l'ennemi et carte de danger ; touche aussi `BookBeam.ts` (FSC) |
| Priorité | P1 |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite par l'orchestrateur le 30 novembre 2026, sans relecture contre le
code par un tiers : relire chaque emplacement cité.

## Mission

Contre un soigneur, le livre crédite mes tirs de leurs dégâts bruts (faille 1 de l'analyse des combats de J1). La correction
« baisse nette des PV après le soin ennemi » est prête sur la branche locale `refactoring/113-baisse-nette-en-attente` (`4b5d135`, gardée aussi en patch : `refactoring/outils/patches/113-baisse-nette.patch`, à appliquer par `git am`),
mais elle rend Kassbi attentiste : sur le banc, les tours sans tir passent de 118 à 130 (J1) et de 268 à 284 (`7ed890c`). Cause
supposée : **le modèle donne le soin à l'ennemi gratuitement.** `expectedHealOf` (`EnemyMemory.ts`) le dit lui-même : « ni PT (le
soin et l'attaque se disputent les PT) ». Dans le jeu, un ennemi qui se soigne dépense des PT et tire moins sur Kassbi.

**Décision de l'éleveur (30 novembre 2026) :** modéliser d'abord ce coût, puis intégrer la baisse nette et la mesurer de nouveau.

## Travail demandé

1. **Mesurer dans l'archive** (script hors dépôt, actions de `fight.json`) : pour les ennemis qui portent une puce de soin, à
   chaque tour où ils se soignent, combien de PT le soin leur coûte et combien de dégâts ils m'infligent ce tour-là, comparé aux
   tours sans soin. Rendre la baisse de dégâts mesurée par PT de soin.
2. **Un seul modèle pour le soin et le danger des tours simulés.** Là où le livre applique le soin attendu à un ennemi (phase
   adverse de `nextState`, `env.enemyHeal`), retirer la même dépense de PT de son danger pour ce tour simulé : la part de danger de
   cet ennemi aux tours 2 et 3 est celle d'un plan de tirs avec ses PT moins le coût du soin (lecture par `ThreatMap`, comme la
   capacité par PT que la carte sait déjà calculer ; ne pas recalculer une carte entière). Le soin et ce retrait reposent sur la même
   hypothèse : écrire-la dans `docs/strategies.md` (Livre › Tours simulés).
3. **Le tour réel ne change pas** : la carte du tour 1 reste un majorant (l'ennemi peut tirer de tous ses PT), la garde létale aussi.
4. Tests : un soigneur à 10 PT dont la puce de soin coûte 4 PT : au tour simulé 2, sa part de danger est celle de 6 PT (échoue
   aujourd'hui) ; un ennemi sans soin : rien ne change (garde).
5. **Puis intégrer la baisse nette** : reprendre `4b5d135` (branche `refactoring/113-baisse-nette-en-attente`) sur cette fiche,
   et refaire la mesure du banc sur `f0b5f68` (combats 55102661, 55102869, 55102865, 55102856 et l'ensemble) et `7ed890c`. Rendre le
   nombre de tours sans tir avant et après. Si Kassbi reste plus attentiste qu'aujourd'hui, ne pas intégrer la baisse nette : le dire
   avec les chiffres.

## Commits attendus

- `fix(livre): le soin simulé d'un ennemi lui coûte des PT de tir`
- `fix(livre): terme attack = baisse nette des PV ennemis après leur soin` (repris de `4b5d135`, seulement si l'étape 5 le permet)

## Hors périmètre

- Les boosts de sagesse de l'ennemi et les soins de ses bulbes (non modélisés aujourd'hui) : à noter s'ils pèsent dans la mesure.
- Toute règle « ne pas tirer sur un soigneur » : seuil à côté du score, interdit par la règle d'or.

## Critères de fin

- Le chiffre de l'étape 1, avec son étiquette.
- Les tests de l'étape 4.
- Les chiffres du banc de l'étape 5, et la décision prise sur la baisse nette.
- `npm run typecheck` et `npm test` passent. Touche `BookBeam.ts` (couloir FSC) : ne pas intégrer pendant une fiche FSC en cours.
