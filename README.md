# LeekWars - Kassbi

Sources de l'IA **Kassbi** pour [Leek Wars](https://leekwars.com) (`src/`, TypeScript), déployées par `scripts/deploy/` (Node).
Les combats sont archivés par l'app Kass'leek HQ ; `scripts/fights/` les copie en local et les résume.

- Stratégie en vigueur : [docs/strategies.md](docs/strategies.md)
- Observation du tour, faisceau et exécution : [docs/observation-et-faisceau.md](docs/observation-et-faisceau.md)
- Versions : [ChangeLog.md](ChangeLog.md)
- Déploiement et copie des combats : [Versions et combats](#versions-et-combats)

## Fonctionnement d'un tour

Point d'entrée : `turn()` dans [`src/Main/Kassbi_Book.ts`](src/Main/Kassbi_Book.ts) (stratégie principale : livre de combos).

1. **Observer** (`observeTurn`, `src/Brain/TurnObservation.ts`) : l'IA met à jour ce qu'elle sait des ennemis, les cases que
   chacun peut atteindre et le danger de chacune de mes cases.
2. **Chercher un plan** : le livre (`planWithBook`) imagine jusqu'à trois tours d'affilée et garde la meilleure suite. S'il ne
   rend aucun plan, le repli gelé (`planAct`) joue à sa place ; il n'évolue pas.
3. **Exécuter** : le plan est écrit en entier au journal avant la première action, puis chaque action est revérifiée auprès
   du jeu. Une puce refusée est sautée. Aucun second plan n'est cherché en cours de route.
4. **Finir le tour** : arme équipée si besoin, paroles, ordre de l'équipe si je suis le chef, puis la ligne `Operations:`.

Les décisions, les seuils et leurs limites sont décrits dans [docs/strategies.md](docs/strategies.md).

## Structure du code

| Dossier | Rôle |
|---|---|
| `src/Main/` | Un fichier par poireau (`<Nom>_Book.ts`), par tourelle d'équipe (`Tourelle_<compte>.ts`), et les IA à inscrire au tournoi d'IA (`Tournoi_Book.ts` et `TournoiAdaptatif_Book.ts`, un profil par rôle du poireau imposé ; la seconde le corrige à chaque tour). Chaque fichier déclare le profil du poireau, celui de ses bulbes et son récit, puis confie le tour à `Brain/BookTurn.ts`. Tous jouent le même livre ; seuls les poids et le récit changent. |
| `src/Tests/` | IA de test (`Test_Offensif.ts`, `Test_Soigneur.ts`…) : le même livre avec un profil typé. HQ les propose pour les combats de test. Elles ne sont jamais assignées à un poireau en combat classé. |
| `src/Hook/` | Hooks du jeu, appelés avant et après le combat : ils tiennent les mémoires entre combats. |
| `src/Brain/` | Le déroulé du tour : observation (`TurnObservation.ts`), tour du livre (`BookTurn.ts`), repli gelé (`planAct`), arme du premier tour, mémoires entre combats (`FoeMemory.ts`, `FightRecord.ts`). |
| `src/Team/` | Le jeu en équipe : élection du chef (`TeamRoles.ts`), ordres (`TeamOrders.ts`), messages (`TeamChannel.ts`), profils annoncés (`TeamProfiles.ts`), défense de la base, tour d'un bulbe (`BulbTurn.ts`), objectif tiré d'un ordre (`BulbObjectives.ts`), noms des bulbes (`BulbNames.ts`). |
| `src/Classes/Context/` | Ce que l'IA sait du combat : mémoire de l'adversaire (`EnemyMemory.ts`), cases atteignables (`ReachableCells.ts`), carte de danger (`ThreatMap.ts` et ses modules `Threat*.ts`), cibles (`Targets.ts`), coffres, suivi des tours passifs. |
| `src/Classes/Plannification/` | Le livre : table de combos (`CombatBook.ts`, `BookItem.ts`), recherche en faisceau (`BookBeam.ts` et ses modules `Beam*.ts`), score (`BookObjective.ts`), préparation et plan (`BookPlanner.ts`), invocation (`BookSummon*.ts`), budgets (`BookBudget.ts`). S'y trouvent aussi le repli gelé (`Tactical*.ts`, `ReservePlan.ts`) et l'exécution du plan (`TacticalExecution.ts`). Un fichier fait au plus 50 Ko. |
| `src/Toolbox/` | Journalisation par contexte, marques sur le terrain, constantes, rapports d'erreur et mesure d'opérations, paroles |
| `tests/` | Tests Node (`*.test.mjs`) sur des mondes simulés ; ils importent `dist/` |
| `types/` | `leekwars.d.ts` : sous-ensemble local de l'API du jeu |
| `scripts/` | Outils du dépôt : déploiement sur Leek Wars (`deploy/`), copie et résumé des combats de HQ (`fights/`), tickets de HQ, bancs, message de commit, agents |
| `data/` | `publications.json` (une entrée par déploiement, suivi par Git, lu par HQ) ; `compatibilite.json` (effets, armes et puces que l'IA sait jouer, suivi par Git, lu par HQ) ; copie des combats `hq-fights/` et `resume.md`, non suivis |

Chaque fichier `.ts` commence par `// @version:5.8` (version du langage) puis `// file version: N`, à incrémenter
à chaque modification.

## Commandes

Depuis la racine du dépôt :

```powershell
npm install
npm run hooks:install # une fois : modèle et contrôle du message de commit
npm test # construit dist/ puis lance tous les tests
npm run test:only -- tests/tactical-planner.test.mjs # construit puis lance les tests ciblés
npm run typecheck
npm run deploy -- --dry-run # plan du déploiement (créer, mettre à jour, inchangé, supprimer), sans écriture
npm run bench -- --from <commit A> --to <commit B> # rejoue les combats copiés de HQ : où la décision change (scripts/bench/bench.mjs)
npm run bench:ops -- --build <commit> # coût en opérations modélisé des tours copiés de HQ, par phase (scripts/bench/ops.mjs)
npm run bench:exact -- --from <A> --to <B> # mêmes décisions sans plafond ? coût par phase (--functions : par fonction)
node scripts/bench/rejeu-tour.mjs --fight <id> --turns 3,7 --ref <sha|tag> # décision jouée contre décision rejouée, JSON pour HQ (workflow « Rejeu d'un tour » : toujours le HEAD du run)
npm run fights:copy -- --since <date> # copie depuis HQ, non commitée (data/hq-fights/), seulement ce qui manque
npm run fights:summary # réécrit data/resume.md (non suivi) ; -- --fight <id> --turns : un combat tour par tour
npm run compat # réécrit data/compatibilite.json en sondant dist/ (scripts/compat/) ; -- --check : à jour ?
npm run conseil -- --poireau <id|nom> --objet <nom> [--retire <nom>] # contrôle un conseil d'équipement (état relu, obtenable, place, comparaison)
python scripts/bench/temps/chrono.py --help # temps réel d'une IA en combat de test (délai de génération), TS ou LeekScript
```

Bancs et résumé lisent la copie de HQ : `KASSBI_FIGHTS=<dossier>` si posée, sinon `data/hq-fights` (vide : lancer
`npm run fights:copy`, GET seulement, jeton injecté par le proxy d'une session Claude Code ; Node : `NODE_USE_ENV_PROXY=1`).
Les tests lisent leurs combats dans `tests/fixtures/fights/` (`tests/helpers/fixture-fights.mjs`).
Le pilotage manuel passe par l'app Kass'leek HQ, qui lance les workflows décrits plus bas. Ne commitez jamais de mot de
passe ni de clé API : les identifiants Leek Wars sont des secrets du dépôt GitHub.

## Versions et combats

Le déploiement enregistre le message du commit publié comme **version de la stratégie** (`data/publications.json`, lu par HQ).
Un commit qui modifie `src/**/*.ts` porte donc une ligne `Stratégie:` (effet attendu en combat, valeurs avant et
après) et une ligne `Tests:` ; le hook `commit-msg` le vérifie (modèle : [.gitmessage](.gitmessage)).

Déploiement depuis GitHub : le workflow « Déploiement Leek Wars » (lancement manuel sur la branche par défaut, ou tag
`leek-*` poussé) lance les tests puis `npm run deploy` (`scripts/deploy/push.mjs` : compte principal puis comptes de `LEEKWARS_ACCOUNTS`,
`DEPLOYED.ts` à la racine des IA du site ; `Brain/`, `Classes/`, `Team/` et `Toolbox/` partent compilés en `.js` (liste : `scripts/deploy/compilation.json`, lue aussi par HQ), car le serveur transpile le TypeScript sous l'horloge du combat ; entrées `Main/`, `Tests/`, `Hook/` en `.ts`) et pose le tag `leek-*` du déploiement ; secrets et options en tête de
`.github/workflows/deploy-leek.yml`.

Le workflow « Ticket automatique » applique, teste, pousse sur la branche par défaut et déploie les tickets « profil » et
« repliques » que l'éleveur ouvre depuis HQ (bloc ```kassleek, contrat dans `scripts/tickets/ticket.mjs`) ; avec le secret
`HQ_TICKET_DEPLOY_TOKEN`, le commit poussé reçoit le statut `tickets/tests` (permission `statuses: write`) et HQ décide qui
déploie (`scripts/tickets/deploiement.mjs`).
HQ archive les combats toutes les 2 h ; `npm run fights:copy` les copie, non commités, et `npm run fights:summary` en tire
`data/resume.md` (non suivi) : la matière de l'analyse des défaites.

## Aide au développement

Trois agents assistent le développement : un **développeur** (code et coût en opérations), un **testeur** (peu de
tests, ciblés) et un **stratège** (analyse des combats, alternatives proposées au développeur). Leurs
règles, leurs skills et les hooks sont décrits dans [CLAUDE.md](CLAUDE.md) et `.claude/`.

Les agents Copilot de `.github/agents/` sont générés à partir de `.claude/` : ne les modifiez pas à la main,
lancez `npm run agents:sync`.

## Documentation

Ce README (fonctionnement et structure), [docs/strategies.md](docs/strategies.md) (stratégie en vigueur) et son annexe
[docs/repli-gele.md](docs/repli-gele.md) (repli gelé),
[docs/observation-et-faisceau.md](docs/observation-et-faisceau.md) (observation du tour, journal, faisceau,
exécution : mis à jour à chaque changement de ces parties), [docs/avant-de-juger.md](docs/avant-de-juger.md) (juger une
décision, lire le journal ; lue par la revue de HQ), [docs/paliers-entraves-et-buffs.md](docs/paliers-entraves-et-buffs.md)
(magie ou science qu'il faut pour ôter ou donner 1, 2, 3 PT ou PM, généré par `npm run paliers`) et [ChangeLog.md](ChangeLog.md) (une ligne par version).
Tout le reste est dans le code et dans `git log`.
