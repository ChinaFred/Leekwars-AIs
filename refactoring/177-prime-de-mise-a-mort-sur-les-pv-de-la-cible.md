---
id: "177"
titre: "Prime de mise à mort : les PV de la cible au poids du tour où elle meurt, sans payer le report des dégâts"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [119, 174, 176, 178, 180, 185, 186, 187, 188, 310, 319]
parallele_avec_precedente: non
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 177 · Prime de mise à mort : les PV de la cible au poids du tour où elle meurt, sans payer le report des dégâts

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Non : suit la 182 (découpage des fichiers du faisceau), après la 181 (même score du faisceau, mêmes tours repères). |
| Dépend de | 174 (part tenue `share`), 176, 178 (survie du poireau aux tours simulés), 180 (diversité du faisceau), 181 (deux mondes), 182 (découpage), 310 et 319 (niveaux nommés du profil) |
| Couloir | FSC — faisceau, score et coût de la recherche |
| Priorité | P1 (analyse des combats classés v32 de GrosPoivreau, 6 décembre ; décision de l'éleveur : ouvrir les trois fiches 175, 176, 177 ; celle-ci commence par un rejeu) |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`, les fiches 174, 176, 178, 180, 181, 310 et 319. Pas de déploiement sans l'accord de l'éleveur.

## Ce qui est établi

- **Code** (lu par l'orchestrateur, à relire) : le score ajoute `w.kill × share × (killed ?? damage)` quand l'étape tue (`BookObjective.ts`,
  l. 296-298) ; `killed` est la part des dégâts **du tour** sur les cibles qu'il tue (`BeamStep.ts`, l. 421-424 ; suite `FollowUp` comprise ;
  `docs/strategies.md` l. 52). Dans un enchaînement, deux chaînes qui tuent la même cible au même tour simulé reçoivent des primes différentes
  selon la répartition des dégâts entre les tours : la chaîne qui garde ses dégâts pour le tour qui tue gagne. Au tour joué, le coup qui tue est
  déjà plafonné aux PV de la cible.
- Niveaux `KILL` (`WeightLevels.ts`, l. 52 et suivantes : nul 0, faible 0,2, normal 0,5, fort 1, prioritaire) décrits comme « un coup qui tue vaut
  1,5 fois ses dégâts » ; textes `@simple` lus par HQ. GrosPoivreau est à `kill: fort` depuis la v31.
- **Mesuré par le stratège** (rejeu instrumenté du build fc603c3, tours propres) : 6 tours dans 5 combats où la prime est le terme négatif dominant
  et fait perdre seule le tir : classés 55449841 T6 (520 dégâts → 171 + regeneration ; au tour 2, la chaîne jouée tue avec 722, prime 468 × 0,6,
  celle du tir avec 373, prime 119 × 0,6), 55449885 T16 (321 → 285) ; tests 55449746 T14 (600 → 539), 55449750 T7 (558 → 494), 55449750 T14
  (177 → attente à 0 PT, ennemi à 37 %, aucun danger), 55449763 T7 (371 → 294 + cure). Environ 760 dégâts reportés au tour 1 [déduit].
- Profil : au niveau normal, 4 reports sur 6 disparaissent, mais 55449543 T9 perd une mise à mort immédiate (axe + pebble tue avec 222) ; au niveau
  prioritaire, −291 en test. Le correctif proposé ci-dessous **n'a pas été rejoué**.
- Scripts du stratège (hors dépôt) : `replay.mjs`, `trace.py`, `decomp.py`, `clean.py`, `mkvar3.py`, `vout/p_kill_normal`, `vout/p_kill_nul`, dossier
  `gp32` du scratchpad, copiés dans `refactoring/sondes/grospoivreau-v32/` (build `fc603c3` instrumenté par `instr-BookBeam.js.patch`). Dans un rejeu de variante, la fraction apprise diverge dès le premier tour qui change : ne
  compter que les tours d'avant.
- **Version 33** (stratège, 7 décembre) : tours où la prime kill est le terme négatif dominant : classé seul 2 (55452071 T3, 55452077 T3),
  **classé équipe 14** (55452508 T6 −724, 55452514 T3, 55452507 T5, 55451795 T4), test seul 7, test équipe 5 (55451887 T2 −1 015). Le défaut
  touche surtout le jeu en équipe : l'inclure au rejeu. Scripts : `refactoring/sondes/v33/`.

## Travail demandé

1. **Rejouer d'abord** (prototype hors commit) : prime = `w.kill` × PV de la cible au tour réel (hors soin regagné) × poids du tour où elle meurt
   (`TURN_WEIGHTS`, part `share` de la 174 comprise), indépendante de la répartition des dégâts. Sur les 6 tours repères, 55449543 T8 et T9, et le
   banc des combats classés v32, v29, 20 et 15 et de test v29 à v32 : tours changés, dégâts au tour joué, mises à mort au tour joué gagnées et
   perdues. **Si une mise à mort immédiate est perdue, ou si plus de tours se dégradent qu'il n'en est corrigé, ne code pas** : présente la mesure.
2. **Changement** dans le calcul de `killed` (et de la suite `FollowUp`) ; aucun seuil nouveau. Réécrire le sens des niveaux `KILL` (commentaires
   et `@simple`) sans changer leurs valeurs, choix de l'éleveur.
3. **Tests** qui échouent sans le changement : état de 55449750 T14 (fixture comme `tests/fixtures/fights/55428082/`) : la chaîne 177 + 119 vaut au
   moins la chaîne 0 + 296 ; 55449543 T9 tue toujours au tour joué.
4. **Banc** `--from` l'état de départ : tours changés, dégâts ajoutés au tour joué, coût en opérations.
5. **Docs** : `docs/strategies.md` (poids `kill` l. 52, « Achever puis entamer » l. 38), `WeightLevels.ts`, une ligne au ChangeLog (condenser, ne
   jamais relever un budget). Prévenir dans la réponse que HQ lit les textes `@simple`.

## Commits attendus

- `fix(livre): …` avec `Version:`, `Stratégie:` (prime avant/après, tours changés au banc) et `Tests:` ; sinon rien, et la mesure présentée.

## Hors périmètre

- Les valeurs des niveaux `KILL` et le profil de GrosPoivreau (choix de l'éleveur, par HQ) ; `KILL_MARGIN` ; la vie des tours simulés (176) ;
  `TURN_WEIGHTS` ; le repli gelé.

## Critères de fin

- Rejeu présenté avant tout code ; tests ; `npm run typecheck` et `npm test` passent ; empreintes vérifiées sous Node 24 si elles changent ; banc.
- Indicateurs en combat : tours où la prime est le terme dominant d'un report (6 dans 14 combats v32) → 0 ; tours à 0 PT avec un ennemi sous 40 %
  et sans danger. Garde-fou : mises à mort au tour joué, engagement aux tours simulés 2 et 3.

## Relance sur la version 40 (8 décembre, décision de l'orchestrateur)

- **Ce qui a changé** : la version 40 (fiches 119, 185 à 189) est déployée. Une mise à mort au tour joué est sûre quand le jet minimal tue
  (`sureKill`) ; sinon elle vaut à sa chance P (`killOdds`, bornée par le jet maximal) pour tout ennemi : P × monde gagné + (1 − P) × monde raté.
  Un ennemi mort donne un crédit d'équipe (`BeamTeam.ts`) ; une mise à mort au tour simulé k vaut à c_k × P (`KILL_CERTAINTY` : 1 ; 0,79 ; 0,49).
  La cause relevée par la 177 (une chaîne finie sans marge paie encore le danger de la cible morte) relève de la 119, intégrée.
- **Dernier rejeu du prototype** (agent de la 119, état 119 seul) : 12 mises à mort perdues, dont 9 à 10 sûres, d'ennemis intermédiaires.
- **Banc de référence** : banc combiné de la version 40 (orchestrateur, combats v33 à v39, une sortie par tour joué, outils de
  `sondes/cout-186/` ; chemins dans les précisions du lancement). La v40 y perd 6 mises à mort de bulbes ennemis contre la v39 (lecture prudente 2,
  budget 1, valeur 3) : la relance se mesure **contre la v40**, pas contre la v39.

### Travail de la relance

1. Porter le prototype (variantes K et Kc, `sondes/prime-177/prototype-177.patch`) sur la version 40, hors commit. La prime remplace `killed`
   dans le monde gagné ; la v40 pondère déjà ce monde par P (tour joué) ou c_k × P (tours simulés) : ne pas pondérer deux fois.
2. Rejouer contre la v40 à état égal : banc de référence, tours repères de la 177 (6 tours, 55449543 T8 et T9) et combats d'équipe v33. Compter
   les tours changés, les dégâts au tour joué, les mises à mort au tour joué gagnées et perdues (poireaux et bulbes à part), les tirs des
   bulbes sur les poireaux, les ops modélisées et les lignes COUPURE.
3. **Règle d'arrêt inchangée** : une mise à mort au tour joué perdue contre la v40, ou plus de tours dégradés que corrigés, et tu ne codes pas.
   Pour chaque mise à mort perdue, décompose le score des deux chaînes terme par terme et nomme le terme qui la fait perdre. Propose la
   correction de sa valeur : une valeur mesurée (moindres carrés, validation croisée par version), jamais un seuil. L'orchestrateur en écrit
   la fiche suivante.
4. Sinon : « Travail demandé » 2 à 5 (code, tests, banc, docs), version 41 candidate.
