// Profils de référence des tests (chargé par `npm test` : `node --test --import ./tests/helpers/reference-profiles.mjs`, transmis à chaque
// fichier de test). Les profils des IA de `src/Main/` sont réglés par l'éleveur (tickets « profil » de HQ, workflow « Ticket automatique ») :
// les tests qui rejouent leur vrai `turn()` ne doivent pas en dépendre. Ce crochet de chargement réécrit, dans `dist/Main/*.js` du dépôt
// seulement (pas dans les builds du banc), le littéral `const leekProfile = new LeekProfile({ … })` avec les niveaux de `reference-profiles-hooks.mjs` : ceux des
// fichiers avant le premier ticket (4 décembre 2026). Le code déployé n'est pas touché ; `profile-levels` vérifie la forme des vrais profils.
import { register } from "node:module"

register("./reference-profiles-hooks.mjs", import.meta.url)
