---
name: deploie-leek
description: Déployer une version validée de l'IA Kassbi sur Leek Wars en posant un tag Git `leek-*`. À utiliser uniquement quand l'utilisateur valide une version ou demande explicitement « déploie sur leek ».
---

# Déployer sur Leek Wars

Un déploiement change l'IA qui combat réellement. Il ne part jamais d'un simple push : il part du workflow
« Déploiement Leek Wars », lancé seulement quand l'utilisateur valide la version ou demande « déploie sur leek ».
Ne le propose pas de toi-même après un changement de code et ne le déduis pas d'un « c'est bon » ambigu : demande.

`.github/workflows/deploy-leek.yml` : tests, puis `npm run deploy` (`scripts/deploy/` ; compte principal, puis comptes
supplémentaires ; suppression distante seulement si la case « supprimer » est cochée), puis tag `leek-AAAAMMJJ-HHMM` posé par le workflow sur le commit déployé (seulement si le
déploiement réussit), puis enregistrement de la publication dans `data/publications.json` sur la branche
par défaut. Les tags `leek-*` sont l'historique des déploiements.
Les dossiers de bibliothèque (`Brain/`, `Classes/`, `Team/`, `Toolbox/`) sont envoyés compilés en JavaScript (`.js`), liste dans `scripts/deploy/compilation.json` (lue aussi par le déploiement direct de HQ) ; les entrées (`Main/`, `Tests/`, `Hook/`) et `DEPLOYED.ts` restent en TypeScript. Un `.ts` resté sur le site à côté de son `.js` est sans effet, la case « supprimer » le retire.

Après les fichiers, le déploiement assigne à chaque poireau de chaque compte l'IA de `scripts/deploy/assignations.json` (nom du poireau ->
chemin), seulement si elle diffère de l'IA en place. Changer l'IA jouée par un poireau (ou revenir en arrière) = modifier ce fichier, fusionner,
déployer. Les six poireaux pointent vers leur livre `Main/<Nom>_Book.ts`. Tourelle d'équipe : clé `Tourelle:<éleveur>` (une tourelle par équipe ; compte sans équipe : ignoré ; deux de nos comptes dans la même équipe : le premier déployé garde la sienne), posée par `team/set-turret-ai`. Tournoi d'IA : clé `Tournoi:<éleveur>` ; le compte est inscrit au tournoi de la semaine en cours avec cette IA, ou l'IA de son inscription est changée (`ai-tournament/register-week`, `ai-tournament/set-ai`) ; un refus du site est écrit au journal sans faire échouer le déploiement. Retirer une IA assignée : d'abord déployer la nouvelle assignation sans la case « supprimer », puis redéployer avec (la mise à la corbeille passe avant l'assignation).

## Avant de lancer

1. Le commit à déployer est fusionné dans la branche par défaut, et c'est bien celui que l'utilisateur a validé
   (montre `git log -1`). Le workflow refuse tout commit absent de la branche par défaut : fusionne d'abord.
2. `git status` est propre ; `npm test` et `npm run typecheck` passent.
3. Le dernier commit qui touche `src/` porte une ligne `Stratégie:` : c'est elle qui décrira la version dans
   l'analyse des combats.
4. Facultatif : `npm run deploy -- --dry-run` montre ce que le déploiement créerait, mettrait à jour ou supprimerait
   (session cloud sans secret : `NODE_USE_ENV_PROXY=1 npm run deploy -- --dry-run --proxy-session`).

## Lancer

Lance le workflow `deploy-leek.yml` sur la branche par défaut (outil GitHub `actions_run_trigger`, méthode
`run_workflow` ; ou Actions > « Déploiement Leek Wars » > Run workflow). Ne pousse pas de tag depuis une session
Claude cloud : elle ne peut pousser que sa branche, le push d'un tag y est refusé (403).

Depuis un poste local, pousser un tag reste possible et déclenche le même workflow :

```bash
git tag -a "leek-$(date +%Y%m%d-%H%M)" -m "Déploiement : <sujet du commit>" <commit>
git push origin "leek-..."
```

## Après

- Suis l'exécution du workflow et rapporte son résultat réel. Codes de sortie de `npm run deploy` : 1 échec du
  déploiement, 2 identifiants absents ou refusés, 3 sources différentes du dernier commit.
- Connexion : secrets `LEEKWARS_LOGIN` et `LEEKWARS_PASSWORD` (crée les IA absentes du site ; la case « supprimer »
  met à la corbeille celles absentes du dépôt, à ne cocher que sur demande explicite), sinon `LEEKWARS_API_KEY`
  (ne crée rien : un fichier manquant sur le site fait échouer tout le déploiement).
- Le workflow écrit aussi `DEPLOYED.ts` à la racine des IA sur Leek Wars (version, date, origine avec le tag, ligne
  `Stratégie:`) : c'est la référence pour savoir ce qui est déployé. Un avertissement « release file not updated »
  dans le journal signifie que ce fichier n'est pas à jour : signale-le.
- Un déploiement réussi ajoute un tag `leek-*` et un commit `chore(data): publication ...` sur la branche par
  défaut : fais un `git pull` avant de continuer à travailler.
- Pour revenir à une version antérieure : écran Déploiement de HQ, « Redéployer la version N » ; le workflow par tag reste
  le chemin de déploiement d'une version nouvelle en mode workflow.
- `data/publications.json` note l'origine de chaque publication (`origin` workflow, ticket ou local, `run_id`, `actor`, `tag`,
  `head_commit`, `tickets`) ; il est enregistré même si un compte supplémentaire échoue, le tag restant réservé au succès complet.
