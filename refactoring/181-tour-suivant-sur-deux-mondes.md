---
id: "181"
titre: "Le tour simulé suivant est jugé sur deux mondes : l'ennemi touche, ou ne touche pas, au lieu d'une vie moyenne"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [150, 176, 178, 180, 221]
parallele_avec_precedente: non
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 181 · Le tour simulé suivant est jugé sur deux mondes : l'ennemi touche, ou ne touche pas, au lieu d'une vie moyenne

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Non : lancée après l'intégration de la 180, avant la 177 (même score du faisceau ; la 177 lit le drapeau mortel). |
| Dépend de | 150 (`LEEK_DEATH`), 176 (PV des tours simulés), 178 (survie mesurée), 180, 221 (fraction apprise) |
| Couloir | FSC — faisceau, score et coût de la recherche |
| Priorité | P1 (brief du stratège sur la 176, faille 2, 7 décembre ; décision de l'éleveur : ouvrir la fiche, après la 180) |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`, les fiches 150, 176 et 178. Une valeur n'est gardée que si la validation croisée par version
la confirme, estimée par moindres carrés (règle de l'éleveur, fiche 171). Pas de déploiement sans l'accord de l'éleveur.

## Ce qui est établi

- **Code** (lu par l'orchestrateur, à relire) : depuis la 176 (version 34), les PV du tour simulé suivant perdent la perte attendue, fraction
  apprise × exposition (`BeamNext.nextState`, l. 341). Le drapeau mortel de ce tour et sa chance de mort (`BeamStep.ts`, l. 415 à 419 : limite =
  PV de fin de tour, `chanceOf` sur borne / PV) sont calculés sur ce seul point, une vie moyenne.
- **Mesuré par le stratège** (lignes de la 176, tours exposés à 100 ou plus, archive v20 et plus) :
  - L'ennemi touche dans **56,1 %** des tours exposés (seul 65,6 %, équipe 44,1 %) ; quand il touche, il prend **0,72** × l'exposition (médiane
    0,725 ; seul 0,75, équipe 0,67).
  - Événement « PV réels après la phase adverse < exposition » (proche du drapeau mortel du tour 2), 1 889 tours, 253 combats, score de Brier :
    0,8 × exposition (avant la 176) **0,103** ; fraction × exposition (176) **0,083** ; deux mondes (p = fraction / 0,72, r appris hors de la
    version jugée) **0,064**. Écart deux mondes − 176 : IC95 [−0,030 ; −0,010].
- **Déduit par le stratège** : 55452112 T2 (Kassbi plonge, +373 au banc de la 176) : dans le monde où l'ennemi touche (53 %), Kassbi a 316 PV
  au tour 2, son tir y est mortel à P 0,56 (coût d'environ 390) ; le plongeon repasserait derrière l'ancien choix. 55449885 T6 dépend de la part
  que prend Ramdamm quand il touche (0,56 mesuré en v32 : le choix de la 176 tient ; 0,72 global : il repasse derrière).
- **Lien avec la 178** (mesurée, non codée) : son tour mortel de plus, 55452076 T7, vient de chaînes dont tous les tours 2 sont mortels à 0,56
  à 0,63 sur la vie moyenne. La survie multipliée sera remesurée après cette fiche si l'éleveur le demande.
- Scripts : `refactoring/sondes/brief-176/twoworld.py` (Brier des deux mondes, sur les lignes `rows.jsonl` de la 176), `refactoring/sondes/vie-simulee/`
  (`fit.py`, `dumps.py`), `refactoring/sondes/survie-178/` (variantes et banc de la 178 : `variant.mjs`, `bench178.mjs`, `ana178.py`). Chemins du
  scratchpad d'origine, à adapter. Dans un rejeu de variante, ne compter que les tours d'avant la première divergence.

## Travail demandé

1. **Mesurer avant de coder** : p (chance qu'il touche) et r (part prise quand il touche), par moindres carrés ou maximum de vraisemblance, par
   version (v15, v20, v29 à v33 ; seul et en équipe) ; formes comparées : r global, r par ennemi appris en combat (comme `lossFraction`), p tiré
   de la fraction apprise (p = fraction / r, plafonné à 1). Validation croisée par version sur le Brier du drapeau mortel et sur l'erreur de la
   chance de mort. Garder la forme que la validation confirme ; sinon ne rien changer et le dire.
2. **Changement** : le tour simulé suivant juge sa mort sur les deux mondes : coût de mort = p × coût(PV touchés) + (1 − p) × coût(PV intacts),
   drapeau et chance lus de même ; dire ce que deviennent les PV portés par l'état (moyenne pour la suite, ou deux états) et pourquoi. La perte
   attendue du score, `LEEK_DEATH` et la garde létale du tour joué ne changent pas. Aucun seuil.
3. **Tests** qui échouent sans le changement : test unitaire (deux mondes : coût de mort pondéré) ; rejeu de 55452112 T2 (fixture à l'état
   réel du tour) : le choix suit la mesure ; non-régression des tours repères de la 178 (55449885 T6, 55456007 T3, 55452080 T4).
4. **Banc** `--from` l'état de départ sur les combats v33 et v32 (validés ; équipe à part) et les tests v29 à v33 : tours changés, tours mortels
   retenus, dégâts du tour joué, plongeons (tour 2 prévu sûr mais PV réels passés sous l'exposition), coût en opérations.
5. **Docs** : `docs/strategies.md` (« Tours simulés », ligne `survival`), `docs/observation-et-faisceau.md` si le journal change, une ligne au
   ChangeLog (condenser, ne jamais relever un budget).

## Commits attendus

- `fix(livre): …` avec `Version:`, `Stratégie:` (drapeau mortel avant/après, Brier mesuré, tours changés au banc) et `Tests:` ; sinon
  `docs(strategies): …` qui note la mesure sans changer la règle.

## Hors périmètre

- La perte attendue du score (221) ; `LEEK_DEATH` et le prix de la mort ; la survie aux tours simulés (178) ; la prime de mise à mort (177) ;
  la sélection du faisceau (180) ; les bulbes (179) ; le repli gelé.

## Critères de fin

- Mesure par version présentée ; tests ; `npm run typecheck` et `npm test` passent ; empreintes vérifiées sous Node 24 si elles changent ; banc
  et coût présentés.
- Indicateurs en combat : morts de nos poireaux par tour exposé ; tours où le tour 2 était prévu sûr mais où les PV réels sont passés sous
  l'exposition ; dégâts par tour (garde-fou : pas de repli massif face aux ennemis qui touchent peu).
