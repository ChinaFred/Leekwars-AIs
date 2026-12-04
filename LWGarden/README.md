# LWGarden

LWGarden is the Python tool that deploys the repository's AI sources to Leek Wars
and archives the fights. It does not implement or configure the combat behavior
of any AI. See the [root README](../README.md) and [project changelog](../ChangeLog.md).

Le pilotage manuel passe par l'app Kass'leek HQ, qui lance les workflows décrits
ci-dessous : Garden n'a plus de menu interactif.

## Commandes

Depuis la racine du dépôt (Python 3, `python -m pip install -r LWGarden/src/requirements.txt`) :

- `python LWGarden/src/Garden.py push` : déploiement (workflow « Déploiement Leek Wars ») ;
- `python LWGarden/src/Garden.py archive` : archive des combats, export et résumé (workflow
  « Archive des combats ») ;
- `python LWGarden/src/Garden.py export` : export et résumé hors ligne, à partir des combats
  déjà archivés.

Aucune ne pose de question. Sans argument, ou avec un autre, Garden affiche l'usage et sort
avec le code `64`.

## API client

Garden uses the current path-based API (`ai/get-farmer-tree`, `ai-folder/create`,
`ai/create`, `ai/read` and `ai/write`) with Bearer-token authentication.
Garden spaces all API requests by at least 0.21 seconds (under five requests
per second). If the API rate-limits a request anyway, it waits for the
server-provided retry delay and retries it up to three times before reporting
the error.
Garden remembers how the last connection was made (login/password or API key,
in memory only). If an authenticated request gets HTTP 401, it authenticates
again once and replays that request; if that fails, the original response is
returned. After a refused re-login (HTTP 401/403, no token, rejected API key),
Garden stops re-logging in until the next successful connection; after a temporary
failure (network error, 5xx, 429) it waits 30 seconds before trying again. An endpoint that still answers 401 after a successful
re-login does not trigger another one until it succeeds. GET requests are also retried up to twice, with a short backoff, after
a network error or a 5xx response.
An error after earlier successful requests may leave the remote garden only
partially deployed; rerun the PUSH after resolving a persistent error.

## Sources

The synchronization scope is the repository's root `src/` directory, or the
`AIs_folder` of the optional `LWGarden/src/config.json`, resolved relative to
`LWGarden/src` regardless of the current working directory. PUSH deploys its
`.leek` and `.ts` files and preserves the local folder hierarchy. Garden removes
`.leek` when mapping a LeekScript source to its remote AI path; it preserves
`.ts`, since the extension identifies the TypeScript language. The local
`src/_oldLeekScript/` archive is excluded from PUSH.
Source files are read as UTF-8. Legacy Windows-1252 files are decoded in memory
for API upload and reported as informational messages. Garden normalizes line
endings to LF for the API; local source files are not rewritten.

## Déploiement

`python LWGarden/src/Garden.py push` déploie les sources sur le compte principal sans
aucune question, pour un usage automatique. Il se connecte, dans l'ordre, avec
`LEEKWARS_LOGIN` et `LEEKWARS_PASSWORD`, sinon `LEEKWARS_API_KEY`, sinon le compte
principal de `config.json` (sans `config.json`, les sources sont `src/`). Une session par
login crée les IA et dossiers absents du site ; avec `LEEKWARS_DELETE_REMOTE_ONLY=true`
elle met aussi à la corbeille ceux absents du dépôt. Une clé API n'écrit que dans les IA
existantes : s'il en manque une, rien n'est déployé ; elle ne supprime jamais rien.
Garden refuse des sources différentes du dernier commit et enregistre la publication.
Codes de sortie : `0` déployé ou déjà à jour, `1` échec, `2` identifiants absents ou
refusés, `3` sources modifiées.

Le workflow `.github/workflows/deploy-leek.yml` l'utilise : il se déclenche à la main dans
l'onglet Actions (ou sur un tag `leek-*` poussé), lance les tests, déploie, pose le tag
`leek-AAAAMMJJ-HHMM` du déploiement s'il a été lancé à la main, puis committe
`Data/publications.json` sur la branche par défaut. Il lui faut les secrets
`LEEKWARS_LOGIN` et `LEEKWARS_PASSWORD` du dépôt GitHub, ou à défaut `LEEKWARS_API_KEY`.
La case « supprimer » du lancement manuel active la mise à la corbeille.

Comptes supplémentaires : le secret optionnel `LEEKWARS_ACCOUNTS` (JSON
`[{"login":"...","password":"..."}]`, connexion par login) reçoit le même code après le principal,
avec création des IA absentes mais jamais de suppression. `push` et `archive` traitent chaque compte ;
un échec n'arrête pas les autres, le code de sortie est `1` à la fin et le récapitulatif ne cite que les
logins. JSON invalide : code `2`, rien n'est déployé.

