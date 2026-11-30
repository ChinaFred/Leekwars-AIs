---
id: "103"
titre: "Entre deux étapes gagnantes, garder celle dont le jet minimal tue"
couloir: FSC
priorite: P1
moteur: opus
reflexion: high
taille: S
depend_de: [102]
parallele_avec_precedente: non
autres_couloirs: []
decision_eleveur: non
etat: a-faire
---
# 103 · Entre deux étapes gagnantes, garder celle dont le jet minimal tue

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (102) | Non : même couloir, une fiche à la fois. |
| Dépend de | 102 |
| Débloque | 119 |
| Couloir | FSC — Livre et faisceau (`src/Classes/Plannification/Book*.ts`, `CombatBook.ts`, `AllySupport.ts`, `StrengthBoost.ts`) |
| Priorité | P1 — à faire d'abord |
| Taille | S (moins d'une demi-journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Entre étapes gagnantes de même score, le départage retient aujourd'hui celle qui dépense le moins de PT, donc la plus petite marge de jet. Départager par le jet minimal qui tue, puis le moindre danger, puis la marge moyenne.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

Chemins abrégés : `BookBeam.ts` et `CombatBook.ts` sont sous `src/Classes/Plannification/`. Le combat cité est dans `LWGarden/Data/fights/55082496/` (`fight.json`, `logs.json`) ; « T12 » veut dire tour 12. « Relecture » désigne un essai fait le 29 novembre 2026 sur une copie de `dist/` modifiée hors du dépôt (non conservée) : les tests de cette fiche le refont.

### Constat 1 — confirmé avec corrections, gravité mineure, effort S

Source : vérification « victoire », verdict 2 ; constats d'audit : objectifs-en-combat-7.

**Ce qui est établi.** Une étape est gagnante (`won`) quand ses dégâts moyens atteignent 1,1 × les PV du dernier ennemi (`BookBeam.ts:544`) : c'est jugé sur la moyenne, pas sur le jet. Entre étapes gagnantes, toutes au même score (dégâts plafonnés aux PV de l'ennemi, ligne 608), `betterStep` (lignes 764-767) départage par le danger, puis par le moins de PT. Dans une même variante de boost, la table rend déjà le combo de dégâts maximaux pour les PT ; l'égalité se joue donc entre variantes (sans boost, protéine, motivation). C'est la variante la moins chère qui est retenue, donc celle qui a la plus petite marge de jet, alors que les PT restants ne servent à rien dans un tour qui gagne.

**Ampleur.** MESURÉ dans l'archive (`refactoring/sondes/victoire/killfail.py`) : 105 tours où l'étape retenue était `won` avec un danger non nul ; 4 échecs (3,8 %), dont 1 dû au départage, 55082496 T12. Une première estimation, sur un sous-ensemble, donnait 1 échec sur 11. Dans ce combat, le journal montre « magnum boost:protein » (8 PT) retenu devant « magnum+magnum » (10 PT), à la même note 150,0 et au même danger 273,79 ; l'ennemi survit à 10 PV, puis inflige 289 sur 327. Probabilité exacte de tuer : 77,5 % contre 100 % pour magnum + magnum (jet minimal 88 contre 130, pour 100 PV). MESURÉ par sonde : 3 tours gagnants sur 133 d'un balayage (2,3 %) avaient une meilleure étape gagnante au même score ; sur 6 000 mondes aléatoires, 58 tours gagnants retenus sur 1 569 ont moins de 95 % de chances de tuer. Rare, mais chaque échec laisse le poireau exposé à tout le danger que `won` avait annulé.

## Travail demandé

