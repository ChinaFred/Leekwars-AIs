---
id: "156"
titre: "Fin du combat au tour 64 : le faisceau s'arrête au dernier tour et note la feuille sur l'issue (victoire, nul, mort)"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: L
depend_de: [150, 152, 153]
parallele_avec_precedente: oui
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 156 · Fin du combat au tour 64 : le faisceau s'arrête au dernier tour et note la feuille sur l'issue (victoire, nul, mort)

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Oui : la 155 (repli, sortie) et la 157 (trop d'ennemis) travaillent en même temps ; garder ici des changements séparés. |
| Dépend de | 150 (chance de mourir), 152, 153 (version 2) |
| Couloir | FSC — livre et faisceau |
| Priorité | P1 (question 38 : « Oui vas-y » ; faille F1 de l'analyse de la version 2) |
| Taille | L |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite par l'orchestrateur le 4 décembre 2026 sur l'analyse de la version 2 (agent
`stratege`, faille F1, `refactoring/ORCHESTRATION.md`), sans relecture complète du code par un tiers : relire chaque emplacement cité. Pas de
déploiement sans l'accord de l'éleveur : présenter le banc.

## Ce qui est établi

- **Règle du jeu (mesuré)** : le combat 55352226 dure 64 tours et finit nul (`winner` 0) alors que Kassbi a 724 PV et Bulbiwan 181 au début
  du dernier tour : au tour 64, c'est un nul quels que soient les PV. Le moteur : `State.MAX_TURNS` = 64 (commentaire de `BookTurn.ts`).
  À établir à la lecture du moteur (leek-wars-generator) : un ennemi qui joue après moi dans le tour 64 joue-t-il encore ?
- **Code (vérifié par l'orchestrateur)** : `Fight.MAX_TURNS` n'est lu que par `fightMaxTurns()` (`BookTurn.ts`) pour le budget du journal
  (`Logger.openJournalTurn`) ; rien dans `src/Classes/Plannification/` ne le lit. `runBeam` (`BookBeam.ts`) simule `BEAM_DEPTH` = 3 tours
  (`BeamTypes.ts`) quel que soit le tour : à 55352226 T64, le faisceau note un 2e tour `[195>177 spark+spark+spark dmg 27.7 … s 41.6 won]`.
- **Effets mesurés par le stratège (version 2)** :
  - 55352226 (nul, attendu 0,66) : T60 à T62, Kassbi à 624–785 PV sur 801 emploie 17 PT sur 32 et n'inflige rien (T62 : `TP 0/12`,
    `[177>177 - dmg 0.0 … s 0.0]`) ; Bulbiwan remonte de 4 à 251 PV et finit à 7 PV. Même schéma en J9.2 : 55324910 T59 et T62.
  - 55352272 (défaite contre Torseur) : T56, GrosPoivreau (738/738) choisit `[580>580 destroyer+stalactite dmg 453.5 … danger 477 s 293.8]`
    (faisceau à 2 niveaux) contre Torseur à 2 480 PV sur 2 586 ; mort T60, Torseur à 1 321 PV. 55352276 : même fin.
- **Modèle existant à réutiliser** : chance de mourir mesurée (fiche 150 : `LEEK_DEATH`, `BULB_DEATH`, `deathChance` dans `BookObjective.ts`,
  lue par `BeamFacts.ts`) ; poids `kill` et coût `survival` de l'objectif ; soin et vitalité ennemis appris (fiche 149).
- **Taille** : `BookPlanner.ts` 48,4 Ko, `BeamTypes.ts` 49,4 Ko ; limite 50 000 octets testée : nouveau fichier pour le calcul de fin.

## Travail demandé

1. **Mesurer d'abord** sur l'archive (J9 à version 2) : combats qui atteignent le tour 55 ; issue ; PV des deux camps ; pour chaque tour à
   partir de 55, dégâts attendus cumulés jusqu'au tour 64 rapportés aux PV de l'ennemi (soin appris retranché) contre mise à mort réelle :
   en tirer une courbe de chance de tuer (même forme que `LEEK_DEATH`), avec effectifs.
2. **Horizon borné** : le faisceau ne simule aucun tour au-delà du tour 64 (profondeur = min(`BEAM_DEPTH`, tours restants)) ; la phase
   ennemie qui suit mon tour 64 ne compte que les ennemis qui jouent encore après moi (selon la règle du moteur lue à l'étape 1).
3. **Feuille de fin** : quand l'horizon atteint le tour 64, la feuille vaut l'issue avec les poids existants : mise à mort (et victoire)
   au poids `kill` × chance de tuer de l'étape 1 ; dégâts sans mise à mort : 0 ; ma mort : chance × coût `survival` (fiche 150) ; danger
   sans mort : 0. Aucun seuil.
4. **Avant que l'horizon atteigne la fin** (à décider sur la mesure de l'étape 1, et dire si c'est gardé) : crédit des dégâts × chance de
   finir l'ennemi dans les tours restants (vaut 1 tôt dans le combat : aucune décision ne change avant la fin).
5. **Journal** : une ligne bon marché (contexte PLANNING) quand l'horizon est borné : tours restants, chance de tuer retenue. Mettre à jour
   `docs/observation-et-faisceau.md` et `docs/strategies.md`.
6. **Ne pas régresser** : 131 (55154104 T10), 140, 150, 152, 154. Banc sur la version 2 (combats archivés de `4dde5ee`) et sur `d4edf84` :
   tours changés (attendu : seulement près de la fin si l'étape 4 n'est pas gardée), PT employés dans les 4 derniers tours ; coût par `bench:ops`.
7. Tests : état de 55352226 T62 : aucune étape après le tour 64 et un plan qui dépense ses PT en dégâts sur Bulbiwan (échoue aujourd'hui) ;
   état de T64 : pas de 2e tour, pas de danger après la fin ; état de 55352272 T56 : destroyer+stalactite (danger 477) n'est plus retenu ;
   garde : un tour 10 ordinaire inchangé.

## Commits attendus

- `feat(livre): le faisceau s'arrête au tour 64 et note l'issue du combat`
- `feat(livre): dégâts crédités selon la chance de finir avant la fin` (seulement si l'étape 4 est gardée)

Documents : `docs/strategies.md`, `docs/observation-et-faisceau.md`, une ligne par commit dans `ChangeLog.md` (condenser d'anciennes lignes,
ne jamais relever un budget).

## Hors périmètre

- Le repli gelé (`planAct`) ; les combats d'une autre durée que celle lue sur `Fight.MAX_TURNS` (la lire, ne pas l'écrire en dur au-delà du
  repli `MAX_TURNS_FALLBACK`).

## Critères de fin

- Courbe de l'étape 1 avec effectifs et étiquettes ; tests ; banc et coût ; `npm run typecheck` et `npm test` passent ; présenter le banc.
- Indicateurs en combat : nuls où l'ennemi finit sous 30 % de ses PV et nous au-dessus de 60 % (version 2 : 1 nul sur 3) ; défaites après le
  tour 55 (version 2 : 2 sur 12) ; PT inutilisés dans les 4 derniers tours.
