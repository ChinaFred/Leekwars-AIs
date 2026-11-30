---
id: "03"
titre: "FightSummary : tours de bulbe lus correctement et bilan séparé par poireau"
couloir: PREP
priorite: P1
moteur: sonnet
reflexion: high
taille: S
depend_de: []
parallele_avec_precedente: oui
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 03 · FightSummary : tours de bulbe lus correctement et bilan séparé par poireau

| | |
|---|---|
| Moteur | **Sonnet** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (02) | Oui (Python seul, aucun fichier commun avec 02). |
| Dépend de | aucune |
| Débloque | aucune |
| Couloir | PREP — Préparation : mesure, outillage, documents (fiches toutes parallèles entre elles) |
| Priorité | P1 — à faire d'abord |
| Taille | S (moins d'une demi-journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Corriger l'outil de résumé pour qu'il ne compte plus chaque tour de bulbe comme « interrompu ou en erreur », qu'il lise la nouvelle ligne `[Bulb] ops` sans fausser les opérations du chef, et qu'il donne le bilan par poireau et par version (aujourd'hui le « 95 % de victoires » mélange Kassbi et Poireautecteur).

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier. Les trois constats ont été reproduits sur l'archive (443 combats) à la relecture de cette fiche, au même commit.

### Constat 1 — nouveau, trouvé pendant la vérification

Source : vérification « bulbes-compteur », constat nouveau 1.

**Ce qui est établi.** Pour chaque tour, `timeline` (`LWGarden/src/FightSummary.py:204-210`) prend les lignes de journal d'index `start` à `end + 1` et garde la dernière ligne `Operations: n/m (`. Or les journaux d'un tour sont tous indexés avant son action de fin ; l'index `end + 1` est le début du tour de l'entité suivante. Quand cette entité est à nous (le premier bulbe), ses premières lignes sont ajoutées au tour du chef (55084891, tour 10 : fin du chef à l'action 194, lignes du bulbe #4 à l'index 195). Une ligne `Operations:` écrite au tour du bulbe remplacerait donc les opérations du chef, dans le déroulé tour par tour et dans les statistiques qui en sortent.

**Emplacements.** `LWGarden/src/FightSummary.py:206-210`, `src/Team/BulbTurn.ts:26`.

**Ampleur.** Mesuré par injection pendant l'étude (copie du combat 55084891, script non conservé) : une ligne `Operations: 111111/3000000 (3.7%)` ajoutée à l'index 195 fait passer le tour 10 du chef de « ops 72 % » à « ops 4 % ». Mesuré à la relecture, sur les 443 combats : la ligne `Operations:` d'un tour de poireau est toujours à l'index `end − 1` (4 974 tours sur 4 974) ; 70 tours de poireau reçoivent aujourd'hui des lignes du bulbe qui joue après eux ; borner la fenêtre à `index <= end` ne change les opérations d'aucun tour de poireau.

### Constat 2 — audit, gravité mineure (reproduit-par-script)

Source : constat d'audit mesures-ops-11, non repris par un vérificateur : relire le code avant d'agir.

**Ce qui est établi.** `FightSummary` compte chaque tour de bulbe comme « tour interrompu ou erreur d'IA » et affiche ses opérations comme inconnues (`ops ?`). Cause : `complete` (`FightSummary.py:208`) exige une ligne `TURN END`, que `playBulbTurn` (`src/Team/BulbTurn.ts:26`) n'écrit pas ; et le tour d'un bulbe n'a aucune ligne `Operations:`. Le drapeau est levé l. 224 et compté par `waste` (l. 242) dans la ligne « tours interrompus ou en erreur » de `resume.md`. Le résumé signale donc des tours interrompus qui n'existent pas (fausse alerte de dépassement d'opérations), et un tour de bulbe ne peut pas être suivi en opérations.

**Emplacements.** `LWGarden/src/FightSummary.py:207` (fenêtre), `:208` (`complete`), `:224` (drapeau), `:242` (compte du résumé), `src/Team/BulbTurn.ts:26`, `LWGarden/Data/resume.md`.

**Ampleur.** Mesuré, reproduit à la relecture : `python3 LWGarden/src/FightSummary.py --fight 55084979 --turns` rend 25 tours dont 13 « tour interrompu ou erreur d'IA » ; ce sont les 13 tours de bulbe, tous avec `ops ?`, alors que le combat n'a aucune action 1002. Sur toute l'archive, 143 tours sont comptés interrompus : 132 tours de bulbe (55084838 : 2, 55084846 : 2, 55084855 : 10, 55084887 : 69, 55084891 : 36, 55084979 : 13) et 11 tours de poireau réellement en erreur (54941300 : 9, 54942202 : 2). `resume.md` annonce 13 tours interrompus pour `eb34554`, 36 pour `bfae93f` et 83 pour `5b54a62` : exactement les tours de bulbe.

