<!-- Généré par `npm run agents:sync` depuis `CLAUDE.md` : ne pas modifier à la main. -->

# Dépôt Leek Wars — IA Kassbi

IA de combat en TypeScript (`src/`), déployée par `scripts/deploy/` (Node). Combats archivés par l'app HQ, copiés par `scripts/fights/`.
Vue d'ensemble : `README.md`. Stratégie en vigueur : `docs/strategies.md`. Versions : `ChangeLog.md`.

## Qui fait quoi

Choisis le plus petit circuit qui couvre la demande.

| Besoin | Agent | Skill |
|---|---|---|
| Écrire ou corriger le code, réduire le coût en opérations | `developpeur` | `profil-ops` |
| Valider un changement avant commit ou déploiement | `testeur` | `test-minimal` |
| Juger les décisions tour par tour (PT/PM perdus, choix, chaîne d'actions), proposer des alternatives | `stratege` | `analyse-combats` |
| Mettre à jour README, stratégie ou ChangeLog | celui qui fait le changement | `doc-light` |

- Changement de code : `developpeur`, puis `testeur`. Le `stratege` n'intervient que si la décision tactique est en jeu.
- Le `stratege` ne modifie rien : il remet un brief (3 failles au plus) que le `developpeur` implémente.
- Ne présente jamais une validation non exécutée comme réussie, ni une hypothèse comme un fait.

## Commandes

- `npm test` : build puis toute la suite. `npm run test:only -- tests/x.test.mjs` : build puis tests ciblés.
  Les tests importent `dist/` : un `node --test` direct peut tester du code périmé.
- `npm run typecheck`. `npm run deploy -- --dry-run` : plan du déploiement, sans écriture (essai local : `--proxy-session`).
- Combats récents : `npm run fights:copy` les copie depuis HQ (non commités, `data/hq-fights/` ou `KASSBI_FIGHTS` ;
  `NODE_USE_ENV_PROXY=1` en session cloud), lus par les bancs et le résumé.
- `npm run fights:summary` : régénère `data/resume.md` ; `-- --fight <id> --turns` déroule un combat tour par tour,
  `--grep <regex>` filtre ses logs.
- `npm run agents:sync` après toute modification de `CLAUDE.md` ou de `.claude/agents/`. Avant tout conseil d'objet : `npm run conseil -- --poireau <nom> --objet <nom> [--retire <nom>]` (refuse un objet inobtenable, sans place, et compare).

## Règles du code

- IA actives : `src/**/*.ts`.
- Tout `.ts` commence par `// @version:5.8` (version du langage, ne pas la changer) puis `// file version: N` ;
  incrémente `N` dans chaque fichier modifié.
- Nouveau fichier `.ts` sous `src/` : permis quand il clarifie la structure (une responsabilité par fichier). Le
  workflow « Déploiement Leek Wars » se connecte par login et crée sur le site les IA et dossiers absents.
- `types/leekwars.d.ts` est un sous-ensemble local de l'API du jeu : vérifie une fonction absente dans la
  documentation officielle avant de l'utiliser.
- Un changement de seuil, de condition ou d'ordre de planification met à jour `docs/strategies.md` et a un test
  de régression qui échoue sans lui.

## Documents et fichiers

- Réponds dans la conversation : pas de fichier de rapport, de résumé, d'audit ou de sortie de tests, et aucune redirection de sortie vers le dépôt. Un hook refuse tout nouveau `.md`/`.txt` hors `docs/`.
- Sept documents, avec un budget de taille vérifié au commit (`scripts/check-doc-budget.mjs`) : `README.md`,
  `docs/strategies.md` (stratégie en vigueur), son annexe `docs/repli-gele.md` (repli gelé), `ChangeLog.md` (une ligne par
  version, uniquement lors d'un commit demandé), `docs/observation-et-faisceau.md` (observation du tour, journal, faisceau, exécution : tout changement de ces parties le met à jour dans le même commit) et
  `docs/avant-de-juger.md` (juger une décision, lire le journal ; lue par la revue de HQ, tenue avec les deux précédents), plus `docs/paliers-entraves-et-buffs.md`, généré par `npm run paliers`. `refactoring/` porte le plan de bataille.
- La doc dit ce qui est en place maintenant, en phrases complètes et simples : ni fiche, ni PR, ni version, ni « avant » (skill `doc-light`).
- Sous `data/`, seuls `publications.json` et `compatibilite.json` (armes et puces que l'IA sait jouer, lue par HQ : `npm run compat`,
  vérifiée par `npm test`) sont suivis par Git ; copie des combats et `resume.md` non.

## Sécurité

- N'expose jamais de mot de passe, jeton ou secret (identifiants Leek Wars : secrets GitHub du workflow).
- Commit et push sur n'importe quelle branche : permis dès que `npm run typecheck` et `npm test` passent.
  Fusion dans `Master` et déploiement réel (`npm run deploy` sans `--dry-run`) : seulement sur demande explicite.
- Déploiement sur Leek Wars : seulement quand l'utilisateur valide une version ou demande « déploie sur leek », par le workflow
  « Déploiement Leek Wars » qui pose le tag `leek-*` (skill `deploie-leek`), jamais à chaque push ; sauf tickets automatiques.
- Tickets de HQ : `profil` ou `repliques` (bloc ```kassleek) appliqués, testés, poussés sur `Master` et déployés par le workflow « Ticket
  automatique » (`scripts/tickets/`), sans ChangeLog ; `git fetch` avant de fusionner `Master`. Autre ticket : proposer son traitement en
  commentaire, et n'implémenter qu'après validation de l'éleveur (étiquette `traitement-valide` depuis HQ, ou dans la conversation).

## Commits

Le déploiement enregistre le message du commit publié comme « version de la stratégie » (voir `.gitmessage`).

- Sujet `type(portée): description` (72 caractères au plus), types `feat|fix|perf|refactor|docs|test|chore|build|ci|style`.
- Si `src/**/*.ts` change (feat, fix, perf, refactor) : une ligne `Version:` (une phrase simple pour un humain : ce que la version apporte, ex. « Introduit la
  puce Bandage : soigne sous 40 % de PV » ; affichée dans le journal du combat), une ligne `Stratégie:` (effet attendu
  en combat, valeurs avant/après, ou « aucun changement de comportement ») et une ligne `Tests:`.
- Un commit = un seul changement de stratégie. Publie depuis un arbre propre.

## Garder Claude et Copilot synchronisés

`CLAUDE.md` et `.claude/agents/*.md` sont la source. `.github/copilot-instructions.md` et
`.github/agents/*.agent.md` sont générés par `npm run agents:sync` : ne les modifie pas à la main.
Le hook Git `pre-commit` refuse un commit où ils divergent.
