---
id: "168"
titre: "Protéine du bulbe après la mienne : elle compte les tours que ma protéine ne couvre pas, au lieu de 0"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: S
depend_de: [167, 133]
parallele_avec_precedente: non
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 168 · Protéine du bulbe après la mienne : elle compte les tours que ma protéine ne couvre pas, au lieu de 0

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Non : suit la 167 (même tour 1, mêmes tests du livre). |
| Dépend de | 167 (crédit mesuré d'un boost posé sans tir), 133 (tours couverts par la protéine d'un autre bulbe, `coveredTurns`) |
| Couloir | FSC — faisceau, score et coût de la recherche |
| Priorité | P1 (intégration de la 167, 5 décembre ; décision de l'éleveur : « corriger puis déployer », 167 et 168 ensemble) |
| Taille | S |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`, la fiche 167 et la fiche 133. Pas de déploiement sans l'accord de l'éleveur : la 167 n'est
pas déployée et le sera avec celle-ci.

## Ce qui est établi

- **Code** (lu par l'orchestrateur) : `summonValue` (`BookSummonValue.ts`, l. 335) écrit `const lift = facts.boosted ? 0 : proteinLift(...)` :
  dès que ma force est boostée au moment de l'invocation (bonus actif ou boost lancé ce tour, `boostedStats`, `BeamSummon.ts` l. 150), la
  protéine du bulbe vaut 0 sur tout l'horizon. Or `Buff.turns` dit combien de tours mon boost dure encore ; la protéine du bulbe, elle, est
  lancée au meilleur de ses tours (`proteinLift`). La 133 traite déjà ce cas pour la protéine d'un **autre bulbe** (`coveredTurns`) : un de mes
  tours qu'elle couvre ne gagne rien, et le bulbe ne lance pas la sienne à un tour où je suis déjà boosté (`AllySupport.ts`). Ma propre
  protéine n'a pas ce traitement : elle annule tout.
- **Mesuré par l'agent de la 167** (banc hors dépôt des tours joués au niveau 1, versions 20, 15 et 11, scripts `scratchpad/f167/driver167.mjs`
  et `runfight167.mjs`, chemin dans le bloc commun) : 8 tours 1 de Kassbi changés sur 19, protéine + bulbe → bulbe seul dans 5 ; dans ces 5
  tours, 3 PT restent inutilisés. Protéines posées 13 → 5.
- **Déduit** : avant la 167, deux erreurs se compensaient (ma protéine surestimée à 0,75 × gain, celle du bulbe annulée) ; la 167 corrige la
  première, la seconde reste. Hypothèse non mesurée de l'agent : protéine + bulbe vaut un peu plus que bulbe seul quand ma protéine expire
  avant le contact.

## Travail demandé

1. **Lire et dire** comment `Buff.turns` (tours restants, le tour courant compte) et la durée d'un boost lancé ce tour se traduisent en mes
   tours suivants couverts (j = 1 à …), avec la même convention que `idleShotShare` (167) et `coveredTurns` (133) ; vérifier dans le code ou la
   documentation officielle l'ordre « moi, puis mon bulbe » et le moment où l'effet tombe.
2. **Changement** : `SummonFacts.boosted` (booléen) devient le dernier de mes tours suivants que ma propre force boostée couvre (0 : aucun) ;
   `proteinLift` marque ces tours comme couverts, comme `coveredTurns` le fait pour un autre bulbe (aucun gain sur ces tours, pas de lancer à un
   tour de bulbe où je suis encore boosté). Un bonus d'arme (`Buff.item`) reste exclu comme aujourd'hui. `bulbLifeValue` garde sa lecture
   (`boosted: false`, commentée) ; la valeur d'un boost d'allié (`boostValue`, `BeamSummon.ts` l. 85) est hors périmètre.
3. **Test de régression** qui échoue sans le changement : protéine de durée 2 lancée ce tour, contact au tour 3 du modèle, bulbe chétif invoqué
   le même tour : la protéine du bulbe vaut plus que 0 (ses tours 3 et suivants) ; et un cas où ma protéine couvre tout l'horizon du bulbe : 0,
   comme avant.
4. **Banc** : celui de la 167 sur le même état de départ (`c45ba98`), versions 20, 15 et 11 : banc officiel `--from` (tours changés, attendu 0
   ou presque) et banc des tours au niveau 1 : tours 1 de Kassbi changés, protéine posée ou non, PT employés au tour 1 (5 tours à 3 PT
   inutilisés après la 167). Dire si « protéine + bulbe » revient et dans quels cas.
5. **Docs** : `docs/strategies.md` (valeur de l'invocation, protéine du bulbe) ; une ligne au ChangeLog (condenser, ne jamais relever un budget :
   le ChangeLog est à 200 lignes sur 200).

## Commits attendus

- `feat(livre): …` avec `Version:`, `Stratégie:` (valeur avant et après, tours changés, PT employés) et `Tests:`.

## Hors périmètre

- Le crédit d'un boost sans tir lui-même (167, fait) ; l'avance d'un ennemi non observé (223) ; la valeur d'un boost d'allié par un bulbe ;
  les profils ; le repli gelé.

## Critères de fin

- Règle de couverture lue et citée ; test de régression ; `npm run typecheck` et `npm test` passent ; empreintes vérifiées sous Node 24 si
  elles changent ; banc présenté.
- Indicateurs en combat : PT employés par Kassbi au tour 1 (bulbe chétif) sans tour à 3 PT inutilisés quand protéine + bulbe tient dans ses
  PT ; boosts du tour 1 expirés ou en recharge au premier dégât (Kassbi 4 sur 15) en baisse.
