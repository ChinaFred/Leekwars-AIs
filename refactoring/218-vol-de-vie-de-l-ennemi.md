---
id: "218"
titre: "Vol de vie de l'ennemi : à la phase adverse simulée, l'ennemi qui me touche regagne ses dégâts × sagesse / 1000 et le soin de ses passifs"
couloir: ENN
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [121, 145, 149, 156, 157]
parallele_avec_precedente: oui
autres_couloirs: [FSC]
decision_eleveur: prise
etat: a-faire
---
# 218 · Vol de vie de l'ennemi : à la phase adverse simulée, l'ennemi qui me touche regagne ses dégâts × sagesse / 1000 et le soin de ses passifs

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Oui : les fiches 158 (repli), 316 et 317 (bulbes) tournent ; rester dans la phase adverse (`BeamNext.ts`) et la mémoire de l'ennemi. |
| Dépend de | 121 (mon vol de vie), 145 (soin des critiques), 149 (soin ennemi appris), 156, 157 (version 3) |
| Couloir | ENN — mémoire de l'ennemi (phase simulée : FSC) |
| Priorité | P1 (demande de l'éleveur, 4 décembre : « dans le book tient on compte du vol de vie passif ? Si pas il faut l'intégrer ») |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` et les fiches 121 et 145. Fiche écrite par l'orchestrateur le 4 décembre 2026, emplacements
relus par l'orchestrateur. Pas de déploiement sans l'accord de l'éleveur.

## Ce qui est établi

- **Déjà modélisé (relu)** : MON vol de vie (fiche 121) : `BeamFacts.stealOf`, dégâts directs infligés (plafonnés aux PV de la cible, jamais le
  poison) × sagesse / 1000, ajouté à mon soin et plafonné avec lui à mes PV manquants (`BeamStep.ts`, `BeamExpand.ts`, `BeamFollow.ts`) ; le soin
  de MES coups critiques, passif `CRITICAL_TO_HEAL` de mes armes (fiche 145, `RareEffects.criticalHealOf`). Un allié qui planifie
  (Poireautecteur) passe par le même code pour ses propres tirs.
- **Absent (relu)** : à la phase adverse simulée (`BeamNext.ts`, bloc « Phase adverse »), un ennemi vivant regagne son paquet de soin appris
  (fiche 149, `phaseGains`) et sa vitalité, rien d'autre : ni le vol de vie de ses coups sur moi ou mes alliés, ni le passif `CRITICAL_TO_HEAL`
  de ses armes. La sagesse de l'ennemi est déjà lue (`EnemyMemory`, entrée `wisdom`, `EnemyProfile.stats.wisdom`).
- **Moteur** : `EffectDamage` : le lanceur regagne round(dégâts × sagesse / 1000) (fiche 121 : 55085491, sagesse 140, 19 PV après un coup de 135).
- **Mesuré (orchestrateur, fight.json de l'archive)** : sur 1 599 entrées d'adversaires (hors invocations), 923 ont une sagesse > 0 (médiane 70),
  411 au moins 100 (≥ 10 % de vol), 85 au moins 300, surtout des coffres, qui n'attaquent pas. Nos poireaux (dernier combat vu) : Kassbi 40,
  Poireautecteur 140, AIcoleek 194, GrosPoivreau 30, PsyKeDiLeek 0.
- **Risque de double compte** : le soin appris de la 149 vient de PV regagnés observés ; s'il compte déjà les PV du vol de vie, l'ajouter
  ici le compterait deux fois. À trancher par la mesure (étape 1).

## Travail demandé

1. **Mesurer d'abord** sur J9 à version 3 : PV que chaque ennemi regagne par vol de vie (journal d'actions du moteur : soin qui suit ses dégâts),
   par combat et par ennemi ; part de ces PV dans les PV ennemis regagnés au total ; si l'observation du soin (149) les compte déjà. Tours où
   une mise à mort prévue sur deux tours a échoué à cause d'eux.
2. **Phase adverse** : chaque ennemi qui me touche (et touche mes alliés simulés) regagne la perte attendue qu'il cause (fiche 116, par ennemi,
   plafonnée aux PV de la victime) × sa sagesse / 1000, plus le soin moyen de ses coups critiques si ses armes observées ont le passif
   (`Weapon.passiveFeatures`, lecture générique) ; plafonné à ses PV manquants avec son soin ; compté dans `SimEnemy.regained` comme le soin
   (les dégâts suivants le retirent d'abord, sans crédit ni prime de mise à mort). Aucun seuil ; aucune règle sur un item nommé.
3. **Journal** : une ligne bon marché (contexte PLANNING ou MEMORY) quand un ennemi a un vol de vie compté : sagesse, PV regagnés prévus.
   Mettre à jour `docs/observation-et-faisceau.md` et `docs/strategies.md`.
4. **Ne pas régresser** : 116, 121, 131 (55154104 T10), 145, 149, 150, 156. Banc sur la version 3 (`1a77a01`), la version 2 (`4dde5ee`) et
   `d4edf84` : tours changés (attendus : contre un ennemi à sagesse > 0, mise à mort rapprochée), mises à mort prévues réussies / échouées ;
   coût par `bench:ops`.
5. Tests : un ennemi à sagesse 500 qui me ferait perdre 300 PV à sa phase regagne 150 PV dans l'état suivant, et un plan qui le tue en deux
   tours sans tenir compte de ce soin ne passe plus devant la mise à mort de ce tour (échoue aujourd'hui) ; garde : sagesse 0, état inchangé ;
   passif `CRITICAL_TO_HEAL` lu sur une arme ennemie observée.

## Commits attendus

- `feat(memoire): l'ennemi regagne son vol de vie à la phase simulée`

Documents : `docs/strategies.md`, `docs/observation-et-faisceau.md`, une ligne dans `ChangeLog.md` (condenser, ne jamais relever un budget).

## Hors périmètre

- Le repli gelé ; la carte de danger (le vol de vie ne change pas ma perte) ; les autres passifs d'arme ennemis : les lister d'après le moteur
  (`Effect.java`) dans le rendu, sans les modéliser.

## Critères de fin

- Chiffres de l'étape 1 avec étiquette ; tests ; banc et coût ; `npm run typecheck` et `npm test` passent ; présenter le banc.
- Indicateurs en combat : mises à mort prévues qui échouent contre un ennemi à sagesse > 0 ; résultats corrigés contre ces adversaires.
