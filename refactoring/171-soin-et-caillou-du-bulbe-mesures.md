---
id: "171"
titre: "Soin et caillou du bulbe : leurs taux d'usage mesurés sur l'archive, par type de bulbe"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [169, 124, 133, 309]
parallele_avec_precedente: non
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 171 · Soin et caillou du bulbe : leurs taux d'usage mesurés sur l'archive, par type de bulbe

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Non : suit la 170 et la 169 (même valeur de bulbe, mêmes tests d'empreinte). |
| Dépend de | 169 (taux de la protéine, extracteur), 124 (valeur complète de l'invocation), 133 (second bulbe), 309 (caillou au contact) |
| Couloir | FSC — faisceau, score et coût de la recherche |
| Priorité | P1 (intégration de la 169, 5 décembre ; décision de l'éleveur : « ouvrir la fiche ») |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`, les fiches 124, 133, 169 et 309. Une valeur n'est **gardée que si la validation croisée par
version la confirme**. Pas de déploiement sans l'accord de l'éleveur.

## Ce qui est établi

- **Code** (lu par l'orchestrateur) : `BULB_BEHAVIOR = { heal: 0.48, boost: 0.33, pebble: 0.13 }` (`BookSummonValue.ts`, l. 72), un seul jeu
  de taux pour tous les types de bulbes, mesuré sur « 10 bulbes de soutien, 3 combats ». Soin : `healPerTurn`, u_h × min(soin, besoin laissé
  par les autres bulbes) ; caillou : `stone = u_p × Σ_{k ≥ contact} S(k) × max(0, P_k − regained) / N_eff` (fiche 309, `bulbContact`).
- **Mesuré par l'agent de la 169** (archive J9 à v20, extracteur `scratchpad/f169/extract169.mjs` et `analyze169.mjs`, chemin dans le bloc
  commun ; définitions ex post, approchées) :
  - soin (bandage contre les PV manquants au début du tour du bulbe) : 0,590 [0,539 ; 0,631] contre 0,48, rapport d'erreur 0,900 ;
  - caillou du bulbe chétif, au contact du modèle, sur le lancer brut : 0,018 [0,011 ; 0,026] contre 0,13 ; il frappe dans 31 de ses 2 312
    tours ; bulbe rocheux : 0,125 [0,092 ; 0,156] ;
  - protéine : 0,289 [0,231 ; 0,344], 0,33 gardé (fiche 169, hors de cette fiche).
- **Déduit** : le livre surestime probablement la valeur d'un bulbe chétif au contact (caillou) et sous-estime son soin ; les deux pèsent sur
  la décision d'invoquer plutôt que d'attaquer.

## Travail demandé

1. **Mesurer d'abord**, avec la définition exacte de l'usage dans le code (relire `healPerTurn`, la boucle du caillou, `pebbleNet`,
   `bulbContactOf`) : par type de bulbe (chétif, rocheux, autres présents dans l'archive), seul et en équipe, le soin réalisé contre le soin
   prédit au moment de l'invocation (taux pris à 1), et le caillou réalisé (net des boucliers, comme `pebbleNet`) contre le caillou prédit.
   Dire pourquoi le bulbe chétif ne lance presque pas son caillou (portée, PT pris par le soin ou la protéine, cible hors de vue, ordre des
   actions de son IA) : c'est son comportement, à décrire, pas à changer ici.
2. **Variantes à comparer par validation croisée par version** (erreur quadratique par invocation, intervalle par bootstrap sur les
   combats), contre les taux en vigueur : un taux commun mesuré ; un taux par type de bulbe (donnée du modèle de bulbe, sans seuil posé à côté).
   Garder pour chaque taux la meilleure forme que la validation confirme hors de l'intervalle de la valeur en vigueur ; sinon ne rien coder
   pour ce taux et le dire.
3. **Coder seulement ce qui est gardé**, avec le commentaire de sa source (échantillon, intervalle) et un test de régression qui échoue sans
   le changement (`tests/summon-value.test.mjs` : valeur d'un bulbe chétif au contact, soin et caillou).
4. **Banc** sur l'état de départ, versions 20, 15 et 11 : banc officiel `--from` et banc des tours au niveau 1 (`scratchpad/f169/`) :
   invocations ajoutées ou retirées, tirs à la place d'une invocation et l'inverse, PT employés, dégâts prévus.
5. **Docs** : `docs/strategies.md` (valeur de l'invocation) ; une ligne au ChangeLog si une valeur est gardée (condenser, ne jamais relever un
   budget : 200 lignes sur 200).

## Commits attendus

- Par taux gardé : `feat(livre): …` avec `Version:`, `Stratégie:` (taux avant et après, intervalle, invocations changées) et `Tests:`.
- Sinon : `docs(strategies): …` qui note la mesure.

## Hors périmètre

- Le taux de la protéine (169) ; le comportement de l'IA des bulbes (`AllySupport.ts`, IA de bulbe) ; l'horizon `SUMMON_HORIZON` et la survie
  `BULB_SURVIVAL` ; le leurre ; les profils ; le repli gelé.

## Critères de fin

- Mesure par type et validation croisée avec intervalle ; valeurs gardées ou écartées, avec la raison ; `npm run typecheck` et `npm test`
  passent ; empreintes vérifiées sous Node 24 si elles changent ; banc présenté.
- Indicateurs en combat : tours où Kassbi invoque un bulbe chétif au contact plutôt que de tirer, et dégâts de ces tours ; PV soignés par
  ses bulbes.
