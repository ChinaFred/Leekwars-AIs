---
id: "169"
titre: "Taux d'usage de la protéine du bulbe : remesuré sur l'archive, et non plus sur 10 bulbes"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [168, 124, 133]
parallele_avec_precedente: non
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 169 · Taux d'usage de la protéine du bulbe : remesuré sur l'archive, et non plus sur 10 bulbes

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Non : suit la 168 (même valeur de l'invocation, mêmes tests). |
| Dépend de | 168 (protéine du bulbe après la mienne), 124 (valeur complète de l'invocation), 133 (second bulbe) |
| Couloir | FSC — faisceau, score et coût de la recherche |
| Priorité | P1 (intégration de la 168, 5 décembre ; décision de l'éleveur : « remesurer sur l'archive ») |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`, les fiches 124, 133 et 168. La valeur n'est **gardée que si la validation croisée par
version la confirme**. Pas de déploiement sans l'accord de l'éleveur.

## Ce qui est établi

- **Code** (lu par l'orchestrateur) : `BULB_BEHAVIOR = { heal: 0.48, boost: 0.33, pebble: 0.13 }` (`BookSummonValue.ts`, l. 72), commenté
  « 10 bulbes de soutien, 3 combats » ; protéine : « 0,33 des tours boostés (l'ennemi absorbe : dégâts nets dans 3 tours boostés sur 9) ».
  `proteinLift` l'applique à chaque tour couvert après le contact : `shot = BULB_BEHAVIOR.boost × D̂ × γ / (100 + force)` (sauf un tour simulé
  dont le gain est relu, `planned`) ; `AllySupport.ts` l. 248 l'applique aussi à la valeur d'un boost d'allié par un bulbe.
- **Mesuré par l'agent de la 168** (banc des tours au niveau 1, versions 20, 15 et 11) : au tour 1 de Kassbi, « bulbe seul » devance
  « protéine + bulbe » de 4,4 à 5,7 points dans 6 tours ; Kassbi garde alors 3 PT. Ce choix dépend directement du taux de la protéine du bulbe.
- **Déduit** : soin et caillou viennent du même petit échantillon ; ils pèsent aussi sur la décision d'invoquer.

## Travail demandé

1. **Mesurer d'abord** (archive des versions J9 à 20, tous nos poireaux qui invoquent un bulbe, hors combats internes) :
   - pour chaque protéine lancée par un de nos bulbes sur nous : tour du lancer par rapport au contact, tours couverts où le poireau boosté a
     tiré, gain de dégâts réellement dû à la force (dégâts de ses tirs de ces tours × part de la force, mêmes formules que `proteinGain`) ;
   - le même gain prédit par `proteinLift` au moment de l'invocation, taux pris à 1 ;
   - taux = Σ réalisé / Σ prédit, par version, avec intervalle par bootstrap sur les combats ; seul et en équipe si les données le permettent.
   - Avec le même extracteur, mesurer aussi les taux du soin et du caillou, **sans les coder** : les rapporter avec leur intervalle.
2. **Validation croisée par version** (erreur quadratique par invocation, réalisé contre prédit) : taux mesuré contre 0,33. Garder si la
   validation le confirme hors de l'intervalle de 0,33 ; sinon ne rien coder et le dire. Vérifier que la définition mesurée correspond bien à
   l'usage du taux dans `proteinLift` **et** dans `AllySupport.ts` (sinon le dire, et ne changer que l'usage qui correspond).
3. **Coder seulement ce qui est gardé** (`BULB_BEHAVIOR.boost` et son commentaire : source, échantillon, intervalle), avec un test de
   régression qui échoue sans le changement (par exemple la valeur de la protéine d'un bulbe chétif au contact, `tests/summon-value.test.mjs`).
4. **Banc** sur l'état de départ, versions 20, 15 et 11 : banc officiel `--from` et banc des tours au niveau 1 de la 168
   (`scratchpad/f168/`, chemin dans le bloc commun) : tours changés, en particulier les tours 1 de Kassbi (protéine posée ou non, PT employés),
   invocations ajoutées ou retirées.
5. **Docs** : `docs/strategies.md` (valeur de l'invocation) ; une ligne au ChangeLog si une valeur est gardée (condenser, ne jamais relever un
   budget : 200 lignes sur 200).

## Commits attendus

- Si une valeur est gardée : `feat(livre): …` avec `Version:`, `Stratégie:` (taux avant et après, intervalle, tours changés) et `Tests:`.
- Sinon : `docs(strategies): …` qui note la mesure, sans changer `src/`.

## Hors périmètre

- Les taux du soin et du caillou (mesurés et rapportés seulement) ; le crédit d'un boost sans tir (167) ; la règle de couverture (168) ;
  l'horizon `SUMMON_HORIZON` et la survie `BULB_SURVIVAL` ; les profils ; le repli gelé.

## Critères de fin

- Mesure et validation croisée avec intervalle ; valeur gardée ou écartée, avec la raison ; `npm run typecheck` et `npm test` passent ;
  empreintes vérifiées sous Node 24 si elles changent ; banc présenté.
- Indicateurs en combat : au tour 1 de Kassbi, le choix « bulbe seul » ou « protéine + bulbe » suit le taux mesuré ; dégâts au premier tir
  boosté sans baisse.