### Constat 3 — audit, gravité moyenne (mesure-dans-journaux)

Source : constat d'audit mesures-ops-10, non repris par un vérificateur : relire le code avant d'agir.

**Ce qui est établi.** Le résumé donne un seul bilan par version, tous poireaux confondus (`render`, `FightSummary.py:301-354`). Depuis `eb34554`, l'archive compte 39 combats : 37 de Poireautecteur (niveau 1 à 7, 1 cœur, 1 arme, 0 à 3 puces) et 2 de Kassbi. Pour la version `c7da0ca`, la ligne « 21 combats, 95 % de victoires » additionne 20 victoires de Poireautecteur et 1 défaite de Kassbi (55085491). L'archive ne suffit pas non plus pour juger le code actuel : aucun combat des 10 dernières publications, aucun combat à plusieurs poireaux. La réserve du chef, la RAM, la suite « achever puis entamer », la valeur moyenne du bulbe et le profil de soutien des bulbes n'ont aucune mesure d'opérations ; le plan pour un poireau allié et le tour d'un suiveur n'ont jamais été mesurés.

**Emplacements.** `LWGarden/src/FightSummary.py:250-268` (`describe_fight`), `:301-354` (`render`), `LWGarden/Data/publications.json`, `LWGarden/Data/fights/55085902/meta.json`, `LWGarden/Data/resume.md`.

**Ampleur.** Mesuré (archive recomptée) : 443 combats, 406 de Kassbi et 37 de Poireautecteur, un seul de nos poireaux par combat ; dernier combat archivé 55085902 (version `2f97ffa`, 29 novembre, 15:22 UTC) ; publications `c3f338b` à `7ed890c` : 0 combat. Occurrences dans les 443 journaux : `RAM: ` 0, `[Team] ops reserve` 0, `[Team] ally plans cost` 0, `skipped, ops` 0, sous-phase `summon` : 4 lignes dans 1 combat.

## Travail demandé

Un seul commit, en Python. Tu ne touches ni à `src/` ni au format des journaux : la ligne du bulbe est écrite par la fiche 02. Tu la lis.

1. **Tests d'abord.** Écris les tests de la section suivante dans `LWGarden/tests/test_fight_summary.py` et vois échouer ceux qui sont marqués « échoue aujourd'hui ».
2. **Fenêtre d'un tour.** Dans `timeline` (`LWGarden/src/FightSummary.py`, l. 204-207), borne les lignes d'un tour à `turn["start"] <= index <= end`, au lieu de `end + 1`.
3. **Tour de bulbe : interrompu ou non.** Dans `timeline`, note pour chaque tour si l'entité qui joue est une invocation (`leeks[actor].get("summon")`, déjà lu l. 142). Un tour de bulbe n'est signalé « tour interrompu ou erreur d'IA » que s'il contient une action 1002 (`ACTION_AI_ERROR`). L'absence de ligne `TURN END` ne compte que pour un poireau non invoqué. Applique la même règle au drapeau (l. 224) et au compte `broken` de `waste` (l. 242).
4. **Opérations d'un tour de bulbe.** Ajoute une expression régulière pour le début de la ligne `[Bulb] #<id> ops: entry <E>, end <F>/<max> (<p> %)`. Elle capture `E`, `F` et `max` ; elle n'est pas ancrée en fin de ligne, car la ligne se poursuit par `, leader ended at <X>`. Pour un tour de bulbe, `turn["operations"]` vaut 100 × `F` / `max`. Pour un tour de poireau rien ne change : la dernière ligne `Operations:` de sa fenêtre. Une ligne `[Bulb] … ops` ne compte jamais pour le tour d'un poireau. Ne change pas le calcul du pic d'opérations du combat (`describe_fight`, l. 256).
5. **Combats anciens.** Un tour de bulbe d'un combat archivé avant la fiche 02 n'a pas cette ligne : il reste affiché « ops ? », sans drapeau.
6. **Bilan par poireau.** Dans `describe_fight` (l. 250), ajoute les noms de nos poireaux du combat : même logique que `opponents` (l. 59), mais du côté de l'éleveur. Dans `render` (l. 301), garde la ligne « Combats : … » de chaque version (un test existant la lit) et ajoute dessous le bilan de chaque poireau : combats, victoires, défaites, nuls. Proposition pour un combat à plusieurs de nos poireaux : le ranger sous la liste de leurs noms (« Kassbi + Poireautecteur »). Dis ce que tu as retenu.
7. **Résumé.** Régénère `LWGarden/Data/resume.md` par `python LWGarden/src/FightSummary.py` ; ne le modifie jamais à la main. Contrôle sur l'archive du commit `791ed05` : 0 tour interrompu pour `eb34554`, `bfae93f` et `5b54a62` (13, 36 et 83 avant), 11 pour la version inconnue (inchangé) ; pour `c7da0ca`, Poireautecteur 20 victoires et Kassbi 1 défaite. Si l'archive a grossi depuis, donne les nombres obtenus.
8. **Validation.** `python -m unittest discover -s LWGarden/tests -p "test*.py"`, puis `npm run typecheck` et `npm test`.

