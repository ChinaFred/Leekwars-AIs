---
id: "119"
titre: "Juger une mise à mort sur ses jets, pas sur la moyenne × 1,1 : la mise à mort sans marge qui finit le combat garde sa valeur"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [103, 118, 177, 178, 179, 180, 181, 182]
parallele_avec_precedente: non
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 119 · Juger une mise à mort sur ses jets, pas sur la moyenne × 1,1 : la mise à mort sans marge qui finit le combat garde sa valeur

| | |
|---|---|
| Moteur | **Opus** (fiche écrite pour Fable : un cran de réflexion de plus) |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Non : après la 179 (même couloir, score du faisceau). |
| Dépend de | 103 (jet minimal des étapes gagnantes), 118, 177 (sa mesure), 178 (survie aux tours simulés), 179, 180 (copies finies), 181 (deux mondes), 182 (découpage) |
| Couloir | FSC — faisceau, score et coût de la recherche |
| Priorité | P1 (relevée le 7 décembre : la 177 en dépend ; décision de l'éleveur : 183, 179, 119, puis rejouer la 177) |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`, les fiches 102, 103, 177 et 181. Pas de déploiement sans l'accord de l'éleveur.

## Ce qui est établi

- **Mission (étude du 29 novembre, vérifiée)** : le livre tient une mise à mort pour certaine quand les dégâts moyens du combo, critique espéré
  compris, atteignent 1,1 × les PV de la cible (`KILL_MARGIN`, `TacticalScore.ts`). Deux sens d'erreur :
  - sens 1 : un combo dont le jet minimal tue, mais dont la moyenne reste sous 1,1 × PV, n'est pas certain ; il garde toute l'exposition de sa
    case et peut être classé mortel. Sonde (`refactoring/sondes/victoire/sure_test.mjs`, équipement réel) : flash 83 à 91 sur un dernier ennemi
    à 80 PV, moyenne 87,4 sous 88 : étape mortelle (−1 005), le faisceau ne fait rien (1,3) ; 33 groupes sur 461 tuent pourtant à coup sûr ;
  - sens 2 : un combo dont la moyenne dépasse 1,1 × PV mais dont un jet faible ne tue pas est tenu pour certain ; s'il vise le dernier ennemi,
    `won` annule l'exposition et le caractère mortel. Sonde : 116 tours 1 `won` sur 1 042 ont une probabilité exacte de tuer sous 100 %, 39
    sous 90 % (étincelle × 3 sur 85 PV : 80,4 %). Archive : 4 tours `won` sur 105 ont laissé l'ennemi en vie (55007921 T11, 55055190 T8,
    55082496 T12, 55085297 T5).
- **Ce que la 177 a montré** (mesuré par son agent, 7 décembre ; prototype et banc dans `refactoring/sondes/prime-177/`) :
  - **55449543 T9** : hache + caillou tue Domingo (222 dégâts, dernier poireau ennemi ; sa corne meurt avec lui), sans la marge. L'état tient
    la cible pour morte (enchaînement fini : `finished`, `BeamRank.ts`, plus de tour suivant), mais le tour n'est pas `won` et paie encore le
    danger de Domingo (584). La chaîne retardée qui tue au tour 2 avec la marge vaut 303,1 contre 309,3 aujourd'hui ; avec la prime de la 177,
    359,7 : la mise à mort immédiate est perdue (94,4 dégâts sans mise à mort).
  - Banc de la variante Kc : 15 mises à mort au tour joué perdues pour 2 gagnées (dont 55446978 T3, 55502050 T30, 55449714 T5) ; 202 tours
    changés, +121 et −42 en dégâts. Le défaut est le jugement de la mise à mort sans marge ; la prime ne fait que le révéler.