Après chaque `push` réussi, Garden écrit `DEPLOYED.ts` à la racine des IA
sur Leek Wars : un fichier de commentaires, généré et absent de Git, réduit à l'essentiel : la
version (dernier commit qui modifie les sources, identifiant de l'archive des combats),
précédée de son numéro lisible (`Version : 3 (5b353d5) — …` : 1, 2, 3… depuis le 3 décembre 2026, attribué au premier PUSH d'un commit et gardé sur tous les comptes, enregistré dans `publications.json`, champ `number`), décrite par la ligne `Version:` du commit (à défaut, son sujet), la date, la branche ou le tag d'origine, et la ligne `Stratégie:` de ce commit. Il suffit de l'ouvrir dans l'éditeur du jeu pour savoir ce qui
tourne. Il est réécrit même si aucune source n'a changé et n'est jamais proposé à la
suppression. Si sa création est refusée (`ai/create` avec une clé
d'API), le déploiement réussit quand même avec un avertissement : créez une fois une IA
`DEPLOYED.ts` à la racine de l'éditeur (casse et extension libres), Garden la tiendra
ensuite à jour.

De même, `python LWGarden/src/Garden.py archive` enchaîne sans question l'archive des
combats récents, l'export de toutes les versions et `Data/resume.md`. `Garden.py export`
refait l'export et le résumé à partir des combats déjà archivés, sans connexion. Le
workflow « Archive des combats » (`.github/workflows/archive-leek.yml`, lancement manuel)
exécute `archive` puis committe `LWGarden/Data/` sur la branche par défaut.

```powershell
git tag -a leek-20261126-1 -m "Déploiement : sortie de stagnation"
git push origin leek-20261126-1
```

## Archive des combats et versions

`archive` et `export` constituent une base locale pour analyser les combats
avec une IA. Tout est écrit sous `LWGarden/Data/`, suivi par Git sauf `exports/` (qui duplique
`fights/`) : committez-le après un archivage (`chore(data): ...`) pour que les
agents d'analyse y aient accès. Tous deux réécrivent aussi
`Data/resume.md`, le résumé par version et par poireau (victoires, défaites, pics d'ops, bulbes compris) à lire
en premier ; `python LWGarden/src/FightSummary.py --fight <id> --turns` déroule un combat
tour par tour (distance, PM utilisés, actions payantes, décisions journalisées) (dossier
modifiable par `data_folder` dans `config.json`, relatif à `LWGarden/src`).

- **Publication** : à chaque `push` qui modifie un compte,
  Garden enregistre la date, le commit de `HEAD` (hash, sujet, message complet) et
  si les sources diffèrent de ce commit (`dirty`, auquel cas la version est
  `<hash>-dirty-<empreinte>` et Garden avertit que le message ne décrit pas
  exactement le code). Un PUSH identique à la version précédente du compte n'est
  pas enregistré. Garden avertit si le message n'a pas de ligne `Stratégie:`.
- **Archive** (`archive`) : lit l'historique de chaque compte (`history/get-farmer-history`),
  puis pour chaque combat terminé non archivé télécharge le combat
  (`fight/get`) et les logs de debug de vos poireaux (`fight/get-logs`, identifiant
  de session requis). Les combats dont les logs n'ont pas pu être lus sont
  retéléchargés au passage suivant (Garden affiche un avertissement) ; l'archivage
  s'interrompt après 3 refus HTTP 401 consécutifs sur les logs (session invalide), les
  combats restants étant traités au passage suivant. Pour chaque échec de logs, la console
  indique l'âge du combat, le mode d'authentification (login ou clé API), l'issue de la
  ré-authentification et le message d'erreur du serveur (tronqué) ; `meta.json` garde
  `logs_error` et `logs_age_seconds`. Un 401/403/404 sur un combat de moins de 10 minutes
  (`LOGS_NOT_READY_SECONDS`, **hypothèse non confirmée**) est marqué `logs_not_ready`, ne
  compte pas pour l'interruption (sauf si une ré-authentification a été refusée, ou si la
  date du combat dépasse de plus de 5 minutes l'horloge locale) : relancez l'archivage quelques minutes plus tard. Les jetons et mots de passe
  éventuellement renvoyés dans un corps d'erreur sont masqués avant stockage et affichage ;
  archivez régulièrement, le serveur ne
  conserve pas forcément les logs indéfiniment.
- **Version d'un combat** : dernière publication du même compte dont la date est
  antérieure ou égale à celle du combat. Avant la première publication
  enregistrée, la version est `unknown-version`.
- **Export** (`archive` et `export`) : écrit `Data/exports/<version>.json` par version (publication avec
  message du commit, puis pour chaque combat : résultat `win/loss/draw`, résumé,
  rapport et `debug_logs`). Chaque entrée indique son compte et sa publication ;
  si plusieurs publications partagent une version, `publications` les liste et
  `version` vaut `null`. Les actions détaillées restent dans
  `Data/fights/<id>/fight.json` ; les autres comptes d'un même combat sont
  enregistrés dans des dossiers distincts.
- **Copie depuis HQ** : `python LWGarden/src/HqCopy.py [--since <date>] [--ids a,b]` copie les
  combats de l'export de Kass'leek HQ (GET, paquets de 5, jeton injecté par le proxy de la session)
  au même format, dans `Data/hq-fights/` (ignoré par Git) ou le dossier `KASSBI_FIGHTS`. Seul ce
  qui manque est demandé ; un combat sans journal est sauté et compté. `KASSBI_FIGHTS=<dossier>`
  remplace `Data/fights/` pour Garden (archive, export, résumé) et `FightSummary.py`.
  Écarts avec l'archive : talent et `views` lus plus tard ; numéro de version de l'export faux
  depuis la version 9 (la version se lit dans le journal, `Version : N`).
- **Rétention** : les 10 dernières publications par compte (`retention_versions`
  dans `config.json`) ; les combats antérieurs à la plus ancienne conservée sont
  supprimés. Un retour à une version antérieure compte comme une nouvelle publication.

Pour que le message de commit serve à l'analyse, suivez le format du fichier
`.gitmessage` à la racine (`npm run hooks:install` active le modèle et le contrôle) :
sujet `type(portée): description`, puis `Stratégie:` (effet attendu en combat,
seuils changés) et `Tests:` quand `src/*.ts` change. Publiez depuis un arbre propre.

Tests : `python -m unittest discover -s LWGarden/tests -p "test*.py"`.

## Source language versions

Every `.leek` source file must start with `// @version:4`. TypeScript `.ts`
files use `// @version:5.8`. The second comment, `// file version: 1`, records
the source file version; increment it whenever that file's code changes
significantly.