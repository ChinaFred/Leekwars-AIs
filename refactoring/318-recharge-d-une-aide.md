---
id: "318"
titre: "Recharge d'une aide : les aides d'allié comptent aussi aux tours simulés, et une puce lancée au tour joué paie l'aide que sa recharge empêche"
couloir: FSC
priorite: P2
moteur: opus
reflexion: xhigh
taille: M
depend_de: [146, 150, 153, 317, 160, 161]
parallele_avec_precedente: non
autres_couloirs: [EQP]
decision_eleveur: prise
etat: a-faire
---
# 318 · Recharge d'une aide : les aides d'allié comptent aussi aux tours simulés, et une puce lancée au tour joué paie l'aide que sa recharge empêche

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Non : elle part de l'état intégré après la 161 (mêmes fichiers `Beam*.ts`). |
| Dépend de | 146 (protections sur autrui), 150 (coût de mort d'un bulbe), 153 (aides apprises), 317, 160 |
| Couloir | FSC — livre et faisceau (bulbes : EQP) |
| Priorité | P2 (suite de la fiche 316, close : mesure de son agent ; règle d'or de l'éleveur : un item est modélisé exactement) |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`, puis la fiche 316 (close) pour ses mesures. Fiche écrite par l'orchestrateur le 4 décembre
2026, emplacements relus par l'orchestrateur. Pas de déploiement sans l'accord de l'éleveur.

## Ce qui est établi

- **Mesuré (agent de la 316, combats de J9 à la version 2)** :
  - Les casques qu'un bulbe se pose sur lui-même viennent de la fiche 150 : ils occupent des tours où il ne ferait rien. Ils ne sont pas
    surévalués : 3 morts évitées sur 252 casques, pour 1,55 prévues.
  - Leur seul coût vu est la recharge. Sur 124 tours de bulbe où le casque était en recharge après un casque sur soi, le casque rendu
    disponible serait allé 20 fois sur un poireau (valeur du modèle de 0,7 à 60,2), 8 fois sur un autre bulbe, 46 fois de nouveau sur soi.
  - Casques sur soi par tour de bulbe : 11,1 % en version 2 (179 sur 1 619), 1,8 % en J9.2. Après un casque sur soi, le même bulbe ne fait
    rien au tour suivant dans 125 cas sur 169.
- **Code (relu par l'orchestrateur)** : `BeamExpand.expandTurn` ne construit les aides d'allié (`allyAidsOf` : soin pur, boost, protection
  sur un poireau ou un bulbe allié) qu'au tour joué (`k === 0`, garde de budget posée par l'étude, famille 3 de la fiche 120). Les recharges
  sont simulées (`state.cooldowns`), mais aucune aide d'allié n'est notée aux tours simulés. Une puce lancée sur soi au tour joué ne coûte
  donc rien de l'aide qu'elle aurait donnée au chef aux tours suivants.

## Travail demandé

1. **Mesurer d'abord** sur J9 à version 3 (planificateurs : poireaux et bulbes) :
   - tours où une puce d'aide lancée au tour joué est en recharge au tour suivant, alors qu'un allié l'aurait reçue avec une valeur
     positive ;
   - valeur de cette aide perdue au modèle ;
   - coût en opérations des aides d'allié aux tours simulés 2 et 3, par planificateur (`bench:ops`).
2. **Deux voies, choisies par la mesure** ; dire laquelle et pourquoi :
   - (a) noter aussi les aides d'allié aux tours simulés 2 et 3, avec les mêmes règles qu'au tour joué : la recharge en cours les retire
     d'elle-même ;
   - (b) faire payer, au tour joué, la meilleure aide d'allié que la recharge empêche au tour suivant.

   Aucun seuil, aucune règle sur un item nommé (le casque n'est qu'un exemple). Garde de budget seulement chiffrée, coupure en clair
   (`COUPURE`).
3. **Journal** : une ligne bon marché quand une aide est notée à un tour simulé, ou quand une recharge paie une aide perdue. Mettre à jour
   `docs/strategies.md` et `docs/observation-et-faisceau.md`.
4. **Ne pas régresser** : 146, 150, 153, 308, 312, 317. Banc sur la version 3 (`1a77a01`) et la version 2 (`4dde5ee`) :
   - tours changés (tours de bulbe compris, avec un outil hors dépôt si besoin : le dire) ;
   - casques sur soi par tour de bulbe ;
   - casques et soins sur le chef ;
   - coût par `bench:ops`.
5. **Tests** :
   - Un bulbe au tour vide, casque prêt, chef menacé seulement au tour suivant. Le score garde le casque pour le chef quand l'aide au chef
     vaut plus que le casque sur soi maintenant (échoue aujourd'hui).
   - Garde : chef hors de danger aux tours suivants, décision inchangée.

## Commits attendus

- `feat(livre): les aides d'allié comptent aux tours simulés` (voie a), ou `feat(livre): une recharge paie l'aide d'allié qu'elle empêche`
  (voie b).

Documents : `docs/strategies.md`, `docs/observation-et-faisceau.md`, une ligne dans `ChangeLog.md` (condenser, ne jamais relever un budget).

## Hors périmètre

- Le repli gelé ; le bulbe simulé (`playSimBulb`) ; la valeur du casque sur soi (mesurée juste par la 316).

## Critères de fin

- Chiffres de l'étape 1 avec étiquette ; voie choisie et pourquoi ; tests ; banc et coût ; `npm run typecheck` et `npm test` passent ;
  présenter le banc.
- Indicateurs en combat : casques sur soi par tour de bulbe (version 2 : 11,1 %) ; casques du chef bloqués par une recharge ; PV perdus par le
  chef au tour suivant.
