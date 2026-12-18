---
name: doc-light
description: Tenir à jour la documentation légère du dépôt (README, stratégie, observation, fiche de revue, ChangeLog) sans la laisser grossir. À utiliser quand un changement modifie la structure du code, un seuil tactique, ou lors d'un commit.
---

# Documentation légère

Sept documents, chacun avec un rôle et un budget (plus `CLAUDE.md`, 80 lignes). `node scripts/check-doc-budget.mjs` vérifie les budgets ; le
hook Git `pre-commit` le lance. Le script ne compte pas la longueur des lignes de titre.

| Document | Rôle | Budget |
|---|---|---|
| `README.md` | Fonctionnement global et structure du code | 120 lignes |
| `docs/strategies.md` | La stratégie en vigueur : chaîne de décision, livre, équipe, observation, carte de danger, budgets, limites | 320 lignes, 400 caractères par ligne |
| `docs/repli-gele.md` | Annexe : le repli gelé (plan conjoint, plan B, boosts du repli) | 260 lignes, 400 caractères par ligne |
| `docs/observation-et-faisceau.md` | Observation du tour, journal, faisceau, exécution | 400 lignes, 400 caractères par ligne |
| `docs/avant-de-juger.md` | Juger une décision, lire le journal ; lue par la revue de HQ | 60 lignes, 400 caractères par ligne |
| `docs/paliers-entraves-et-buffs.md` | Paliers des entraves et des buffs de PT et de PM, généré depuis le catalogue du jeu par `npm run paliers` (ne pas l'écrire à la main) | 200 lignes, 400 caractères par ligne |
| `ChangeLog.md` | Une ligne par version | 200 caractères par ligne, 200 lignes |

## Règles

**1. La doc dit ce qui est en place maintenant.** Le lecteur veut savoir comment l'IA joue aujourd'hui, pas comment on y est arrivé.

- Aucun renvoi à ce qui a produit le changement : ni fiche (`fiche 217`, numéro seul entre parenthèses, `refactoring/`), ni PR, ni
  ticket, ni numéro de version (`v33`), ni commit, ni date. `node scripts/check-doc-budget.mjs` refuse ces renvois.
- Aucune trace du passé : pas de « avant : … », « retiré », « ne … plus », « désormais », « depuis », « remplace ». Ce qui est
  remplacé disparaît du document. L'histoire vit dans `ChangeLog.md` et dans `git log`.
- Aucune preuve dans le texte : ni identifiant de combat, ni taille d'échantillon, ni intervalle de confiance, ni récit de mesure.
  Une valeur mesurée s'écrit « mesurée » ; une valeur posée sans mesure s'écrit « non calibrée ». La mesure elle-même va dans le
  message du commit.

**2. Un français clair, simple et explicite.** Écris pour l'éleveur qui n'a pas le code sous les yeux.

- Des phrases complètes : un sujet, un verbe, une idée par phrase. Pas de style télégraphique ni de suite de fragments séparés
  par des points-virgules ou des deux-points.
- Dis d'abord ce que fait la règle et à quoi elle sert, en mots de tous les jours. Le nom du code (`fonction`, `CONSTANTE`,
  fichier) vient ensuite, entre parenthèses.
- Un terme propre au projet (tour simulé, part du danger, perte attendue…) est expliqué là où il apparaît pour la première fois
  dans le document. Pas de symbole (`c_k`, `u_h`) ni d'abréviation sans sa définition à côté.
- Une formule s'écrit en mots, ou avec des noms parlants, et dit ce que vaut chaque terme.
- Écris « l'ennemi », « mon poireau », « le bulbe » : pas de pronom dont on ne sait plus qui il désigne.

**3. Court, sans devenir obscur.**

- Une information vit à un seul endroit. Un seuil est dans `docs/strategies.md` avec son fichier source ; les autres documents y
  renvoient par le titre de la section.
- Si le budget est dépassé, retire du détail (un cas rare, une précision que le code donne déjà), jamais des mots de liaison :
  une phrase claire sur l'essentiel vaut mieux que dix fragments complets. Ne relève pas le budget.
- Un tableau vaut mieux que trois paragraphes pour des valeurs ; des phrases valent mieux qu'un tableau pour un raisonnement.
- Tout seuil cité est vérifié dans le code au moment de l'écrire.

## Quand mettre à jour

| Changement | Document |
|---|---|
| Dossier, point d'entrée, commande | `README.md` |
| Seuil, condition, ordre de planification, score | `docs/strategies.md` (repli gelé : `docs/repli-gele.md`, corrections de bug seulement) |
| Observation, lignes de journal, faisceau, exécution du plan | `docs/observation-et-faisceau.md` (en plus de `docs/strategies.md` si un seuil change) |
| Ligne de journal ou règle de lecture d'une décision | `docs/avant-de-juger.md`, avec les deux précédents |
| Commit demandé par l'utilisateur | `ChangeLog.md` : `- AAAA-MM-JJ — titre : effet en combat chiffré` |

Relis ce que tu as écrit comme quelqu'un qui découvre le projet : si une phrase demande de connaître l'histoire du code pour être
comprise, réécris-la.
