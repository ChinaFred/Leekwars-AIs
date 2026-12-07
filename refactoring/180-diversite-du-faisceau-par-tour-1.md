---
id: "180"
titre: "Le faisceau explore des tours 1 différents : un enchaînement gagnant en plusieurs copies ne cache plus les autres tours 1"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [129, 176, 178]
parallele_avec_precedente: non
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 180 · Le faisceau explore des tours 1 différents : un enchaînement gagnant en plusieurs copies ne cache plus les autres tours 1

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Non : lancée après l'intégration de la 178, avant la 177 (même faisceau ; un banc sans artefacts de recherche pour la 177). |
| Dépend de | 129 (rang des nœuds, coût de mort), 176, 178 |
| Couloir | FSC — faisceau, score et coût de la recherche |
| Priorité | P1 (brief du stratège sur la 176, faille 1, 7 décembre ; décision de l'éleveur : ouvrir la fiche, après la 178, avant la 177) |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`, la fiche 129 et la section « Brief du stratège » de la fiche 178. Budget de la recherche
inchangé. Pas de déploiement sans l'accord de l'éleveur.

## Ce qui est établi

- **Code** (lu par l'orchestrateur, à relire) :
  - `selectNodes` (`BeamRank.ts`, l. 152) classe les nœuds d'un niveau : tour 1 gagnant, puis score, danger du tour 1, PT. Aucune diversité
    par tour 1 : plusieurs enchaînements qui partagent le même tour 1 (`steps[0].key`) peuvent prendre toutes les places.
  - `BookBeam.ts` (l. 272) : si tous les nœuds gardés partagent le même tour 1 (« unanimous turn 1 »), le niveau suivant n'est pas ouvert.
  - `BookBeam.ts` (l. 311) : les étapes d'un parent sont triées au seul score d'étape (`selectTop(sink, width, betterStep, …)`), alors que le
    nœud ajoute ensuite le crédit au-delà et les alliés (`childOf`, l. 99 et suivantes).
- **Mesuré par le stratège** (rejeux avant/après la 176, combats v33 ; « écart » = enchaînement rendu contre enchaînement de l'autre build,
  au score du build d'après) :
  - 55451887 T3 (GrosPoivreau en équipe, mémoire fidèle) : 1 358,4 rendu contre 1 806,5 ; au tour 1, une étape à 843,0 est écartée par une
    à 844,3, son crédit au-delà de 206,8 ignoré.
  - 55452080 T4 (fidèle) : 953,9 contre 1 003,3 ; axe + axe gagne au tour 2 en 5 copies à 714,6 ; destroyer + rockfall (case 183), 6e, n'est
    pas développé alors qu'il gagne au tour 3.
  - 55452070 T4 : 701,7 contre 807,7 ; cinq nœuds destroyer × 2 gagnent au tour 2, « unanimous turn 1 », pas de tour 3.
  - Aussi 55451396 T17 (740,6 contre 741,4) et 55457281 T44 (62,3 contre 66,2). Les 3 premiers sont les plus gros écarts de dégâts du banc de
    la 176 (|Δ| 905, net −272). Le défaut précède la 176.
  - Variante « un nœud par tour 1 » (`selectNodes` groupé par `steps[0].key`, puis complété) : les 3 tours reviennent au meilleur choix ;
    unités de travail 29,5 k → 37,7 k, 34,9 k → 47,3 k, 27,3 k → 38,6 k ; elle change aussi beaucoup de tours de PsyKeDiLeek. Non mesurée sur un
    banc complet.
- Kassbi est à 91 % de ses opérations en médiane de ses pics (v29) ; COUPURE déjà vue au tour d'un bulbe (classé v33).
- Scripts du stratège : `refactoring/sondes/brief-176/` (`probe2.mjs` : rejeu arrêté et vidage du faisceau ; `levels.py` : enchaînements par
  niveau ; `dec.py`, `table.py`). Builds instrumentés non conservés. Chemins du scratchpad d'origine, à adapter.

## Travail demandé

1. **Lire et dire** pourquoi les copies d'un même tour 1 remplissent le faisceau (largeur par niveau, rang), ce que suppose « unanimous turn 1 »,
   et si les étapes et les nœuds sont classés sur la valeur que le nœud rendra (étape gardée + crédit au-delà + alliés).
2. **Mesurer avant de coder**, à budget constant (largeurs, `BOOK_SEARCH_FRACTION` et plafonds inchangés) : sur le banc v33 et v32 (tours validés ;
   équipe à état certain à part) et les tests v29 à v33, pour (a) une diversité par tour 1 dans `selectNodes`, (b) un tri des étapes sur ce
   qu'elles ajoutent au nœud, (c) les deux : tours où le plan rendu est battu par celui d'un autre build selon son propre score, part des tours
   « unanimous turn 1 », tours changés, dégâts du tour 1, unités de travail, opérations et lignes COUPURE (Kassbi en équipe à 7 M en premier).
3. **Changement** : la variante que la mesure confirme ; aucun seuil ; si le coût dépasse le budget, le dire plutôt que de rogner la recherche
   ailleurs sans mesure.
4. **Tests** qui échouent sans le changement : rejeu de 55452080 T4 (destroyer + rockfall sur la case 183, enchaînement d'au moins 1 003) et de
   55452070 T4 (rockfall* + régénération), fixtures à l'état réel du tour ; test unitaire de la sélection (deux tours 1 distincts gardés).
5. **Banc** `--from` l'état de départ : tours changés, dégâts, coût en opérations par poireau et par tour de bulbe.
6. **Docs** : `docs/strategies.md` (« Profondeur et budget du faisceau »), `docs/observation-et-faisceau.md` (faisceau, journal si `skipped`
   change), une ligne au ChangeLog (condenser, ne jamais relever un budget).

## Commits attendus

- `fix(livre): …` avec `Version:`, `Stratégie:` (sélection avant/après, tours changés, coût) et `Tests:` ; sinon `docs(strategies): …` qui note
  la mesure sans changer la règle.

## Hors périmètre

- Les largeurs, `TURN_WEIGHTS` et le budget de la recherche ; la survie aux tours simulés (178) ; la prime de mise à mort (177) ; la vie sur deux
  mondes (faille 2 du brief) ; le seuil du duel ; le repli gelé.

## Critères de fin

- Mesure présentée avant tout code ; tests ; `npm run typecheck` et `npm test` passent ; empreintes vérifiées sous Node 24 si elles changent ;
  banc et coût présentés.
- Indicateurs en combat : pics d'opérations et lignes COUPURE (garde-fou) ; dégâts par tour ; tours « unanimous turn 1 ».
