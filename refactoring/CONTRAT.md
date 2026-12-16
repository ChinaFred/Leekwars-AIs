# Contrat commun à toutes les fiches

À lire une fois avant d'exécuter une fiche de `refactoring/`. La fiche dit quoi faire ; ce contrat dit comment.
Les règles du dépôt (`CLAUDE.md`) s'appliquent toujours ; ce contrat ne répète que ce qui pèse sur ce plan.

## 1. Ce qui tranche une décision

- **Règle d'or.** Une décision tactique est tranchée par le score du faisceau. Une correction améliore le modèle que le score lit
  (dégâts, danger, durée d'un effet, valeur d'une action) ou l'ensemble des candidats que le faisceau examine. Elle n'ajoute jamais
  une règle à seuil posée à côté du score (« si PV < x alors… », « pas de boost quand… »).
- **Repli gelé.** `planAct` (`TacticalPlanner.ts`, `ReservePlan.ts`, `TacticalScore.ts`, `TacticalNextTurn.ts`,
  `TacticalStagnation.ts`) ne reçoit que des corrections de bug et des baisses de coût à résultat identique. Aucune évolution.
- **Équipement générique** (décision de l'éleveur, 30 novembre 2026). L'équipement change souvent d'un combat à l'autre : le
  code lit les caractéristiques des items (`features`, effets, cibles, modificateurs) et doit être exact pour tout item du jeu.
  Ne jamais reporter ni simplifier une correction au motif que l'équipement actuel ne l'exerce pas.
- **Si la fiche contredit le code**, ou si une étape demandée revient à poser un seuil : s'arrêter, le dire, proposer la version
  conforme. Ne pas « faire au mieux ».
- Les numéros de ligne des fiches valent pour le commit `791ed05`. Après les premières fiches d'un couloir ils auront bougé :
  retrouver chaque endroit par le nom de la fonction ou de la constante, pas par le numéro.
- Une fiche qui porte `decision_eleveur: oui` a une section « À trancher par l'éleveur ». Sans réponse, suivre la lecture écrite
  dans « Travail demandé », le dire, et ne rien faire d'irréversible sur ce point.

## 2. Ne jamais présenter une hypothèse comme un fait

Chaque chiffre de la réponse porte une des trois étiquettes : **mesuré** (journal de combat, test, banc), **déduit** (calcul à
partir d'une source citée), **supposé**. Un coût en opérations ne s'invente pas : il se lit dans une ligne `[Book] ops`,
`[Observe] ops`, `[Bulb] ops`, `Operations:`, ou se calcule avec l'outil de la fiche 05. Une phase sous 5 % du tour ne s'optimise pas.
Les fiches disent parfois **modélisé** : c'est un chiffre déduit du modèle de coût de l'étude (coûts natifs officiels + 0,6 par
nœud d'expression). L'outil existe depuis la fiche 05 : `npm run bench:ops`. Mesuré sur 590 tours de la version `7ed890c`, il
sous-estime les opérations d'environ 10 % (rapport médian 0,906), et non de 1 à 3 % comme l'étude l'annonçait. Un gain « modélisé »
d'une fiche est donc un ordre de grandeur : le refaire avec l'outil, et donner l'écart.
Hors combat, sans cet outil, donner des compteurs de test (unités de travail, lectures d'accesseurs), pas des opérations.

Les chiffres des fiches viennent d'une archive où **aucun combat ne porte le code actuel** (dernière version archivée : `2f97ffa`).
Un gain « en combat » est donc supposé tant que la fiche 01 n'a pas fourni de combats de la version courante.

## 3. Travailler à plusieurs sans se gêner

- Un agent = un répertoire de travail (`git worktree`) = une branche `refactoring/<id>-<slug>` partie de la branche d'intégration
  que l'orchestrateur indique. `npm test` et `npm run build` effacent `dist/` : jamais deux agents dans le même répertoire.
- Un couloir (FSC, ENN, EQP, REP) traite une fiche à la fois ; les couloirs avancent en parallèle. Les fiches 02 et 06 passent
  avant tous les couloirs. `depend_de` liste les vrais préalables ; `autres_couloirs` dit quels autres couloirs la fiche touche.
- L'intégration est faite une fiche à la fois : rebase sur la branche d'intégration, puis `npm run typecheck` et `npm test` complets.
  Une fiche n'est finie que verte sur la branche d'intégration.
- Conflits attendus, et leur règle :
  - `// file version: N` : prendre le plus grand des deux, plus un ;
  - `ChangeLog.md` : garder les deux lignes, la plus récente en haut ;
  - `docs/strategies.md` : garder les deux apports ; chaque fiche ne modifie que la section de son domaine. Après la fiche 06,
    les numéros de ligne de ce document cités par les fiches ne valent plus : retrouver la phrase par son contenu ;
  - valeurs figées de tests (`tests/book-beam-equivalence.test.mjs`, `tests/threat-map-equivalence.test.mjs`) : les régénérer
    après le rebase, et dire dans le commit lesquelles ont changé et pourquoi.
- Une fiche qui touche un fichier d'un autre couloir le dit en « Critères de fin » : ne pas l'intégrer pendant qu'une fiche de cet
  autre couloir est en cours d'intégration.
- Jamais de fusion dans `Master`, de PUSH Garden ni de déploiement sur Leek Wars : ces trois gestes appartiennent à l'éleveur.

## 4. Un commit, un changement

- Un commit = un seul changement de stratégie. Une fiche à plusieurs correctifs donne plusieurs commits, dans l'ordre indiqué.
- Format : `type(portée): description` (72 caractères au plus), puis `Pourquoi :`, `Version:` (une phrase pour un humain),
  `Stratégie:` (effet attendu, valeurs avant et après, ou « aucun changement de comportement »), `Tests:`. Voir `.gitmessage`.
- Chaque fichier `.ts` modifié : `// file version: N` incrémenté. `// @version:5.8` ne change jamais.
- Un commit de performance qui baisse les opérations n'est pas « sans changement de comportement » : moins d'opérations ouvre
  plus souvent le 3e tour simulé. Le dire dans `Stratégie:`.

## 5. Tests

- Tout changement de seuil, de condition ou d'ordre a un test qui échoue sans lui. Écrire le test d'abord, le voir échouer.
- Ne pas modifier un test pour le faire passer. Si le comportement attendu change (c'est le cas de plusieurs fiches, qui le
  disent), réécrire le test en gardant son intention, et le signaler.
- `npm run test:only -- tests/<fichier>.test.mjs` pendant le travail ; `npm run typecheck` et `npm test` avant de rendre la main.
  Les tests importent `dist/` : un `node --test` direct peut tester du code périmé.
- Un changement exact (performance, refactor) prouve l'équivalence : mêmes sorties sur des mondes aléatoires, à travail égal.

## 6. Documents

- Un changement de seuil, de condition ou d'ordre met à jour `docs/strategies.md` dans le même commit.
- Les documents de `docs/` et le README décrivent ce qui est en place, en phrases claires : ne jamais y citer un numéro de fiche,
  une version, une PR ni une mesure (skill `doc-light`). Le numéro de la fiche va dans le message du commit.
- Un changement de l'observation, du journal, du faisceau ou de l'exécution met à jour `docs/observation-et-faisceau.md`.
- `ChangeLog.md` : une ligne par version. Budgets de taille vérifiés au commit (`scripts/check-doc-budget.mjs`) : condenser, ne pas
  relever le budget.
- Aucun nouveau fichier de rapport, de notes ou de sortie de tests. La seule écriture permise dans `refactoring/` est la mise à
  jour de l'état de sa propre fiche (`etat: a-faire | en-cours | fait | abandonnee`) et de la ligne correspondante de `README.md`.

## 7. Sources de vérité sur le jeu

- `types/leekwars.d.ts` est un sous-ensemble local : vérifier une fonction absente dans la source officielle avant de s'en servir,
  puis l'ajouter au fichier de types.
- Moteur officiel, lisible par GET :
  `https://raw.githubusercontent.com/leek-wars/leek-wars-generator/master/src/main/java/com/leekwars/generator/<chemin>.java`
  (le pont JavaScript est sous `src/main/resources/polyglot/objects.js`).
- Coût officiel de chaque fonction : `https://leekwars.com/api/function/get-all` (champ `operations`).
- Vers `leekwars.com` : lectures seules. Aucun combat lancé, aucune IA envoyée.
- Ne jamais ouvrir `LWGarden/src/config.json`. Aucun secret dans un fichier, un journal ou un message.

## 8. Faits du moteur établis par l'étude (source : moteur officiel, relu)

| Sujet | Fait |
|---|---|
| Dégâts | `d = (base + jet × écart) × (1 + max(0, force)/100) × zone × critique (1,3) × (1 + puissance/100)`, puis `d −= d × relatif/100 + absolu`, plancher 0, arrondi. Un seul jet par tir. |
| Bouclier | Retiré à **chaque coup**, jamais consommé. Une vulnérabilité est un bouclier négatif. |
| Durée d'un effet | Un effet perd un tour au **début du tour de son lanceur** et disparaît à 0. |
| Ordre de jeu | Équipes alternées, tri par fréquence décroissante. Un bulbe joue juste après son invocateur. En N contre N, un ennemi joue entre deux alliés. |
| PT et PM d'un autre | Hors de son tour, `tp` et `mp` d'une entité sont ses totaux courants, pas ses restes. |
| Recharge d'une puce | `chip.currentCooldown` vaut pour l'entité qui joue ; `chip.currentCooldownOf(entité)` pour une autre (30 opérations). Lue hors de son tour, une valeur ≤ 1 veut dire « prête à son prochain tour ». Une recharge d'équipe (invocation) se décompte à la manche. |
| Messages | `sendAll` : 40 opérations, émetteur exclu. `getMessages` : 100 + 100 par message, à la charge du lecteur. Un message est effacé à la fin du tour de son destinataire. `Message.Type.CUSTOM` = 13. |
| Opérations | `System.operations` = opérations hôte (fonctions du jeu, accesseurs) + 0,6 par nœud d'expression JavaScript. Les accesseurs de l'API (`cell.x`, `weapon.minRange`, `chip.features`…) sont facturés à chaque accès. |
| Tour d'un bulbe | Le bulbe exécute le module de son invocateur. Son compteur garde les opérations hôte de l'invocateur et des bulbes précédents de la manche ; les instructions JavaScript repartent de zéro ; le maximum est celui de l'invocateur. |
| Divers | `say` coûte 1 PT. Étincelle : portée 0 à 10, sans ligne de vue. Le combat s'arrête dès qu'une seule équipe vit. |

## 9. Ce que l'agent rend

Dans sa réponse finale, pas dans un fichier :

1. les commits (empreinte courte, sujet), dans l'ordre ;
2. les tests écrits, et la preuve qu'ils échouent sans le changement ;
3. les validations exécutées et leur résultat exact (jamais « devrait passer ») ;
4. chaque chiffre avec son étiquette : mesuré, déduit, supposé ;
5. ce qui n'a pas été fait, et pourquoi ;
6. ce qu'il faut regarder dans les prochains combats pour valider (indicateur, valeur avant).
