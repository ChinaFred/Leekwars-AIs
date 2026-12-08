---
id: "193"
titre: "Prime de mise à mort d'un poireau ennemi sur la base mesurée : ce que sa mort épargne à l'équipe au-delà de l'horizon"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [177, 190, 191, 192]
parallele_avec_precedente: non
autres_couloirs: [EQP]
decision_eleveur: prise
etat: a-faire
---
# 193 · Prime de mise à mort d'un poireau ennemi sur la base mesurée : ce que sa mort épargne à l'équipe au-delà de l'horizon

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Non : code la variante (c) mesurée par la 192, sur l'état qui porte la 190. |
| Dépend de | 177 (prime, type 1), 190 (chance de vie, intégrée), 191 et 192 (base mesurée) |
| Couloir | FSC — faisceau, score et coût de la recherche (tour simulé de mes bulbes : EQP) |
| Priorité | P1 (8 décembre, décision de l'éleveur : variante (c), puis version 41 = 190 + 193 si le banc final n'allume aucun autre signal rouge) |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` et les sections « Mesure » des fiches 177, 191 et 192. Pas de déploiement par l'agent.

## Décision de l'éleveur (8 décembre)

- **Variante (c)** : la prime de mise à mort d'un **poireau ennemi qui n'est pas le dernier** prend la base mesurée, **434 + 0,19 × sa part
  du danger de nos cases** (191 et 192 : PV qu'il n'ôtera plus à mon équipe et soins, boucliers et boosts qu'il ne donnera plus à son camp,
  au-delà des 3 tours simulés ; moindres carrés, validation croisée par version). Les **invocations** et le **dernier poireau ennemi** gardent
  la base de la v40. Les valeurs des niveaux `KILL` ne changent pas ; leur sens change pour les poireaux ennemis.
- Les 3 mises à mort au tour joué perdues au banc de la 192 en (c) sont acceptées (voulues par la mesure) : 55487848 T6, 55489073 T2,
  55452514 T2 ; une sûre devenue P : 55489062 T4. Toute **autre** perte reste un signal rouge.
- Réserve dite à l'éleveur : 45 % des dons mesurés d'un poireau viennent d'un combat (55408641) ; sans lui, 163 au lieu de 275.

## Travail demandé

1. **Code** : la base de la prime (`killed`) d'un poireau ennemi qui n'est pas le dernier vaut `434 + 0,19 × part`, la part lue au tour réel
   sur ma case et celles de mes alliés comme dans le prototype (`sondes/dons-192/proto192.py`, fonction `killBaseOf`). Mêmes sites que le banc
   (étape, lectures de l'expansion, expansion, suite, raffinement) ; vérifier le tour simulé de mes bulbes, `BeamSummon`, `BeamWalk` et la fin du
   combat : les aligner seulement si le banc le confirme. Constantes nommées, commentées (fiches 191 et 192, mesure et validation) ; aucun seuil.
   La chance de vie de la 190 et la pondération P, c_k × P s'appliquent comme aujourd'hui.
2. **Tests** qui échouent sans le changement : un test unitaire de la base (poireau non dernier, invocation, dernier poireau) et un tour réel
   gagné par (c) au banc de la 192 (fixture comme `tests/fixtures/fights/55428082/`).
3. **Banc** contre l'état de départ (190, sortie `F190b`) et contre la v40 : mises à mort au tour joué gagnées et perdues par sorte de cible,
   espérance, tours changés, corrigés et dégradés, dégâts, lancers des bulbes sur les poireaux et les invocations, ops, pics, COUPURE. Le banc
   doit retrouver celui de la 192 en (c) (8 gagnées, 3 perdues, +5,08) ou expliquer l'écart.
4. **Docs** : `docs/strategies.md` (prime de mise à mort), `WeightLevels.ts` (commentaires et `@simple` du groupe `KILL` et de ses niveaux,
   ≤ 90 caractères, valeurs inchangées ; textes proposés par les fiches 191 et 192), `docs/observation-et-faisceau.md` si le journal change,
   ChangeLog (une ligne, condenser). Prévenir dans la réponse que HQ lit les textes `@simple`.

## Commits attendus

- `feat(score): …` avec `Version:`, `Stratégie:` (base avant/après, chiffres du banc) et `Tests:`.

## Hors périmètre

- La base des invocations et du dernier poireau ; les valeurs des niveaux `KILL` et les profils ; la chance de vie (190) ; P et c_k ; la
  lecture prudente ; la courbe de mort d'un poireau et `lossFraction` (session parallèle) ; le repli gelé.

## Critères de fin

- Contre la 190 : pas d'autre mise à mort au tour joué perdue que les 3 acceptées ; lancers des bulbes sur les poireaux sans baisse ; ops et
  COUPURE sans hausse nette. `npm run typecheck` et `npm test` passent ; empreintes sous Node 24 si elles changent ; documents au budget.
