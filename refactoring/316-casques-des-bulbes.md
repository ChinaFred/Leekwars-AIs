---
id: "316"
titre: "Casques des bulbes : la part servie d'une protection vaut pour toute entité protégée, bulbe compris, et non plus pour un poireau seulement"
couloir: EQP
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [146, 153, 156, 157]
parallele_avec_precedente: oui
autres_couloirs: [FSC]
decision_eleveur: prise
etat: a-faire
---
# 316 · Casques des bulbes : la part servie d'une protection vaut pour toute entité protégée, bulbe compris, et non plus pour un poireau seulement

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Oui : la 158 (couloir FSC, repli) travaille en même temps ; la 317 suit celle-ci dans le couloir EQP. |
| Dépend de | 146 (protections sur autrui), 153 (aides apprises), 156, 157 (version 3) |
| Couloir | EQP — équipe et bulbes (lecture des protections : FSC) |
| Priorité | P1 (question 40 : « oui pour les deux ») |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` et la fiche 153. Fiche écrite par l'orchestrateur le 4 décembre 2026 sur l'analyse de la
version 2 (agent `stratege`), sans relecture complète du code par un tiers : relire chaque emplacement cité. Pas de déploiement sans l'accord
de l'éleveur.

## Ce qui est établi

- **Mesuré (stratège, combats de la version 2)** : les casques qu'un bulbe se pose à lui-même passent de 56 à 179 ; 93 % ne servent à rien
  (aucun coup reçu sous le casque). Effet de bord de la 153 : la part servie d'une garde ne s'applique qu'à un poireau.
- **Code (vérifié par l'orchestrateur)** : `guardFactsOf` (`BookEntities.ts`) rend pour un poireau `served: aidServed(entity.id).guard`
  (a priori `GUARD_SHARE` 0,386, `AidShare.ts`) ; pour un bulbe, pas de part servie : sa garde est valorisée par la valeur de sa vie
  (`bulbLifeOf`, fiche 132) sur la phase où elle lui serait mortelle. Le casque sur un poireau a donc perdu environ 60 % de son crédit
  avec la 153, celui du bulbe sur lui-même rien : le bulbe préfère se protéger lui-même.
- **Observation** : `observeAidPhase` n'est appelé que par le module de l'entité (mon poireau à ses tours, `TurnObservation.ts`) ; un bulbe
  garde l'a priori.
- **Règle d'or** : le choix entre casque sur soi, casque sur le chef et autre action se fait par le score ; on corrige l'estimation, pas le choix.

## Travail demandé

1. **Mesurer d'abord** sur J9 à version 2 : pour chaque casque (ou autre protection) posé par un bulbe, sur lui-même, sur un autre bulbe, sur
   un poireau : fenêtres couvertes, fenêtres touchées, PV absorbés. En tirer un a priori de part servie pour une garde sur un bulbe (même
   forme que `GUARD_SHARE` et `GUARD_HIT_SHARE`), avec effectifs, et dire s'il diffère de celui d'un poireau.
2. **Part servie pour toute entité** : `guardFactsOf` applique la part servie aussi à un bulbe (a priori de l'étape 1, puis appris si une
   observation existe). Si le module du chef peut lire les pertes de ses bulbes à son tour à faible coût, les observer (`observeAidPhase`) ;
   sinon, l'a priori seul, et le dire. Lecture générique : aucune puce nommée.
3. **Journal** : la ligne `x<part>` existante (`aidShareText`) apparaît aussi pour une garde sur un bulbe. Mettre à jour
   `docs/observation-et-faisceau.md` et `docs/strategies.md`.
4. **Ne pas régresser** : 132 (vie d'un bulbe), 146, 153, 308 (objectif des bulbes), 312, 315. Banc sur la version 2 (`4dde5ee`) et `d4edf84` :
   tours de bulbe changés, casques sur soi, sur le chef, sur un autre allié, avant / après ; PT des bulbes sans effet ; coût par `bench:ops`.
5. Tests : un bulbe à pleine vie sans ennemi qui puisse le tuer au tour suivant ne se pose pas un casque quand protéger son chef
   exposé vaut plus (échoue aujourd'hui si la mesure le confirme) ; garde : un bulbe qui mourrait au tour suivant sans casque se le
   pose toujours.

## Commits attendus

- `fix(equipe): la part servie d'une protection vaut aussi sur un bulbe`

Documents : `docs/strategies.md`, `docs/observation-et-faisceau.md`, une ligne dans `ChangeLog.md` (condenser, ne jamais relever un budget).

## Hors périmètre

- La sortie que le bulbe ferme à son chef (fiche 317) ; la valeur d'un bulbe ennemi ; le repli gelé.

## Critères de fin

- Chiffres de l'étape 1 avec étiquette ; tests ; banc et coût ; `npm run typecheck` et `npm test` passent ; présenter le banc.
- Indicateurs en combat : casques de bulbe sur eux-mêmes (version 1 : 56, version 2 : 179) et part sans coup reçu (93 %).
