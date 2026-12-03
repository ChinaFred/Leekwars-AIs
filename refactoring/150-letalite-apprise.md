---
id: "150"
titre: "Létalité apprise : le coût de mort d'un tour vaut la probabilité mesurée d'y mourir, puis le danger d'un soigneur n'est réduit qu'une fois"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: L
depend_de: [129, 131, 132, 149]
parallele_avec_precedente: non
autres_couloirs: [ENN]
decision_eleveur: prise
etat: a-faire
---
# 150 · Létalité apprise : le coût de mort d'un tour vaut la probabilité mesurée d'y mourir, puis le danger d'un soigneur n'est réduit qu'une fois

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente (149) | Non : elle part de l'état déployé (`5b353d5`) et reprend l'étape 4 de la 149. |
| Dépend de | 129, 131, 132, 149 |
| Couloir | FSC — livre et faisceau (fractions apprises : ENN) |
| Priorité | P1 (question 34 : « oui vas-y ») |
| Taille | L |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite par l'orchestrateur le 3 décembre 2026, à la demande de l'éleveur (question 34),
sans relecture contre le code par un tiers : relire chaque emplacement cité. Pas de déploiement sans l'accord de l'éleveur : présenter le banc.

## Ce qui est établi

- **Code (relu par l'orchestrateur)** : `src/Classes/Plannification/BeamStep.ts`, `stepOf` : `limit = (PV + soin − mes tirs sur moi) × (duel ?
  accept : 1)` ; `lethal = bound >= limit` (ou, en duel, `bound >= STANDOFF_NEVER_EXPOSED × PV`) ; score − `deathOf(env, state, bound − limit)`.
  `BookObjective.deathCost` : poireau = `survival × (LETHAL_PENALTY 1 000 + excès)`, bulbe = `risque mesuré × valeur` (fiche 132). La perte
  attendue, elle, est apprise par ennemi (`lossFraction`, fiche 116 ; `lossCap`, fiche 131). La létalité est donc un « tout ou rien » sur le
  majorant `bound`, sans la probabilité de mourir.
- **Mesuré par l'agent de la fiche 149 (étape 4, non gardée, patch :
  `/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/f149/etape4/danger-une-fois-149.patch`)** : retirer le
  double retrait du soin d'un soigneur aux tours simulés (`healCut` en plus de `lossFraction`) ramène le danger réel / prévu au tour 2 de 1,66 à
  1,25 (J9) et de 1,60 à 1,21 (J9.2), mais fait perdre la mise à mort de la fiche 131 (55154104 T10 : sa case du tour 2 passe de 207 à 279 de
  danger, devient « mortelle », paie 1 000 et sort du faisceau) et baisse les dégâts prévus de 2 %.
- **Mesuré par le stratège (approche, J9.2)** : au tour 1, perte réelle / prévue 1,07 (calibrée) ; danger réel / prévu au tour 2 1,40 avec un
  soigneur, 1,01 sans. La mesure de la mort réelle selon `bound / PV` n'existe pas encore.

## Travail demandé

1. **Mesurer d'abord** sur l'archive (J6 à J9.3) : pour chaque tour de nos poireaux et de nos bulbes, le rapport `bound / limit` de la case finale
   retenue (et des cases évitées quand le journal les donne), et la mort réelle à la phase adverse suivante. En déduire la probabilité de mourir
   selon ce rapport (et selon la fraction de perte apprise de l'ennemi), avec ses intervalles.
2. **Coût de mort = probabilité de mourir × valeur de la vie**, pour tout profil : poireau, `survival × P(mort) × (LETHAL_PENALTY + excès)` ou
   une valeur de la vie mieux fondée si la mesure la donne ; bulbe : la règle de la fiche 132 réécrite avec la même probabilité. La probabilité
   vient de la mesure de l'étape 1 et de la fraction de perte apprise par ennemi (fiche 116) ; aucun seuil. Les rangs « gagnant » et la mise à
   mort sûre (`KILL_MARGIN`, `minRollKills`) ne changent pas. Garder `lethal` pour le journal (« mortel probable »), avec sa probabilité.
3. **Puis l'étape 4 de la fiche 149** : le danger d'un soigneur aux tours simulés n'est réduit qu'une fois (patch ci-dessus) ; vérifier que la
   mise à mort de la fiche 131 revient.
4. **Duel** : dire, chiffres à l'appui, ce que deviennent `duel.accept` et `STANDOFF_NEVER_EXPOSED` (seuils à côté du score, faille F1 de J9) une
   fois la probabilité de mourir dans le score ; les retirer si la mesure le permet, sinon le proposer en question.
5. **Ne pas régresser** : fiches 129 (55133582 T2), 131 (55154104), 132 (bulbes), 113 (a), 130 (55133604 T10), 140 (55176457 T25). Banc sur
   `5b353d5`, `d4edf84`, `de569fe` : tours changés, morts évitées ou provoquées au rejeu (case finale à `bound ≥ PV`), danger final, dégâts ;
   coût par `bench:ops`.
6. Tests : un tour à `bound` juste au-dessus des PV contre un ennemi de fraction apprise basse n'est plus un « −1 000 » mais son coût probable
   (échoue aujourd'hui) ; contre un ennemi qui frappe toujours tout (fraction 1), le coût reste proche d'aujourd'hui (garde) ; 55154104 T10 avec
   l'étape 4 : double_gun ×3 retenu ; bulbe : règle de la 132 inchangée en moyenne.

## Commits attendus

- `feat(livre): le coût de mort vaut la probabilité mesurée de mourir`
- `fix(livre): le danger d'un soigneur n'est réduit qu'une fois`

Documents : `docs/strategies.md` (survie, tour mortel, duel), `docs/observation-et-faisceau.md` (journal), une ligne par commit dans `ChangeLog.md`.

## Hors périmètre

- Le repli vers un coin (F2 de J9.2) ; le budget du duo (F3 de J9.2) ; les protections d'allié surévaluées.

## Critères de fin

- Chiffres de l'étape 1 avec étiquette ; tests ; banc et coût ; `npm run typecheck` et `npm test` passent ; présenter le banc à l'éleveur avant
  tout déploiement.
- Indicateurs en combat : morts sur une case jugée non mortelle et refus de cases jugées mortelles où l'on n'aurait pas été tué ; danger réel /
  prévu au tour 2 avec un soigneur (≈ 1,6 → ≈ 1,2).
