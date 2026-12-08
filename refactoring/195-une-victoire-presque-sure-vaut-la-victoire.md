---
id: "195"
titre: "Une victoire presque sûre vaut la victoire : le monde gagné d'une tentative sur le dernier ennemi"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [119, 181, 186, 190, 193]
parallele_avec_precedente: oui
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 195 · Une victoire presque sûre vaut la victoire : le monde gagné d'une tentative sur le dernier ennemi

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Oui : la 194 (coût) tourne en parallèle, sur d'autres fichiers. |
| Dépend de | 119 (chance P), 181 (deux mondes), 186 (monde raté du dernier ennemi), 190 (chance de vie), 193 (base de la prime) |
| Couloir | FSC — faisceau, score et coût de la recherche |
| Priorité | P1 (8 décembre : combat réel v40, stratège de la session parallèle ; ouverte par l'orchestrateur) |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` et les fiches 119, 181 et 186. Pas de déploiement par l'agent.

## Ce qui est établi

- **55581121 T7** (Poireautecteur seul, v40, 330/639 PV ; dernier ennemi à 125 PV) : `machine_gun+flash+spark … s 265.3 win 0.99` écarté pour
  `boost:knowledge support:cure heal 225.3 s 352.3`, même case, même danger 162,6. Le même combo tue au T8. Le combat est copié dans
  `LWGarden/Data/hq-fights`.
- **Règle de rang de l'éleveur (30 novembre)** : seule une victoire sûre passe devant tout (`winsFight`, `BeamRank.ts`) ; une victoire
  incertaine se juge au score, et la lecture prudente garde : une tentative depuis une case mortelle n'est pas jouée s'il existe un plan non
  mortel. Ces règles restent.
- Au score, une victoire incertaine vaut P × monde gagné + (1 − P) × monde raté. Le monde gagné finit le combat : ses tours suivants
  n'ajoutent rien, alors que les chaînes concurrentes accumulent dégâts et soins sur 3 tours [déduit, à vérifier dans le code : `BeamEnd`,
  `winChance`, monde gagné de `BeamStep`]. Une victoire presque sûre peut donc valoir moins qu'un soin.
- La piste du stratège (« monde gagné ≥ meilleure étape concurrente ») ne suffit pas : avec W = V*, la tentative ne passe devant V* que si son
  monde raté vaut déjà plus que V* [déduit]. Gagner doit valoir plus que tout ce qui ne gagne pas.

## Travail demandé

1. **Lire** ce que vaut aujourd'hui le monde gagné d'une tentative sur le dernier ennemi (étape, suite, tours simulés, fin du combat).
2. **Valeur de la victoire en unités du score**, sans seuil, cohérente avec la règle de rang : par exemple la valeur des tours restants
   d'un combat gagné (aucune perte, tous les gains de l'horizon acquis), ou une mesure sur l'archive (ce que valent au score les chaînes des
   tours qui précèdent une victoire). Moindres carrés et validation croisée par version si une constante est mesurée.
3. **Changement** : le monde gagné prend cette valeur. Le rang et la lecture prudente ne changent pas. Une tentative à P faible ne doit pas
   passer devant une mise à mort sûre ou un plan sûr par un effet de levier : le vérifier au banc.
4. **Tests** qui échouent sans le changement : rejeu de 55581121 T7 (fixture comme `tests/fixtures/fights/55428082/`) qui tire et peut
   gagner ; un test unitaire du mélange des deux mondes pour le dernier ennemi.
5. **Banc** contre la version 41 (référence v33 à v39) : mises à mort au tour joué et victoires tentées par tranche de P, tours changés,
   corrigés et dégradés, dégâts, chance de mort, tirs des bulbes, ops et COUPURE. Rejouer aussi les tours de dernier ennemi des combats v40.
6. **Docs** : `docs/strategies.md` (victoire incertaine), `docs/observation-et-faisceau.md` si le journal change, ChangeLog (condenser).

## Commits attendus

- `fix(score): …` avec `Version:`, `Stratégie:` (avant/après au banc) et `Tests:` ; aucun commit de code si le banc perd une mise à mort au tour
  joué ou fait tenter des victoires à P faible au prix d'un plan sûr (présenter la mesure à la place).

## Hors périmètre

- La règle de rang et la lecture prudente (décision de l'éleveur) ; P et c_k ; la base de la prime (193) ; le coût (194) ; les poids de profil ;
  la courbe de mort d'un poireau et la part de la perte (session parallèle) ; le repli gelé.

## Critères de fin

- 55581121 T7 tente la victoire à P 0,99 ; aucune mise à mort au tour joué perdue contre la version 41 ; pas de hausse nette d'ops ni de
  COUPURE ; `npm run typecheck` et `npm test` passent ; empreintes sous Node 24 si elles changent ; documents au budget.
