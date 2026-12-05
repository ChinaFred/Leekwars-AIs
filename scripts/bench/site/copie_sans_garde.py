"""Copie de mesure de l'IA sur Leek Wars, garde de temps désactivée.

Recopie tout `src/` (hors archive) sous `Bench/SansGarde/` du site, à l'identique sauf une ligne de
`Classes/Plannification/ExecutionBudget.ts` : la garde de temps (fiche 147) vaut Infinity, donc seuls les plafonds
d'opérations bornent le tour. Les fichiers de production du site ne sont pas touchés.

    python scripts/bench/site/copie_sans_garde.py            # envoie la copie
    python scripts/bench/site/copie_sans_garde.py --combat   # puis lance un combat de test (scénario 0) et résume ses tours

Point d'entrée à attacher au poireau : `Bench/SansGarde/Main/Kassbi_Book.ts`. L'accès au site vient de l'environnement
(clé injectée par le proxy) : aucun secret ici.
"""
import argparse
import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

API = "https://leekwars.com/api/"
SRC = Path(__file__).resolve().parents[3] / "src"
DOSSIER = "Bench/SansGarde/"
FICHIER_GARDE = "Classes/Plannification/ExecutionBudget.ts"
LIGNE_GARDE = "guardOps = rank === 0 ? OPS_BUDGET.TIME_GUARD_COLD : OPS_BUDGET.TIME_GUARD"
LIGNE_SANS_GARDE = "guardOps = Number.POSITIVE_INFINITY // copie de mesure : garde de temps désactivée"


def appel(chemin, donnees=None):
    corps = urllib.parse.urlencode(donnees).encode() if donnees else None
    try:
        with urllib.request.urlopen(urllib.request.Request(API + chemin, data=corps), timeout=120) as reponse:
            return json.load(reponse)
    except urllib.error.HTTPError as erreur:
        return {"_erreur": erreur.code, "corps": erreur.read().decode()[:300]}


def envoyer():
    fichiers = sorted(f for f in SRC.rglob("*.ts") if "_oldLeekScript" not in f.parts)
    problemes = 0
    for fichier in fichiers:
        relatif = fichier.relative_to(SRC).as_posix()
        code = fichier.read_text(encoding="utf-8")
        if relatif == FICHIER_GARDE:
            if code.count(LIGNE_GARDE) != 1:
                sys.exit(f"{relatif} : ligne de la garde introuvable, la copie n'est pas envoyée")
            code = code.replace(LIGNE_GARDE, LIGNE_SANS_GARDE)
        reponse = appel("ai/write", {"path": DOSSIER + relatif, "code": code})
        resultat = (reponse.get("result") or {}).get(DOSSIER + relatif)
        if resultat is None or resultat.get("problems"):
            problemes += 1
            print("PROBLEME", relatif, str(reponse)[:400])
        time.sleep(0.25)  # limite du site : 5 requêtes par seconde
    print(f"{len(fichiers)} fichiers envoyés sous {DOSSIER}, {problemes} en problème")
    return problemes == 0


def combat(entree):
    debut = time.time()
    lancement = appel("ai/test-scenario", {"scenario_id": 0, "ai_id": DOSSIER + entree})
    identifiant = lancement.get("fight")
    if not identifiant:
        sys.exit(f"combat non lancé : {lancement}")
    while True:
        time.sleep(1)
        rapport = appel(f"fight/get/{identifiant}")
        if rapport.get("status", 0) >= 1 and rapport.get("data"):
            break
        if time.time() - debut > 300:
            sys.exit(f"combat {identifiant} : pas de résultat après 300 s")
    print(f"combat https://leekwars.com/fight/{identifiant} prêt en {time.time() - debut:.1f} s, ops {rapport['data'].get('ops')}")
    journaux = appel(f"fight/get-logs/{identifiant}")
    for eleveur, actions in journaux.items():
        if not isinstance(actions, dict):
            continue
        for indice in sorted(actions, key=int):
            for ligne in actions[indice]:
                texte = str(ligne[2])
                # Erreur du moteur (type 6 : too_much_ops…), lignes d'opérations, de garde et de coupure de l'IA.
                if ligne[1] == 6 or re.search(r"Operations:|COUPURE|SEARCH CUT|\[Guard\]", texte):
                    print(f"  action {indice} type {ligne[1]} {texte[:220]} {ligne[3:] if ligne[1] == 6 else ''}")


if __name__ == "__main__":
    arguments = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    arguments.add_argument("--combat", action="store_true", help="lance un combat de test après l'envoi")
    arguments.add_argument("--sans-envoi", action="store_true", help="ne renvoie pas la copie (elle est déjà sur le site)")
    arguments.add_argument("--entree", default="Main/Kassbi_Book.ts", help="point d'entrée joué par le combat de test")
    options = arguments.parse_args()
    if not options.sans_envoi and not envoyer():
        sys.exit(1)
    if options.combat:
        combat(options.entree)
