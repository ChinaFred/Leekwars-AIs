---
id: "188"
titre: "Certitude des tours simulés : une mise à mort prévue un ou deux tours plus loin vaut ce qu'elle se réalise"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [119, 185, 186, 187]
parallele_avec_precedente: non
autres_couloirs: [EQP]
decision_eleveur: prise
etat: en-cours
---
# 188 · Certitude des tours simulés : une mise à mort prévue un ou deux tours plus loin vaut ce qu'elle se réalise

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Non : après la 187 (même code de la mise à mort) ; la 177 est rejouée après. |
| Dépend de | 119 (chance de tuer), 185 (chance pour tout ennemi, crédit d'équipe), 186 (calibration mesurée), 187 (coût) |
| Couloir | FSC — faisceau, score et coût de la recherche (touche le jeu des bulbes : EQP) |
| Priorité | P1 (8 décembre : question 2 de l'agent de la 186, tranchée par l'orchestrateur : ouvrir la fiche) |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`, les fiches 119, 185, 186 et 187. Une valeur n'est gardée que si la validation croisée par
version la confirme (moindres carrés). Pas de déploiement sans l'accord de l'éleveur.

## Ce qui est établi

- **Calibration de la 186** (1 150 étapes de mise à mort des enchaînements choisis, comparées aux morts réelles quand le combat a joué la même
  ligne ; outil `refactoring/sondes/cout-186/calib.py`, mesuré) :
  - au tour joué, P est juste : tentatives n 162, P 0,317 contre 0,302 morts réelles ; c × P donne c 0,99 (n 420) ;
  - un tour simulé plus loin : mises à mort « sûres » réalisées **0,80** ; tentatives n 69, P 0,316 contre 0,348 ;
  - deux tours plus loin : mises à mort sûres réalisées **0,64** ; tentatives n 25, P 0,361 contre 0,320 ;
  - validation croisée par version, tentatives et mises à mort sûres à 1 ou 2 tours (n 223) : erreur 56,89 avec P, 46,40 avec c × P (c 0,73),
    45,17 avec a + b × P. L'écart touche autant les mises à mort sûres que P : c'est l'incertitude des tours simulés, pas la loi du jet.
- **55487810 T11** (GrosPoivreau, équipe, mesuré au niveau 2) : la chaîne jouée (haches sur #3, mise à mort de #11 au tour 2, tentative sur
  #3 à P 0,253) vaut 1 819,64 ; la chaîne qui tue #11 d'abord, 1 802,78. Appliquer c × P aux tours suivants ôterait environ 16 points à la
  chaîne jouée (déduit, non rejoué).
- Les tours simulés ont déjà un poids (`TURN_WEIGHTS`, `laterWeight`) : vérifier d'où il vient (choix de l'éleveur ou mesure) et ne rien
  compter deux fois.

## Travail demandé

1. **Mesurer** sur l'archive (v15 et plus, par version) la part des mises à mort prévues à un tour simulé k (1, 2, et 3 s'il y a assez de cas)
   qui se réalisent, sûres et tentées ensemble, en prenant soin du biais de sélection (étapes des enchaînements choisis, ligne réellement jouée).
   Forme la plus simple que la validation croisée confirme : un facteur de certitude par profondeur (c_k × P), ou rien.
2. **Changement**, si la mesure le confirme : au tour simulé k, la mise à mort compte à c_k × P (une mise à mort sûre à c_k) partout où P
   entre (mélange des deux mondes, danger ôté, crédit d'équipe, prime de mise à mort, état porté) ; la létalité et le rang restent ceux de la
   lecture prudente. Aucun seuil, aucune règle « achève d'abord ».
3. **Tests** qui échouent sans le changement : rejeu de 55487810 T11 (si le score le confirme) et un test unitaire du facteur.
4. **Banc** (même banc que la 185 et la 186, contre la version 39 et contre l'état de départ) : mises à mort perdues et gagnées, lancers des
   bulbes sur poireaux et invocations, dégâts, chance de mort, ops et COUPURE (le changement ne doit rien coûter).
5. **Docs** : `docs/strategies.md`, `docs/observation-et-faisceau.md` si le journal change, ChangeLog (condenser).

## Commits attendus

- `feat(score): …` avec `Version:`, `Stratégie:` et `Tests:` ; ou aucun commit de code si la mesure ne confirme aucune forme (le dire,
  chiffres à l'appui).

## Hors périmètre

- P au tour joué (calibré) ; la lecture prudente du 30 novembre ; la prime de la 177 (rejouée après) ; les poids de profil ; la courbe de mort
  d'un poireau et `lossFraction` (autre session) ; le coût (187), sauf pour ne rien ajouter.

## Critères de fin

- Forme mesurée et confirmée hors version, ou absence de forme dite.
- Contre la version 39 : aucune mise à mort immédiate perdue hors de la lecture prudente et des pertes dues au budget déjà comptées par la 187 ;
  lancers des bulbes sur les poireaux sans baisse ; ops et COUPURE sans hausse par rapport à l'état de départ.
- `npm run typecheck` et `npm test` passent ; documents au budget.