- **Code au 7 décembre** (relevé par l'orchestrateur, à relire ; le faisceau a été découpé depuis l'étude) : le test « moyenne ≥ PV ×
  `KILL_MARGIN` » est écrit dans `stepOf` (`BeamStep.ts` : `sure`, `followSure`, `won`, `fallen`), `finishedOf` (`BeamFacts.ts`), la notation
  sans construction (`BeamExpandReads.ts`), `BeamFollow.ts` (dichotomie du finisseur, `followSure`) et `BookSupportBulbs.ts` (mort sûre d'un
  bulbe de soutien). La 103 est intégrée : `minRollOf` (`BeamStep.ts`) calcule le jet minimal d'un combo pour les étapes gagnantes du tour
  joué (`certain`, départage de `betterWin`). `TacticalScore.ts` appartient au repli gelé : `KILL_MARGIN` y reste.

## Travail demandé

Deux commits, dans cet ordre.

1. **Commit 1 — `fix(livre): une mise à mort est certaine quand le jet minimal tue`** : partir de `minRollOf`, sans second calcul ; un seul
   endroit pour le test « le jet minimal du combo tue la cible » (plus petit jet de chaque coup × (1 + force / 100), sans critique, boucliers
   de la cible retirés à chaque coup, bouclier du tour simulé de la 118 ; poison pur : 0) ; le mettre à tous les endroits relevés ci-dessus,
   construction et notation d'accord (`tests/book-beam-equivalence.test.mjs`). `KILL_MARGIN` ne sert plus qu'à défaut d'un jet minimal connu.
   Le finisseur suppose des dégâts moyens croissants avec les PT : si la règle y entre, parcourir la ligne au lieu de la dichotomie, et le dire.
2. **Commit 2 — `feat(livre): la certitude d'une mise à mort vient du jet`** : P, probabilité que le combo tue sa cible (un jet uniforme par
   tir commun à ses effets ; critique × 1,3 à agilité / 1000 ; boucliers à chaque coup ; arrondi) ; P = 1 si le jet minimal tue, 0 si le jet
   maximal critique compris ne tue pas, calculé seulement entre les deux ; méthode et erreur dites (`refactoring/sondes/victoire/killprob.mjs`
   : référence exacte, trop chère en combat, sans boucliers). Valeur d'une étape qui vise le dernier ennemi = P × issue gagnée + (1 − P) × issue
   exposée. Dire comment cela s'écrit dans le score actuel : survie aux tours simulés (178), deux mondes du tour suivant (181 : la mort de la
   cible peut être un monde), enchaînement fini sans tour suivant (180 : dans le monde où la cible vit, il ne l'est pas), état suivant porté.
3. **Mesurer** : rejeu de 55449543 T9 et des mises à mort perdues par la 177 ; banc officiel `--from` l'état de départ (combats v29 à v36,
   validés, équipe comprise ; rejeu complet `refactoring/sondes/decoupage-182/`) : mises à mort au tour joué gagnées et perdues, tours `won`
   retenus avec P < 1, tours changés et dégâts, coût (opérations, lignes COUPURE). Puis **rejouer le prototype de la 177** (K et Kc) sur l'état
   d'arrivée et dire si sa règle d'arrêt tient encore (mesure seulement : la 177 sera relancée à part).
