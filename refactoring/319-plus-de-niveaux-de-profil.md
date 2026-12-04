---
id: "319"
titre: "Plus de niveaux nommés pour chaque poids du profil, lisibles par HQ, sans changer aucun profil"
couloir: EQP
priorite: P2
moteur: opus
reflexion: high
taille: S
depend_de: [310]
parallele_avec_precedente: oui
autres_couloirs: [FSC]
decision_eleveur: prise
etat: a-faire
---
# 319 · Plus de niveaux nommés pour chaque poids du profil, lisibles par HQ, sans changer aucun profil

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente | Oui : un seul fichier de code (`WeightLevels.ts`), qu'aucune fiche en cours ne touche. Conflits possibles seulement sur les documents. |
| Dépend de | 310 (niveaux nommés) |
| Couloir | EQP — équipe et profils (le livre lit les poids : FSC) |
| Priorité | P2 (demande de l'éleveur du 4 décembre 2026) |
| Taille | S |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`, puis la fiche 310. Fiche écrite par l'orchestrateur le 4 décembre 2026 ; le format
lu par HQ a été relu par l'orchestrateur dans le dépôt Kassleek-HQ (`functions/src/aiSource.ts`, `parseLevels`, commit `7717460`).
Pas de déploiement sans l'accord de l'éleveur.

## Demande de l'éleveur (4 décembre 2026)

« Il faut étoffer la liste des constantes des profils : Attack a principal et appoint, c'est léger ; il faudra plus de choix pour pouvoir
tuner les profils plus finement. (HQ s'en sert pour proposer une interface de choix.) »

## Ce qui est établi

- `src/Classes/Plannification/WeightLevels.ts` (fiche 310) : un groupe par poids, avec peu de niveaux. ATTACK : `appoint` 0,4 et
  `principal` 1 ; KILL : 0,2 et 0,5 ; DEFENSE : 0 et 1 ; SHIELD : 0 seul ; SELF_HEAL : 0, 0,5 et 2 ; ALLY_HEAL : 0,5 et 2 ; ALLY_BOOST : 0,5
  et 1,5 ; PROGRESS : 1,25 seul ; SURVIVAL : 0 et 1 ; ORDER : 1,5 seul ; LEADER_GUARD : 1,5 seul. L'en-tête dit « un niveau par valeur
  employée » : cette règle tombe.
- **Format lu par HQ** (`parseLevels`, expressions régulières, sans exécuter le code ; une forme inattendue rend une liste vide) :
  - groupe : un commentaire `/** … */`, puis `export const NOM = { … } as const`, NOM en `[A-Z_]+` ;
  - niveau : un commentaire `/** … */` juste avant, puis `nom: valeur`. Le nom suit `[A-Za-z_]\w*` (donc **sans accent**). La valeur
    suit `-?\d+(?:\.\d+)?` : pas de `.5`, pas de `1e3`, pas de `1_000`, pas d'expression ;
  - HQ affiche le commentaire de chaque niveau comme son sens, et les niveaux dans l'ordre du fichier.
- Les profils écrivent `clé: GROUPE.niveau` (HQ, `parseWeights`). Les annonces de profil entre poireaux (`TeamProfiles.ts`,
  `encodeProfile`) envoient les nombres tels quels : toute valeur finie passe.
- `planWeights` (`BookObjective.ts`) remplace un poids négatif ou non fini par sa valeur par défaut.

## Travail demandé

1. **Relire le sens de chaque poids dans le code** (`objectiveOf` et `deathCost` de `BookObjective.ts`, `LeekProfile.orderFactor` et
   `leaderGuardFactor`), en particulier ce que fait la valeur 0 : par exemple, ATTACK à 0 coupe-t-il aussi la prime de mise à mort ?
   Un niveau dont l'effet n'est pas celui que dit son nom ne s'ajoute pas.
2. **De 5 à 7 niveaux par groupe**, dans l'ordre croissant des valeurs dans le fichier. Les noms et valeurs existants ne changent pas (les
   profils et HQ les lisent). Chaque niveau :
   - a un nom français sans accent qui qualifie le poids (« attaque secondaire ») ;
   - a un commentaire d'une phrase qui dit son effet en combat **par rapport aux autres poids** (comme aujourd'hui : « un tir vaut moins
     qu'un soin ou un boost d'allié utile ») ;
   - garde des écarts assez grands pour que deux niveaux voisins puissent donner des décisions différentes.

   Proposition de départ de l'orchestrateur, à corriger d'après l'étape 1 (noms et valeurs) :

   | Groupe | Niveaux proposés (existants en gras) |
   |---|---|
   | ATTACK | aucune 0, minime 0.2, **appoint 0.4**, secondaire 0.7, **principal 1**, offensive 1.3, acharnee 1.6 |
   | KILL | aucune 0, **faible 0.2**, **normal 0.5**, forte 1, prioritaire 2 |
   | DEFENSE | **indifferent 0**, legere 0.5, **normal 1**, prudente 1.5, craintive 2 |
   | SHIELD | **inclus 0**, bonus 0.25, appuye 0.5, fort 1 |
   | SELF_HEAL | **indifferent 0**, **accessoire 0.5**, normal 1, **prioritaire 2**, vital 3 |
   | ALLY_HEAL | indifferent 0, **accessoire 0.5**, normal 1, **prioritaire 2**, devoue 3 |
   | ALLY_BOOST | indifferent 0, **accessoire 0.5**, normal 1, **prioritaire 1.5**, devoue 2.5 |
   | PROGRESS | immobile 0, lent 0.5, **normal 1.25**, presse 2, fonceur 3 |
   | SURVIVAL | **kamikaze 0**, temeraire 0.5, **important 1**, prudent 2, vitale 4 |
   | ORDER | ignore 1, **suivi 1.5**, discipline 2.5, strict 4 |
   | LEADER_GUARD | egal 1, **favori 1.5**, garde 2.5, exclusif 4 |

   Un groupe peut garder moins de 5 niveaux si l'étape 1 montre que d'autres n'auraient pas de sens ; le dire.
3. **Aucun profil ne change** : Kassbi, son subalterne, Poireautecteur, GrosPoivreau, Psykedeleek, Alcoleek, `DEFAULT_PLAN_WEIGHTS`,
   `BULB_WEIGHTS`. Aucun comportement ne change ; pas de banc de non-régression (le test des profils déclarés en est la garde).
4. **Mesure indicative (facultative, moins d'une heure de banc)** : pour ATTACK seulement, Kassbi avec chaque niveau à la place de
   `principal`, sur le banc de la version 4 (combats de la version 3) : part des tours changés par niveau. Elle dit à l'éleveur si les
   niveaux voisins se distinguent. Outil hors dépôt si besoin : le dire. Si elle dépasse le budget, ne pas la faire et le dire.
5. **Tests** (`tests/profile-levels.test.mjs`) :
   - chaque niveau est un nombre fini ≥ 0, chaque groupe est trié par valeur croissante et a au moins 2 niveaux ;
   - le fichier source lu avec les expressions régulières de HQ (`parseLevels`, recopiées dans le test avec un renvoi à leur origine)
     rend exactement les groupes, niveaux et valeurs du module importé : tout niveau est visible par HQ, avec un commentaire non vide ;
   - les profils déclarés gardent leurs valeurs (test existant, inchangé).
6. **Documents** : en-tête de `WeightLevels.ts` (la règle « un niveau par valeur employée » tombe ; format lu par HQ rappelé) ;
   `docs/strategies.md` (poids des profils : niveaux disponibles, une ligne) ; une ligne dans `ChangeLog.md` (condenser, ne jamais relever
   un budget).

## Commits attendus

- `feat(profil): plus de niveaux nommés pour chaque poids` ; `Stratégie: aucun changement de comportement (aucun profil ne change)`.

## Hors périmètre

- Changer un profil ; calibrer les niveaux en combat ; le code de HQ (dépôt Kassleek-HQ).

## Critères de fin

- Sens de 0 et des niveaux relu (étape 1) ; table finale des niveaux ; tests ; `npm run typecheck` et `npm test` passent ; mesure de
  l'étape 4 ou raison de son absence.
