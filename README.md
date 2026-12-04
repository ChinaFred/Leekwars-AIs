# LeekWars - Kassbi

Sources de l'IA **Kassbi** pour [Leek Wars](https://leekwars.com) (`src/`, TypeScript) et **LWGarden**, l'outil
Python qui déploie les sources et archive les combats.

- Stratégie en vigueur : [docs/strategies.md](docs/strategies.md)
- Observation du tour, faisceau et exécution : [docs/observation-et-faisceau.md](docs/observation-et-faisceau.md)
- Versions : [ChangeLog.md](ChangeLog.md)
- Déploiement et archive des combats : [LWGarden/README.md](LWGarden/README.md)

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
| `src/Main/` | Points d'entrée déployés : `Kassbi_Book.ts` (déclare le profil, `turn()` délègue à `Brain/BookTurn.ts`) ; `Kassbi_Subordinate.ts` (2e poireau d'équipe : livre de Kassbi sur son profil, relaie l'ordre du chef à ses bulbes) ; `Poireautecteur_Book.ts` (3e poireau : livre de Kassbi aux poids de soigneur) ; `GrosPoivreau_Book.ts` (combattant, poids de Kassbi), `Alcoleek_Book.ts` (soigneur, poids de Poireautecteur), `Psykedeleek_Book.ts` (booster : boost d'allié prioritaire, attaque d'appoint) |
| `src/Team/` | Équipe : chef élu à chaque tour et succession (`TeamRoles.ts`), cible désignée par le chef (`TeamOrders.ts`, messages : `TeamChannel.ts`), aucun plan transmis (chaque bulbe et chaque poireau allié cherche le sien, fiches 301, 304 et 305), poids que chaque poireau annonce par message (`TeamProfiles.ts`), limite et codes de l'invocation (`BulbSummoning.ts`), tour du bulbe (`BulbTurn.ts`, fonction passée à `me.summon` par l'exécution du plan : le bulbe joue le livre avec son profil, dans le module de son invocateur) |
| `src/Brain/` | Observation du tour (`TurnObservation.ts`), scénario du tour (`planAct`), boosts de force et de PT, arme du tour 1 |
| `src/Classes/Context/` | Ce que l'IA sait du combat : mémoire de l'adversaire (`EnemyMemory.ts` : la mémoire et entrée de `HealModel`, `HitAttribution`, `ThreatInputs`), cases atteignables, carte de danger (`ThreatMap.ts` : construction et entrée de `ThreatTypes`, `GeometricShotCells`, `ThreatMapView`, `ThreatPrepared`, `ThreatOptions`, `ThreatOutcome`, `ThreatCollateral`, `TargetZone` ; 50 Ko au plus par fichier, fiche 216), stagnation, cibles ; lancer légal et effets qui atteignent chaque entité (`ItemReach.ts`, fiche 141) ; soins, vie max et boucliers aux formules du moteur, pour moi, mes bulbes, mes alliés et l'ennemi (`ItemCare.ts`, fiche 142) ; déplacements par effet, saut et attraction (`Movement.ts`, `ThreatPull.ts` pour l'attraction ennemie, fiche 144) |
| `src/Classes/Plannification/` | Livre de combos (`Book*`, dont le faisceau `BookBeam` et ses modules `Beam*` : types, faits de l'état simulé, marche, variantes, étape, invocation, rang, raffinement, candidats, suites, état suivant ; le plan du tour `BookPlanner` et ses modules `BookEntities`, `BookShieldReading`, `BookJournal`, `BookToPlan`, `BookLeap` (mes sauts, fiche 144) ; `BookSummon` : tour léger du livre d'un bulbe du terrain et case d'invocation, `BookSummonValue` : valeur moyenne d'un bulbe invoqué, table de combos `CombatBook` avec `BookItem` : items, `BookDamage` : dégâts d'un lancer), repli gelé : plan conjoint (`TacticalPlanner` et `Tactical*` : types, score, tour suivant, stagnation, exécution), plan B (`ReservePlan`), budget d'opérations |
| `src/Toolbox/` | Journalisation par contexte, marques sur le terrain, constantes, rapports d'erreur et mesure d'opérations, paroles |
| `tests/` | Tests Node (`*.test.mjs`) sur des mondes simulés ; ils importent `dist/` |
| `types/` | `leekwars.d.ts` : sous-ensemble local de l'API du jeu |
| `scripts/` | Outils du dépôt (contrôle du message de commit, synchronisation des agents) |
| `LWGarden/` | Déploiement vers Leek Wars et archive des combats (Python) |
| `ExternalTooling/` | Outils hors ligne, hors combat : `loadout/best_loadout.py` cherche la meilleure combinaison armes + puces (Python, sans dépendance ; `--help`) |

Chaque fichier `.ts` commence par `// @version:5.8` (version du langage) puis `// file version: N`, à incrémenter
à chaque modification. Les `.leek` de `src/_oldLeekScript/` sont des archives ignorées par Git.

## Commandes

Depuis la racine du dépôt :

```powershell
npm install
npm run hooks:install                          # une fois : modèle et contrôle du message de commit
npm test                                       # construit dist/ puis lance tous les tests
npm run test:only -- tests/tactical-planner.test.mjs   # construit puis lance les tests ciblés
npm run typecheck
npm run bench -- --from <commit A> --to <commit B>   # rejoue les combats archivés : où la décision change (scripts/bench/bench.mjs)
npm run bench:ops -- --build <commit>         # coût en opérations modélisé des tours archivés, par phase (scripts/bench/ops.mjs)
python LWGarden/src/HqCopy.py --since <date>  # copie depuis HQ, non commitée (LWGarden/Data/hq-fights/), seulement ce qui manque
python -m unittest discover -s LWGarden/tests -p "test*.py"   # tests de Garden
```

`KASSBI_FIGHTS=<dossier>` (par exemple `LWGarden/Data/hq-fights`) fait lire ce dossier de combats aux bancs, au résumé et
à l'export au lieu de l'archive Git `LWGarden/Data/fights`. Les tests lisent leurs combats dans `tests/fixtures/fights/`
(`tests/helpers/fixture-fights.mjs`), jamais dans l'archive.

Garden n'a plus de menu : le pilotage manuel passe par l'app Kass'leek HQ, qui lance les workflows décrits plus bas.
Ses trois commandes (`push`, `archive`, `export`) ne posent aucune question ; `export` tourne hors ligne :

```powershell
python -m pip install -r LWGarden\src\requirements.txt
python LWGarden\src\Garden.py export                # refait l'export et LWGarden/Data/resume.md
```

Raccourci Windows : [garden.cmd](garden.cmd) (`garden export` dans cmd, `.\garden export` dans PowerShell).

`LWGarden/src/config.json` contient vos identifiants : il est ignoré par Git. Ne commitez jamais de mot de passe
ni de clé API.

## Versions et combats

Garden enregistre le message du commit publié comme **version de la stratégie** et y rattache les combats archivés.
Un commit qui modifie `src/**/*.ts` porte donc une ligne `Stratégie:` (effet attendu en combat, valeurs avant et
après) et une ligne `Tests:` ; le hook `commit-msg` le vérifie (modèle : [.gitmessage](.gitmessage)).

Déploiement depuis GitHub : le workflow « Déploiement Leek Wars » (lancement manuel sur la branche par défaut, ou tag
`leek-*` poussé) lance les tests puis `python LWGarden/src/Garden.py push` et pose le tag `leek-*` du déploiement ; voir
[LWGarden/README.md](LWGarden/README.md#déploiement).

Le workflow « Ticket automatique » applique, teste, pousse sur la branche par défaut et déploie les tickets « profil » et
« repliques » que l'éleveur ouvre depuis HQ (bloc ```kassleek, contrat dans `scripts/tickets/ticket.mjs`).
Le workflow « Archive des combats » (lancement manuel) récupère les combats récents et les committe.
Les combats archivés sont suivis dans Git sous `LWGarden/Data/`, avec un résumé par version dans
`LWGarden/Data/resume.md` : c'est la matière de l'analyse des défaites.

## Aide au développement

Trois agents assistent le développement : un **développeur** (code et coût en opérations), un **testeur** (peu de
tests, ciblés) et un **stratège** (analyse des combats archivés, alternatives proposées au développeur). Leurs
règles, leurs skills et les hooks sont décrits dans [CLAUDE.md](CLAUDE.md) et `.claude/`.

Les agents Copilot de `.github/agents/` sont générés à partir de `.claude/` : ne les modifiez pas à la main,
lancez `npm run agents:sync`.

## Documentation

Ce README (fonctionnement et structure), [docs/strategies.md](docs/strategies.md) (stratégie en vigueur) et son annexe
[docs/repli-gele.md](docs/repli-gele.md) (repli gelé),
[docs/observation-et-faisceau.md](docs/observation-et-faisceau.md) (observation du tour, journal, faisceau,
exécution : mis à jour à chaque changement de ces parties) et [ChangeLog.md](ChangeLog.md) (une ligne par version).
Tout le reste est dans le code et dans `git log`.
