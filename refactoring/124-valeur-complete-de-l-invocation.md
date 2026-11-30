---
id: "124"
titre: "Valeur complète de l'invocation : protéine prévue, leurre et réinvocation"
couloir: FSC
priorite: P2
moteur: opus
reflexion: xhigh
taille: M
depend_de: [109, 123]
parallele_avec_precedente: non
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 124 · Valeur complète de l'invocation : protéine prévue, leurre et réinvocation

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente (123) | Non : même couloir, une fiche à la fois. |
| Dépend de | 109, 123 |
| Couloir | FSC — livre et faisceau |
| Priorité | P2 |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite par l'orchestrateur le 30 novembre 2026, à la demande de
l'éleveur, sans relecture contre le code par un tiers : relire chaque emplacement cité.

## Mission

La valeur d'une invocation (`BookSummonValue.ts`, `summonValue` : N_eff × V̄, avec V̄ = soin + protéine + caillou) se trompe de
trois façons. L'éleveur a fait remarquer qu'invoquer tôt n'est pas forcément mauvais, puisqu'on pourra réinvoquer plus tard, et
qu'il faudrait valoriser le fait d'avoir un allié de plus. **Décision de l'éleveur (30 novembre 2026) :** ouvrir cette fiche, qui
corrige les trois termes dans le modèle lu par le score, sans aucun seuil.

## Ce qui est établi

- **Protéine surévaluée** (fiche 109, question de son agent ; fiche 01, hors périmètre) : le terme protéine part de mes dégâts à
  PT pleins (`damageAt`, `D̂`), même hors de portée. Mesuré : au tour 1 du combat 55102847 (J1), le bulbe vaut 46,6, dont
  39,0 de protéine, Kassbi étant à 25 cases de l'ennemi (`[Book] beam … bulb 46.6 (3.14 x 14.8: heal 0.0, boost 39.0, pebble 2.8)`).
  La fiche 109 a corrigé la même erreur pour la protéine d'un bulbe déjà sur le terrain (`TacticalPlan.later.planned`,
  `plannedDamageOf`, formule du contact).
- **Leurre absent** : le terme avait été écarté (deux combats contradictoires). Mesuré le 30 novembre sur les combats de Kassbi seul
  (actions `fight.json` : invocations 9, dégâts 101 et 107 à 111 venant d'une entité ennemie) : les ennemis mettent 23,0 % de leurs
  dégâts sur nos bulbes en `7ed890c` (1 937 PV sur 8 433, 49 bulbes, 20 combats) et 23,7 % en J1 (2 793 sur 11 761, 65 bulbes,
  19 combats), soit 40 et 43 PV par bulbe invoqué ; un bulbe est frappé dans 24 combats sur 39. **Majorant** : un ennemi frappe
  parfois un bulbe parce qu'il ne peut pas atteindre Kassbi, et ces dégâts ne m'auraient pas été infligés.
- **Réinvocation absente** : puce `puny_bulb` (API publique, `chip/get-all`) : 6 PT, recharge 4 tours, recharge d'équipe, pas de
  recharge initiale. Invoquer tôt libère la puce plus tôt ; le faisceau ne voit que 3 tours (même biais que la fiche 123).
- **Ce qui ne change pas** : loin de l'ennemi, aucun tir ne dispute les PT et le livre invoque déjà au tour 1. L'erreur coûte au
  contact, quand l'invocation est en concurrence avec des tirs.

## Travail demandé

1. **Mesurer d'abord, plus finement que ci-dessus**, avec un script hors dépôt sur l'archive : pour chaque tour ennemi où un de nos
   bulbes est frappé, Kassbi était-il à portée et en ligne de vue de cet ennemi (positions de `fight.json`, portée des items) ?
   En tirer la part des dégâts sur les bulbes qui auraient pu tomber sur Kassbi. Rendre ce chiffre ; c'est lui qui fonde le terme
   de leurre.
2. **Protéine** : tirer le terme protéine de `summonValue` des dégâts que je prévois dans l'enchaînement retenu (tours 2 et 3 du
   nœud du faisceau), avec la formule du contact de la fiche 109 pour les tours où je ne peux pas frapper, au lieu de `damageAt`.
3. **Leurre** : ajouter à V̄ la valeur des dégâts que le bulbe détourne de moi par tour, tirée de la mesure de l'étape 1, bornée par
   le danger de ma case (je ne peux pas éviter plus que ce que je subirais). Écrire l'hypothèse de modèle dans `docs/strategies.md`
   (Livre › Invocation) : « un bulbe détourne en moyenne x % des dégâts ennemis, au plus le danger de ma case ».
4. **Réinvocation** : créditer la valeur de la prochaine invocation que la recharge rend possible plus tôt, au-delà de l'horizon,
   par le même mécanisme que la fiche 123 pour les boosts. Ne pas créditer de réinvocation si la puce reste en recharge au-delà de
   la durée de vie probable du combat (le dire et le mesurer).
5. Les constantes (taux de survie, part de leurre) restent regroupées dans `BookSummonValue.ts`, avec leur source dans un
   commentaire, et figées par `tests/frozen-constants.test.mjs`.
6. Tests (`tests/summon-value.test.mjs`, `tests/combat-book-beam.test.mjs`) :
   - ennemi à 25 cases, aucun tir possible avant 3 tours : la protéine vaut moins qu'aujourd'hui (échoue aujourd'hui) ;
   - au contact, danger de ma case 200 : le leurre ajoute une valeur bornée par 200 (échoue aujourd'hui) ;
   - deux états identiques, puce prête : invoquer au tour 1 vaut plus qu'invoquer au tour 2 du fait de la réinvocation (garde).
7. Banc de rejeu sur `f0b5f68` et `7ed890c` : combien de tours 1 changent, et dans combien l'invocation est avancée ou retardée.

## Ajout du 30 novembre 2026 : la valeur de l'invocation doit être nette du soin ennemi

Relevé par l'agent de la fiche 209. Sur le banc, la baisse nette des PV (fiche 113, non intégrée) remplace surtout des tirs
(3 étincelles) par une étincelle plus une invocation. Hypothèse non vérifiée : avec la baisse nette, un tir vaut ses dégâts moins le
soin repris, alors que la valeur moyenne d'un bulbe (`summonValue`) ne retire pas ce soin ; l'invocation y gagne. Dans cette fiche,
calculer la part « dégâts » de la valeur du bulbe (caillou, protéine) nette du soin ennemi attendu, comme le tir. Puis remesurer la
baisse nette (patch `refactoring/outils/patches/113-baisse-nette.patch`) sur le banc, et dire si elle peut enfin s'intégrer.

## Commits attendus

Un par terme, dans cet ordre :

- `fix(livre): la protéine de l'invocation vaut mes dégâts prévus`
- `feat(livre): l'invocation vaut aussi les dégâts que le bulbe détourne`
- `feat(livre): invoquer tôt libère la puce plus tôt`

## Hors périmètre

- Toute règle « invoquer si » ou « ne pas invoquer si » : seuil à côté du score, interdit par la règle d'or.
- La valeur des bulbes ennemis (fiche 120).
- Le doublon de protéine entre deux bulbes (fiche 304).

## Critères de fin

- Le chiffre de l'étape 1, avec son étiquette (mesuré, déduit, supposé).
- Les tests de l'étape 6, chacun échouant sans son changement quand c'est attendu.
- Les chiffres du banc de l'étape 7.
- `npm run typecheck` et `npm test` passent.
- Indicateurs à suivre en combat : moment des invocations (tour, distance à l'ennemi), part des dégâts ennemis sur les bulbes,
  nombre de bulbes invoqués par combat.
