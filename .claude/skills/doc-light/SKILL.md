---
name: doc-light
description: Tenir à jour la documentation légère du dépôt (README, stratégie, observation, fiche de revue, ChangeLog) sans la laisser grossir. À utiliser quand un changement modifie la structure du code, un seuil tactique, ou lors d'un commit.
---

# Documentation légère

Six documents, chacun avec un rôle et un budget (plus `CLAUDE.md`, 80 lignes). `node scripts/check-doc-budget.mjs` vérifie les budgets ; le
hook Git `pre-commit` le lance. Le script ne compte pas la longueur des lignes de titre.

| Document | Rôle | Budget |
|---|---|---|
| `README.md` | Fonctionnement global et structure du code | 120 lignes |
| `docs/strategies.md` | La stratégie en vigueur : chaîne de décision, livre, équipe, observation, carte de danger, budgets, limites | 250 lignes, 400 caractères par ligne |
| `docs/repli-gele.md` | Annexe : le repli gelé (plan conjoint, plan B, boosts du repli) | 260 lignes, 400 caractères par ligne |
| `docs/observation-et-faisceau.md` | Observation du tour, journal, faisceau, exécution | 400 lignes, 400 caractères par ligne |
| `docs/avant-de-juger.md` | Juger une décision, lire le journal ; lue par la revue de HQ | 60 lignes, 400 caractères par ligne |
| `ChangeLog.md` | Une ligne par version | 200 caractères par ligne, 200 lignes |

## Règles

- Décris l'état actuel, pas le chemin pour y arriver : l'historique est dans `git log`, où chaque commit porte
  `Stratégie:` et `Tests:`.
- Une information vit à un seul endroit. Un seuil est dans `docs/strategies.md` avec son fichier source ; le
  README y renvoie.
- Quand tu ajoutes, retire : ce qui est remplacé disparaît du document au lieu d'être marqué « historique ».
- Pas de récit de combat, de justification longue ni de liste de tests. Un tableau vaut mieux que trois
  paragraphes.
- Tout seuil cité est vérifié dans le code au moment de l'écrire.

## Quand mettre à jour

| Changement | Document |
|---|---|
| Dossier, point d'entrée, commande | `README.md` |
| Seuil, condition, ordre de planification, score | `docs/strategies.md` (repli gelé : `docs/repli-gele.md`, corrections de bug seulement) |
| Observation, lignes de journal, faisceau, exécution du plan | `docs/observation-et-faisceau.md` (en plus de `docs/strategies.md` si un seuil change) |
| Ligne de journal ou règle de lecture d'une décision | `docs/avant-de-juger.md`, avec les deux précédents |
| Commit demandé par l'utilisateur | `ChangeLog.md` : `- AAAA-MM-JJ — titre : effet en combat chiffré` |

Si le budget est dépassé, condense le document : ne relève pas le budget.
