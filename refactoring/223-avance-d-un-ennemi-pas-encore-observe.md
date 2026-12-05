---
id: "223"
titre: "Avance d'un ennemi pas encore observé : la part mesurée de ses PM, et non tous ses PM"
couloir: ENN
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [214, 217, 221]
parallele_avec_precedente: oui
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 223 · Avance d'un ennemi pas encore observé : la part mesurée de ses PM, et non tous ses PM

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Oui : touche `advanceSteps` (`BookEnemyModel.ts`) et, si besoin, `moverByAdvance` (`BookPlanner.ts`) ; la 167 (en même temps) touche `idleBoostCredit` (`BeamVariants.ts`) et `BeamTypes.ts`. |
| Dépend de | 214 (déplacement de l'ennemi selon ses approches), 217 (recul de l'ennemi à mon approche), 221 (perte attendue) |
| Couloir | ENN — modèle de l'ennemi et carte de danger |
| Priorité | P1 (relecture du 5 décembre : passivité d'ouverture et boosts posés trop tôt ; décision de l'éleveur : « valeurs mesurées ») |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Une valeur n'est **gardée que si la validation croisée par version la confirme**. Pas de
déploiement sans l'accord de l'éleveur.

## Ce qui est établi

- **Code** (lu) : `advanceSteps(advance, mp)` (`BookEnemyModel.ts`) rend `mp` quand l'ennemi n'a encore aucun tour observé (`advance === null`) :
  l'ennemi est simulé en avance de tous ses PM. Les ennemis déplacés des tours simulés 2 et 3 en dépendent (`moverByAdvance`, `BookPlanner.ts`).
  La carte de danger du tour 1 reste un majorant, indépendant de cette règle.
- **Mesuré par le stratège** (archive des versions 9 à 20, 5 décembre) : à son premier tour, l'ennemi avance de 62 % de ses PM, 2,96 cases contre
  4,79 prévues (biais +1,83 case, jamais sous-estimé par le modèle) ; une fois un tour observé, le biais tombe à +0,24 case.
- **Effet supposé** : le contact simulé arrive trop tôt ; des boosts sont posés pour un tir qui vient plus tard. Kassbi : motivation en ouverture
  sans PT gagné employé 7 fois sur 16, en recharge au premier tir dans 55375828, 55387736, 55393320, 55375827 ; GrosPoivreau : casque expiré avant
  le premier dégât 33 fois sur 46, en recharge au premier dégât 11 fois ; promesses de tir au tour suivant tenues en ouverture 19 fois sur 41
  (Kassbi), 41 sur 96 (GrosPoivreau), contre environ 60 % sur tout le combat (mesuré). Le lien avec l'avance simulée est supposé : à vérifier.
- Scripts du stratège (hors dépôt) : `advance2.py`, `opening2.py`, `depth.py` dans le dossier `recul` du scratchpad (chemin dans le bloc commun).

## Travail demandé

1. **Mesurer d'abord** (archive des versions J9 à 20) : avance réelle d'un ennemi à son premier tour, en part de ses PM, selon la distance qui le
   sépare de nos poireaux, seul et en équipe, et selon son arme (portée) si les données le permettent. Dire si une fraction constante suffit.
2. **Variantes à comparer par validation croisée par version** (erreur de distance au tour suivant par ennemi, intervalle par bootstrap sur les
   combats), contre la règle actuelle (tous ses PM) : fraction constante mesurée ; fraction selon la distance ; toute autre forme que l'étape 1
   désigne, sans seuil posé à côté du score. Garder la meilleure que la validation confirme ; sinon ne rien coder et le dire.
3. **Coder seulement ce qui est gardé**, dans `advanceSteps` (ou la donnée qu'il lit), avec un test de régression qui échoue sans le changement
   (par exemple `advanceSteps(null, 5)` rend la valeur mesurée, aujourd'hui 5).
4. **Rejeu** : la motivation de Kassbi en ouverture (55375828 T2, 55393320 T2) et le casque de GrosPoivreau (un cas expiré avant le premier
   dégât) ; dire si le plan change et dans quel sens.
5. **Docs** : `docs/strategies.md` (modèle de l'ennemi), `docs/observation-et-faisceau.md` si le journal change ; une ligne au ChangeLog
   (condenser, ne jamais relever un budget).
6. **Banc de décision** `--from` l'état de départ sur les combats des versions 20, 15 et 11 : tours changés, leur sens (boost posé ou non,
   case plus avancée ou plus prudente), dégâts prévus et danger.

## Commits attendus

- `feat(ennemi): …` avec `Version:`, `Stratégie:` (valeur avant et après, erreur de distance, tours changés) et `Tests:`.

## Hors périmètre

- La carte de danger du tour 1 (majorant) ; le crédit d'un boost sans tir (fiche 167, en même temps) ; le recul de l'ennemi déjà observé (217) ;
  les profils ; le repli gelé.

## Critères de fin

- Mesure et validation croisée avec intervalle ; valeur gardée ou écartée, avec la raison ; `npm run typecheck` et `npm test` passent ; banc
  présenté.
- Indicateurs en combat : boosts du début de combat (motivation, casque, protéine) expirés ou en recharge au premier dégât, en baisse ; promesses
  de tir tenues en ouverture, en hausse (Kassbi 46 %) ; PV perdus avant le premier dégât sans hausse nette.
