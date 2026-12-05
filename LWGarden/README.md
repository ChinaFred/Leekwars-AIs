# LWGarden

LWGarden is the Python tool that reads a local copy of the fights archived by the Kass'leek HQ app.
Deployment to Leek Wars now runs in Node (`npm run deploy`, `scripts/deploy/`, same behaviour and files);
`Garden.py push` stays as a fallback until the Python is removed. It does not
implement or configure the combat behavior of any AI. See the [root README](../README.md) and [project changelog](../ChangeLog.md).

Le pilotage manuel passe par l'app Kass'leek HQ, qui lance les workflows décrits
ci-dessous : Garden n'a plus de menu interactif.

## Commandes

Depuis la racine du dépôt (Python 3, `python -m pip install -r LWGarden/src/requirements.txt`) :

- `python LWGarden/src/Garden.py push` : ancien déploiement, en secours (case `moteur_python` du workflow) ;
- `python LWGarden/src/Garden.py export` : export et résumé hors ligne, à partir de la copie
  des combats de HQ ;
- `python LWGarden/src/HqCopy.py` : copie des combats de HQ (voir plus bas).

Aucune ne pose de question. Sans argument, ou avec un autre, Garden affiche l'usage et sort
avec le code `64`.

## API client

`scripts/deploy/api.mjs` reproduces this client in Node. Garden uses the current path-based API (`ai/get-farmer-tree`, `ai-folder/create`,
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

`npm run deploy` (`scripts/deploy/push.mjs`, Node, sans dépendance) remplace `Garden.py push` dans le workflow, avec les mêmes
variables, règles, codes de sortie, `publications.json` et `DEPLOYED.ts` ; ce qui suit vaut pour les deux, sauf `config.json`,
que le moteur Node ne lit pas. `npm run deploy -- --dry-run` se connecte, lit l'arborescence et le contenu des IA et affiche le
plan (créer, mettre à jour, inchangé, supprimer) sans rien écrire : le client refuse avant envoi toute requête autre qu'un GET,
la connexion et `ai/read`. Réservé aux essais : `--proxy-session` (ou `LEEKWARS_PROXY_SESSION=1`, avec `NODE_USE_ENV_PROXY=1`)
n'envoie aucun identifiant et laisse le proxy d'une session Claude Code fournir celui du compte ; refusé hors `--dry-run`.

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

Le workflow `.github/workflows/deploy-leek.yml` lance `npm run deploy` : il se déclenche à la main dans
l'onglet Actions (ou sur un tag `leek-*` poussé), lance les tests, déploie, pose le tag
`leek-AAAAMMJJ-HHMM` du déploiement s'il a été lancé à la main, puis committe
`Data/publications.json` sur la branche par défaut. Il lui faut les secrets
`LEEKWARS_LOGIN` et `LEEKWARS_PASSWORD` du dépôt GitHub, ou à défaut `LEEKWARS_API_KEY`.
La case « supprimer » du lancement manuel active la mise à la corbeille.

Comptes supplémentaires : le secret optionnel `LEEKWARS_ACCOUNTS` (JSON
`[{"login":"...","password":"..."}]`, connexion par login) reçoit le même code après le principal,
avec création des IA absentes mais jamais de suppression. `push` traite chaque compte ;
un échec n'arrête pas les autres, le code de sortie est `1` à la fin et le récapitulatif ne cite que les
logins. JSON invalide : code `2`, rien n'est déployé.

Après chaque `push` réussi, Garden écrit `DEPLOYED.ts` à la racine des IA
sur Leek Wars : un fichier de commentaires, généré et absent de Git, réduit à l'essentiel : la
version (dernier commit qui modifie les sources, identifiant de version des combats),
précédée de son numéro lisible (`Version : 3 (5b353d5) — …` : 1, 2, 3… depuis le 3 décembre 2026, attribué au premier PUSH d'un commit et gardé sur tous les comptes, enregistré dans `publications.json`, champ `number`), décrite par la ligne `Version:` du commit (à défaut, son sujet), la date, la branche ou le tag d'origine, et la ligne `Stratégie:` de ce commit. Il suffit de l'ouvrir dans l'éditeur du jeu pour savoir ce qui
tourne. Il est réécrit même si aucune source n'a changé et n'est jamais proposé à la
suppression. Si sa création est refusée (`ai/create` avec une clé
d'API), le déploiement réussit quand même avec un avertissement : créez une fois une IA
`DEPLOYED.ts` à la racine de l'éditeur (casse et extension libres), Garden la tiendra
ensuite à jour.

```powershell
git tag -a leek-20261126-1 -m "Déploiement : sortie de stagnation"
git push origin leek-20261126-1
```

## Combats et versions

Les combats sont archivés par l'app Kass'leek HQ (toutes les 2 h), plus par ce dépôt. Sous
`LWGarden/Data/`, seul `publications.json` (écrit par `push`, lu par HQ) est suivi par Git ;
la copie des combats, `exports/` et `resume.md` sont générés et ignorés. `Garden.py export`
écrit les exports et `Data/resume.md`, le résumé par version et par poireau (victoires, défaites,
pics d'ops, bulbes compris) à lire en premier ; `python LWGarden/src/FightSummary.py --fight <id> --turns`
déroule un combat tour par tour (distance, PM utilisés, actions payantes, décisions journalisées)
(dossier modifiable par `data_folder` dans `config.json`, relatif à `LWGarden/src`).

- **Publication** : à chaque `push` qui modifie un compte,
  Garden enregistre la date, le commit de `HEAD` (hash, sujet, message complet) et
  si les sources diffèrent de ce commit (`dirty`, auquel cas la version est
  `<hash>-dirty-<empreinte>` et Garden avertit que le message ne décrit pas
  exactement le code). Un PUSH identique à la version précédente du compte n'est
  pas enregistré. Garden avertit si le message n'a pas de ligne `Stratégie:`.
- **Version d'un combat** : dernière publication du même compte dont la date est
  antérieure ou égale à celle du combat. Avant la première publication
  enregistrée, la version est `unknown-version`.
- **Export** (`export`) : écrit `Data/exports/<version>.json` par version (publication avec
  message du commit, puis pour chaque combat : résultat `win/loss/draw`, résumé,
  rapport et `debug_logs`). Chaque entrée indique son compte et sa publication ;
  si plusieurs publications partagent une version, `publications` les liste et
  `version` vaut `null`. Les actions détaillées restent dans
  `Data/hq-fights/<id>/fight.json` ; les autres comptes d'un même combat sont
  enregistrés dans des dossiers distincts.
- **Copie depuis HQ** : `python LWGarden/src/HqCopy.py [--since <date>] [--ids a,b]` copie les
  combats de l'export de Kass'leek HQ (GET, paquets de 5, jeton injecté par le proxy de la session)
  dans `Data/hq-fights/` (ignoré par Git) ou le dossier `KASSBI_FIGHTS`, lu ensuite par l'export,
  `FightSummary.py` et les bancs. Seul ce qui manque est demandé ; un combat sans journal est sauté
  et compté. Écarts avec le combat d'origine : talent et `views` lus plus tard ; numéro de version de
  l'export faux depuis la version 9 (la version se lit dans le journal, `Version : N`).
- **Rétention** : les 1000 dernières publications par compte (`retention_versions` dans
  `config.json`) ; aucun combat n'est supprimé par Garden. Un retour à une version antérieure
  compte comme une nouvelle publication.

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