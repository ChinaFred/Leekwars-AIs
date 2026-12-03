---
id: "148"
titre: "Le soin ennemi qui aurait eu lieu de toute façon ne retire rien à mes tirs : contre un soigneur blessé, tirer vaut plus qu'attendre"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [113, 116, 142, 147]
parallele_avec_precedente: non
autres_couloirs: [ENN]
decision_eleveur: prise
etat: remplacée
---
# 148 · Le soin ennemi qui aurait eu lieu de toute façon ne retire rien à mes tirs : contre un soigneur blessé, tirer vaut plus qu'attendre

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente (147) | Non : elle part de l'état déployé J9.2 (`d4edf84`). |
| Dépend de | 113, 116, 142, 147 |
| Couloir | FSC — livre et faisceau (soin ennemi : ENN) |
| Priorité | P1 (question 30 : « premier ») |
| Taille | S |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite par l'orchestrateur le 3 décembre 2026 sur l'analyse de J9.2 (agent
`stratege`, faille F1), à la demande de l'éleveur (question 30), sans relecture contre le code par un tiers : relire chaque emplacement cité.

## Décision de l'éleveur (3 décembre 2026, question 31 : « b puis c »)

Première passe de l'agent (branche `refactoring/148-soin-ennemi-deja-du`, règle non commitée, patch dans le scratchpad `f148/`) : la règle de
l'étape 2 telle qu'écrite fait perdre la mise à mort de la fiche 113 (a) (148,8 contre 90 : une mise à mort n'est pas créditée du soin qu'elle
empêche), fait attendre au tour 1 au cas central 55324908 T21 (tir 44,4 sous un danger de 109,9 remplacé par « rien »), et remplace des tirs par
des boosts au banc de J9 (13 → 33). **Décision : voie (b)** : chaque enchaînement paie, à chaque phase adverse, les PV que chaque ennemi
survivant regagne (son soin attendu, celui de ses bulbes, sa vitalité ; plafonnés à ses PV manquants comme aujourd'hui), au poids `attack` du
tour de cette phase ; les PV regagnés ne sont plus retirés des tirs suivants (`regained`) : un tir vaut ses dégâts. Attendre paie donc autant
que tirer, et une mise à mort évite tout le soin qui aurait suivi. **Puis (c)** : l'approche d'un soigneur quand aucun tir n'est possible
(104 des 161 tours de J9.2 sans dégât contre un soigneur blessé) est confiée au stratège, pour une fiche à part. L'étape 2 ci-dessous est
remplacée par cette décision ; les étapes 3 à 5 restent.

## Ce qui est établi

- **Code (relu par l'orchestrateur)** : `src/Classes/Plannification/BeamNext.ts`, `nextState`, phase adverse : `life = min(max, hurt + soin
  attendu)`, puis `regained = regainedPart(enemy, hurt) + life − hurt` (`BeamFacts.regainedPart`) ; le tir suivant est crédité de
  `attack × (damage − regained)` (`BeamFacts.eatenOf`, `BookObjective.ts`, terme `TurnOutcome.regained`). Le soin est stocké comme « regagné »
  même quand l'ennemi était déjà blessé avant mon étape : il se serait soigné de toute façon.
- **Déduit** : soit R le soin attendu d'un ennemi déjà blessé d'au moins R. Un enchaînement qui tire aux tours 1 et 2 est crédité de
  D1 + 0,6 × (D2 − R) ; un enchaînement qui attend n'est crédité de rien et ne paie rien, alors que l'ennemi regagne aussi R. L'écart réel
  entre tirer et attendre vaut D1 + 0,6 × D2 ; le score n'en compte que D1 + 0,6 × (D2 − R). Contre Radio (R ≈ 176,9 par tour), un tir de
  64,2 au tour 2 vaut 0,4 (55324908 T21 : `double_gun+double_gun boost:motivation dmg 64.2 danger 0 s 0.4`) ; Mangeur : `dmg 75.2 … s -3.8`
  (55324917 T14).
- **Mesuré par le stratège (J9.2, `d4edf84`)** : 567 des 713 tours de Kassbi commencent avec un soigneur ennemi déjà blessé ; 122 tours sur
  291 sans dégât alors que l'ennemi est sous 80 % de sa vie max et Kassbi au-dessus de 40 % des siens (J9 : 119 sur 300) ; 5 108 PV regagnés
  par l'ennemi pendant ces tours ; nuls contre Radio (55324906, 55324928), Mangeur (55324917), Gorion (55324896), MeAndYou (55324901) ;
  défaite 55324898 (Humble remonte de 269 à 832 PV de T12 à T23, Kassbi dépense 79 PT sur 126).

## Travail demandé

1. **Mesurer d'abord** sur J9 et J9.2 (`de569fe`, `d4edf84`) : tours où le meilleur enchaînement retenu attend (aucun dégât au tour 1) alors
   qu'un enchaînement qui tire existe, contre un ennemi soigneur déjà blessé ; écart de score entre eux, et ce qu'il devient avec la règle
   ci-dessous.
2. **Ne compter en `regained` que le soin que mes dégâts ont provoqué** : soin regagné de l'étape = `min(max, hurt + R) − hurt −
   (min(max, avant + R) − avant)`, où `avant` est la vie de l'ennemi avant les dégâts de l'étape (au début de la phase de mon tour simulé).
   Ennemi à pleins PV : rien ne change (le soin vient de mon tir) ; ennemi déjà blessé d'au moins R : le tir est crédité en entier. Les PV de
   l'état suivant restent ceux du soin (`life`) : mise à mort, victoire et `KILL_MARGIN` lisent toujours la vie soignée. Même règle pour le
   soin de ses bulbes (fiche 142) et tout soin simulé de l'ennemi. Une seule règle ; aucun seuil.
3. **Pas de régression** sur la fiche 113 (soin ennemi sans crédit des PV regagnés : son intention est gardée pour le soin causé par mes
   coups) ni sur la mise à mort de la fiche 131 (55154104) ; les tests existants qui figent `regained` sont relus et, s'ils changent, leur
   intention est gardée et dite.
4. Tests :
   - soigneur blessé d'au moins R, tir au tour simulé 2 : crédité D × 0,6 (aujourd'hui (D − R) × 0,6) ; échoue aujourd'hui ;
   - soigneur à pleins PV : crédit inchangé, (D − R) × 0,6 (garde) ;
   - 55324908 T21 (ou un état de J9.2 contre Radio rejouable au banc) : le tir du tour 2 vaut ses dégâts ; dire si le tour 1 change ;
   - garde : ennemi sans soin, décisions inchangées.
5. Banc de rejeu sur `d4edf84` et `de569fe` : tours changés, surtout contre Radio, Mangeur, Humble, Gorion, MeAndYou ; coût par `bench:ops`
   (attendu : nul).

## Commits attendus

- `fix(livre): le soin ennemi qui aurait eu lieu ne retire rien à mes tirs`

Documents : `docs/strategies.md` (soin ennemi simulé, terme `attack`), `docs/observation-et-faisceau.md` si le journal change, une ligne dans
`ChangeLog.md`.

## Hors périmètre

- Le repli vers un coin (faille F2 de J9.2) ; le budget du duo (F3) ; le duel au risque ×0 (F1 de J9).
- Toute règle « contre un soigneur, tirer au moins x fois » : seuil à côté du score.

## Critères de fin

- Chiffres de l'étape 1 avec étiquette ; tests ; banc et coût ; `npm run typecheck` et `npm test` passent.
- Indicateurs en combat : tours sans dégât avec un ennemi blessé (J9.2 : 122 sur 291), PV regagnés pendant ces tours (5 108), nuls contre
  les soigneurs (Kassbi seul : 5 sur 5 nuls).
