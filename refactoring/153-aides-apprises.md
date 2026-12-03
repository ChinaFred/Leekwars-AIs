---
id: "153"
titre: "Aides apprises : le crédit d'un casque ou d'un boost donné à un allié est multiplié par la part mesurée qui sert vraiment"
couloir: EQP
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [116, 146, 308, 312]
parallele_avec_precedente: oui
autres_couloirs: [FSC, ENN]
decision_eleveur: prise
etat: a-faire
---
# 153 · Aides apprises : le crédit d'un casque ou d'un boost donné à un allié est multiplié par la part mesurée qui sert vraiment

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente (152) | Oui : 151 et 152 travaillent en même temps (faisceau, candidats) ; garder ici des changements séparés. |
| Dépend de | 116, 146, 308, 312 |
| Couloir | EQP — équipe (livre : FSC ; mémoire : ENN) |
| Priorité | P1 (question 35 ; question 37 : « prends les bonnes décisions et déploie ») |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite par l'orchestrateur le 4 décembre 2026 sur l'analyse des failles de J9 et
J9.2 (agent `stratege`, faille 4 ; F3 de J9), sans relecture contre le code par un tiers : relire chaque emplacement cité.

## Ce qui est établi

- **Mesuré par le stratège** : 259 casques de bulbe sur un poireau en J9.2 (252 en J9) : 65 % n'arrêtent aucun coup (66 % en J9) ; valeur
  prévue 11 474 PV (poids `allyHeal` 2 des bulbes, déduit) contre au plus 5 221 PV absorbés (borne haute) : surévaluation ≥ ×2,2 (J9 : ≥ ×3,2) ;
  507 PT de bulbes dépensés sans effet. Boosts de PT donnés : 92 % des PT donnés par Kassbi à Poireautecteur jamais dépensés, 52 % pour
  PsyKeDiLeek (noté 129 points par lancer). Boots sur moi : 54 % des PM perdus, 17 lancers entièrement inutiles.
- **Exemples** : 55324915 T3, bulbe : `chosen: [535>535 - ally protect:helmet>#0 106.5 … danger 401.6]` ; valeur prévue 53 PV (déduit) pour un
  bouclier de 15 à 20 pendant 2 tours ; Kassbi ne reçoit aucun coup au tour 4. 55324901 T23, Kassbi : `ally boost:motivation>#1 60.1` ;
  Poireautecteur joue ensuite `[History] T23 TP 0/12` puis `T24 TP 4/12`.
- **Code (cité par le stratège, à relire)** : `AllyGuard.guardCredit` (perte évitée lue sur le danger de la case actuelle de l'allié, qu'il
  suppose immobile) ; `AllySupport.allyBoostValue` (dégâts annoncés ou modèle de contact, jamais l'usage réel du boost). Modèle d'une
  fraction apprise : `EnemyProfile.lossFraction` (fiche 116 : a priori mesuré, poids validé en validation croisée) et `healFraction` (149).
- **Taille** : `EnemyMemory.ts` 44,2 Ko ; limite 50 000 octets testée : nouveau fichier si besoin.

## Travail demandé

1. **Mesurer d'abord** sur J9 et J9.2 : par type d'aide sur autrui (bouclier ou casque, boost de PT, boost de PM, boost de force) et par
   allié : crédit prévu au lancer contre part réellement servie (bouclier : PV absorbés aux coups reçus pendant l'effet ; boost de PT ou de
   PM : points du boost réellement dépensés par l'allié ; force : dégâts en plus). En déduire l'a priori par type, et un poids validé en
   validation croisée (comme la fiche 116).
2. **Fraction apprise par type d'aide et par allié**, tenue pendant le combat (même forme que `lossFraction`) ; elle multiplie le crédit de
   l'aide dans `guardCredit` et `allyBoostValue` (ou leur lecteur commun). Aucun seuil ; l'a priori vient de la mesure.
3. **Boosts sur moi** : même principe pour mes boosts de PM (boots) si la mesure le justifie (PM du boost dépensés / donnés) ; sinon le dire.
4. **Journal** : la ligne de l'aide montre la fraction appliquée ; mettre à jour `docs/observation-et-faisceau.md`.
5. **Ne pas régresser** : 136 (soin de l'allié), 146 (boucliers sur un allié), 308 (objectif du bulbe), 312 (Poireautecteur). Banc sur
   `d4edf84` et `de569fe` (base : version 1 + 315) : tours changés, casques et boosts d'allié lancés avant / après, PT des bulbes employés
   autrement ; coût par `bench:ops`.
6. Tests : 5 casques observés sans aucun coup absorbé : le crédit du suivant baisse (échoue aujourd'hui) ; boost de PT donné à un allié qui
   ne dépense pas ses PT : son crédit baisse ; garde : allié qui dépense tout, crédit inchangé à l'a priori 1.

## Commits attendus

- `feat(equipe): crédit des aides sur autrui multiplié par la part apprise`

Documents : `docs/strategies.md` (aides d'allié), `docs/observation-et-faisceau.md`, une ligne dans `ChangeLog.md` (condenser d'anciennes
lignes, ne jamais relever un budget).

## Hors périmètre

- Le prix d'un PV de bulbe (fiche à part), la vie max sur un allié, le repli gelé.

## Critères de fin

- Chiffres de l'étape 1 avec étiquette ; tests ; banc et coût ; `npm run typecheck` et `npm test` passent.
- Indicateurs en combat : rapport prévu / absorbé des casques (≥ ×2,2, cible proche de 1) ; part des casques sans aucun coup (65 %) ; PT de
  boost d'allié perdus (52 % et 92 %) ; PT des bulbes sans effet (507).
