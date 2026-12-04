---
id: "162"
titre: "Fuite sans tir : elle ne paie le tempo perdu que si tirer valait mieux que rester sans tirer"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: S
depend_de: [139, 158, 160, 318]
parallele_avec_precedente: oui
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 162 · Fuite sans tir : elle ne paie le tempo perdu que si tirer valait mieux que rester sans tirer

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Oui : part de la version 9 ; ni la 163 (repli de la 158) ni la 320 (crédit des protections) ne touchent `penalizeFleeNoShot`. |
| Dépend de | 139 (plancher des candidats), 158, 160, 318 |
| Couloir | FSC — livre et faisceau |
| Priorité | P1 (analyse des combats de la version 9, faille 1 du stratège ; décision de l'éleveur du 4 décembre : « lance les trois ») |
| Taille | S |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite par l'orchestrateur le 4 décembre 2026 ; emplacements relus par
l'orchestrateur. Pas de déploiement sans l'accord de l'éleveur.

## Ce qui est établi

- **Mesuré (agent `stratege`, combats de Kassbi seul de la version 9, `38834d2`)** :
  - 55375825 T3 : une case à danger 0 était atteignable (`[Threat] … min 0.0`). Le meilleur tir non létal (double_gun × 3, 81,1 dégâts)
    avait un score d'étape de −114,0. Kassbi avance sur une case à danger 151 sans aucune action (0 PT sur 12), puis perd 149 PV.
  - 55375828 T4 : même situation (meilleur tir 64,3 dégâts, score −82,6) ; Kassbi reste sur une case à danger 104, 0 PT sur 12, −101 PV.
  - Reconstitution du stratège au 55375825 T3 : l'approche vaut −70,1 (perte 76,1, progrès +6) ; un recul à l'abri vaut au mieux environ
    −81,1 − 8 (progrès d'un recul de 4 cases : −8, observé au 55375828 T6) ; sans la pénalité, environ −8. **Hypothèse** : sans la pénalité,
    le recul aurait été choisi. Le banc doit le confirmer.
- **Code (relu par l'orchestrateur)** : `penalizeFleeNoShot` (`src/Classes/Plannification/BookBeam.ts` l. 53, appelée l. 284 au tour joué
  avec le plancher `flee.lost`) retranche `FLEE_NO_SHOT_WEIGHT` (1,0, `BeamTypes.ts` l. 59, « non calibrée ») × les dégâts de la meilleure étape
  non létale qui tire, à chaque étape sans dégâts, **en recul** (`retreat`), sans aide ni invocation. Rester ou avancer sans tirer ne paie
  rien. La pénalité s'applique même quand le tir a un score plus bas que les étapes sans tir : fuir paie alors un tempo que tirer ne valait pas.
- **Origine de la règle** : 55028419 T8, test « flee without a shot loses against a non-lethal shot, wins when every shot is lethal »
  (`tests/combat-book-beam.test.mjs` l. 1277) : un tir à −10 contre une fuite sans tir.

## Travail demandé

1. **Mesurer d'abord** sur l'archive J9 à version 9 (`--played` de chaque version, Kassbi et poireaux du fermier) : tours où une étape sans tir
   en recul pénalisée perd contre une étape sans tir qui ne recule pas, alors que le meilleur tir non létal a un score d'étape plus bas que
   cette étape ; PV perdus à la phase ennemie suivante dans ces tours, contre les tours où le recul a été joué.
2. **Changer la règle par le score** (règle d'or : aucun seuil) ; deux voies, choisies par la mesure, dire laquelle et pourquoi :
   - (a) la fuite ne paie que si le meilleur tir non létal vaut au moins autant (score d'étape) que la meilleure étape sans tir qui ne recule
     pas ; sinon, aucune pénalité ;
   - (b) toutes les étapes sans tir (rester, avancer, reculer) paient la même pénalité : le tempo perdu ne dépend pas de la direction.

   Le candidat plancher (`floor`, connu par ses dégâts seuls) garde la règle actuelle. Le cas d'origine (55028419 T8) doit rester joué comme
   aujourd'hui.
3. **Journal** : rien de nouveau si la ligne existante (`fleePenalty`) suffit à lire la décision ; sinon une ligne bon marché. Mettre à jour
   `docs/strategies.md` (fuite sans tir) et, si le faisceau change, `docs/observation-et-faisceau.md`.
4. **Ne pas régresser** : 139, 156, 158, 159. Banc (`npm run bench -- --from 38834d2 --to <branche>`) sur les combats de la version 9, de la
   version 3 (`1a77a01`) et de la version 2 (`4dde5ee`) : tours changés, tours à mémoire fidèle changés, et pour les tours changés la case
   finale (danger) et les PV perdus ensuite au combat réel.
5. **Tests** (CLAUDE.md : un changement de condition a un test de régression qui échoue sans lui) :
   - 55375825 T3 (ou un monde simulé équivalent : tir non létal à score −114, étape sans tir à danger 151, case de recul sûre) : le recul est
     choisi. Échoue aujourd'hui.
   - 55028419 T8 inchangé ; le test unitaire de `penalizeFleeNoShot` mis à jour si la voie change sa signature.

## Commits attendus

- `fix(livre): la fuite sans tir ne paie que si tirer valait mieux` (voie a), ou `fix(livre): toute étape sans tir paie le tempo perdu`
  (voie b).

Documents : `docs/strategies.md`, une ligne dans `ChangeLog.md` (condenser, ne jamais relever un budget).

## Hors périmètre

- Le repli gelé ; la valeur de `FLEE_NO_SHOT_WEIGHT` (garder 1,0 sauf mesure contraire, et le dire) ; la 2e case de repli (fiche 158, coût :
  fiche 163).

## Critères de fin

- Chiffres de l'étape 1 avec étiquette ; voie choisie et pourquoi ; tests ; banc ; `npm run typecheck` et `npm test` passent ; présenter le
  banc.
- Indicateur en combat : tours « fin sur danger ≥ 100 sans dégât alors que le minimum de la zone vaut 0 » (version 9 : 2 sur 105 tours de
  Kassbi seul ; cible 0), en surveillant les PV perdus par combat.