Un seul commit : `fix(livre): entre étapes gagnantes, le jet minimal qui tue départage`. La fiche 102 doit être intégrée : elle a ajouté le comparateur des étapes du tour joué (étape gagnante d'abord) et le rang de victoire dans `selectNodes`. Ce travail les prolonge.

1. Écrire les deux tests de la section suivante dans `tests/combat-book-beam.test.mjs` et les voir échouer.
2. Calculer, pour une étape gagnante du tour joué, si son jet minimal tue. Jet minimal d'un combo : somme, sur ses lancers, du plus petit jet de chaque coup, soit `minValue` de l'effet de dégâts × (1 + force / 100), sans critique, avec les boucliers de la cible retirés à chaque coup (relatif puis absolu, plancher 0 : contrat, section 8). La force est celle de l'étape : force de base, boosts actifs, boosts lancés par l'étape (gain du boost tel que le livre le modélise, `BoostItem.gain`). Un item d'éclaboussure applique son facteur (`splash.factor`). Le jet minimal tue s'il atteint les PV de la cible.
3. Où lire `minValue` : le livre ne le garde pas, `BookItem.hits` ne contient que les moyennes (`CombatBook.ts`, interface `BookItem` et `bookItemOf`, lignes 89-112). Deux façons permises : l'ajouter par item à la construction du livre (`bookItemOf`, même boucle que `hits` ; `withSplashItems` doit alors appliquer le facteur), ou le lire sur `item.ref.features` au moment du tri. Dans les deux cas, ne faire le calcul que pour les étapes gagnantes du tour joué (quelques étapes par tour) et le garder en mémoire par étape.
4. Dans le comparateur des étapes du tour joué (fiche 102), entre deux étapes gagnantes, classer dans cet ordre : d'abord celle dont le jet minimal tue ; puis le moindre danger de la case finale (`danger`) ; puis la plus grande marge moyenne (`net × critical / PV de la cible`) ; puis le moins de PM, comme aujourd'hui. Le « moins de PT » disparaît de ce cas.
5. Ces critères passent avant le score. Entre deux étapes gagnantes, le score ne diffère que par des crédits qui ne valent plus rien une fois le combat gagné (un soin, un soutien), et ces crédits dépassent tout terme de marge qu'on ajouterait au score.
6. Appliquer le même ordre dans `selectNodes`, entre deux nœuds dont le tour 1 gagne. Sans cela le tri des nœuds par score défait le départage : à la relecture, avec le départage au seul tri des étapes, « magnum + protéine + soin » (note 160, jet minimal 88) restait retenu devant « magnum + magnum » (note 150, jet minimal 130) ; avec le même ordre dans `selectNodes`, magnum + magnum est retenu.
7. Ne rien changer pour les étapes qui ne gagnent pas, ni à `betterStep` (tours simulés, meilleur membre d'un groupe), ni à la règle qui accorde `won`.
8. Documents, dans le même commit : `docs/observation-et-faisceau.md`, section « Choix du meilleur plan » (elle dit « En cas d'égalité : danger plus bas, moins de PT dépensés, moins de PM ») ; `docs/strategies.md`, section « Livre ». `docs/strategies.md` est à 250 lignes pour un budget de 250 : modifier en place, ne pas ajouter de ligne.
9. Incrémenter `// file version: N` de chaque fichier `.ts` modifié, ajouter une ligne à `ChangeLog.md`.

**Ce qui a été mesuré.** Sur des copies modifiées de `dist/` (`refactoring/sondes/victoire/pstats.mjs`), tours gagnants retenus sous 95 % de chances de tuer, sur 1 569 : 58 avec le rang de victoire seul (fiche 102), 40 avec la marge moyenne placée avant les PT, 25 avec le jet minimal ; cases mortelles si le jet échoue : 3, 0, 0. Le rejeu de 55082496 T12 donne magnum + magnum. Relecture : avec ce départage, aucun test existant ne change sur 962 (hors celui que la fiche 102 réécrit).

## Tests de régression attendus

Tous dans `tests/combat-book-beam.test.mjs` (existe).

- **Rejeu de 55082496 T12.** Kassbi à 327 PV, force 160, 10 PT ; magnum en main (5 PT, dégâts 25 à 40, 2 tirs par tour, portée 1 à 8) ; protéine prête (3 PT, +80 à 100 de force) ; flash en recharge ; dernier ennemi à 100 PV à 6 cases ; danger 273,79 sur toutes les cases. Attendu : le combo retenu a un jet minimal ≥ 100, c'est magnum + magnum (2 × 25 × 2,6 = 130). Échoue aujourd'hui : magnum + protéine est retenu (25 × 3,5 = 87,5, soit 88). Un monde simple suffit (l'aide `world` du fichier, l'arme remplacée par ce magnum) : le choix d'aujourd'hui y est reproduit à la relecture.
- **Même monde, avec une puce de soin à 2 PT et des PV manquants.** Attendu : magnum + magnum reste retenu, devant « magnum + protéine + soin ». Échoue aujourd'hui, et échoue encore si le départage n'est fait qu'au tri des étapes (étape 6 du travail). Test ajouté à la relecture.

## Risques et points d'attention

- **À VÉRIFIER AVANT D'AGIR : les étapes gagnantes n'ont pas toutes le même score.** Le constat dit « toutes au même score ». Vu à la relecture : c'est vrai des dégâts (plafonnés aux PV), pas du score. Une étape gagnante qui lance aussi un soin a un score plus haut (160 contre 150 dans le monde du second test), et `selectNodes` trie les nœuds par score. C'est la raison des étapes 5 et 6 du travail. Si le test du soin se comporte autrement, s'arrêter et le dire.
- **Portée du changement : faible.** Il ne touche que l'ordre entre étapes déjà gagnantes du tour joué : 0 changement sur 4 302 états sans étape gagnante. Les PT dépensés en plus sont sans emploi dans un tour qui gagne.
- **Coût en opérations.** Négligeable : le jet minimal se lit sur les items du combo, pour quelques étapes par tour.
- **Étape gagnante avec suite** (`follow`, les deux derniers ennemis tués le même tour). Les mesures portent sur des mondes à un ennemi. Le plus simple est d'exiger que le jet minimal tue chaque cible ; dire dans la réponse ce qui a été choisi. Non mesuré.
- **Poison.** Un item de poison pur (`BookItem.poison`) n'inflige rien ce tour : le compter pour 0 dans le jet minimal. Déduit par lecture, non mesuré.
- **Limite connue.** `won` est accordé sur la moyenne : il reste des étapes « gagnantes » sans alternative sûre (étincelle × 3 sur 85 PV : 80,4 % de chances de tuer). C'est l'objet de la fiche 119.
- **Sondes.** Les scripts de `refactoring/sondes/victoire/` sont des points de départ non maintenus : chemins absolus à adapter, module d'aide `world.mjs` et copies modifiées de `dist/` non conservés. `killprob.mjs` (probabilité exacte de tuer d'un combo) est autonome et peut servir à contrôler le jet minimal.

## Fichiers concernés (prévision)

- `src/Classes/Plannification/BookBeam.ts` (comparateur du tour joué, `selectNodes`)
- `src/Classes/Plannification/CombatBook.ts` (seulement si le jet minimal par item est ajouté à `BookItem`)
- `tests/combat-book-beam.test.mjs`
- `docs/strategies.md`
- `docs/observation-et-faisceau.md`
- `ChangeLog.md`

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `fix(livre): entre étapes gagnantes, le jet minimal qui tue départage`

## Hors périmètre

- Remplacer la marge de 10 % par une probabilité de tuer : fiche 119.
- Se contenter de placer la marge moyenne avant les PT, sans jet minimal : mesuré moins bon (40 tours gagnants sous 95 % de chances de tuer, contre 25).
- Ajouter un terme de marge au score (poids `kill` × marge, au plus 0,5 point) : le crédit de soin d'une étape « bandage + tir » le dépasse.
- Porter le jet minimal dans les lignes de la table de combos : effort M, inutile pour quelques étapes par tour.

## Critères de fin

- Le rejeu du combat 55082496 tour 12 retient magnum + magnum.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.
- Le second test (soin à 2 PT) passe : le départage vaut aussi entre nœuds dans `selectNodes`.
- Aucun fichier d'un autre couloir n'est touché.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Lecture : BookBeam.ts:764-767, 608 et 544. Dans une même variante de boost, la table rend déjà le combo de dégâts maximaux pour les PT ; l'égalité ne se joue qu'entre variantes (sans boost, protéine, motivation).
Journal 55082496 T12 relu : « magnum boost:protein » (8 PT) retenu devant « magnum+magnum » (10 PT) à 150,0 et au même danger 273,79 ; historique `magnum:1:90`, l'ennemi survit à 10 PV puis inflige 289 sur 327.
Rejeu sur dist/ avec le kit réel (refactoring/sondes/victoire/repro_c2.mjs, flash en recharge) : même choix. Probabilité exacte de tuer (refactoring/sondes/victoire/killprob.mjs : formule de EffectDamage, jet uniforme par attaque, critique agilité/1000) : 77,5 % contre 100 % pour magnum+magnum (jet minimal 88 contre 130). L'auditeur annonçait 24 % d'échec : 22,5 % recalculé.
Cause à compléter : `won` est accordé sur la moyenne, d'où aussi des étapes « gagnantes » sans alternative sûre (spark x 3 sur 85 PV : 80,4 %).

</details>
