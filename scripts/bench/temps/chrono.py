"""Chronomètre une IA en combat de test Leek Wars : temps réel de génération du combat et opérations consommées.

L'IA ne peut pas lire l'heure en combat (le moteur gèle `Date.now` et `performance.now`). Un combat de test est généré à la
demande : le délai entre le lancement et le résultat sert de chronomètre. Soustraire le délai d'une IA vide (`ia/vide.ts`)
donne le temps de calcul ; le bruit est d'environ 0,2 s, avec des pointes de plusieurs secondes (file d'attente du serveur) :
lancer plusieurs combats et lire la médiane ou le minimum.

Le banc écrit le fichier mesuré dans `Bench/OpsTime.ts` (ou `.leek`) sur le compte, jamais dans une IA en production, puis
lance le scénario par défaut de l'éditeur (`scenario_id` 0 : le premier poireau du compte, qui joue ce fichier, contre le bot
`/lambda`). Carte et graine sont tirées au sort : deux combats ne se ressemblent pas.

Usage :
  python scripts/bench/temps/chrono.py scripts/bench/temps/ia/vide.ts --n 5
  python scripts/bench/temps/chrono.py scripts/bench/temps/ia/boucle.leek --n 3
  python scripts/bench/temps/chrono.py --entree Main/Kassbi_Book.ts --jusqu-au-tour 3 --garde 7000000 --n 5

`--entree` lit le point d'entrée déployé sur le site et en fait une copie de mesure : l'IA réelle joue jusqu'au tour
`--jusqu-au-tour` inclus, puis ne fait plus que fuir ; `--garde` remplace `OPS_BUDGET.TIME_GUARD` et `TIME_GUARD_COLD` dans
le contexte de cette copie seulement. Après ce tour, la garde passe à 1 : les bulbes déjà invoqués ne font plus que leur
observation (`ops_bulb_turns` les compte sur tout le combat).

Clé : variable d'environnement `LEEKWARS_API_KEY` (envoyée en `Authorization: Bearer`), inutile quand un proxy l'injecte.
Limites du site : 5 requêtes par seconde ; les combats de test d'un même éleveur passent l'un après l'autre.
"""
import argparse
import json
import os
import re
import statistics
import sys
import time
import urllib.error
import urllib.request

API = "https://leekwars.com/api/"


def api(method, path, body=None):
    """Appelle l'API ; rend le JSON décodé. Réessaie sur `rate_limit`."""
    headers = {"Content-Type": "application/json"}
    key = os.environ.get("LEEKWARS_API_KEY")
    if key:
        headers["Authorization"] = "Bearer " + key
    data = json.dumps(body).encode() if body is not None else None
    for _ in range(6):
        request = urllib.request.Request(API + path, data=data, headers=headers, method=method)
        try:
            with urllib.request.urlopen(request, timeout=60) as response:
                return json.loads(response.read().decode())
        except urllib.error.HTTPError as error:
            text = error.read().decode(errors="replace")
            if error.code == 429 or "rate_limit" in text:
                time.sleep(1.2)
                continue
            raise SystemExit("API {0} {1} : {2} {3}".format(method, path, error.code, text[:300]))
    raise SystemExit("API {0} {1} : limite de requêtes".format(method, path))


def measured_copy(entry_code, play_until, guard):
    """Copie de mesure d'un point d'entrée TypeScript : `turn()` d'origine jusqu'au tour `play_until`, fuite ensuite."""
    renamed, count = re.subn(r"export function turn\(\)", "function benchRealTurn()", entry_code)
    if count != 1:
        raise SystemExit("point d'entrée : `export function turn()` introuvable ou multiple")
    return renamed + """
// --- Ajout du banc de temps (scripts/bench/temps/chrono.py) ---
import { OPS_BUDGET as benchBudget } from "../Toolbox/Budgets.js"
const BENCH_PLAY_UNTIL: number = %d
const BENCH_GUARD: number = %d
const benchWritable = benchBudget as unknown as { TIME_GUARD: number; TIME_GUARD_COLD: number }
if (BENCH_GUARD > 0) {
	benchWritable.TIME_GUARD = BENCH_GUARD
	benchWritable.TIME_GUARD_COLD = BENCH_GUARD
}
export function turn(): void {
	if (Fight.turn <= BENCH_PLAY_UNTIL) {
		benchRealTurn()
		return
	}
	// Après le dernier tour mesuré, la garde à 1 coupe la recherche des bulbes déjà invoqués (même contexte) dès son entrée.
	benchWritable.TIME_GUARD = 1
	benchWritable.TIME_GUARD_COLD = 1
	try {
		const enemy = Fight.getNearestEnemy()
		if (enemy) Fight.me.moveAwayFrom(enemy)
	}
	catch (_error) {
		// Banc : la fuite est facultative.
	}
}
""" % (play_until, guard)


