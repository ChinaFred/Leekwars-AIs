# LeekWars - Kassbi

Sources de l'IA **Kassbi** pour [Leek Wars](https://leekwars.com) (`src/`, TypeScript), déployées par `scripts/deploy/` (Node).
Les combats sont archivés par l'app Kass'leek HQ ; `scripts/fights/` les copie en local et les résume.

- Stratégie en vigueur : [docs/strategies.md](docs/strategies.md)
- Observation du tour, faisceau et exécution : [docs/observation-et-faisceau.md](docs/observation-et-faisceau.md)
- Versions : [ChangeLog.md](ChangeLog.md)
- Déploiement et copie des combats : [Versions et combats](#versions-et-combats)

## Fonctionnement d'un tour

Point d'entrée : `turn()` dans [`src/Main/Kassbi_Book.ts`](src/Main/Kassbi_Book.ts) (stratégie principale : livre de combos).

1. **Contexte** (`observeTurn`, `src/Brain/TurnObservation.ts`) : mémoire de l'adversaire, cases atteignables de
   chaque poireau, carte de danger de mes cases, compteur de stagnation.
2. **Planification** : `planWithBook` choisit le tour par faisceau sur la table de combos (`CombatBook.ts`). Repli
   gelé, sans évolution : `planAct`, un plan conjoint attaque / boost / protection / déplacement choisi par un
   score dégâts − risque, à défaut un plan B séquentiel borné en opérations.
3. **Exécution** : le plan est affiché en entier avant la première action, puis chaque action est revérifiée
   (PT, portée, cooldown) ; une puce refusée est sautée, l'échec du boost de PM ou de l'approche arrête le plan, sans
   second plan.
4. **Après le plan** : arme équipée au tour 1, puis ligne `Operations:` de fin de tour (pas de RAM : sa lecture coûte au moteur
   un parcours du tas que les opérations ne paient pas).

Les décisions, les seuils et leurs limites sont décrits dans [docs/strategies.md](docs/strategies.md).

## Structure du code

| Dossier | Rôle |
|---|---|
| `src/Main/` | Points d'entrée déployés : `Kassbi_Book.ts` (déclare le profil, `turn()` délègue à `Brain/BookTurn.ts`) ; `Poireautecteur_Book.ts` (3e poireau : livre de Kassbi aux poids de soigneur) ; `GrosPoivreau_Book.ts` (combattant, poids de Kassbi), `Poireaujectile_Book.ts` (tireur, mêmes poids), `Opioleek_Book.ts` (débutant du compte Kassbinette, mêmes poids), `Alcoleek_Book.ts` (soigneur, poids de Poireautecteur), `Psykedeleek_Book.ts` (booster : boost d'allié prioritaire, attaque d'appoint) ; `Tourelle_Kassbi.ts` et `Tourelle_Kassbinette.ts` (tourelle d'équipe : même livre, sans arme ni PM, soin et protection des alliés d'abord, récit imposé par le fichier) |
| `src/Tests/` | IA de test : livre de Kassbi à profils typés (`Test_Offensif.ts`, `Test_Soigneur.ts`…, une phrase simple en tête, poids par niveaux nommés), proposées par HQ pour les combats de test ; jamais assignées à un poireau en classé |
| `src/Team/` | Équipe : chef élu à chaque tour et succession (`TeamRoles.ts`), cible désignée par le chef (`TeamOrders.ts`, messages : `TeamChannel.ts`), aucun plan transmis (chaque bulbe et chaque poireau allié cherche le sien, fiches 301, 304 et 305), poids que chaque poireau annonce par message (`TeamProfiles.ts`), limite et codes de l'invocation (`BulbSummoning.ts`), noms des bulbes (`BulbNames.ts`), tour du bulbe (`BulbTurn.ts`, fonction passée à `me.summon` par l'exécution du plan : le bulbe joue le livre avec son profil, dans le module de son invocateur) |
| `src/Brain/` | Observation du tour (`TurnObservation.ts`), scénario du tour (`planAct`), boosts de force et de PT, arme du tour 1 ; mémoires entre combats en registres (`FoeMemory.ts` : adversaires, `FightRecord.ts` : nos résultats et bilan de fin de combat) |
| `src/Classes/Context/` | Ce que l'IA sait du combat : mémoire de l'adversaire (`EnemyMemory.ts` : la mémoire, sur son socle `EnemyAttribution` (profils, mise à jour au début de mon tour), et entrée de `HealModel`, `HitAttribution`, `ThreatInputs`), cases atteignables, carte de danger (`ThreatMap.ts` : construction et entrée de `ThreatTypes`, `GeometricShotCells`, `ThreatMapView`, `ThreatPrepared`, `ThreatOptions`, `ThreatOutcome`, `ThreatCollateral`, `TargetZone` ; 50 Ko au plus par fichier, fiche 216 ; 40 Ko pour les fichiers découpés par la fiche 182), stagnation, cibles ; lancer légal et effets qui atteignent chaque entité (`ItemReach.ts`, fiche 141) ; soins, vie max et boucliers aux formules du moteur, pour moi, mes bulbes, mes alliés et l'ennemi (`ItemCare.ts`, fiche 142) ; déplacements par effet, saut et attraction (`Movement.ts`, `ThreatPull.ts` pour l'attraction ennemie, fiche 144) |
| `src/Classes/Plannification/` | Livre de combos (`Book*`, dont le faisceau `BookBeam` et ses modules `Beam*` : types (`BeamTypes`, environnement `BeamEnv`), faits de l'état simulé, marche, variantes, étape, invocation, rang, raffinement, candidats (`BeamExpand`, ses lectures `BeamExpandReads`), suites, état suivant ; le plan du tour `BookPlanner` et ses modules `BookOptions` (options et faisceau rendu), `BookSummonEnv` (environnement de l'invocation), `BookEntities`, `BookShieldReading`, `BookJournal`, `BookToPlan`, `BookLeap` (mes sauts, fiche 144) ; `BookSummon` : tour léger du livre d'un bulbe du terrain et case d'invocation, `BookSummonValue` : valeur moyenne d'un bulbe invoqué, table de combos `CombatBook` avec `BookItem` : items, `BookDamage` : dégâts d'un lancer), repli gelé : plan conjoint (`TacticalPlanner` et `Tactical*` : types, score, tour suivant, stagnation, exécution), plan B (`ReservePlan`), budget d'opérations |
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
npm run hooks:install                          # une fois : modèle et contrôle du message de commit
npm test                                       # construit dist/ puis lance tous les tests
npm run test:only -- tests/tactical-planner.test.mjs   # construit puis lance les tests ciblés
npm run typecheck
npm run deploy -- --dry-run                   # plan du déploiement (créer, mettre à jour, inchangé, supprimer), sans écriture
npm run bench -- --from <commit A> --to <commit B>   # rejoue les combats copiés de HQ : où la décision change (scripts/bench/bench.mjs)
npm run bench:ops -- --build <commit>         # coût en opérations modélisé des tours copiés de HQ, par phase (scripts/bench/ops.mjs)
node scripts/bench/rejeu-tour.mjs --fight <id> --turns 3,7 --ref <sha|tag>   # décision jouée contre décision rejouée, JSON pour HQ (workflow « Rejeu d'un tour » : toujours le HEAD du run)
npm run fights:copy -- --since <date>         # copie depuis HQ, non commitée (data/hq-fights/), seulement ce qui manque
npm run fights:summary                        # réécrit data/resume.md (non suivi) ; -- --fight <id> --turns : un combat tour par tour
npm run compat                                # réécrit data/compatibilite.json en sondant dist/ (scripts/compat/) ; -- --check : à jour ?
python scripts/bench/temps/chrono.py --help   # temps réel d'une IA en combat de test (délai de génération), TS ou LeekScript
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
décision, lire le journal ; lue par la revue de HQ) et [ChangeLog.md](ChangeLog.md) (une ligne par version).
Tout le reste est dans le code et dans `git log`.
