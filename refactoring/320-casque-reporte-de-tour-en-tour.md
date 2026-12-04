---
id: "320"
titre: "Casque reporté de tour en tour : chaque phase couverte par une protection est notée au danger de son propre tour"
couloir: FSC
priorite: P1
moteur: opus
reflexion: xhigh
taille: M
depend_de: [146, 150, 153, 317, 318]
parallele_avec_precedente: oui
autres_couloirs: [EQP]
decision_eleveur: prise
etat: a-faire
---
# 320 · Casque reporté de tour en tour : chaque phase couverte par une protection est notée au danger de son propre tour

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente | Oui : part de la version 9 ; touche `AllyGuard.ts`, `BeamVariants.ts`, peut-être `BulbObjectives.ts`, que ni la 162 ni la 163 ne touchent. |
| Dépend de | 146 (protections sur autrui), 150 (mort d'un bulbe), 153 (aides apprises), 317, 318 (aides aux tours simulés) |
| Couloir | FSC — livre et faisceau (bulbes : EQP) |
| Priorité | P1 (analyse de la version 9 par l'orchestrateur ; décision de l'éleveur du 4 décembre : « lance les trois ») |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`, puis la fiche 318 (faite) pour ses mesures. Fiche écrite par l'orchestrateur le
4 décembre 2026 ; chiffres et emplacements relus par l'orchestrateur. Pas de déploiement sans l'accord de l'éleveur.

## Ce qui est établi

- **La 318 a atteint son but** (mesuré par l'orchestrateur, journaux des 20 combats de fermier et 5 de Kassbi de la version 9, `38834d2`) :
  casques sur soi 3,5 % des tours de bulbe en fermier (version 2 : 7,9 %), 5,5 % avec Kassbi (version 3 : 8,0 %) ; casques sur un allié
  23,1 % en fermier (version 2 : 16,9 %).
- **Défaut nouveau (mesuré, même source)** : sur 492 tours de bulbe, 27 séries d'au moins 2 tours vides de suite où le bulbe note
  `[Book] later aids: T+1 protect:helmet>#…` sans jamais poser le casque (20 de 2 tours, 5 de 3, 1 de 4, 1 de 5), et 51 tours isolés. 35 tours
  vides alors que l'objectif d'équipe du bulbe (`[Team] objective`) est un casque tout de suite. Bulbes du fermier : aides prévues lancées comme
  prévu 29, pas lancées 46, même item sur une autre cible ou sur soi 23 (26 en fin de combat).
- **Exemple** : 55375835, bulbe #7 (rocky_bulb de GrosPoivreau), tours de bulbe 1 à 5 (actions 11, 75, 142, 206, 278). Au 2e :
  `objective #7: protect:helmet #1 value 141.2`, `chosen: [286>286 - dmg 0.0 … danger 78 s 2.5]`,
  `later aids: T+1 protect:helmet>#1 141.2 x0.39`. Même schéma aux 3e et 4e, rien au 5e. fight.json : le bulbe ne lance aucune puce pendant
  ces tours.
- **Code (relu par l'orchestrateur)** : `guardCredit` (`src/Classes/Plannification/AllyGuard.ts` l. 163) note chaque phase couverte
  `t = 1 … phases` avec un seul `danger`, celui de la case de l'allié **au tour du lancer**. Aux tours simulés (fiche 318,
  `BeamVariants.ts` l. 81 à 107), une protection prévue au tour suivant lit le danger de ce tour-là. Un casque posé maintenant, qui couvre
  aussi la phase du tour suivant, est donc crédité au danger présent pour ses deux phases ; reporté, il est crédité au danger (plus fort) du
  tour suivant. C'était le reste ouvert à l'intégration de la 318.
- **Hypothèse (à vérifier en premier)** : ce biais fait gagner le report à chaque tour. Autres causes possibles : le même casque déjà posé sur
  la cible (`replaced` dans `guardCredit`), la cible hors de portée au tour présent, un autre bulbe qui pose le casque avant.

## Travail demandé

1. **Mesurer d'abord** sur les combats de la version 9 (tours de bulbe et de poireau ; outil hors dépôt si besoin, le banc ne rapporte pas les
   tours de bulbe : le dire) : pour chaque tour vide avec une protection notée au tour suivant, la cause, parmi (a) le crédit du lancer
   présent noté au danger présent pour une phase qui tombe au tour suivant, (b) le même item déjà posé sur la cible, (c) cible hors de portée,
   (d) autre. Valeurs au modèle du lancer présent et du report.
2. **Si (a) domine** : `guardCredit` note chaque phase couverte au danger de l'allié de **son** tour : la phase `t` au danger que le faisceau
   a pour cet allié au tour simulé correspondant (et au-delà du dernier tour simulé, la règle actuelle), au tour joué comme aux tours simulés.
   Même règle pour soins et vie max si elles passent par la même boucle. Aucun seuil, aucune règle sur un item nommé (le casque n'est qu'un
   exemple). Garde de budget seulement chiffrée, coupure en clair (`COUPURE`).
3. **Si une autre cause domine** : ne pas changer `guardCredit` à l'aveugle ; décrire la cause, proposer la correction dans « non_fait » et
   « questions ».
4. **Journal** : la ligne `[Book] later aids` reste ; si le danger par phase change le crédit, une forme bon marché qui le montre. Mettre à
   jour `docs/strategies.md` et `docs/observation-et-faisceau.md`.
5. **Ne pas régresser** : 146, 150, 153, 308, 312, 317, 318. Banc sur la version 9 (`--from 38834d2`), la version 3 (`1a77a01`) et la
   version 2 (`4dde5ee`) : tours changés (tours de bulbe compris, outil hors dépôt si besoin : le dire) ; séries de tours vides avec une
   protection reportée (version 9 : 27 séries de 2 tours ou plus) ; casques sur soi ; casques et soins sur le chef ; coût (tours de bulbe :
   version 9 médiane 3,0 M en fermier contre 1,5 M en version 2, cause non isolée : ne pas l'aggraver, le chiffrer).
6. **Tests** :
   - Un bulbe au tour vide, casque prêt, chef menacé au tour présent et davantage au tour suivant, casque qui couvre les deux phases : le
     casque est posé maintenant plutôt que reporté. Échoue aujourd'hui (si la mesure confirme (a)).
   - Garde : chef menacé seulement au-delà de la durée du casque posé maintenant : le report reste permis.

## Commits attendus

- `fix(livre): chaque phase d'une protection au danger de son tour` (ou le titre qui décrit la cause réelle trouvée à l'étape 1).

Documents : `docs/strategies.md`, `docs/observation-et-faisceau.md`, une ligne dans `ChangeLog.md` (condenser, ne jamais relever un budget).

## Hors périmètre

- Le repli gelé ; le bulbe simulé (`playSimBulb`) ; la part servie apprise (fiche 153) ; la prévision des boucliers ennemis (autre fiche).

## Critères de fin

- Chiffres de l'étape 1 avec étiquette ; cause retenue et pourquoi ; tests ; banc et coût ; `npm run typecheck` et `npm test` passent ;
  présenter le banc.
- Indicateurs en combat : séries de tours vides avec une protection reportée (version 9 : 27 sur 492 tours de bulbe) ; aides prévues lancées
  comme prévu (fermier : 29 sur 98 hors fin de combat) ; casques sur soi (fermier 3,5 %) ; PV perdus par le chef au tour suivant.