def turn_operations(logs):
    """Opérations par tour du poireau (lignes `Operations: n/max`) et total des tours de bulbe (`[Bulb] … entry a, end b`)."""
    leek, bulbs = [], 0
    for actions in (logs.get("logs", logs) or {}).values():
        if not isinstance(actions, dict):
            continue
        for index in sorted(actions, key=int):
            for entry in actions[index]:
                text = " ".join(str(part) for part in entry[2:])
                match = re.search(r"Operations: (\d+)/", text)
                if match:
                    leek.append(int(match.group(1)))
                match = re.search(r"\[Bulb\] #\d+ ops: entry (\d+), end (\d+)/", text)
                if match:
                    bulbs += int(match.group(2)) - int(match.group(1))
    return leek, bulbs


def run_fight(path, scenario):
    """Lance un combat de test et attend son résultat ; rend la mesure."""
    start = time.time()
    launched = api("POST", "ai/test-scenario", {"scenario_id": scenario, "ai_id": path})
    if "fight" not in launched:
        raise SystemExit("lancement refusé : {0}".format(launched))
    fight_id = str(launched["fight"])
    while True:
        fight = api("GET", "fight/get/" + fight_id)
        if fight.get("status", 0) >= 1 and fight.get("data"):
            break
        if time.time() - start > 600:
            raise SystemExit("combat {0} : pas de résultat après 600 s".format(fight_id))
        time.sleep(0.25)
    seconds = time.time() - start
    operations = fight["data"].get("ops", {})
    leek_turns, bulb_operations = turn_operations(api("GET", "fight/get-logs/" + fight_id))
    return {
        "fight": int(fight_id),
        "seconds": round(seconds, 2),
        "turns": fight["report"]["duration"],
        "ops_me": operations.get("0", 0),
        "ops_all": sum(operations.values()),
        "ops_by_leek_turn": leek_turns,
        "ops_bulb_turns": bulb_operations,
    }


def main():
    parser = argparse.ArgumentParser(description="Chronomètre une IA en combat de test Leek Wars.")
    parser.add_argument("source", nargs="?", help="fichier .ts ou .leek à mesurer")
    parser.add_argument("--entree", help="point d'entrée du site à copier pour la mesure, ex. Main/Kassbi_Book.ts")
    parser.add_argument("--jusqu-au-tour", type=int, default=64, help="avec --entree : dernier tour joué par l'IA réelle")
    parser.add_argument("--garde", type=int, default=0, help="avec --entree : garde de temps en opérations (0 : inchangée)")
    parser.add_argument("--n", type=int, default=3, help="nombre de combats")
    parser.add_argument("--scenario", type=int, default=0, help="scénario de test (0 : scénario par défaut)")
    args = parser.parse_args()
    if bool(args.source) == bool(args.entree):
        parser.error("donner un fichier source ou --entree, pas les deux")
    if args.entree:
        code = measured_copy(api("POST", "ai/read", {"path": args.entree})["code"], args.jusqu_au_tour, args.garde)
        path, label = "Bench/OpsTime.ts", "{0} tours<={1} garde={2}".format(args.entree, args.jusqu_au_tour, args.garde or "inchangée")
    else:
        with open(args.source, encoding="utf-8") as handle:
            code = handle.read()
        path, label = ("Bench/OpsTime.leek" if args.source.endswith(".leek") else "Bench/OpsTime.ts"), os.path.basename(args.source)
    written = api("POST", "ai/write", {"path": path, "code": code})
    problems = (written.get("result", {}).get(path, {}) or {}).get("problems")
    if problems:
        raise SystemExit("le site refuse le fichier : {0}".format(json.dumps(problems)[:600]))
    time.sleep(1)
    results = []
    for _ in range(args.n):
        result = run_fight(path, args.scenario)
        results.append(result)
        print(json.dumps(result), flush=True)
        time.sleep(0.5)
    seconds = [result["seconds"] for result in results]
    print("# {0} : {1} combats, secondes min {2} médiane {3} max {4}".format(
        label, len(results), min(seconds), statistics.median(seconds), max(seconds)), file=sys.stderr)


if __name__ == "__main__":
    main()