### Ce qu'il ne faut pas faire

- N'écris ni `TURN END` ni `Operations:` dans `playBulbTurn`. C'était la première proposition de l'audit pour le constat 2 ; le constat 1 montre qu'une ligne `Operations:` au tour du bulbe fausse les opérations du chef.
- Ne joue et n'archive aucun combat : c'est la fiche 01.

## Tests de régression attendus

Tous dans `LWGarden/tests/test_fight_summary.py` (existe ; classes `TimelineTests` et `SummaryTests`).

- **Combat avec bulbe et ligne `[Bulb] ops`.** Un chef (id 0), un bulbe à nous (`"summon": True`) et un ennemi. Le chef a `TURN END` et `Operations: 2160000/3000000 (72.0%)` avant son action de fin ; les lignes du bulbe sont à l'index `end + 1` du chef, dont `[Bulb] #2 ops: entry 1400000, end 2082103/3000000 (69.4 %), leader ended at 2160000`. Attendu : opérations du chef 72,0 ; opérations du bulbe 69,4 (à 0,1 près) ; aucune ligne du bulbe dans les `logs` du chef ; pas de drapeau « tour interrompu ou erreur d'IA » sur le tour du bulbe. Échoue aujourd'hui : le tour du bulbe est signalé et ses opérations valent `None`.
- **Ligne `Operations:` juste après la fin du chef.** Même combat, avec une ligne `Operations: 111111/3000000 (3.7%)` à l'index `end + 1` du chef. Attendu : le chef reste à 72,0. Échoue aujourd'hui : 3,7.
- **Bulbe en erreur.** Un tour de bulbe qui contient une action 1002 garde le drapeau « tour interrompu ou erreur d'IA ». Passe déjà : il protège la règle.
- **Poireau sans `TURN END`.** Un tour de poireau non invoqué qui a des lignes mais pas `TURN END` garde le drapeau. Passe déjà : il protège la règle.
- **Compte du résumé.** `waste` ne compte pas un tour de bulbe sans erreur dans `broken`. Échoue aujourd'hui.
- **Bilan par poireau.** Deux combats de la même version, l'un de « Kassbi » (défaite), l'autre de « Poireautecteur » (victoire) : le résumé écrit garde la ligne « Combats : 2 — 1 victoires, 1 défaites… » et donne en plus un bilan pour chacun des deux poireaux. Échoue aujourd'hui : aucun bilan par poireau.

## Risques et points d'attention

- À VÉRIFIER AVANT D'AGIR : le constat 2, tel que l'audit l'a écrit, proposait d'ajouter une ligne de fin de tour et une ligne `Operations:` dans `playBulbTurn`. Le code de `FightSummary.py:206-210` et le constat 1 montrent que cette ligne fausserait les opérations du chef. La correction retenue est : préfixe `[Bulb]` côté TypeScript (fiche 02), lecture corrigée ici. Ne reviens pas à la première proposition.
- **Format de la ligne du bulbe.** Il est fixé par la fiche 02. Tes tests utilisent une ligne écrite à la main : si la fiche 02 est déjà intégrée dans ta branche, compare-la à ce que `playBulbTurn` écrit vraiment.
- **`LWGarden/Data/resume.md` est partagé.** Le workflow « Archive des combats » (fiche 01) le régénère aussi, avec le `FightSummary.py` de la branche par défaut. Tant que cette fiche n'est pas fusionnée dans `Master` par l'éleveur, chaque archivage réécrit le résumé à l'ancien format. En cas de conflit sur ce fichier : le régénérer, ne pas le fusionner à la main.
- **Combats anciens.** Les tours de bulbe archivés avant la fiche 02 restent sans opérations (« ops ? ») : c'est attendu.

