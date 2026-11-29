---
id: "114"
titre: "Aux tours simulés, le danger de ma case suit la position simulée de l'ennemi"
couloir: FSC
priorite: P2
moteur: fable
reflexion: xhigh
taille: L
depend_de: [113]
parallele_avec_precedente: non
etat: a-faire
---
# 114 · Aux tours simulés, le danger de ma case suit la position simulée de l'ennemi

| | |
|---|---|
| Moteur | **Fable** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente (113) | Non : même couloir. |
| Dépend de | 113 |
| Débloque | 115 |
| Couloir | FSC — Livre et faisceau (`src/Classes/Plannification/Book*.ts`, `CombatBook.ts`, `AllySupport.ts`, `StrengthBoost.ts`) |
| Priorité | P2 — après les premières mesures |
| Taille | L (plusieurs sessions) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Aux tours simulés 2 et 3 le faisceau déplace l'ennemi pour calculer mes tirs, mais lit le danger de ma case sur la carte du tour réel. Donner au danger des tours simulés une source qui suit l'ennemi : sa capacité par distance, que la carte calcule déjà. Commencer par journaliser l'erreur de prévision actuelle.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

### Constat 1 — confirmé avec corrections, gravité moyenne, effort L

Source : vérification « tours-simules », verdict 1 ; constats d'audit : carte-danger-9, faisceau-9, livre-preparation-8, objectifs-en-combat-4.

**Ce qui est établi.** Aux tours simulés 2 et 3, le faisceau déplace chaque ennemi (moveEnemy) pour calculer MES tirs, mais lit le danger de ma case sur la carte du tour réel : dangerAt et partAt ignorent k et la position simulée. Je confirme le défaut de modèle. Je corrige deux points : son ampleur (la prévision est juste dans 78 % des cas comparables, et les dégâts prévus au tour 2 sont sans biais) et les quatre corrections proposées, qui ne traitent pas le cas reproduit.

**Ampleur.** MESURÉ : 18 % des cases comparables sous-estimées, de 100 à 440 points quand cela arrive ; 11 % des tours sont en phase d'approche avec une carte toute à 0. MESURÉ aussi : dégâts du tour 2 sans biais (0,98). L'affirmation de faisceau-9 « la profondeur 3 n'apporte rien au choix du tour 1 » est donc exagérée. DÉDUIT : un plan « attendre puis tirer sans risque » est surévalué d'environ 0,6 x 0,5 x danger réel. SUPPOSÉ : l'effet sur les décisions du tour 1, faute de rejeu.

## Travail demandé

**Pour le constat 1.** Donner au danger des tours simulés une source qui existe hors de mes cases atteignables : la capacité de chaque ennemi par distance, que ThreatMap calcule déjà (`PreparedEnemy.boundByDistance`, ThreatMap.ts:465-496, majorant par distance de tir, plus ses PM).
- Tour k >= 1 : danger(case) = somme, sur les ennemis vivants de l'état, de max(boundByDistance[r]) pour r entre distance - PM et distance + PM, la distance étant prise à la case SIMULÉE de l'ennemi.
- Un ennemi que le modèle ne déplace pas garde sa part exacte de la carte (`KnownDanger.parts`), ligne de vue comprise.
- Le tour 1 garde la carte exacte.
C'est une hypothèse de modèle, sans seuil : conforme à la règle d'or. À documenter dans docs/strategies.md et docs/observation-et-faisceau.md. Avant le code, journaliser à chaque tour l'écart entre le danger prévu pour le tour 2 et le danger réel de la même case au tour suivant.

## Tests de régression attendus

- **Constat 1.** Monde de frozen.mjs : ennemi hors de portée au tour 1 (carte toute à 0), hypothèse « il avance ». L'étape du tour 2 qui finit à 6 cases ou moins de sa case simulée doit avoir un danger > 0 (0 aujourd'hui). Second test : ennemi immobile (`approaching` faux), le danger des tours simulés reste celui de la carte.

## Risques et points d'attention

- **Constat 1.** Le majorant par distance ignore la ligne de vue : à l'intérieur de la portée ennemie, le danger des tours 2 et 3 devient presque uniforme et les abris ne comptent plus. Le faisceau peut alors préférer les suites qui sortent de sa portée (plus de recul). Coût en opérations faible (une lecture de table par ennemi et par case, moins que le balayage des cases connues), mais `stateDanger`, `bestRetreat`, `sceneOf` et la case d'invocation changent de signature. À valider sur des combats de test avant déploiement.

## Fichiers concernés (prévision)

- src/Classes/Plannification/BookBeam.ts
- src/Classes/Plannification/BookPlanner.ts
- src/Classes/Context/ThreatMap.ts (lecture de `boundByDistance`)
- tests/
- docs/strategies.md
- docs/observation-et-faisceau.md

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `feat(journal): erreur de prévision du danger des tours simulés`
- `feat(livre): le danger des tours simulés suit l'ennemi simulé`

## Hors périmètre

- Recalculer une carte de danger par tour simulé : trop cher, écarté.

## Critères de fin

- Le premier commit est livré et mesuré avant le second.
- Lit `ThreatMap.ts` : ne pas intégrer pendant une fiche ENN qui modifie `boundByDistance`.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

LECTURE : src/Classes/Plannification/BookPlanner.ts:309-310 (`dangerAt: (cell) => ...`, k et état non lus), BookBeam.ts:1754 (ennemi déplacé), BookEnemyModel.ts:95-113 (case connue la plus proche, par position absolue). Aucune garde ailleurs.
SCRIPT sur dist (frozen.mjs) : ennemi à 16 cases qui avance de 5 PM, danger réel 100 à 6 cases ou moins. Tour 2 simulé : je finis à 6 cases de l'ennemi simulé, danger retenu 0. Tour 3 : à 1 case, danger retenu 0.
JOURNAUX (lookahead.py, Kassbi, 9 versions de 201cbee à c7da0ca, 829 paires de tours consécutifs) :
- mesure à case identique (case finale du tour 2 simulé retrouvée dans les étapes du tour suivant, 267 cas) : exact à 1 point près 209 fois (78 %), sous-estimé 49 fois (18 %), surestimé 9 fois ; quand le prévu vaut 0 (187 cas), le réel est positif 22 fois, 178 en moyenne. L'échantillon est biaisé vers les cases peu dangereuses (ce sont celles que le faisceau a gardées) : le taux réel de sous-estimation est sans doute plus haut ;
- relevé de l'auditeur refait : 484 étapes de tour 2 prévues à danger 0, le tour suivant finit à danger positif 128 fois (26 %, 167 en moyenne ; l'auditeur : 29 % sur 202). Ce relevé mêle l'erreur de modèle et un choix volontaire ;
- prévision tir / pas de tir du tour 2 fausse 210 fois sur 829 (25 % ; l'auditeur : 27 %), mais les dégâts prévus au tour 2 valent 75 243 contre 73 403 réels (0,98).
PROPOSITIONS : les quatre lisent des cases CONNUES du tour 1 (translation de la case, ou table par distance bâtie sur ces cases). Quand l'ennemi est hors de portée, la carte du tour est toute à 0 et toute fonction de ces cases reste à 0. C'est le cas du scénario reproduit et du combat 55085491 tour 1 cité par l'auditeur (« danger max 0.0 », puis 379,6 au tour suivant). zero_map.py : 94 paires sur 829 (11 %) ont une carte nulle au tour T et du danger au tour T+1 ; un tir était prévu au tour 2 dans 70 d'entre elles.

</details>
