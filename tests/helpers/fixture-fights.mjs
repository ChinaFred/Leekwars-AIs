// Combats lus par les tests : copies de l'archive sous `tests/fixtures/fights/<id>/` (meta.json et logs.json entiers, fight.json réduit
// à `id`, `date` et `data`, seuls lus par le banc). Les tests ne dépendent ni de la copie de HQ (`data/hq-fights`) ni de `KASSBI_FIGHTS`.
import { fileURLToPath } from "node:url"
import { readFight as readFightIn } from "../../scripts/bench/bench.mjs"

export const FIXTURE_FIGHTS = fileURLToPath(new URL("../fixtures/fights/", import.meta.url))

/** Combat `id` des fixtures, lu comme le banc lit l'archive (`readFight` de `scripts/bench/bench.mjs`). */
export const readFight = (id) => readFightIn(id, FIXTURE_FIGHTS)