4. **Docs** : `docs/strategies.md` (livre, poids `defense`, limites connues : dire comment P est calculé et ce qu'il remplace),
   `docs/observation-et-faisceau.md` si le journal change, une ligne au ChangeLog par commit (condenser, ne jamais relever un budget).

## Tests de régression attendus

- Test 1, commit 1 (sens 1) : moi 100 PV sur 567, force 160, agilité 10, 3 PT, 2 PM, une puce type flash (3 PT, dégâts 32 à 35, 10 cases en
  ligne) ; dernier ennemi à 80 PV, aligné, à 12 cases ; danger 150 à 10 cases ou moins de lui. Attendu : avancer de 2 cases et tuer au flash
  (`won`, non mortel). Échoue aujourd'hui (−1 005 contre 1,3).
- Test 2, commit 1 (sens 2) : force 160, trois étincelles (8 à 16 ; moyenne 93,6 pour un seuil de 93,5) sur un dernier ennemi à 85 PV depuis
  une case exposée ; jet minimal 63. Attendu : l'étape n'est plus `won`, son exposition est comptée.
- Test 3, commit 2 : même monde, note = P × note gagnée + (1 − P) × note exposée, P à quelques points de 80,4 % (tolérance dite) ; P = 1 dans
  le monde du test 1, P = 0 quand le jet maximal ne tue pas.
- Test 4 : rejeu de **55449543 T9** (fixture à l'état réel du tour, comme `tests/fixtures/fights/55446392/`) : le tour retenu tue Domingo, et
  l'étape qui le tue ne paie plus son danger entier.
- Garde-fou : `tests/book-beam-equivalence.test.mjs` avant et après ; réécrire en gardant leur intention les tests qui figent la marge
  (`tests/book-follow-up.test.mjs`).

## Décision de l'éleveur (30 novembre) et rangs

- Une mise à mort à moins de 100 % depuis une case mortelle (étincelle × 3 à 80 %) : lecture prudente retenue, on ne la joue pas s'il existe
  un autre plan non mortel.
- **À vérifier avant d'agir** : la formule ne dit rien des rangs (« mortel en dernier », « gagnant d'abord » de la 102, `BeamRank.ts`). Lecture
  prudente à défaut d'autre décision : seul P = 1 donne le rang de victoire ; une étape dont le jet raté me laisse sur une case mortelle reste
  « mortelle » pour le rang ; P n'agit que sur le score. Toute autre lecture change l'appétit de risque : arrête-toi et pose la question.
- Aucun seuil sur P (« jouer si P ≥ x ») : ce serait une règle à côté du score.

## Commits attendus

- `fix(livre): une mise à mort est certaine quand le jet minimal tue`, puis `feat(livre): la certitude d'une mise à mort vient du jet`, chacun
  avec `Version:`, `Stratégie:` (avant/après sur les cas des tests et 55449543 T9, mises à mort gagnées et perdues au banc) et `Tests:`.

## Hors périmètre

- Le repli gelé (`TacticalScore.ts` lu, jamais modifié) ; la prime de la 177 (rejouée seulement) ; les niveaux `KILL` et le profil de
  GrosPoivreau (choix de l'éleveur) ; la vie et la mort des bulbes (183, 179).

## Critères de fin

- Tests ; `npm run typecheck` et `npm test` passent ; empreintes vérifiées sous Node 24 si elles changent ; banc et coût mesurés.
- Aucune mise à mort immédiate perdue au banc sans qu'elle soit expliquée par P < 1 depuis une case mortelle (décision du 30 novembre).
- La réponse dit comment une étape de probabilité entre 0 et 1 est classée par les rangs, et ce que devient la règle d'arrêt de la 177.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Script refactoring/sondes/victoire/sure_test.mjs sur dist/, kit réel de Kassbi.
Sens 1 : flash (32 à 35 x 2,6 = 83 à 91) sur un dernier ennemi à 80 PV tue à coup sûr (jet minimal 83), mais la moyenne 87,4 est sous 88. L'étape est notée exposée et mortelle (score -1 005) et le faisceau préfère ne rien faire (1,3). Sur 461 groupes candidats qui tuent sans la marge, 33 tuent pourtant à coup sûr.
Sens 2 : sur 1 042 tours 1 `won` retenus, 116 ont une probabilité exacte de tuer sous 100 % et 39 sous 90 % (spark x 3 sur 85 PV : 80,4 %), alors que `won` annule l'exposition et le caractère mortel.
Archive (refactoring/sondes/victoire/killfail.py) : 4 tours `won` sur 105 ont laissé l'ennemi en vie (55007921 T11, 55055190 T8, 55082496 T12 avec 289 dégâts subis sur 327, 55085297 T5).

</details>
