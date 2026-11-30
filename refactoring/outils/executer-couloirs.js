export const meta = {
  name: 'executer-couloirs',
  description: 'Exécute des fiches du plan de bataille par couloir : les couloirs en parallèle, les fiches d\'un couloir à la suite',
  phases: [{ title: 'Développement', detail: 'un agent par fiche, moteur et niveau de réflexion de la fiche, branche refactoring/<fiche>' }],
}

const COULOIRS = args.couloirs
const COMMUN = args.commun || ''
const BASE = args.base

const SCHEMA = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    branche: { type: 'string' },
    termine: { type: 'boolean', description: 'vrai si tous les commits attendus sont faits et la validation finale verte' },
    commits: {
      type: 'array',
      items: {
        type: 'object',
        properties: { empreinte: { type: 'string' }, sujet: { type: 'string' } },
        required: ['empreinte', 'sujet'],
      },
    },
    validations: { type: 'string', description: 'commandes exécutées sur l\'état final et leur résultat exact (nombre de tests, code de sortie)' },
    tests_ecrits: { type: 'string', description: 'tests ajoutés ou réécrits, et la preuve qu\'ils échouent sans le changement' },
    resume: { type: 'string', description: 'ce qui a été fait, en quelques phrases' },
    chiffres: { type: 'string', description: 'chaque chiffre avec son étiquette : mesuré, déduit ou supposé' },
    non_fait: { type: 'string', description: 'ce qui n\'a pas été fait et pourquoi ; chaîne vide si tout est fait' },
    fichiers_modifies: { type: 'array', items: { type: 'string' } },
    a_regarder_en_combat: { type: 'string' },
    questions: { type: 'string', description: 'points que seul l\'éleveur peut trancher ; chaîne vide sinon' },
  },
  required: ['id', 'branche', 'termine', 'commits', 'validations', 'tests_ecrits', 'resume', 'chiffres', 'non_fait', 'fichiers_modifies', 'a_regarder_en_combat', 'questions'],
}