## Fichiers concernés (prévision)

- `LWGarden/src/FightSummary.py`
- `LWGarden/tests/test_fight_summary.py`
- `LWGarden/Data/resume.md` (régénéré)
- `LWGarden/README.md` : une ligne, seulement si la description du résumé (l. 127, « le résumé par version ») doit dire « par version et par poireau »

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `fix(garden): tours de bulbe et bilan par poireau dans le résumé`

## Hors périmètre

- Changer le format des journaux côté TypeScript (fiche 02).
- Jouer et archiver au moins 20 combats de Kassbi avec la version courante (dont des combats avec la puce d'invocation) et quelques combats d'équipe à plusieurs poireaux, puis refaire les mesures : fiche 01. Les scripts de mesure de l'audit n'ont pas été conservés.

## Critères de fin

- `python -m unittest discover -s LWGarden/tests -p "test*.py"` passe, avec un test « combat avec bulbe et ligne `[Bulb] ops` ».
- `resume.md` donne victoires, défaites et nuls par poireau et par version publiée.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.
- Sur l'archive du commit `791ed05`, le résumé régénéré ne compte plus aucun tour de bulbe comme interrompu : 11 tours interrompus au total (143 avant).
- Aucun fichier d'un autre couloir n'est touché. `LWGarden/Data/resume.md` est aussi régénéré par la fiche 01 (workflow « Archive des combats ») : après un rebase, le régénérer plutôt que résoudre le conflit à la main.

## À trancher par l'éleveur

Le pic d'opérations d'un combat doit-il aussi tenir compte de la fin de tour des bulbes (valeur « end » de la ligne [Bulb] ops) ? C'est le compteur que le moteur limite. La fiche laisse le pic calculé sur les seuls poireaux.

**Recommandation de l'étude.** Oui : c'est le compteur que le moteur limite. À ajouter dans cette fiche si la réponse est oui.

**Décision de l'éleveur (30 novembre 2026).** Recommandation acceptée.

L'agent applique cette décision. Si elle contredit une étape de « Travail demandé », la décision l'emporte et il le dit dans sa réponse.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

FightSummary prend pour chaque tour les lignes d'index start à end + 1 et garde la DERNIERE ligne `Operations: n/m (`. Or les lignes du premier bulbe tombent souvent sur l'index end + 1 du chef (55084891 T10 : fin du chef à l'action 194, lignes du bulbe #4 à l'index 195). Preuve par injection, sur une copie du combat dans le dossier temporaire refactoring/sondes/bulbes-compteur/ (script fs_inject non conservé) : une ligne `Operations: 111111/3000000 (3.7%)` ajoutée à l'index 195, puis `FightSummary.py --data <copie> --fight 55084891 --turns` : le tour 10 du chef passe de « ops 72 % » à « ops 4 % ». Le dépôt n'a pas été modifié.

</details>

<details>
<summary>Constat 2</summary>

Reproduit : `python3 LWGarden/src/FightSummary.py --fight 55084979 --turns` rend 25 tours dont 13 « tour interrompu ou erreur d'IA », les 13 tours de bulbe, tous avec `ops ?`, alors que fight.json ne contient aucune action 1002. resume.md annonce « 13 tours interrompus ou en erreur » (eb34554) et « 36 » (bfae93f), exactement le nombre de tours de bulbe. Cause : `complete` exige une ligne `TURN END`, que `playBulbTurn` n'écrit pas. Défaut voisin : la fenêtre `start <= index <= end + 1` ajoute au tour d'un poireau le premier lot de lignes de l'entité suivante quand elle est à nous (le premier bulbe).

</details>

<details>
<summary>Constat 3</summary>

MESURE : dernier combat archivé 55085902 (version 2f97ffa, 29/11 15:22 UTC) ; publications c3f338b à 7ed890c (15:33 à 17:46) : 0 combat. Occurrences dans les 443 logs.json : `RAM: ` 0, `[Team] ops reserve` 0, `[Team] ally plans cost` 0, `skipped, ops` 0, sous-phase `summon` 4 livres dans 1 combat. Depuis eb34554 : 39 combats dont 37 de Poireautecteur niveau 1 à 7 (1 cœur, 1 arme, 0 à 3 puces) et 2 de Kassbi. Les 443 combats ont un seul poireau de notre côté.

</details>
