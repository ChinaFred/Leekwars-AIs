---
id: "174"
titre: "Promesses d'ouverture : les dégâts d'un tour simulé avant le premier coup comptent pour la part mesurée"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [167, 173, 214, 217, 223]
parallele_avec_precedente: non
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 174 · Promesses d'ouverture : les dégâts d'un tour simulé avant le premier coup comptent pour la part mesurée

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Non : suit la 173 (mêmes tests d'empreinte) ; lancée après le déploiement de la version 30 (172 + 173). |
| Dépend de | 167 (premier tir mesuré), 214 et 223 (avance de l'ennemi aux tours simulés), 217 (monde « il garde sa distance »), 173 |
| Couloir | FSC — faisceau, score et coût de la recherche |
| Priorité | P1 (analyse des combats de la version 29, 6 décembre ; décision de l'éleveur : « ouvrir la fiche ») |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`, les fiches 167, 214, 217 et 223. Une valeur n'est **gardée que si la validation croisée par
version la confirme**, estimée par moindres carrés (règle de l'éleveur, fiche 171). Pas de déploiement sans l'accord de l'éleveur.

## Ce qui est établi

- **Code** (lu par l'orchestrateur, à relire) :
  - `TURN_WEIGHTS = [1, 0.6, 0.4]` (`BeamTypes.ts`, l. 30, commenté « non calibré ») : le score d'une étape au tour simulé k est pesé par
    `TURN_WEIGHTS[k]` (`BookBeam.ts`, l. 99, `keptScore(step)`), que mon saut soit prêt ou non à ce tour.
  - Ennemi sans avance observée : il avance de tous ses PM aux tours simulés 2 et 3 (`advanceSteps`, `BookEnemyModel.ts` ; `docs/strategies.md`,
    « Tours simulés » : 47 % des poireaux vont au bout, 23 % n'avancent pas). Le monde « il garde sa distance » (217) ne modélise que le recul.
  - `boostVariants` double chaque variante avec le saut prêt (`BeamVariants.ts`) ; le crédit d'un boost sans tir (167, `FIRST_SHOT_CHANCE`)
    ne vise que la force, au tour joué.
- **Mesuré par le stratège** (combats classés v29 et archive v9 à v20, Kassbi seul et en équipe, définitions ex post) : une promesse est le tir
  prévu à l'étape 2 du meilleur enchaînement avant le premier dégât du combat, comparé aux dégâts réels du tour suivant.
  - Saut en recharge au tour promis : 34 % des dégâts promis (6 promesses tenues sur 22 ; v29 : 739 sur 2 371, 31 %).
  - Saut prêt : 58 % (21 sur 43 ; v29 : 1 816 sur 2 430, 75 %).
  - Après un saut au tour 1 à 22 cases ou plus : tour 2 à 0 PT dans 5 combats sur 11 (v29).
  - GrosPoivreau (sans saut) : 62 % en v29, 35 % dans l'archive (instable).
  - Exemple, 55428082 (défaite contre LeekBaume), tour 1 : `[431>431 - leap:jump@380>431 summon:puny_bulb@377 …] [445>445 stalactite
    boost:protein dmg 289.1 …]` (beam 252.8) préféré à `[380>380 - boost:protein summon:puny_bulb@326 …] [410>410 stalactite leap:jump@359>410
    …]` (196.4) ; LeekBaume avance de 4 cases par tour (26 → 21 → 17) ; tours 2 et 3 à 0 PT, protéine du bulbe perdue.
- **Observé par l'orchestrateur** (combats de test du 6 décembre, version 30, un cas, pas une mesure) : GrosPoivreau perd ses 3 combats
  contre le robot Betalpha au profil Offensif (il frappe puis recule, bottes de cuir). 55447566, tour 3 : `[213>213 - leap:jump@160>213 dmg
  0.0 … s -164.5] [249>303 stalactite+iceberg dmg 820.8 … s 922.3 …]` ; au tour 4, 0 dégât infligé, 344 subis. Le même schéma sans saut au
  tour 5 (0 PT, tir promis de 563,5, 486 réels au tour 6).
- **Supposé** : au tour 1, l'ennemi n'est pas encore observé, la promesse suppose qu'il avance de tous ses PM ; depuis la garde de la version 26,
  le livre voit 3 tours dès le tour 1 (Kassbi seul : 12 sur 13 contre 3 sur 26), ce qui a probablement révélé l'écart.
- Scripts du stratège (hors dépôt) : `open_jump.py`, `ind1.py`, `brief.sh` dans le dossier `v29` du scratchpad (chemin dans le bloc commun).

## Travail demandé

1. **Mesurer d'abord** (archive v9 à v29, tous nos poireaux, hors combats internes) : pour chaque étape simulée k ≥ 1 de l'enchaînement retenu,
   dégâts prévus (et mise à mort prévue) contre dégâts réels de ce tour, avant le premier dégât du combat puis après. Faits du modèle candidats,
   pas des seuils : k ; saut prêt ou non à ce tour simulé ; ennemi observé ou non (avance observée) ; distance de départ. Dire si l'écart vient
   surtout de l'avance supposée de l'ennemi (vérifier par une trace sur 55428082) ou de ma propre mobilité.
2. **Variantes à comparer par validation croisée par version** (erreur quadratique par promesse, intervalle par bootstrap sur les combats),
   contre les poids en vigueur :
   - un taux commun ρ sur les dégâts et la mise à mort des étapes k ≥ 1 tant que je n'ai infligé aucun dégât ;
   - ρ selon que mon saut est prêt ou non au tour simulé ;
   - ρ selon que l'ennemi est observé ou non ;
   - un second monde au tour simulé 2 pour l'ennemi non observé (« il n'avance pas de tous ses PM », sur le modèle de la 217), avec son coût en
     opérations : Kassbi est à 91 % de ses opérations en médiane de ses pics en v29.
   Garder la meilleure forme que la validation confirme hors de l'intervalle des poids en vigueur ; sinon ne rien coder et le dire. Progrès,
   danger et valeur des bulbes ne changent pas.
3. **Coder seulement ce qui est gardé**, avec le commentaire de sa source (échantillon, intervalle), et un test de régression qui échoue sans le
   changement : rejeu du tour 1 de Kassbi dans 55428082 (`replayLeek`, sur le modèle de `tests/keep-distance-fight-55167564.test.mjs`) si la
   valeur gardée change ce tour ; sinon un test unitaire du score d'une étape simulée (saut prêt, en recharge, après le premier dégât).
4. **Banc** `--from` l'état de départ sur les combats des versions 29, 20, 15 et 11 : tours 1 changés, sauts et invocations du tour 1 ajoutés ou
   retirés, PT employés aux tours 1 à 3, coût en opérations (empreintes sous Node 22 et 24).
5. **Docs** : `docs/strategies.md` (« Tours simulés ») ; une ligne au ChangeLog si une valeur est gardée (condenser, ne jamais relever un budget :
   200 lignes sur 200).

## Commits attendus

- Si une valeur est gardée : `feat(livre): …` avec `Version:`, `Stratégie:` (poids avant et après, intervalle, tours 1 changés) et `Tests:`.
- Sinon : `docs(strategies): …` qui note la mesure, sans changer `src/`.

## Hors périmètre

- La motivation lancée un tour sans tir (seconde faille de l'analyse v29 : 45 % de son gain dépensé contre 65 % avec tir) : après re-mesure sur
  les combats de cette fiche. Le recalibrage complet de `TURN_WEIGHTS` (le dire si la mesure le suggère) ; le modèle d'avance (214, 223) ; les
  profils ; le repli gelé.

## Critères de fin

- Mesure et validation croisée avec intervalle ; valeur gardée ou écartée, avec la raison ; `npm run typecheck` et `npm test` passent ;
  empreintes vérifiées sous Node 24 si elles changent ; banc présenté.
- Indicateurs en combat : promesses d'ouverture tenues en dégâts ≥ 70 % (v29 : 53 %) ; tour 2 à 0 PT après un saut au tour 1 (v29 : 5 sur 11) ;
  protéine du bulbe perdue avant le premier tir (v29 : 3 sur 10). Garde-fous : tour du premier dégât de Kassbi seul au plus 3,65 en moyenne
  (v29 : 3,15) ; PT inutilisés en ouverture au plus 52 %.
