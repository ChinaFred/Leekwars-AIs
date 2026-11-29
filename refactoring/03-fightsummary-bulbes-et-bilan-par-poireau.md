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

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

### Constat 1 — nouveau, trouvé pendant la vérification

Source : vérification « bulbes-compteur », constat nouveau 1.

**Ce qui est établi.** La ligne `Operations:` que trois auditeurs proposent d'écrire au tour du bulbe fausserait les opérations du chef dans FightSummary

**Emplacements.** LWGarden/src/FightSummary.py:206-210, src/Team/BulbTurn.ts:26

**Effet.** L'instrumentation demandée par execution-repli-budget-4, mesures-ops-1 et combats-equipe-5, écrite telle quelle, remplacerait les opérations du chef par celles de son premier bulbe dans le déroulé tour par tour et dans les statistiques tirées de ces tours, donc dans la mesure même qu'elle doit fournir.

### Constat 2 — audit, gravité mineure (reproduit-par-script)

Source : constat d'audit mesures-ops-11, non repris par un vérificateur : relire le code avant d'agir.

**Ce qui est établi.** FightSummary compte chaque tour de bulbe comme « interrompu ou en erreur » et affiche ses ops comme inconnues

**Emplacements.** LWGarden/src/FightSummary.py:207, LWGarden/src/FightSummary.py:208, LWGarden/src/FightSummary.py:224, src/Team/BulbTurn.ts:26, LWGarden/Data/resume.md

**Effet.** Le résumé signale des tours interrompus qui n'existent pas (fausse alerte de dépassement d'ops) ; les tours de bulbe ne peuvent pas être suivis en ops.

### Constat 3 — audit, gravité moyenne (mesure-dans-journaux)

Source : constat d'audit mesures-ops-10, non repris par un vérificateur : relire le code avant d'agir.

**Ce qui est établi.** Archive insuffisante pour le code actuel : aucun combat des 10 dernières publications, 2 combats de Kassbi depuis 95 %, aucun combat à plusieurs poireaux

**Emplacements.** LWGarden/Data/publications.json, LWGarden/Data/fights/55085902/meta.json, LWGarden/Data/resume.md

**Effet.** La réserve du chef, la RAM, la suite « achever puis entamer », la valeur moyenne du bulbe et le profil de soutien des bulbes n'ont aucune mesure d'ops ; le plan pour un poireau allié et le tour d'un suiveur n'ont jamais été mesurés. Les conclusions de cette étude sur ces parties sont déduites, pas mesurées.

## Travail demandé

**Pour le constat 1.** Ecrire la ligne du bulbe sous un préfixe distinct (`[Bulb] #id ops: entry ..., end .../max`) et la faire lire par FightSummary comme opérations du tour du bulbe ; dans le même commit, borner la fenêtre d'un tour à `index <= end` et ne déclarer « interrompu » qu'un tour de poireau non invoqué. Test Python : combat avec bulbe et ligne `[Bulb] ops`, les ops du tour du chef restent celles de sa ligne `Operations:`.

**Pour le constat 2.** Ecrire dans `playBulbTurn` une ligne de fin de tour et `Operations:` (constat 1) ; dans FightSummary, borner la fenêtre à `end` (les journaux d'un tour sont indexés avant son action de fin) et ne marquer « interrompu » qu'un tour de poireau non invoqué.

**Pour le constat 3.** Avant toute optimisation : jouer et archiver au moins 20 combats de Kassbi avec la version courante (dont des combats avec la puce d'invocation) et quelques combats d'équipe à plusieurs poireaux, puis relancer les scripts de (sonde d'audit non conservée : mesures-ops/) (parse.py puis les analyses).

## Tests de régression attendus

- À définir par l'agent : un test qui échoue sans le changement (règle du dépôt), ou dire pourquoi aucun test ne s'applique.

## Risques et points d'attention

- Aucun risque particulier relevé par l'étude.

## Fichiers concernés (prévision)

- LWGarden/src/FightSummary.py
- LWGarden/tests/
- LWGarden/Data/resume.md (régénéré)

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `fix(garden): tours de bulbe et bilan par poireau dans le résumé`

## Hors périmètre

- Changer le format des journaux côté TypeScript (fiche 02).

## Critères de fin

- `python -m unittest discover -s LWGarden/tests -p "test*.py"` passe, avec un test « combat avec bulbe et ligne `[Bulb] ops` ».
- `resume.md` donne victoires, défaites et nuls par poireau et par version publiée.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.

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
