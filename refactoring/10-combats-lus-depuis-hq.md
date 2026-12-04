---
id: "10"
titre: "Combats lus depuis HQ : copie temporaire non suivie, chemin réglable pour le banc et le résumé, combats des tests en fixtures"
couloir: PREP
priorite: P1
moteur: opus
reflexion: high
taille: M
depend_de: [04, 05]
parallele_avec_precedente: oui
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 10 · Combats lus depuis HQ : copie temporaire non suivie, chemin réglable pour le banc et le résumé, combats des tests en fixtures

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente | Oui : ne touche pas `src/` ; tourne en même temps que la 321 (`AllyGuard.ts`, `BeamGuard.ts`). |
| Dépend de | 04 (banc de rejeu), 05 (banc de coût) |
| Couloir | PREP — préparation, outillage |
| Priorité | P1 (demande de l'éleveur relayée par HQ le 4 décembre : « commence à envisager la lecture en db » ; question 46 : copie temporaire) |
| Taille | M |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md`. Fiche écrite par l'orchestrateur le 4 décembre 2026, après lecture de l'export de HQ
(GET seulement). Aucun changement de comportement de l'IA.

## Décision de l'éleveur

Les combats du banc et de l'analyse viennent de HQ, par une **copie temporaire sur le disque de la session** : jamais commitée, téléchargée une
fois par session, ce qui manque seulement. L'archive Git (`LWGarden/Data/fights`) reste en place et reste le défaut ; l'arrêt de l'archivage dans
Git est une décision à part de l'éleveur, hors de cette fiche.

## Ce qui est établi

- **Export de HQ** (lu par l'orchestrateur) : `https://leekwars-ais-prod.web.app/api/export`. Le jeton est injecté par le proxy des sessions :
  envoyer l'en-tête factice `Authorization: Bearer proxy-injected`, ne jamais chercher, lire ni afficher de jeton.
  - `?list=1` (et `&since=`) : `{fights: [{id, date, type, context, logsFarmers, version}], truncated}` ; 1 397 combats, `truncated: false`.
  - `?fights=<id>,<id>…` (par paquets de 5) : `{fights: [{id, fight, logs, meta, version}]}`.
  - Écarts avec l'archive (55375825) : `logs[farmer]` vaut tout `logs.json` de l'archive (`{farmer: {action: [...]}}`, un niveau de plus,
    contenu identique) ; `meta` a `farmer_ids` et `accounts` (listes) et `fetched_at` en date ISO, l'archive `farmer_id`, `account` et
    `fetched_at` en secondes ; `fight` lu plus tard (talent de Kassbi 671 contre 702, `views`).
  - **Le numéro de version de l'export est faux depuis la version 9** (23 combats de la version 9 étiquetés 8) : signalé à HQ. La version d'un
    combat se lit dans son journal (`Version : N (commit)`), comme le fait déjà le banc (`versionOf`).
  - Couverture : 55375839 et 55375841 (fermier, Kassbinette) sont dans Git, pas dans HQ ; des combats récents n'ont pas encore de journal
    (`logsFarmers` vide).
- **Lecteurs de l'archive** : `scripts/bench/bench.mjs` l. 52 et `ops.mjs` l. 45 (`FIGHTS`), `LWGarden/src/FightArchive.py` et
  `FightSummary.py` (`data_folder` + `fights`), 36 fichiers de tests (`readFight` du banc ou chemin direct ; au plus 56 combats, environ 13 Mo),
  une vingtaine de sondes sous `refactoring/sondes/` (archives : ne pas les modifier). Un combat de deux de nos comptes est rangé deux fois
  (`<id>` et `<id>--<farmer>`, `FightArchive._fight_folder`).

## Travail demandé

1. **Copie depuis HQ** : une commande (par exemple `python LWGarden/src/Garden.py hq-pull`, en réutilisant l'écriture de `FightArchive.py`) qui
   remplit un dossier de combats au **format exact de l'archive** (`fight.json`, `logs.json`, `meta.json`, dossiers `<id>--<farmer>` pour un 2e
   compte). Filtres : `--since <date>`, `--ids a,b,…` ; n'écrit que ce qui manque ; saute (et compte) les combats sans journal. Paquets de 5,
   reprise sur erreur réseau, aucun jeton dans les journaux ni les fichiers.
2. **Chemin réglable** : une variable d'environnement (par exemple `KASSBI_FIGHTS`) donne le dossier de combats au banc (`bench.mjs`,
   `ops.mjs`), au résumé et à l'export de Garden ; sans elle, `LWGarden/Data/fights` comme aujourd'hui. Dossier conseillé pour la copie :
   `LWGarden/Data/hq-fights/` ou `.cache/`, ajouté à `.gitignore`.
3. **Équivalence mesurée** : sur les combats présents des deux côtés (au moins ceux de la version 9), banc de décision et banc de coût identiques
   lus depuis la copie et depuis l'archive ; `FightSummary.py` sur la copie : même résumé pour ces combats. Dire les écarts (talent, `views`) et
   leur effet.
4. **Fixtures des tests** : les combats que lisent les tests copiés sous `tests/fixtures/fights/<id>/` (seulement les fichiers lus ; réduire
   les champs inutiles si les tests restent identiques), un seul chemin dans les tests (helper). Les deux tests en `existsSync` deviennent
   inconditionnels. Preuve : `npm test` passe avec `KASSBI_FIGHTS` sur un dossier vide **et** sans qu'aucun test ne lise `LWGarden/Data/fights`
   (grep). Taille des fixtures annoncée.
5. **Tests** : tests Python de la conversion export -> archive (`logs`, `meta`, 2e compte, combat sans journal), sans réseau (réponses figées).
6. **Docs** : `README.md` (commande et variable) ; `CLAUDE.md` seulement s'il le faut (puis `npm run agents:sync`), dans son budget.

## Commits attendus

- `build(garden): copie des combats depuis HQ` ; `test: combats des tests en fixtures` ; un commit par changement.

## Hors périmètre

- `src/` ; les workflows (`archive-leek.yml`, `deploy-leek.yml`) ; retirer `LWGarden/Data/fights` de Git ; les sondes ; l'export de HQ lui-même
  (les manques vont à l'orchestrateur, qui les transmet).

## Critères de fin

- Commande, variable, équivalence chiffrée, fixtures et leur taille ; `npm run typecheck`, `npm test` et les tests Python passent ; dire ce
  qui manque à l'export pour arrêter l'archive Git (pagination au-delà de 2 000 combats, numéro de version, couverture).
