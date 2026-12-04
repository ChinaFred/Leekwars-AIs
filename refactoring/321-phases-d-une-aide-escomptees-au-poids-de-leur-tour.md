---
id: "321"
titre: "Phases d'une aide d'allié escomptées au poids de leur tour : poser maintenant ou plus tard pèse pareil pour un même tour couvert"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: S
depend_de: [146, 141, 318, 320]
parallele_avec_precedente: non
autres_couloirs: [EQP]
decision_eleveur: prise
etat: a-faire
---
# 321 · Phases d'une aide d'allié escomptées au poids de leur tour : poser maintenant ou plus tard pèse pareil pour un même tour couvert

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Non : part de la branche qui porte la 320 (`8532514` ou plus récent) ; touche `AllyGuard.ts` et `BeamGuard.ts`, comme elle. |
| Dépend de | 141 (boost d'un allié), 146 (protections sur autrui), 318 (aides aux tours simulés), 320 (danger de chaque phase) |
| Couloir | FSC — livre et faisceau (bulbes : EQP) |
| Priorité | P1 (retour de la 320 ; décision de l'éleveur du 4 décembre, question 45 : « 162+163, puis 321 ») |
| Taille | S |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`, puis la fiche 320 (faite) et son commit `bb48217`. Fiche écrite par l'orchestrateur le
4 décembre 2026 ; emplacements relus par l'orchestrateur. La 320 n'est pas déployée : elle le sera avec cette fiche. Pas de déploiement sans
l'accord de l'éleveur.

## Ce qui est établi

- **Code (relu par l'orchestrateur)** : l'enchaînement pèse l'étape du tour `k` du faisceau par `TURN_WEIGHTS[k]` (1 ; 0,6 ; 0,4, `BeamTypes.ts`
  l. 30, `BookBeam.ts` l. 99). Une protection d'allié lancée au tour `k` est créditée en entier dans cette étape : `guardCredit`
  (`AllyGuard.ts` l. 184) somme ses phases couvertes `t = 1 … phases` **sans escompte** (en-tête du fichier : « pas d'escompte des phases, règle
  du boost d'un allié »). La 2e phase d'un casque posé maintenant pèse donc 1 × son crédit ; la même phase couverte par un casque posé au tour
  suivant pèse 0,6. L'invocation escompte déjà les siennes : `BeamSummon.ts` l. 158, `discount[j-1] = TURN_WEIGHTS[min(k+j, last)] /
  TURN_WEIGHTS[min(k, last)]`.
- **Avant la 320**, le danger de la 2e phase était lu au tour du lancer (plus bas quand l'ennemi s'approche) : le biais allait au report. **Depuis
  la 320**, chaque phase est lue au danger de son tour : le biais va à la pose en avance.
- **Mesuré par l'agent de la 320** (banc poireaux `--from 38834d2`, branche 320) : 21 tours à mémoire fidèle changés sur 1 500, dont 17 posent une
  protection dont la 1re phase est à danger 0 ; 55283243:1 GrosPoivreau laisse son invocation pour casque et armure (`phases 0>593>593`) ;
  55319922:2 perd ses tirs (borne de travail). Rejeu v9 des bulbes : séries de tours vides avant une protection reportée 8 -> 4 (gain de la 320 à
  garder).
- **Le boost d'un allié** (`allyBoostGain`, `AllySupport.ts` l. 189) somme aussi ses tours couverts sans escompte : même règle, même biais
  possible (non mesuré).

## Travail demandé

1. **Mesurer d'abord** (branche 320 contre version 9, banc poireaux et outil hors dépôt des bulbes de la 320 s'il est encore là, sinon le refaire
   et le dire) : protections et boosts d'allié posés en avance (1re phase ou 1er tour couvert sans gain) ; leur coût (tirs, invocation, PT).
2. **Règle** (règle d'or : aucun seuil) : la phase `t` d'une aide d'allié lancée au tour `k` du faisceau compte au poids relatif de son tour,
   `TURN_WEIGHTS[min(k + t − 1, last)] / TURN_WEIGHTS[min(k, last)]`, la règle de l'invocation. Une seule règle pour la protection
   (`guardCredit` au faisceau, `BeamGuard.ts`) et le boost (`allyBoostGain` au faisceau) si la mesure montre le même biais pour lui ; sinon le
   boost reste tel quel et le dire. L'objectif d'un suiveur (`BulbObjectives.ts`, hors faisceau) garde sa règle : le dire.
3. **Journal** : rien de nouveau sauf besoin ; `phases d1>d2` (320) reste.
4. **Docs** : `docs/strategies.md` (protections et boosts d'allié), `docs/observation-et-faisceau.md` si le faisceau change ; une ligne dans
   `ChangeLog.md` (condenser, ne jamais relever un budget).
5. **Ne pas régresser** : 141, 146, 153, 317, 318, 320 (55375835 bulbe #7 : le casque part au tour joué ; tests `guard-phases`). Banc
   `--from 38834d2` (version 9) et `--from 8532514` (branche 320) sur les combats des versions 9, 3 et 2 : tours changés, protections posées en
   avance, 55283243:1, séries de tours vides avant une protection reportée, coût.
6. **Tests** : un poireau à danger 0 au tour présent, son allié menacé au tour suivant, une invocation possible : l'invocation est jouée, la
   protection reportée au tour où elle couvre la menace. Échoue sur la branche 320. Le test principal de `guard-phases` reste vert.

## Commits attendus

- `fix(livre): phases d'une aide d'allié au poids de leur tour`.

## Hors périmètre

- Le repli gelé ; la valeur de `TURN_WEIGHTS` ; l'objectif d'un suiveur (question à part) ; la part servie apprise (153).

## Critères de fin

- Chiffres de l'étape 1 avec étiquette ; règle appliquée (protection, boost) et pourquoi ; tests ; banc et coût ; `npm run typecheck` et
  `npm test` passent ; présenter le banc.
- Indicateurs en combat : protections posées en avance (1re phase à 0) ; séries de tours vides avant une protection reportée (version 9 : 27 sur
  492 tours de bulbe) ; invocations de GrosPoivreau au tour 1.
