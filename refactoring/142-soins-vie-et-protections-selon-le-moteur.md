---
id: "142"
titre: "Soins, vie et protections selon les formules du moteur : un seul lecteur, pour moi, mes bulbes, mes alliés et l'ennemi"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: L
depend_de: [141]
parallele_avec_precedente: non
autres_couloirs: [EQP, ENN]
decision_eleveur: prise
etat: a-faire
---
# 142 · Soins, vie et protections selon les formules du moteur : un seul lecteur, pour moi, mes bulbes, mes alliés et l'ennemi

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente (141) | Non : elle part de la branche de la 141 (prédicat de lancer et de cibles). |
| Dépend de | 141 |
| Couloir | FSC — livre et faisceau (soin ennemi : ENN ; soigneurs alliés : EQP) |
| Priorité | P1 (audit des effets, question 25) |
| Taille | L |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite par l'orchestrateur le 1er décembre 2026 sur l'audit des effets (agent
d'audit) et l'analyse de GrosPoivreau sur J8 (agent `stratege`), à la demande de l'éleveur (question 25), sans relecture contre le code par
un tiers : relire chaque emplacement cité.

## Ce qui est établi

- **b_laser (niveau 95)** : DAMAGE 50-60 et HEAL 50-60, tous deux cibles 31 (la cible ennemie comprise ; vérifié dans `items.json`). Mesuré :
  14 tirs non mortels de GrosPoivreau sur 14 suivis d'un soin de la cible de 65 à 78 PV (1 002 PV) ; sur l'archive, 58 tirs sur 77. `bookItemOf`
  (`BookItem.ts`) n'a aucune branche HEAL (lu par l'agent d'audit). 55183457 T4 : plan `b_laser+stalactite dmg 295.8`, réel 220 net.
- **vaccine (80)** : HEAL par tour, 3 tours ; le moteur ne soigne rien au lancer, puis un tick au début de chacun des 3 tours de la cible
  (`EffectHeal`) ; le livre le compte comme un soin immédiat (`featureMean`, `BookCatalog.ts`). Mesuré : 55183449 T10, 0 au lancer puis 3 × 51.
- **Vie max (BOOST_MAX_LIFE, effet 12 : armoring 68, loam 111) et NOVA_VITALITY (45, mutation 83)** : jamais lus ; Alcoleek (armoring) et
  GrosPoivreau (loam) ne les lancent jamais (mesuré : 0 lancer en 37 et 53 combats).
- **Bouclier relatif** (wall, rampart) : la valeur n'est pas × (1 + résistance / 100), alors que `EffectRelativeShield` l'applique ;
  aucun critique espéré sur soins, boucliers et boosts, alors que le moteur applique × 1,3 à tout le lancer (lu par l'agent d'audit).
- **popcorn** (cibles 26, × cibles) compté comme soin de moi ; **drip** : zone ignorée.
- **Trois lecteurs de soin dupliqués** : `featureMean` (`BookCatalog.ts`), `pureHealOf` (`BookSummon.ts`), `pureHealOf` (`Team/BulbObjectives.ts`),
  plus `healModelOf` (`HealModel.ts`) pour l'ennemi.
- **Côté ennemi** (mesuré sur l'archive) : 784 bandages de bulbes ennemis sur leur poireau, absents du soin attendu (`HealModel.ts` : « ni soins
  de ses bulbes », vérifié) ; 75 armoring ennemis ; le soin du b_laser ennemi sur moi est ignoré (danger surestimé).

## Travail demandé

1. **Mesurer d'abord** : écart prévu / réel par item de soin, de vie et de protection dans l'archive (b_laser net, vaccine, armoring, wall), et
   ce que le soin des bulbes ennemis a rendu à leur poireau par combat.
2. **Un seul lecteur de soin, de vie et de protection**, sur le prédicat de la fiche 141, aux formules du moteur (`EffectHeal`, `EffectVitality`,
   `EffectNovaVitality`, `EffectRelativeShield`, `EffectAbsoluteShield` du générateur officiel) : immédiat si `turns` = 0, sinon un tick au début
   de chacun des tours de la cible ; × sagesse ou × résistance selon l'effet ; × cibles (modificateur 2) ; critique espéré ; plafonds du moteur
   (PV manquants pour le soin ; la vie max n'est pas plafonnée). Il remplace les lecteurs dupliqués et sert à moi, à mes bulbes, aux soigneurs
   alliés (fiche 136) et au soin ennemi.
3. **Le soin d'un tir sur sa cible** : un item qui soigne la cible qu'il frappe (b_laser) vaut ses dégâts nets moins min(soin, PV manquants de
   la cible après le coup) ; rien si le tir tue ; les alliés soignés sur sa ligne sont crédités. Même lecture pour le danger d'un b_laser ennemi.
4. **Soin ennemi** : celui de ses bulbes sur leur poireau entre dans le soin attendu, comme ses propres soins (fiches 113, 116).
5. **Vie max** : un gain de vie max vaut, comme un soin, les PV qu'il garde face au danger (termes du score existants) ; sur moi seulement dans
   cette fiche (sur un allié ou un bulbe : question 26).
6. Tests : b_laser contre 1 000 PV et un bouclier absolu de 89 ≈ 128 nets (mesuré 126 en 55183444 T3 ; échoue aujourd'hui, ≈ 200) ; vaccine :
   0 au lancer, 3 ticks aux tours simulés ; armoring proposé sur moi quand il vaut plus qu'un tir ; un ennemi soigné par son bulbe : soin attendu
   compté ; garde : bandage et cure inchangés.
7. Banc de rejeu (`b473dad`, `64ad7bd`, `00680a7`) ; coût.

## Commits attendus

- `refactor(livre): un seul lecteur de soin, de vie et de protection`
- `fix(livre): le soin qu'un tir rend à sa cible est retranché de ses dégâts`
- `feat(ennemi): le soin des bulbes ennemis sur leur poireau est attendu`

Documents : `docs/strategies.md`, `docs/observation-et-faisceau.md`, une ligne par commit dans `ChangeLog.md`.

## Hors périmètre

- Boucliers et vie max sur un allié ou un bulbe (question 26) ; entraves, debuff, antidote (fiche 143).

## Critères de fin

- Chiffres de l'étape 1 ; tests ; banc et coût ; `npm run typecheck` et `npm test` passent.
- Indicateurs : écart prévu / net du b_laser (GrosPoivreau : +71,6 par tir), lancers d'armoring, de loam et de vaccine, soin ennemi prévu / réel.
