---
id: "152"
titre: "Puces sans dégâts candidates : la libération (puis l'entrave pure et l'antidote) notée par ce qu'elle change aux tirs et au danger"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: L
depend_de: [118, 143, 150]
parallele_avec_precedente: oui
autres_couloirs: [ENN]
decision_eleveur: prise
etat: a-faire
---
# 152 · Puces sans dégâts candidates : la libération (puis l'entrave pure et l'antidote) notée par ce qu'elle change aux tirs et au danger

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente (151) | Oui : la 151 travaille en même temps (faisceau, dernier tour, tour de bulbe) ; garder ici des changements séparés. |
| Dépend de | 118, 143, 150 |
| Couloir | FSC — livre et faisceau (boucliers ennemis : ENN) |
| Priorité | P1 (question 35 ; question 37 : « prends les bonnes décisions et déploie ») |
| Taille | L |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite par l'orchestrateur le 4 décembre 2026 sur l'analyse des failles de J9 et
J9.2 (agent `stratege`, faille 5) et la question 143 Q2, sans relecture contre le code par un tiers : relire chaque emplacement cité.

## Ce qui est établi

- **Mesuré par le stratège** : la libération (chip 34 dans l'équipement de Kassbi, `fight.json`) n'a jamais été lancée : 0 lancer en 1 557
  tours (57 combats) ; vérifié par l'orchestrateur : aucune mention de `liberation` dans les journaux de J9.2. Dans 851 tours, un ennemi protégé
  (≥ 40 de bouclier absolu ou ≥ 20 % relatif) est à portée ; dans 105, Kassbi finit avec ≥ 5 PT. Contre Radio (9 combats : 0 V, 5 N, 4 D),
  398 des 751 coups de Kassbi (53 %) sont entièrement absorbés ; boucliers médians au coup : 103 absolu, 15 % relatif.
- **Exemple** : 55324915 T3 : `[Book] enemy shields by turn: Radio #1 107/34 > 107/34 > 107/0` puis `[History] T3 TP 12/12 …
  double_gun:1:0; double_gun:1:0; double_gun:1:0` : 12 PT pour 0 dégât, libération équipée et prête.
- **Moteur (copie lue par le stratège : `EffectDebuff.java`, `Entity.reduceEffects`, `EffectDamage.java` l. 26)** : la libération réduit de
  40 % tous les effets réductibles de la cible (boucliers, boosts, et aussi mon poison sur elle) ; un coup vaut d × (1 − R/100) − A.
- **Code** : aucun candidat pour une puce sans dégâts lancée sur un ennemi (`docs/strategies.md`, « Effets sur la durée », fiche 143) ;
  boucliers ennemis par tour simulé : `BookPlanner.ts`, `shieldsAt(enemy, k)` (fiche 118) ; entraves ennemies déjà lues (`BeamShackle.ts`,
  `StatEffects.ts`) ; plans ennemis relus à PM ou PT réduits : `withFewerMp`, `withFewerTp` (`BookEnemyModel.ts`).
- **Taille** : `BookPlanner.ts` 47,1 Ko, `BeamTypes.ts` 48,7 Ko, `BeamExpand.ts` 46,8 Ko ; limite 50 000 octets testée : nouveau fichier.

## Travail demandé

1. **Mesurer d'abord** : pour chaque tour de J9 et J9.2 où un ennemi protégé est à portée de ma libération, les dégâts de mes tirs du tour
   et des tours suivants avec et sans 40 % de ses boucliers (et de ses boosts de force sur son danger) ; borne du gain ; part des cas où le
   coût en PT (et le poison que j'ôte) l'emporte.
2. **Libération candidate** : un candidat (et un élément de combo, lancé AVANT les tirs du même tour) « libération sur E », noté par le
   score : dégâts de mes tirs du tour et des tours simulés sur E avec ses boucliers réduits de 40 % pendant la durée de l'effet (moteur)
   moins sans réduction ; moins 40 % de mon poison restant sur E ; plus la baisse de son danger quand ses boosts sont réduits ; lecture
   générique (effet `DEBUFF` de l'item, valeur et durée lues sur l'item, aucun nom de puce en dur ; règle « équipement générique »). Garde de
   budget chiffrée : au plus un candidat par ennemi à portée au niveau 1.
3. **Entrave pure et antidote**, si l'équipement d'un de nos poireaux en porte (relire `fight.json`) : même principe, noté par ce qu'il
   change (PM et PT ôtés à l'ennemi : danger relu par `withFewerMp`/`withFewerTp` ; antidote : poison ôté de moi ou d'un allié) ; sinon, le
   dire et laisser un test générique.
4. **Journal** : la libération retenue ou écartée apparaît dans `[Book] chosen` / `unchosen` avec son gain ; mettre à jour
   `docs/observation-et-faisceau.md`.
5. **Ne pas régresser** : 131 (55154104 T10), 140 (55176457 T25), 150, 154. Banc sur `d4edf84` et `de569fe` (base : version 1 + 315) : tours
   changés, libérations lancées, dégâts prévus contre les ennemis protégés, danger final ; coût par `bench:ops`.
6. Tests : 55324915 T3 (ou un état équivalent rejoué) : libération puis 2 tirs bat 3 tirs absorbés quand le gain est positif (échoue
   aujourd'hui) ; ennemi sans bouclier : pas de libération (garde) ; mon poison fort sur l'ennemi : la libération paie sa réduction.

## Commits attendus

- `feat(livre): la libération est un candidat noté par le score`
- `feat(livre): entrave pure et antidote candidats` (seulement si l'étape 3 s'applique)

Documents : `docs/strategies.md` (effets sur la durée, candidats), `docs/observation-et-faisceau.md`, une ligne par commit dans `ChangeLog.md`
(condenser d'anciennes lignes, ne jamais relever un budget).

## Hors périmètre

- Mon grappin, les effets rares de l'ennemi (KILL, NOVA_DAMAGE, CRITICAL_TO_HEAL) : fiche P3 ensuite. Le repli gelé.

## Critères de fin

- Chiffres de l'étape 1 avec étiquette ; tests ; banc et coût ; `npm run typecheck` et `npm test` passent.
- Indicateurs en combat : libérations lancées par combat (0 aujourd'hui) ; part des coups de Kassbi entièrement absorbés contre Radio (53 %) ;
  résultats contre Radio.