function brief(f) {
  return `Tu exécutes la fiche ${f.id} du plan de bataille de ce dépôt (IA Leek Wars en TypeScript). Réponds et écris en français, en phrases simples.

MISE EN PLACE. Tu es dans un répertoire git qui t'appartient (un « worktree » du dépôt). Travaille seulement dans ce répertoire : ne modifie jamais rien sous /home/user/Leekwars-AIs directement, d'autres agents y travaillent.
1. \`pwd\` puis \`git log --oneline -1\` : tu dois partir du commit ${BASE} (sinon : \`git merge --ff-only ${BASE}\`, et s'il refuse, dis-le et arrête-toi).
2. ${f.depart ? `\`git checkout -b ${f.branche} ${f.depart}\` : ta branche part de la branche de la fiche précédente du même couloir, qui n'est pas encore intégrée ; vérifie par \`git log --oneline -3\` que ses commits sont là.` : `\`git checkout -b ${f.branche}\``}
3. \`[ -e node_modules ] || ln -s /home/user/Leekwars-AIs/node_modules node_modules\` (ce lien est ignoré par git ; ne le commits jamais, n'emploie jamais \`git add -A\` ni \`git add .\`).

LECTURE. Lis refactoring/CONTRAT.md en entier, puis refactoring/${f.fichier} en entier. La fiche est ta mission ; le contrat dit comment travailler. Quand la fiche porte une section « À trancher par l'éleveur » avec une ligne « Décision de l'éleveur », applique cette décision : elle l'emporte sur une étape contraire.
${COMMUN ? '\nÉTAT DU DÉPÔT DEPUIS L\'ÉCRITURE DES FICHES.\n' + COMMUN + '\n' : ''}${f.consignes ? '\nPRÉCISIONS POUR CETTE FICHE.\n' + f.consignes + '\n' : ''}
TRAVAIL.
- Suis « Travail demandé » dans l'ordre. Écris d'abord les tests quand la fiche le demande, et vois-les échouer.
- Un commit par changement, dans l'ordre de « Commits attendus ». Format du dépôt (.gitmessage) : sujet \`type(portée): description\` de 72 caractères au plus ; si un fichier src/**/*.ts change avec un type feat, fix, perf ou refactor, le message porte les lignes \`Version:\`, \`Stratégie:\` et \`Tests:\`. Les hooks git du dépôt vérifient le message, le budget des documents et la synchronisation des agents : ne les contourne pas (\`--no-verify\` interdit).
- Chaque fichier .ts modifié : incrémente \`// file version: N\`. Ne change jamais \`// @version:5.8\`.
- Documents : mets à jour dans le même commit ceux que la fiche désigne. ChangeLog.md : une ligne par changement de version de l'IA.
- Si la fiche contredit le code, ou si une étape reviendrait à poser un seuil à côté du score ou à faire évoluer le repli gelé : ne fais pas cette étape, fais le reste, et explique-le dans « non_fait ».

VALIDATION. Pendant le travail : \`npm run typecheck\` et les tests ciblés (\`npm run test:only -- tests/<fichier>.test.mjs\`). À la fin, une seule fois sur l'état final : \`npm run typecheck\` puis \`npm test\` (toute la suite). Si LWGarden/ change : \`python -m unittest discover -s LWGarden/tests -p "test*.py"\`. Donne le résultat exact ; ne présente jamais une validation non exécutée comme réussie.

FIN.
- Dans l'en-tête de refactoring/${f.fichier}, remplace \`etat: a-faire\` par \`etat: fait\` (ou \`etat: en-cours\` si tu n'as pas tout fini), dans ton dernier commit ou dans un commit \`docs(refactoring): fiche ${f.id} faite\`. Ne modifie ni refactoring/README.md ni une autre fiche.
- \`git status\` doit être propre (hors node_modules). Ne pousse rien (\`git push\` interdit), ne fusionne rien, ne crée pas de pull request, ne déploie rien.
- Interdits : ouvrir LWGarden/src/config.json ; toute requête autre que GET vers leekwars.com ; lancer un combat ; écrire un fichier de rapport ou de sortie de tests dans le dépôt.

RENDS : la branche, les commits (empreinte courte et sujet, dans l'ordre), les validations exécutées avec leur résultat exact, les tests écrits et la preuve qu'ils échouent sans le changement, un résumé, chaque chiffre avec son étiquette (mesuré, déduit, supposé), ce qui n'est pas fait, ce qu'il faut regarder dans les prochains combats, et les questions pour l'éleveur.`
}

phase('Développement')
const VIDE = (f, pourquoi) => ({ id: f.id, branche: f.branche, termine: false, commits: [], validations: '', tests_ecrits: '', resume: pourquoi, chiffres: '', non_fait: 'tout', fichiers_modifies: [], a_regarder_en_combat: '', questions: '' })
const parCouloir = await parallel(COULOIRS.map((couloir) => async () => {
  const rendus = []
  let depart = null
  for (const f of couloir.fiches) {
    const r = await agent(brief({ ...f, depart }), {
      label: `fiche:${f.id}`,
      phase: 'Développement',
      agentType: 'developpeur',
      model: f.moteur,
      effort: f.effort,
      isolation: 'worktree',
      schema: SCHEMA,
    })
    rendus.push(r || VIDE(f, 'ÉCHEC : aucun résultat de l\'agent'))
    if (!r || !r.termine) {
      log(`Couloir ${couloir.nom} arrêté à la fiche ${f.id} (non terminée)`)
      break
    }
    depart = f.branche
  }
  return { couloir: couloir.nom, rendus }
}))
const resultats = parCouloir.filter(Boolean).flatMap((c) => c.rendus)
const echecs = resultats.filter((r) => !r.termine).map((r) => r.id)
return { base: BASE, resultats, echecs }
